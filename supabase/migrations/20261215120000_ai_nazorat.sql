-- ════════════════════════════════════════════════════════════════════════════
-- G-bosqich: AI nazorat, kamera (mashina raqami) va terminalning avtomatik yozuvlari
--
--   1. "ai" bo'limi (ruxsatlar jadvalida): AI nazorat sahifasini kim ko'radi.
--   2. AI tekshiruvlari — bazaning o'zida, har 10 daqiqada (pg_cron), pulsiz:
--        kolonka qurilmasi jim, bosim tushdi (havo haroratiga tuzatilgan holda),
--        bosim faqat sovuq sababli tushdi, kassa va qurilma farqi, terminal farqi,
--        Z-hisobot farqi, kun zarar bilan yopildi, xarajat keskin oshdi, kamera jim,
--        havo juda sovuq/issiq. Natija — ai_alerts (bir xil muammo bitta yozuv).
--   3. Ob-havo (weather_readings) va Claude yozgan xulosa/tushuntirishlar (ai_summaries,
--      ai_alerts.explanation) — Vercel funksiyasi /api/ai saqlaydi.
--      Funksiya maxfiy "tick" kalit bilan (pg_net orqali bazaning o'zi chaqiradi) yoki
--      tizimga kirgan admin/ega tokeni bilan ishlaydi.
--   4. Kameralar ro'yxati (cameras) va har biriga kalit: kamera /api/kamera ga mashina
--      raqamini (yoki rasmini — raqamni Claude o'qiydi) yuboradi → camera_events.
--      camera_visits(): har tashrif, nechanchi marta kelgani va shu paytda kolonka
--      qancha yoqilg'i berganini ko'rsatadi.
--   5. Terminal: avtomatik kelgan to'lovlar (terminal_transactions) — /api/terminal
--      (kalit bilan) yoki bank ko'chirmasidan (Excel) yuklash. terminal_reconcile()
--      kassir kiritgani, avtomatik kelgani va Z-hisobotni yonma-yon beradi.
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. "ai" bo'limi
-- ────────────────────────────────────────────────────────────────────────────

create or replace function private.permission_modules()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'dashboard', 'vehicles', 'fuel', 'finance', 'cash',
    'employees', 'shifts', 'reports', 'excel', 'cameras', 'audit',
    'kassa', 'terminal', 'rahbar',
    'branches', 'customers', 'kolonka', 'ai'
  ]::text[]
$$;

-- Ega AI ogohlantirishlarini ko'radi va "ko'rdim" deb belgilaydi; qolganlarga admin beradi
insert into public.role_permissions (role, module, can_view, can_create, can_edit, can_delete)
select r.role::public.app_role, 'ai',
  position('V' in r.flags) > 0,
  position('C' in r.flags) > 0,
  position('E' in r.flags) > 0,
  position('D' in r.flags) > 0
from (values
  ('owner', 'VE'), ('manager', ''), ('cashier', ''), ('operator', ''), ('accountant', '')
) as r (role, flags)
on conflict (role, module) do nothing;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Sozlama: "tick" kaliti va sayt manzili
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists private.ai_config (
  id boolean primary key default true check (id),
  -- Bazaning o'zi (pg_cron + pg_net) /api/ai ni shu kalit bilan chaqiradi.
  -- Kalit faqat shu yerda: Vercel'ga qo'yish shart emas — funksiya uni bazaga qaytarib tekshirtiradi.
  tick_secret text not null default (
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
  ),
  site_url text not null default 'https://perol-stationuz.vercel.app'
    check (site_url ~ '^https?://[^/]+$'),
  updated_at timestamptz not null default now()
);
insert into private.ai_config (id) values (true) on conflict (id) do nothing;
revoke all on private.ai_config from public, anon, authenticated;

-- Kalit to'g'rimi yoki tizimga kirgan odamda "ai" bo'limida shu amal bormi
create or replace function private.ai_allowed(p_secret text, p_action text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select
    (
      p_secret is not null
      and char_length(p_secret) between 32 and 200
      and exists (select 1 from private.ai_config c where c.tick_secret = p_secret)
    )
    or coalesce(private.can('ai', p_action), false)
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. AI jadvallari
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.ai_alerts (
  id uuid primary key default gen_random_uuid(),
  -- Bir xil muammo uchun bitta yozuv: masalan "pressure_drop:<kolonka id>"
  key text not null unique check (char_length(key) between 3 and 200),
  kind text not null check (kind in (
    'pump_silent', 'pressure_drop', 'pressure_cold', 'kassa_device_gap', 'terminal_gap',
    'zreport_gap', 'day_loss', 'expense_spike', 'camera_silent', 'weather_cold', 'weather_hot',
    'stock_low'
  )),
  severity text not null check (severity in ('info', 'warn', 'critical')),
  entity_id uuid,
  -- Matn emas, raqamlar: sahifa ularni tanlangan tilda (uz/ru) yozadi
  params jsonb not null default '{}'::jsonb,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  -- null — muammo hali bor
  resolved_at timestamptz,
  acknowledged_by uuid references public.profiles (id) on delete set null,
  acknowledged_at timestamptz,
  -- Claude yozgan tushuntirish: {"uz": "...", "ru": "...", "model": "..."}
  explanation jsonb,
  explained_at timestamptz
);
comment on table public.ai_alerts is 'AI nazorat topgan muammolar (avtomatik tekshiruvlar)';
create index if not exists ai_alerts_active_idx on public.ai_alerts (resolved_at, severity, last_seen_at desc);

create table if not exists public.ai_summaries (
  id uuid primary key default gen_random_uuid(),
  day date not null unique,
  -- {"uz": {"title", "summary", "points": []}, "ru": {...}}
  content jsonb not null,
  model text check (model is null or char_length(model) <= 80),
  -- null — avtomatik (kechqurun)
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table public.ai_summaries is 'Claude yozgan kunlik xulosa';

create table if not exists public.weather_readings (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid references public.branches (id) on delete cascade,
  observed_at timestamptz not null,
  temperature numeric(5, 1) not null check (temperature between -60 and 70),
  humidity numeric(5, 1) check (humidity is null or humidity between 0 and 100),
  wind_speed numeric(6, 1) check (wind_speed is null or wind_speed between 0 and 200),
  source text not null default 'open-meteo' check (char_length(source) <= 40),
  created_at timestamptz not null default now()
);
comment on table public.weather_readings is 'Havo harorati (Open-Meteo, kalitsiz) — bosimni haroratga tuzatish uchun';
create unique index if not exists weather_readings_unique_idx
  on public.weather_readings (coalesce(branch_id, '00000000-0000-0000-0000-000000000000'::uuid), observed_at);
create index if not exists weather_readings_time_idx on public.weather_readings (observed_at desc);

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Kameralar
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.cameras (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 60),
  -- Kamera qaysi kolonkaga qaragan: tashrif paytida shu kolonka bergan yoqilg'i ko'rsatiladi
  pump_id uuid references public.pumps (id) on delete set null,
  place text not null default 'entrance' check (place in ('entrance', 'pumps', 'exit', 'other')),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.cameras is 'Kameralar: har biri o''z kaliti bilan mashina raqamini yuboradi';

create table if not exists private.camera_device_keys (
  camera_id uuid primary key references public.cameras (id) on delete cascade,
  key_hash bytea not null unique,
  key_hint text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);
revoke all on private.camera_device_keys from public, anon, authenticated;

alter table public.camera_events
  add column if not exists camera_id uuid references public.cameras (id) on delete set null,
  add column if not exists device_ref text check (device_ref is null or char_length(device_ref) <= 80),
  add column if not exists vehicle_type text check (
    vehicle_type is null or vehicle_type in ('car', 'truck', 'bus', 'van', 'moto', 'other')
  );

create unique index if not exists camera_events_device_ref_idx
  on public.camera_events (camera_id, device_ref)
  where camera_id is not null and device_ref is not null;
create index if not exists camera_events_plate_idx
  on public.camera_events (coalesce(corrected_plate, detected_plate), occurred_at desc);
create index if not exists camera_events_time_idx on public.camera_events (occurred_at desc);

-- Kamera har mashinada yozadi — jurnal to'lib ketmasin: qurilma yozuvi jurnalga tushmaydi,
-- odam qo'shgani, tuzatgani va o'chirgani esa tushadi
drop trigger if exists camera_events_audit on public.camera_events;
drop trigger if exists camera_events_audit_insert on public.camera_events;
drop trigger if exists camera_events_audit_change on public.camera_events;
create trigger camera_events_audit_insert after insert on public.camera_events
  for each row when (new.source = 'manual') execute function private.write_audit_log();
create trigger camera_events_audit_change after update or delete on public.camera_events
  for each row execute function private.write_audit_log();

drop trigger if exists cameras_set_updated_at on public.cameras;
create trigger cameras_set_updated_at before update on public.cameras
  for each row execute function private.set_updated_at();
drop trigger if exists cameras_set_creator on public.cameras;
create trigger cameras_set_creator before insert or update on public.cameras
  for each row execute function private.set_creator();
drop trigger if exists cameras_audit on public.cameras;
create trigger cameras_audit after insert or update or delete on public.cameras
  for each row execute function private.write_audit_log();

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Terminal: avtomatik kelgan to'lovlar
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.terminal_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 60),
  -- To'lov turini yubormasa shu ishlatiladi
  default_kind text not null default 'uzcard'
    check (default_kind in ('uzcard', 'humo', 'click', 'payme', 'other')),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.terminal_sources is 'Terminal to''lovlarini avtomatik yuboradigan manbalar (bank, Click, Payme, terminal dasturi)';

create table if not exists private.terminal_source_keys (
  source_id uuid primary key references public.terminal_sources (id) on delete cascade,
  key_hash bytea not null unique,
  key_hint text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);
revoke all on private.terminal_source_keys from public, anon, authenticated;

create table if not exists public.terminal_transactions (
  id uuid primary key default gen_random_uuid(),
  origin text not null check (origin in ('device', 'bank_file')),
  source_id uuid references public.terminal_sources (id) on delete set null,
  kind text not null check (kind in ('uzcard', 'humo', 'click', 'payme', 'other')),
  -- in — mijoz to'ladi; out — pul qaytarildi yoki yechildi
  direction text not null check (direction in ('in', 'out')),
  amount numeric(16, 2) not null check (amount > 0),
  occurred_at timestamptz not null,
  reference text check (reference is null or char_length(reference) <= 80),
  card_mask text check (card_mask is null or card_mask ~ '^[0-9*xX ]{4,24}$'),
  description text check (description is null or char_length(description) <= 300),
  -- Takrorlanmasligi uchun: manba bergan raqam yoki (tur, yo'nalish, summa, vaqt) xeshi
  dedup_key text not null unique check (char_length(dedup_key) <= 200),
  import_file text check (import_file is null or char_length(import_file) <= 200),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table public.terminal_transactions is 'Terminal pullari: avtomatik kelgan yoki bank ko''chirmasidan yuklangan kirim va chiqim';
create index if not exists terminal_transactions_time_idx
  on public.terminal_transactions (occurred_at desc, kind);

drop trigger if exists terminal_sources_set_updated_at on public.terminal_sources;
create trigger terminal_sources_set_updated_at before update on public.terminal_sources
  for each row execute function private.set_updated_at();
drop trigger if exists terminal_sources_set_creator on public.terminal_sources;
create trigger terminal_sources_set_creator before insert or update on public.terminal_sources
  for each row execute function private.set_creator();
drop trigger if exists terminal_sources_audit on public.terminal_sources;
create trigger terminal_sources_audit after insert or update or delete on public.terminal_sources
  for each row execute function private.write_audit_log();
-- O'chirish jurnalga tushadi (qo'shish — avtomatik, juda ko'p)
drop trigger if exists terminal_transactions_audit on public.terminal_transactions;
create trigger terminal_transactions_audit after delete on public.terminal_transactions
  for each row execute function private.write_audit_log();

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Qurilma kalitlari (kamera va terminal) — kolonka kaliti bilan bir xil tartib
-- ────────────────────────────────────────────────────────────────────────────

create or replace function private.new_device_key(p_prefix text)
returns text
language sql
volatile
set search_path = ''
as $$
  select p_prefix || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
$$;

create or replace function public.camera_key_issue(p_camera_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_key text;
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.cameras c where c.id = p_camera_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  v_key := private.new_device_key('kz_');
  insert into private.camera_device_keys (camera_id, key_hash, key_hint, created_by, created_at, last_seen_at)
  values (p_camera_id, sha256(convert_to(v_key, 'UTF8')), 'kz_…' || right(v_key, 4), auth.uid(), now(), null)
  on conflict (camera_id) do update
    set key_hash = excluded.key_hash, key_hint = excluded.key_hint, created_by = excluded.created_by,
        created_at = excluded.created_at, last_seen_at = null;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'update', 'camera_device_keys', p_camera_id, null,
    jsonb_build_object('key_hint', 'kz_…' || right(v_key, 4)));
  return v_key;
end;
$$;

create or replace function public.camera_key_revoke(p_camera_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  delete from private.camera_device_keys where camera_id = p_camera_id;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'delete', 'camera_device_keys', p_camera_id, null, null);
end;
$$;

create or replace function public.terminal_key_issue(p_source_id uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_key text;
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.terminal_sources s where s.id = p_source_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  v_key := private.new_device_key('zt_');
  insert into private.terminal_source_keys (source_id, key_hash, key_hint, created_by, created_at, last_seen_at)
  values (p_source_id, sha256(convert_to(v_key, 'UTF8')), 'zt_…' || right(v_key, 4), auth.uid(), now(), null)
  on conflict (source_id) do update
    set key_hash = excluded.key_hash, key_hint = excluded.key_hint, created_by = excluded.created_by,
        created_at = excluded.created_at, last_seen_at = null;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'update', 'terminal_source_keys', p_source_id, null,
    jsonb_build_object('key_hint', 'zt_…' || right(v_key, 4)));
  return v_key;
end;
$$;

create or replace function public.terminal_key_revoke(p_source_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  delete from private.terminal_source_keys where source_id = p_source_id;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'delete', 'terminal_source_keys', p_source_id, null, null);
end;
$$;

-- Admin uchun: qaysi kamera/manbaga kalit berilgan va qachon oxirgi marta ma'lumot kelgan
create or replace function public.device_keys_overview()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not (private.can('cameras', 'view') or private.can('terminal', 'view')) then null else
    jsonb_build_object(
      'cameras', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', c.id,
          'key_hint', case when private.has_role('admin') then k.key_hint end,
          'has_key', k.camera_id is not null,
          'last_seen_at', k.last_seen_at
        ))
        from public.cameras c
        left join private.camera_device_keys k on k.camera_id = c.id
        where private.can('cameras', 'view')
      ), '[]'::jsonb),
      'terminal_sources', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', s.id,
          'key_hint', case when private.has_role('admin') then k.key_hint end,
          'has_key', k.source_id is not null,
          'last_seen_at', k.last_seen_at
        ))
        from public.terminal_sources s
        left join private.terminal_source_keys k on k.source_id = s.id
        where private.can('terminal', 'view')
      ), '[]'::jsonb)
    )
  end
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Kamera ma'lumotini qabul qilish (Vercel /api/kamera chaqiradi)
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.camera_ingest(p_key text, p_events jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_camera_id uuid;
  v_camera_name text;
  v_active boolean;
  v_items jsonb;
  v_item jsonb;
  v_index integer := 0;
  v_saved integer := 0;
  v_rows integer;
  v_at timestamptz;
  v_plate text;
  v_confidence numeric;
  v_type text;
  v_ref text;
  v_meta jsonb;
begin
  if p_key is null or char_length(p_key) not between 20 and 200 then
    raise exception 'CAMERA_KEY_INVALID' using errcode = '28000';
  end if;
  select c.id, c.name, c.is_active into v_camera_id, v_camera_name, v_active
  from private.camera_device_keys k
  join public.cameras c on c.id = k.camera_id
  where k.key_hash = sha256(convert_to(p_key, 'UTF8'));
  if v_camera_id is null then
    raise exception 'CAMERA_KEY_INVALID' using errcode = '28000';
  end if;
  if not v_active then
    raise exception 'CAMERA_INACTIVE' using errcode = '42501';
  end if;

  v_items := case jsonb_typeof(p_events)
    when 'array' then p_events
    when 'object' then jsonb_build_array(p_events)
  end;
  if v_items is null or jsonb_array_length(v_items) = 0 then
    raise exception 'EVENTS_EMPTY' using errcode = '22023';
  end if;
  if jsonb_array_length(v_items) > 50 then
    raise exception 'TOO_MANY_EVENTS' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(v_items) loop
    v_index := v_index + 1;
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'EVENT_INVALID %', v_index using errcode = '22023';
    end if;
    begin
      v_at := coalesce((v_item ->> 'time')::timestamptz, now());
      v_confidence := (v_item ->> 'confidence')::numeric;
    exception when others then
      raise exception 'EVENT_INVALID %', v_index using errcode = '22023';
    end;
    -- Raqam: bo'sh joy va belgilarsiz, katta harflarda (01 A 123 BC → 01A123BC)
    v_plate := upper(regexp_replace(coalesce(v_item ->> 'plate', ''), '[^0-9A-Za-zА-Яа-яЁё]', '', 'g'));
    v_type := nullif(lower(btrim(coalesce(v_item ->> 'vehicle_type', ''))), '');
    v_ref := nullif(btrim(coalesce(v_item ->> 'id', '')), '');
    v_meta := case when jsonb_typeof(v_item -> 'ai') = 'object' then v_item -> 'ai' else '{}'::jsonb end;

    if v_plate !~ '^[0-9A-ZА-ЯЁ]{2,15}$'
      or v_at > now() + interval '10 minutes' or v_at < now() - interval '35 days'
      or (v_confidence is not null and v_confidence not between 0 and 100)
      or (v_type is not null and v_type not in ('car', 'truck', 'bus', 'van', 'moto', 'other'))
      or (v_ref is not null and char_length(v_ref) > 80)
      or char_length(v_meta::text) > 2000
    then
      raise exception 'EVENT_INVALID %', v_index using errcode = '22023';
    end if;

    -- Bir kamera bir mashinani 3 daqiqa ichida qayta ko'rsa — bitta tashrif
    if exists (
      select 1 from public.camera_events e
      where e.camera_id = v_camera_id
        and coalesce(e.corrected_plate, e.detected_plate) = v_plate
        and e.occurred_at between v_at - interval '3 minutes' and v_at + interval '3 minutes'
    ) then
      continue;
    end if;

    insert into public.camera_events (
      camera_name, event_type, source, status, occurred_at, detected_plate, plate_confidence,
      camera_id, device_ref, vehicle_type, metadata
    )
    values (
      v_camera_name, 'vehicle_arrival', 'camera', 'new', v_at, v_plate, v_confidence,
      v_camera_id, v_ref, v_type, v_meta
    )
    on conflict (camera_id, device_ref) where camera_id is not null and device_ref is not null do nothing;
    get diagnostics v_rows = row_count;
    v_saved := v_saved + v_rows;
  end loop;

  update private.camera_device_keys set last_seen_at = now() where camera_id = v_camera_id;

  return jsonb_build_object(
    'ok', true, 'camera', v_camera_name, 'received', v_index,
    'saved', v_saved, 'duplicates', v_index - v_saved
  );
end;
$$;

-- Rasm yuborilganda Claude'ga (pullik) uzatishdan oldin kalitni tekshirish
create or replace function public.camera_key_check(p_key text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_active boolean;
begin
  if p_key is null or char_length(p_key) not between 20 and 200 then
    raise exception 'CAMERA_KEY_INVALID' using errcode = '28000';
  end if;
  select c.name, c.is_active into v_name, v_active
  from private.camera_device_keys k
  join public.cameras c on c.id = k.camera_id
  where k.key_hash = sha256(convert_to(p_key, 'UTF8'));
  if v_name is null then
    raise exception 'CAMERA_KEY_INVALID' using errcode = '28000';
  end if;
  if not v_active then
    raise exception 'CAMERA_INACTIVE' using errcode = '42501';
  end if;
  return jsonb_build_object('ok', true, 'camera', v_name);
end;
$$;

-- Mashina tashriflari: vaqt, raqam, nechanchi marta kelgani, shu paytda kolonka bergan
-- yoqilg'i (kameraga biriktirilgan kolonka, keyingi 20 daqiqa) va kassada shu raqamli sotuv
create or replace function public.camera_visits(
  p_from timestamptz,
  p_to timestamptz,
  p_plate text default null
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with ev as (
    select
      e.id, e.occurred_at, e.camera_id, coalesce(c.name, e.camera_name) as camera_name,
      c.pump_id, coalesce(e.corrected_plate, e.detected_plate) as plate,
      e.plate_confidence, e.vehicle_type, e.status, e.source
    from public.camera_events e
    left join public.cameras c on c.id = e.camera_id
    where private.can('cameras', 'view')
      and e.event_type = 'vehicle_arrival'
      and coalesce(e.corrected_plate, e.detected_plate) is not null
      and e.status <> 'dismissed'
      and e.occurred_at >= p_from and e.occurred_at < p_to
      and (
        p_plate is null
        or coalesce(e.corrected_plate, e.detected_plate)
          = upper(regexp_replace(p_plate, '[^0-9A-Za-zА-Яа-яЁё]', '', 'g'))
      )
    order by e.occurred_at desc
    limit 500
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', ev.id,
    'at', ev.occurred_at,
    'camera_id', ev.camera_id,
    'camera', ev.camera_name,
    'plate', ev.plate,
    'confidence', ev.plate_confidence,
    'vehicle_type', ev.vehicle_type,
    'status', ev.status,
    'source', ev.source,
    -- Shu raqam bilan nechanchi tashrif va jami nechta
    'visit_no', (
      select count(*) from public.camera_events x
      where coalesce(x.corrected_plate, x.detected_plate) = ev.plate
        and x.event_type = 'vehicle_arrival' and x.status <> 'dismissed'
        and x.occurred_at <= ev.occurred_at
    ),
    'visits_total', (
      select count(*) from public.camera_events x
      where coalesce(x.corrected_plate, x.detected_plate) = ev.plate
        and x.event_type = 'vehicle_arrival' and x.status <> 'dismissed'
    ),
    'pump_id', ev.pump_id,
    'device_volume', (
      select sum(r.volume) from public.pump_readings r
      where ev.pump_id is not null and r.pump_id = ev.pump_id and r.source = 'device'
        and r.recorded_at >= ev.occurred_at and r.recorded_at < ev.occurred_at + interval '20 minutes'
    ),
    'device_amount', (
      select sum(r.amount) from public.pump_readings r
      where ev.pump_id is not null and r.pump_id = ev.pump_id and r.source = 'device'
        and r.recorded_at >= ev.occurred_at and r.recorded_at < ev.occurred_at + interval '20 minutes'
    ),
    'sale', (
      select jsonb_build_object(
        'quantity', t.quantity, 'amount', t.amount, 'fuel_category_id', t.fuel_category_id,
        'sold_at', t.sold_at
      )
      from public.fuel_transactions t
      join public.vehicles v on v.id = t.vehicle_id
      where v.plate_number = ev.plate
        and t.sold_at between ev.occurred_at - interval '10 minutes' and ev.occurred_at + interval '40 minutes'
      order by abs(extract(epoch from t.sold_at - ev.occurred_at))
      limit 1
    )
  ) order by ev.occurred_at desc), '[]'::jsonb)
  from ev
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Terminal pulini qabul qilish: /api/terminal (kalit bilan) va bank ko'chirmasi
-- ────────────────────────────────────────────────────────────────────────────

-- Bitta yozuvni tekshirib, jadvalga qo'shadi; true — yangi qo'shildi, false — takror
create or replace function private.terminal_add(
  p_item jsonb,
  p_index integer,
  p_origin text,
  p_source_id uuid,
  p_default_kind text,
  p_file text
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_at timestamptz;
  v_amount numeric;
  v_kind text;
  v_direction text;
  v_ref text;
  v_card text;
  v_desc text;
  v_dedup text;
  v_rows integer;
begin
  if jsonb_typeof(p_item) is distinct from 'object' then
    raise exception 'TRANSACTION_INVALID %', p_index using errcode = '22023';
  end if;
  begin
    v_at := coalesce((p_item ->> 'time')::timestamptz, now());
    v_amount := (p_item ->> 'amount')::numeric;
  exception when others then
    raise exception 'TRANSACTION_INVALID %', p_index using errcode = '22023';
  end;
  v_kind := lower(btrim(coalesce(p_item ->> 'kind', p_default_kind)));
  v_direction := case lower(btrim(coalesce(p_item ->> 'type', p_item ->> 'direction', 'payment')))
    when 'payment' then 'in' when 'in' then 'in' when 'income' then 'in'
    when 'refund' then 'out' when 'out' then 'out' when 'withdrawal' then 'out' when 'expense' then 'out'
  end;
  -- Manfiy summa — chiqim
  if v_amount is not null and v_amount < 0 then
    v_amount := -v_amount;
    v_direction := 'out';
  end if;
  v_ref := nullif(btrim(coalesce(p_item ->> 'id', p_item ->> 'rrn', p_item ->> 'reference', '')), '');
  v_card := nullif(btrim(coalesce(p_item ->> 'card', '')), '');
  v_desc := nullif(btrim(coalesce(p_item ->> 'description', '')), '');

  if v_amount is null or v_amount <= 0 or v_amount > 10000000000
    or v_direction is null
    or v_kind not in ('uzcard', 'humo', 'click', 'payme', 'other')
    or v_at > now() + interval '10 minutes' or v_at < now() - interval '400 days'
    or (v_ref is not null and char_length(v_ref) > 80)
    or (v_card is not null and v_card !~ '^[0-9*xX ]{4,24}$')
    or (v_desc is not null and char_length(v_desc) > 300)
  then
    raise exception 'TRANSACTION_INVALID %', p_index using errcode = '22023';
  end if;

  v_dedup := case
    when v_ref is not null then 'ref:' || v_kind || ':' || v_ref
    else 'h:' || md5(v_kind || '|' || v_direction || '|' || v_amount::text || '|'
      || to_char(v_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS'))
  end;

  insert into public.terminal_transactions (
    origin, source_id, kind, direction, amount, occurred_at, reference, card_mask, description,
    dedup_key, import_file
  )
  values (
    p_origin, p_source_id, v_kind, v_direction, round(v_amount, 2), v_at, v_ref, v_card, v_desc,
    v_dedup, p_file
  )
  on conflict (dedup_key) do nothing;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

create or replace function public.terminal_ingest(p_key text, p_items jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_source_id uuid;
  v_name text;
  v_kind text;
  v_active boolean;
  v_items jsonb;
  v_item jsonb;
  v_index integer := 0;
  v_saved integer := 0;
begin
  if p_key is null or char_length(p_key) not between 20 and 200 then
    raise exception 'TERMINAL_KEY_INVALID' using errcode = '28000';
  end if;
  select s.id, s.name, s.default_kind, s.is_active into v_source_id, v_name, v_kind, v_active
  from private.terminal_source_keys k
  join public.terminal_sources s on s.id = k.source_id
  where k.key_hash = sha256(convert_to(p_key, 'UTF8'));
  if v_source_id is null then
    raise exception 'TERMINAL_KEY_INVALID' using errcode = '28000';
  end if;
  if not v_active then
    raise exception 'TERMINAL_INACTIVE' using errcode = '42501';
  end if;

  v_items := case jsonb_typeof(p_items)
    when 'array' then p_items
    when 'object' then jsonb_build_array(p_items)
  end;
  if v_items is null or jsonb_array_length(v_items) = 0 then
    raise exception 'TRANSACTIONS_EMPTY' using errcode = '22023';
  end if;
  if jsonb_array_length(v_items) > 500 then
    raise exception 'TOO_MANY_TRANSACTIONS' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(v_items) loop
    v_index := v_index + 1;
    if private.terminal_add(v_item, v_index, 'device', v_source_id, v_kind, null) then
      v_saved := v_saved + 1;
    end if;
  end loop;

  update private.terminal_source_keys set last_seen_at = now() where source_id = v_source_id;

  return jsonb_build_object(
    'ok', true, 'source', v_name, 'received', v_index,
    'saved', v_saved, 'duplicates', v_index - v_saved
  );
end;
$$;

-- Bank ko'chirmasi (Excel) — sahifa faylni o'qib, qatorlarni shu yerga yuboradi
create or replace function public.terminal_import(p_rows jsonb, p_file text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_index integer := 0;
  v_saved integer := 0;
begin
  if not private.can('terminal', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then
    raise exception 'TRANSACTIONS_EMPTY' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 5000 then
    raise exception 'TOO_MANY_TRANSACTIONS' using errcode = '22023';
  end if;
  if p_file is not null and char_length(p_file) > 200 then
    raise exception 'TRANSACTION_INVALID 0' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_rows) loop
    v_index := v_index + 1;
    if private.terminal_add(v_item, v_index, 'bank_file', null, 'other', p_file) then
      v_saved := v_saved + 1;
    end if;
  end loop;

  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'insert', 'terminal_transactions', null, null,
    jsonb_build_object('file', p_file, 'received', v_index, 'saved', v_saved));

  return jsonb_build_object('ok', true, 'received', v_index, 'saved', v_saved, 'duplicates', v_index - v_saved);
end;
$$;

-- Kun va to'lov turi bo'yicha: kassir kiritgani, avtomatik kelgani, Z-hisobot, bankdan tushgani
create or replace function public.terminal_reconcile(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with
  span as (
    select least(p_from, p_to) as d_from, greatest(p_from, p_to) as d_to
  ),
  manual as (
    select private.tashkent_date(p.paid_at) as day, p.kind,
      sum(p.amount) filter (where not p.is_refund) as manual_in,
      sum(p.amount) filter (where p.is_refund) as manual_refund,
      count(*) filter (where not p.is_refund) as manual_count
    from public.terminal_payments p, span s
    where p.paid_at >= private.tashkent_day_start(s.d_from)
      and p.paid_at < private.tashkent_day_start(s.d_to + 1)
    group by 1, 2
  ),
  auto as (
    select private.tashkent_date(t.occurred_at) as day, t.kind,
      sum(t.amount) filter (where t.direction = 'in') as auto_in,
      sum(t.amount) filter (where t.direction = 'out') as auto_out,
      count(*) filter (where t.direction = 'in') as auto_count
    from public.terminal_transactions t, span s
    where t.occurred_at >= private.tashkent_day_start(s.d_from)
      and t.occurred_at < private.tashkent_day_start(s.d_to + 1)
    group by 1, 2
  ),
  z as (
    select z.day, z.kind, z.z_total
    from public.terminal_zreports z, span s
    where z.day between s.d_from and s.d_to
  ),
  bank as (
    select b.sales_day as day, b.kind, sum(b.amount) as bank
    from public.terminal_bank_arrivals b, span s
    where b.sales_day between s.d_from and s.d_to
    group by 1, 2
  ),
  keys as (
    select day, kind from manual union select day, kind from auto
    union select day, kind from z union select day, kind from bank
  )
  select case when not private.can('terminal', 'view') then '[]'::jsonb else coalesce(jsonb_agg(
    jsonb_build_object(
      'day', k.day, 'kind', k.kind,
      'manual_in', coalesce(m.manual_in, 0), 'manual_refund', coalesce(m.manual_refund, 0),
      'manual_count', coalesce(m.manual_count, 0),
      'auto_in', coalesce(a.auto_in, 0), 'auto_out', coalesce(a.auto_out, 0),
      'auto_count', coalesce(a.auto_count, 0),
      'z_total', z.z_total, 'bank', b.bank
    ) order by k.day desc, k.kind
  ), '[]'::jsonb) end
  from keys k
  left join manual m on m.day = k.day and m.kind = k.kind
  left join auto a on a.day = k.day and a.kind = k.kind
  left join z on z.day = k.day and z.kind = k.kind
  left join bank b on b.day = k.day and b.kind = k.kind
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 9. AI tekshiruvlari
-- ────────────────────────────────────────────────────────────────────────────

-- Gaz bosimini 15 °C ga keltiradi (bosim haroratga bog'liq: sovuqda tushadi, issiqda oshadi).
-- Manometr ortiqcha bosimni ko'rsatadi, hisob mutlaq bosimda: +1.013 bar.
create or replace function private.pressure_at_15c(p_pressure numeric, p_temperature numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_pressure is null then null
    when p_temperature is null then p_pressure
    else round((p_pressure + 1.013) * 288.15 / (p_temperature + 273.15) - 1.013, 1)
  end
$$;

-- Berilgan paytdagi havo harorati (eng yaqin o'lchov, 90 daqiqa ichida)
create or replace function private.air_temperature_at(p_at timestamptz)
returns numeric
language sql
stable
set search_path = ''
as $$
  select w.temperature
  from public.weather_readings w
  where w.observed_at between p_at - interval '90 minutes' and p_at + interval '90 minutes'
  order by abs(extract(epoch from w.observed_at - p_at))
  limit 1
$$;

-- Bitta topilmani saqlaydi (yangi bo'lsa true)
create or replace function private.ai_upsert(
  p_key text,
  p_kind text,
  p_severity text,
  p_entity uuid,
  p_params jsonb
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_inserted boolean;
begin
  insert into public.ai_alerts as a (key, kind, severity, entity_id, params, first_seen_at, last_seen_at)
  values (p_key, p_kind, p_severity, p_entity, coalesce(p_params, '{}'::jsonb), now(), now())
  on conflict (key) do update set
    kind = excluded.kind,
    params = excluded.params,
    last_seen_at = now(),
    -- Muammo qaytib kelsa yoki og'irlashsa — yangidek: tushuntirish va "ko'rdim" qayta
    explanation = case
      when a.resolved_at is not null or a.severity <> excluded.severity then null else a.explanation end,
    explained_at = case
      when a.resolved_at is not null or a.severity <> excluded.severity then null else a.explained_at end,
    acknowledged_at = case
      when a.resolved_at is not null or a.severity <> excluded.severity then null else a.acknowledged_at end,
    acknowledged_by = case
      when a.resolved_at is not null or a.severity <> excluded.severity then null else a.acknowledged_by end,
    first_seen_at = case when a.resolved_at is not null then now() else a.first_seen_at end,
    severity = excluded.severity,
    resolved_at = null
  returning (xmax = 0) into v_inserted;
  return coalesce(v_inserted, false);
end;
$$;

-- Kunning taxminiy foydasi: yoqilg'i tushumi − tannarx (yetkazib berishlarning o'rtacha narxi)
-- + boshqa kirim − xarajat. Tannarxi noma'lum yoqilg'i bo'lsa — null (hisoblab bo'lmaydi).
create or replace function private.day_profit(p_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day jsonb := private.finance_days(p_day, p_day) -> 0;
  v_fuel jsonb;
  v_cost numeric := 0;
  v_unit numeric;
  v_known boolean := true;
  v_revenue numeric;
  v_income numeric;
  v_expense numeric;
begin
  if v_day is null then
    return null;
  end if;
  v_revenue := coalesce((v_day ->> 'fuel_total')::numeric, 0);
  v_income := coalesce((v_day ->> 'income_total')::numeric, 0);
  v_expense := coalesce((v_day ->> 'expense_total')::numeric, 0);

  for v_fuel in select value from jsonb_array_elements(coalesce(v_day -> 'fuels', '[]'::jsonb)) loop
    select sum(coalesce(d.total_cost, d.unit_cost * d.quantity)) / nullif(sum(d.quantity), 0)
      into v_unit
    from public.fuel_deliveries d
    where d.fuel_category_id = (v_fuel ->> 'fuel_category_id')::uuid
      and (d.total_cost is not null or d.unit_cost is not null)
      and d.delivered_at < private.tashkent_day_start(p_day + 1);
    if v_unit is null then
      v_known := false;
    else
      v_cost := v_cost + coalesce((v_fuel ->> 'quantity')::numeric, 0) * v_unit;
    end if;
  end loop;

  return jsonb_build_object(
    'day', p_day,
    'revenue', v_revenue,
    'cost', case when v_known then round(v_cost, 0) end,
    'income', v_income,
    'expense', v_expense,
    'profit', case when v_known then round(v_revenue - v_cost + v_income - v_expense, 0) end
  );
end;
$$;

create or replace function private.ai_run_checks()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_keys text[] := '{}';
  v_new integer := 0;
  v_key text;
  r record;
  v_today date := private.tashkent_date(now());
  v_yesterday date := private.tashkent_date(now()) - 1;
  v_profit jsonb;
  v_avg numeric;
  v_today_exp numeric;
  v_temp numeric;
  v_resolved integer;
begin
  -- 1) Kolonka qurilmasi 30 daqiqadan beri jim
  for r in
    select p.id, p.name, k.last_seen_at
    from private.pump_device_keys k
    join public.pumps p on p.id = k.pump_id and p.is_active
    where k.last_seen_at is not null and k.last_seen_at < now() - interval '30 minutes'
  loop
    v_key := 'pump_silent:' || r.id;
    v_keys := v_keys || v_key;
    if private.ai_upsert(v_key, 'pump_silent',
      case when r.last_seen_at < now() - interval '3 hours' then 'critical' else 'warn' end,
      r.id, jsonb_build_object('pump', r.name, 'since', r.last_seen_at,
        'minutes', floor(extract(epoch from now() - r.last_seen_at) / 60)))
    then v_new := v_new + 1; end if;
  end loop;

  -- 2) Bosim: oxirgi qiymat so'nggi 24 soatdagi odatiy (mediana) qiymatdan qancha past.
  --    Ikkalasi ham 15 °C ga keltiriladi: faqat sovuq sababli tushgan bo'lsa — "pressure_cold" (ma'lumot),
  --    haroratni hisobga olganda ham tushgan bo'lsa — "pressure_drop" (sizib chiqish, kompressor...).
  for r in
    with recent as (
      select rd.pump_id, rd.recorded_at, rd.pressure,
        coalesce(private.air_temperature_at(rd.recorded_at), rd.temperature) as temp
      from public.pump_readings rd
      join public.pumps p on p.id = rd.pump_id and p.is_active
      where rd.pressure is not null and rd.recorded_at > now() - interval '24 hours'
    ),
    comp as (
      select recent.*, private.pressure_at_15c(pressure, temp) as p15 from recent
    ),
    latest as (
      select distinct on (pump_id) pump_id, recorded_at, pressure, temp, p15
      from comp order by pump_id, recorded_at desc
    ),
    base as (
      select c.pump_id,
        percentile_cont(0.5) within group (order by c.pressure) as base_raw,
        percentile_cont(0.5) within group (order by c.p15) as base_p15,
        percentile_cont(0.5) within group (order by c.temp) as base_temp,
        count(*) as n
      from comp c
      join latest l on l.pump_id = c.pump_id
      where c.recorded_at < l.recorded_at - interval '30 minutes'
      group by c.pump_id
    )
    select l.pump_id, p.name, l.pressure, l.temp, l.p15, l.recorded_at,
      b.base_raw, b.base_p15, b.base_temp,
      round(((b.base_raw - l.pressure) / nullif(b.base_raw, 0) * 100)::numeric, 1) as raw_drop,
      round(((b.base_p15 - l.p15) / nullif(b.base_p15, 0) * 100)::numeric, 1) as comp_drop
    from latest l
    join base b on b.pump_id = l.pump_id and b.n >= 3
    join public.pumps p on p.id = l.pump_id
  loop
    if r.comp_drop >= 10 then
      v_key := 'pressure_drop:' || r.pump_id;
      v_keys := v_keys || v_key;
      if private.ai_upsert(v_key, 'pressure_drop',
        case when r.comp_drop >= 20 then 'critical' else 'warn' end, r.pump_id,
        jsonb_build_object('pump', r.name, 'pressure', r.pressure, 'baseline', round(r.base_raw::numeric, 1),
          'drop_pct', r.comp_drop, 'raw_drop_pct', r.raw_drop, 'temperature', r.temp,
          'baseline_temperature', round(r.base_temp::numeric, 1), 'at', r.recorded_at))
      then v_new := v_new + 1; end if;
    elsif r.raw_drop >= 10 and r.temp is not null then
      v_key := 'pressure_cold:' || r.pump_id;
      v_keys := v_keys || v_key;
      if private.ai_upsert(v_key, 'pressure_cold', 'info', r.pump_id,
        jsonb_build_object('pump', r.name, 'pressure', r.pressure, 'baseline', round(r.base_raw::numeric, 1),
          'raw_drop_pct', r.raw_drop, 'drop_pct', r.comp_drop, 'temperature', r.temp,
          'baseline_temperature', round(r.base_temp::numeric, 1), 'at', r.recorded_at))
      then v_new := v_new + 1; end if;
    end if;
  end loop;

  -- 3) Kecha: qurilma bergan hajm va kassir kiritgan miqdor farqi (5% dan va 5 birlikdan ko'p)
  for r in
    with dev as (
      select rd.pump_id, sum(rd.volume) as device, count(*) as n
      from public.pump_readings rd
      where rd.source = 'device' and rd.volume is not null
        and rd.recorded_at >= private.tashkent_day_start(v_yesterday)
        and rd.recorded_at < private.tashkent_day_start(v_today)
      group by 1
    ),
    kas as (
      select t.pump_id, sum(t.quantity) as kassa
      from public.fuel_transactions t
      where t.pump_id is not null
        and t.sold_at >= private.tashkent_day_start(v_yesterday)
        and t.sold_at < private.tashkent_day_start(v_today)
      group by 1
    )
    select p.id, p.name, d.device, k.kassa, d.device - k.kassa as diff
    from dev d
    join kas k on k.pump_id = d.pump_id
    join public.pumps p on p.id = d.pump_id
    where d.n >= 3
      and abs(d.device - k.kassa) > greatest(5, 0.05 * greatest(d.device, k.kassa))
  loop
    v_key := 'kassa_device_gap:' || r.id || ':' || v_yesterday;
    v_keys := v_keys || v_key;
    if private.ai_upsert(v_key, 'kassa_device_gap',
      case when abs(r.diff) > 0.15 * greatest(r.device, r.kassa) then 'critical' else 'warn' end, r.id,
      jsonb_build_object('pump', r.name, 'day', v_yesterday, 'device', round(r.device, 2),
        'kassa', round(r.kassa, 2), 'diff', round(r.diff, 2)))
    then v_new := v_new + 1; end if;
  end loop;

  -- 4) Kecha va bugun: terminal — kassir kiritgani va avtomatik kelgani, kecha uchun Z-hisobot
  for r in
    select (x ->> 'day')::date as day, x ->> 'kind' as kind,
      (x ->> 'manual_in')::numeric as manual_in, (x ->> 'auto_in')::numeric as auto_in,
      (x ->> 'auto_count')::integer as auto_count, (x ->> 'z_total')::numeric as z_total
    from jsonb_array_elements(private.terminal_reconcile_all(v_yesterday, v_today)) as x
  loop
    if r.auto_count > 0 and r.manual_in > 0 and abs(r.auto_in - r.manual_in) > 1000
      and (r.day < v_today or now() - private.tashkent_day_start(v_today) > interval '20 hours')
    then
      v_key := 'terminal_gap:' || r.kind || ':' || r.day;
      v_keys := v_keys || v_key;
      if private.ai_upsert(v_key, 'terminal_gap', 'warn', null,
        jsonb_build_object('kind', r.kind, 'day', r.day, 'manual', r.manual_in, 'auto', r.auto_in,
          'diff', r.auto_in - r.manual_in))
      then v_new := v_new + 1; end if;
    end if;
    if r.day = v_yesterday and r.z_total is not null and abs(r.z_total - r.manual_in) > 1000 then
      v_key := 'zreport_gap:' || r.kind || ':' || r.day;
      v_keys := v_keys || v_key;
      if private.ai_upsert(v_key, 'zreport_gap', 'warn', null,
        jsonb_build_object('kind', r.kind, 'day', r.day, 'manual', r.manual_in, 'z', r.z_total,
          'diff', r.z_total - r.manual_in))
      then v_new := v_new + 1; end if;
    end if;
  end loop;

  -- 5) Kecha zarar bilan yopildi
  v_profit := private.day_profit(v_yesterday);
  if v_profit is not null and (v_profit ->> 'profit') is not null
    and ((v_profit ->> 'revenue')::numeric > 0 or (v_profit ->> 'expense')::numeric > 0)
    and (v_profit ->> 'profit')::numeric < 0
  then
    v_key := 'day_loss:' || v_yesterday;
    v_keys := v_keys || v_key;
    if private.ai_upsert(v_key, 'day_loss', 'warn', null, v_profit) then v_new := v_new + 1; end if;
  end if;

  -- 6) Bugungi xarajat oxirgi 14 kun o'rtachasidan 2 baravar ko'p (va 200 ming so'mdan oshiq)
  select avg((d ->> 'expense_total')::numeric) into v_avg
  from jsonb_array_elements(private.finance_days(v_today - 14, v_yesterday)) as d;
  select (private.finance_days(v_today, v_today) -> 0 ->> 'expense_total')::numeric into v_today_exp;
  if coalesce(v_today_exp, 0) > 200000 and v_today_exp > 2 * coalesce(v_avg, 0) then
    v_key := 'expense_spike:' || v_today;
    v_keys := v_keys || v_key;
    if private.ai_upsert(v_key, 'expense_spike', 'info', null,
      jsonb_build_object('day', v_today, 'expense', v_today_exp, 'average', round(coalesce(v_avg, 0), 0)))
    then v_new := v_new + 1; end if;
  end if;

  -- 7) Kamera 3 soatdan beri jim
  for r in
    select c.id, c.name, k.last_seen_at
    from private.camera_device_keys k
    join public.cameras c on c.id = k.camera_id and c.is_active
    where k.last_seen_at is not null and k.last_seen_at < now() - interval '3 hours'
  loop
    v_key := 'camera_silent:' || r.id;
    v_keys := v_keys || v_key;
    if private.ai_upsert(v_key, 'camera_silent', 'warn', r.id,
      jsonb_build_object('camera', r.name, 'since', r.last_seen_at,
        'minutes', floor(extract(epoch from now() - r.last_seen_at) / 60)))
    then v_new := v_new + 1; end if;
  end loop;

  -- 8) Havo juda sovuq yoki issiq (oxirgi 3 soatdagi o'lchov)
  select w.temperature into v_temp
  from public.weather_readings w
  where w.observed_at > now() - interval '3 hours'
  order by w.observed_at desc
  limit 1;
  if v_temp is not null and v_temp <= -5 then
    v_keys := v_keys || 'weather_cold'::text;
    if private.ai_upsert('weather_cold', 'weather_cold', 'info', null,
      jsonb_build_object('temperature', v_temp)) then v_new := v_new + 1; end if;
  elsif v_temp is not null and v_temp >= 38 then
    v_keys := v_keys || 'weather_hot'::text;
    if private.ai_upsert('weather_hot', 'weather_hot', 'info', null,
      jsonb_build_object('temperature', v_temp)) then v_new := v_new + 1; end if;
  end if;

  -- Yoqilg'i qoldig'i: oxirgi 7 kunlik o'rtacha sotuv bilan necha kunga yetadi.
  -- Faqat qabul yoki o'lchov kiritilgan yoqilg'ilar (aks holda qoldiq noma'lum)
  for r in
    select fc.id, fc.name_uz, fc.name_ru, fc.unit,
      private.fuel_book_stock(fc.id, now()) as stock,
      (
        select coalesce(sum(ft.quantity), 0) / 7.0
        from public.fuel_transactions ft
        where ft.fuel_category_id = fc.id and ft.sold_at >= now() - interval '7 days'
      ) as per_day
    from public.fuel_categories fc
    where fc.is_active
      and (
        exists (select 1 from public.fuel_deliveries d where d.fuel_category_id = fc.id)
        or exists (select 1 from public.fuel_stock_counts c where c.fuel_category_id = fc.id)
      )
  loop
    if r.per_day > 0 and greatest(r.stock, 0) / r.per_day < 2 then
      v_key := 'stock_low:' || r.id;
      v_keys := v_keys || v_key;
      if private.ai_upsert(v_key, 'stock_low',
        case when greatest(r.stock, 0) / r.per_day < 1 then 'critical' else 'warn' end, r.id,
        jsonb_build_object('fuel', r.name_uz, 'fuel_ru', r.name_ru, 'unit', r.unit,
          'stock', round(greatest(r.stock, 0), 1), 'per_day', round(r.per_day, 1),
          'days', round(greatest(r.stock, 0) / r.per_day, 1)))
      then v_new := v_new + 1; end if;
    end if;
  end loop;

  -- Endi topilmagan muammolar hal bo'lgan
  update public.ai_alerts
  set resolved_at = now()
  where resolved_at is null and not (key = any (v_keys));
  get diagnostics v_resolved = row_count;

  return jsonb_build_object(
    'active', cardinality(v_keys), 'new', v_new, 'resolved', v_resolved, 'checked_at', now()
  );
end;
$$;

-- Tekshiruv ichida ruxsatsiz (to'liq) solishtirish — terminal_reconcile bilan bir xil, lekin RLS'siz
create or replace function private.terminal_reconcile_all(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with
  manual as (
    select private.tashkent_date(p.paid_at) as day, p.kind,
      sum(p.amount) filter (where not p.is_refund) as manual_in
    from public.terminal_payments p
    where p.paid_at >= private.tashkent_day_start(p_from)
      and p.paid_at < private.tashkent_day_start(p_to + 1)
    group by 1, 2
  ),
  auto as (
    select private.tashkent_date(t.occurred_at) as day, t.kind,
      sum(t.amount) filter (where t.direction = 'in') as auto_in,
      count(*) filter (where t.direction = 'in') as auto_count
    from public.terminal_transactions t
    where t.occurred_at >= private.tashkent_day_start(p_from)
      and t.occurred_at < private.tashkent_day_start(p_to + 1)
    group by 1, 2
  ),
  keys as (select day, kind from manual union select day, kind from auto)
  select coalesce(jsonb_agg(jsonb_build_object(
    'day', k.day, 'kind', k.kind,
    'manual_in', coalesce(m.manual_in, 0), 'auto_in', coalesce(a.auto_in, 0),
    'auto_count', coalesce(a.auto_count, 0),
    'z_total', (select z.z_total from public.terminal_zreports z where z.day = k.day and z.kind = k.kind)
  )), '[]'::jsonb)
  from keys k
  left join manual m on m.day = k.day and m.kind = k.kind
  left join auto a on a.day = k.day and a.kind = k.kind
$$;

-- Sahifadagi "Hozir tekshirish" tugmasi
create or replace function public.ai_run_now()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.can('ai', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return private.ai_run_checks();
end;
$$;

-- "Ko'rdim" belgisi
create or replace function public.ai_alert_ack(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.can('ai', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.ai_alerts set acknowledged_at = now(), acknowledged_by = auth.uid()
  where id = p_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 10. /api/ai uchun: ob-havo joyi, ob-havoni saqlash, Claude uchun ma'lumot, natijani saqlash.
--     Har biri "tick" kaliti bilan (bazaning o'zi chaqirganda) yoki ruxsati bor odam bilan.
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.ai_targets(p_secret text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  -- Ob-havo — koordinatasi bor faol filiallar uchun, asosiysi birinchi
  return coalesce((
    select jsonb_agg(jsonb_build_object('branch_id', b.id, 'latitude', b.latitude, 'longitude', b.longitude)
      order by b.is_main desc, b.sort_order)
    from public.branches b
    where b.latitude is not null and b.longitude is not null and b.is_active
  ), '[]'::jsonb);
end;
$$;

create or replace function public.ai_weather_save(p_secret text, p_items jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_saved integer := 0;
  v_rows integer;
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 50 then
    raise exception 'WEATHER_INVALID' using errcode = '22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    begin
      insert into public.weather_readings (branch_id, observed_at, temperature, humidity, wind_speed)
      values (
        nullif(v_item ->> 'branch_id', '')::uuid,
        (v_item ->> 'time')::timestamptz,
        (v_item ->> 'temperature')::numeric,
        (v_item ->> 'humidity')::numeric,
        (v_item ->> 'wind_speed')::numeric
      )
      on conflict do nothing;
      get diagnostics v_rows = row_count;
      v_saved := v_saved + v_rows;
    exception when others then
      raise exception 'WEATHER_INVALID' using errcode = '22023';
    end;
  end loop;
  -- Yangi harorat bilan tekshiruvlar qayta
  return jsonb_build_object('saved', v_saved, 'checks', private.ai_run_checks());
end;
$$;

-- Claude uchun kunning qisqa manzarasi (shaxsiy ma'lumotsiz: raqamlar, ism va mashina raqamlarisiz)
create or replace function public.ai_snapshot(p_secret text, p_day date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_day date := coalesce(p_day, private.tashkent_date(now()));
  v_start timestamptz;
  v_end timestamptz;
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  v_start := private.tashkent_day_start(v_day);
  v_end := private.tashkent_day_start(v_day + 1);

  return jsonb_build_object(
    'day', v_day,
    'generated_at', now(),
    'finance', private.finance_days(v_day, v_day) -> 0,
    'finance_last_7_days', private.finance_days(v_day - 7, v_day - 1),
    'profit', private.day_profit(v_day),
    'profit_previous_day', private.day_profit(v_day - 1),
    'fuels', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name_uz, 'kind', f.kind, 'unit', f.unit,
        'price', f.price_per_unit))
      from public.fuel_categories f
    ), '[]'::jsonb),
    'pumps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', p.name,
        'fuel_category_id', p.fuel_category_id,
        'active', p.is_active,
        'device_connected', k.pump_id is not null,
        'device_last_seen_at', k.last_seen_at,
        'device_volume', (select sum(r.volume) from public.pump_readings r
          where r.pump_id = p.id and r.source = 'device' and r.recorded_at >= v_start and r.recorded_at < v_end),
        'kassa_quantity', (select sum(t.quantity) from public.fuel_transactions t
          where t.pump_id = p.id and t.sold_at >= v_start and t.sold_at < v_end),
        'pressure', (
          select jsonb_build_object(
            'first', (array_agg(r.pressure order by r.recorded_at))[1],
            'last', (array_agg(r.pressure order by r.recorded_at desc))[1],
            'min', min(r.pressure), 'max', max(r.pressure), 'count', count(*),
            'first_at_15c', (array_agg(private.pressure_at_15c(r.pressure,
              coalesce(private.air_temperature_at(r.recorded_at), r.temperature)) order by r.recorded_at))[1],
            'last_at_15c', (array_agg(private.pressure_at_15c(r.pressure,
              coalesce(private.air_temperature_at(r.recorded_at), r.temperature)) order by r.recorded_at desc))[1]
          )
          from public.pump_readings r
          where r.pump_id = p.id and r.pressure is not null and r.recorded_at >= v_start and r.recorded_at < v_end
        )
      ) order by p.sort_order, p.name)
      from public.pumps p
      left join private.pump_device_keys k on k.pump_id = p.id
    ), '[]'::jsonb),
    'weather', (
      select jsonb_build_object('min', min(w.temperature), 'max', max(w.temperature),
        'last', (array_agg(w.temperature order by w.observed_at desc))[1], 'count', count(*))
      from public.weather_readings w
      where w.observed_at >= v_start and w.observed_at < v_end
    ),
    'terminal', private.terminal_reconcile_all(v_day, v_day),
    'cameras', jsonb_build_object(
      'cars_seen', (select count(*) from public.camera_events e
        where e.event_type = 'vehicle_arrival' and e.status <> 'dismissed'
          and e.occurred_at >= v_start and e.occurred_at < v_end),
      'unique_plates', (select count(distinct coalesce(e.corrected_plate, e.detected_plate))
        from public.camera_events e
        where e.event_type = 'vehicle_arrival' and e.status <> 'dismissed'
          and e.occurred_at >= v_start and e.occurred_at < v_end),
      'returning_plates', (select count(*) from (
        select coalesce(e.corrected_plate, e.detected_plate) as plate
        from public.camera_events e
        where e.event_type = 'vehicle_arrival' and e.status <> 'dismissed'
          and e.occurred_at >= v_start and e.occurred_at < v_end
        group by 1
        having exists (
          select 1 from public.camera_events x
          where coalesce(x.corrected_plate, x.detected_plate) = coalesce(e.corrected_plate, e.detected_plate)
            and x.occurred_at < v_start
        )
      ) q)
    ),
    'alerts', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'severity', a.severity,
        'params', a.params, 'since', a.first_seen_at) order by a.severity desc, a.last_seen_at desc)
      from public.ai_alerts a
      where a.resolved_at is null
    ), '[]'::jsonb)
  );
end;
$$;

-- Hali tushuntirilmagan faol muammolar (bir martada 10 tagacha)
create or replace function public.ai_pending(p_secret text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'severity', a.severity,
      'params', a.params, 'since', a.first_seen_at))
    from (
      select * from public.ai_alerts a
      where a.resolved_at is null and a.explanation is null
      order by case a.severity when 'critical' then 0 when 'warn' then 1 else 2 end, a.first_seen_at
      limit 10
    ) a
  ), '[]'::jsonb);
end;
$$;

create or replace function public.ai_explain_save(p_secret text, p_items jsonb, p_model text default null)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_saved integer := 0;
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 20 then
    raise exception 'AI_RESULT_INVALID' using errcode = '22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    if char_length(coalesce(v_item ->> 'uz', '')) not between 1 and 2000
      or char_length(coalesce(v_item ->> 'ru', '')) not between 1 and 2000
    then
      raise exception 'AI_RESULT_INVALID' using errcode = '22023';
    end if;
    update public.ai_alerts
    set explanation = jsonb_build_object('uz', v_item ->> 'uz', 'ru', v_item ->> 'ru', 'model', p_model),
        explained_at = now()
    where id = (v_item ->> 'id')::uuid and resolved_at is null;
    if found then v_saved := v_saved + 1; end if;
  end loop;
  return v_saved;
end;
$$;

create or replace function public.ai_summary_save(p_secret text, p_day date, p_content jsonb, p_model text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_content) is distinct from 'object' or char_length(p_content::text) > 20000
    or jsonb_typeof(p_content -> 'uz') is distinct from 'object'
    or jsonb_typeof(p_content -> 'ru') is distinct from 'object'
    or p_day is null or p_day > private.tashkent_date(now())
  then
    raise exception 'AI_RESULT_INVALID' using errcode = '22023';
  end if;
  insert into public.ai_summaries (day, content, model, created_by, created_at)
  values (p_day, p_content, p_model, auth.uid(), now())
  on conflict (day) do update
    set content = excluded.content, model = excluded.model, created_by = excluded.created_by,
        created_at = excluded.created_at;
end;
$$;

-- Xulosa yozish vaqti keldimi: avtomatik — kechqurun, kuniga bir marta;
-- qo'lda (p_force) — oxirgi xulosadan 10 daqiqa o'tgan bo'lsa (Claude pullik, tugma qayta-qayta bosilmasin)
create or replace function public.ai_summary_due(p_secret text default null, p_force boolean default false)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_force then
    return not exists (select 1 from public.ai_summaries s where s.created_at > now() - interval '10 minutes');
  end if;
  -- Toshkent vaqti bilan 21:00 dan keyin va bugun hali yozilmagan bo'lsa
  return now() >= private.tashkent_day_start(private.tashkent_date(now())) + interval '21 hours'
    and not exists (
      select 1 from public.ai_summaries s where s.day = private.tashkent_date(now())
    );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 11. Ruxsatlar (RLS)
-- ────────────────────────────────────────────────────────────────────────────

alter table public.ai_alerts enable row level security;
alter table public.ai_summaries enable row level security;
alter table public.weather_readings enable row level security;
alter table public.cameras enable row level security;
alter table public.terminal_sources enable row level security;
alter table public.terminal_transactions enable row level security;

drop policy if exists "ai_alerts_select" on public.ai_alerts;
create policy "ai_alerts_select" on public.ai_alerts for select to authenticated
  using (private.can('ai', 'view'));

drop policy if exists "ai_summaries_select" on public.ai_summaries;
create policy "ai_summaries_select" on public.ai_summaries for select to authenticated
  using (private.can('ai', 'view'));

drop policy if exists "weather_readings_select" on public.weather_readings;
create policy "weather_readings_select" on public.weather_readings for select to authenticated
  using (private.can('ai', 'view') or private.can('kolonka', 'view'));

drop policy if exists "cameras_select" on public.cameras;
create policy "cameras_select" on public.cameras for select to authenticated
  using (private.can('cameras', 'view'));
drop policy if exists "cameras_insert" on public.cameras;
create policy "cameras_insert" on public.cameras for insert to authenticated
  with check (private.can('cameras', 'create'));
drop policy if exists "cameras_update" on public.cameras;
create policy "cameras_update" on public.cameras for update to authenticated
  using (private.can('cameras', 'edit')) with check (private.can('cameras', 'edit'));
drop policy if exists "cameras_delete" on public.cameras;
create policy "cameras_delete" on public.cameras for delete to authenticated
  using (private.can('cameras', 'delete'));

drop policy if exists "terminal_sources_select" on public.terminal_sources;
create policy "terminal_sources_select" on public.terminal_sources for select to authenticated
  using (private.can('terminal', 'view'));
drop policy if exists "terminal_sources_insert" on public.terminal_sources;
create policy "terminal_sources_insert" on public.terminal_sources for insert to authenticated
  with check (private.has_role('admin'));
drop policy if exists "terminal_sources_update" on public.terminal_sources;
create policy "terminal_sources_update" on public.terminal_sources for update to authenticated
  using (private.has_role('admin')) with check (private.has_role('admin'));
drop policy if exists "terminal_sources_delete" on public.terminal_sources;
create policy "terminal_sources_delete" on public.terminal_sources for delete to authenticated
  using (private.has_role('admin'));

drop policy if exists "terminal_transactions_select" on public.terminal_transactions;
create policy "terminal_transactions_select" on public.terminal_transactions for select to authenticated
  using (private.can('terminal', 'view'));
drop policy if exists "terminal_transactions_delete" on public.terminal_transactions;
create policy "terminal_transactions_delete" on public.terminal_transactions for delete to authenticated
  using (private.can('terminal', 'delete'));

-- ────────────────────────────────────────────────────────────────────────────
-- 12. Avtomatik ishga tushirish: pg_cron (tekshiruvlar) va pg_net (/api/ai — ob-havo va Claude)
-- ────────────────────────────────────────────────────────────────────────────

-- Bazaning o'zi saytdagi /api/ai ni chaqiradi (pg_net bo'lsa). Kalit sarlavhada.
create or replace function private.ai_call_site()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_cfg record;
begin
  select site_url, tick_secret into v_cfg from private.ai_config where id;
  perform net.http_post(
    url := v_cfg.site_url || '/api/ai?task=tick',
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-AI-Secret', v_cfg.tick_secret),
    timeout_milliseconds := 60000
  );
end;
$$;

do $cron$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron yoʻq: AI tekshiruvlari faqat sahifadagi "Hozir tekshirish" tugmasi bilan ishlaydi';
    return;
  end if;
  begin
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('zapravka-ai-checks', '*/10 * * * *', 'select private.ai_run_checks()');
  exception when others then
    raise notice 'AI tekshiruv vazifasini qoʻshib boʻlmadi (%)', sqlerrm;
  end;

  if not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_net yoʻq: ob-havo va Claude xulosasi faqat sahifadagi tugma bilan';
    return;
  end if;
  begin
    create extension if not exists pg_net with schema extensions;
    perform cron.schedule('zapravka-ai-site', '*/15 * * * *', 'select private.ai_call_site()');
  exception when others then
    raise notice 'pg_net vazifasini qoʻshib boʻlmadi (%). Database → Extensions dan pg_net ni yoqing', sqlerrm;
  end;
end;
$cron$;

-- ────────────────────────────────────────────────────────────────────────────
-- 13. Huquqlar (grant) — jonli bazada avtomatik berilmaydi
-- ────────────────────────────────────────────────────────────────────────────

-- Avval hammasini olib tashlaymiz (standart huquqlar TRUNCATE ham berishi mumkin), keyin keragini beramiz
revoke all on public.ai_alerts, public.ai_summaries, public.weather_readings,
  public.cameras, public.terminal_sources, public.terminal_transactions from public, anon, authenticated;
grant select on public.ai_alerts, public.ai_summaries, public.weather_readings to authenticated;
grant select, insert, update, delete on public.cameras to authenticated;
grant select, insert, update, delete on public.terminal_sources to authenticated;
grant select, delete on public.terminal_transactions to authenticated;
grant all on public.ai_alerts, public.ai_summaries, public.weather_readings,
  public.cameras, public.terminal_sources, public.terminal_transactions to service_role;

revoke all on function private.ai_allowed(text, text) from public, anon;
revoke all on function private.new_device_key(text) from public, anon, authenticated;
revoke all on function private.terminal_add(jsonb, integer, text, uuid, text, text) from public, anon, authenticated;
revoke all on function private.pressure_at_15c(numeric, numeric) from public, anon;
revoke all on function private.air_temperature_at(timestamptz) from public, anon;
revoke all on function private.ai_upsert(text, text, text, uuid, jsonb) from public, anon, authenticated;
revoke all on function private.day_profit(date) from public, anon, authenticated;
revoke all on function private.ai_run_checks() from public, anon, authenticated;
revoke all on function private.terminal_reconcile_all(date, date) from public, anon, authenticated;
revoke all on function private.ai_call_site() from public, anon, authenticated;
grant execute on function private.ai_allowed(text, text) to authenticated, service_role;
grant execute on function private.pressure_at_15c(numeric, numeric) to authenticated, service_role;
grant execute on function private.air_temperature_at(timestamptz) to authenticated, service_role;

revoke all on function public.camera_key_issue(uuid) from public, anon;
revoke all on function public.camera_key_revoke(uuid) from public, anon;
revoke all on function public.terminal_key_issue(uuid) from public, anon;
revoke all on function public.terminal_key_revoke(uuid) from public, anon;
revoke all on function public.device_keys_overview() from public, anon;
revoke all on function public.camera_visits(timestamptz, timestamptz, text) from public, anon;
revoke all on function public.terminal_import(jsonb, text) from public, anon;
revoke all on function public.terminal_reconcile(date, date) from public, anon;
revoke all on function public.ai_run_now() from public, anon;
revoke all on function public.ai_alert_ack(uuid) from public, anon;
grant execute on function public.camera_key_issue(uuid) to authenticated, service_role;
grant execute on function public.camera_key_revoke(uuid) to authenticated, service_role;
grant execute on function public.terminal_key_issue(uuid) to authenticated, service_role;
grant execute on function public.terminal_key_revoke(uuid) to authenticated, service_role;
grant execute on function public.device_keys_overview() to authenticated, service_role;
grant execute on function public.camera_visits(timestamptz, timestamptz, text) to authenticated, service_role;
grant execute on function public.terminal_import(jsonb, text) to authenticated, service_role;
grant execute on function public.terminal_reconcile(date, date) to authenticated, service_role;
grant execute on function public.ai_run_now() to authenticated, service_role;
grant execute on function public.ai_alert_ack(uuid) to authenticated, service_role;

-- Qurilmalar va bazaning o'zi (kalit bilan) — tizimga kirmasdan chaqiradi
revoke all on function public.camera_ingest(text, jsonb) from public;
revoke all on function public.camera_key_check(text) from public;
revoke all on function public.terminal_ingest(text, jsonb) from public;
revoke all on function public.ai_targets(text) from public;
revoke all on function public.ai_weather_save(text, jsonb) from public;
revoke all on function public.ai_snapshot(text, date) from public;
revoke all on function public.ai_pending(text) from public;
revoke all on function public.ai_explain_save(text, jsonb, text) from public;
revoke all on function public.ai_summary_save(text, date, jsonb, text) from public;
revoke all on function public.ai_summary_due(text, boolean) from public;
grant execute on function public.camera_ingest(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.camera_key_check(text) to anon, authenticated, service_role;
grant execute on function public.terminal_ingest(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.ai_targets(text) to anon, authenticated, service_role;
grant execute on function public.ai_weather_save(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.ai_snapshot(text, date) to anon, authenticated, service_role;
grant execute on function public.ai_pending(text) to anon, authenticated, service_role;
grant execute on function public.ai_explain_save(text, jsonb, text) to anon, authenticated, service_role;
grant execute on function public.ai_summary_save(text, date, jsonb, text) to anon, authenticated, service_role;
grant execute on function public.ai_summary_due(text, boolean) to anon, authenticated, service_role;
