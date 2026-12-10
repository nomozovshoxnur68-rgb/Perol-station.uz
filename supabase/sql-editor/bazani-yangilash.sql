-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — BAZANI YANGILASH: hammasi bitta faylda (Supabase SQL Editor uchun)
--
-- DIQQAT: bu fayl avtomatik yig'iladi (npm run sql:build). Qo'lda o'zgartirmang —
--   supabase/migrations/ dagi fayllarni o'zgartirib, skriptni qayta ishga tushiring.
--
-- Qanday ishlatiladi:
--   Supabase → SQL Editor → New query → shu faylning HAMMASINI joylang
--   (fayl ichida Ctrl+A, Ctrl+C, so'ng Editor'da Ctrl+V) → Run.
--   "Potential issue detected ... destructive operation" degan oyna chiqsa —
--   "Run this query" ni bosing: faqat eski ruxsat qoidalari yangisiga almashadi,
--   hech qanday yozuv o'chmaydi.
--
-- Ichida, tartib bilan, quyidagi 1 ta migratsiya bor (ularni alohida ishga
--   tushirish shart emas):
--     20261218120000_rezervuar
--
-- Qayta ishga tushirilsa — "ALLAQACHON QOʻSHILGAN" degan xabar chiqadi va hech narsa
--   o'zgarmaydi (fayl bazaga bir marta qo'shiladi).
--
-- "type public.app_role does not exist" yoki "NOTOʻGʻRI LOYIHA" xatosi — SQL Editor
--   boshqa loyihada ochilgan: chap yuqoridagi tanlagichdan Zapravka loyihasini tanlang.
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 0-qadam: to'g'ri loyiha ochilganmi? Zapravka bazasi bo'lmasa — shu yerda to'xtaydi
--   va hech narsa o'zgarmaydi
-- ────────────────────────────────────────────────────────────────────────────

do $guard$
begin
  if to_regtype('public.app_role') is null or to_regclass('public.profiles') is null then
    raise exception 'NOTOʻGʻRI LOYIHA: bu bazada Zapravka jadvallari yoʻq. Supabase''da yuqoridagi loyiha tanlagichdan Zapravka loyihasini tanlang (manzili .env.local dagi VITE_SUPABASE_URL bilan bir xil) va shu faylni qayta Run qiling';
  end if;
  if to_regclass('public.stations') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261217120000_zapravkalar.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regclass('public.fuel_tanks') is not null then
    raise exception 'ALLAQACHON QOʻSHILGAN: bu fayl bazaga avval qoʻshilgan, qayta ishga tushirish shart emas (hech narsa oʻzgarmadi)';
  end if;
end
$guard$;

-- ────────────────────────────────────────────────────────────────────────────
-- 1-qadam: qolgan hammasi bitta tranzaksiyada: biror joyda xato bo'lsa,
--   hech narsa yarim qolmaydi (hammasi bekor bo'ladi)
-- ────────────────────────────────────────────────────────────────────────────

begin;

-- ════════════════════════════════════════════════════════════════════════════
-- A. J bosqich: rezervuarlar, sensor, avtomatik qabul va AI tekshiruvi
--   (manba: supabase/migrations/20261218120000_rezervuar.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Jadvallar
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists data.fuel_tanks (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  fuel_category_id uuid not null references data.fuel_categories (id),
  -- horizontal — yotiq silindr; vertical — tik silindr; rect — to'rtburchak; sphere — shar;
  -- cascade — gaz ballonlari (hajm bosimdan hisoblanadi)
  shape text not null default 'horizontal'
    check (shape in ('horizontal', 'vertical', 'rect', 'sphere', 'cascade')),
  -- above — yer ustida; under — yer ostida
  placement text not null default 'above' check (placement in ('above', 'under')),
  -- To'la sig'im, yoqilg'i turining birligida (l, m³, kg)
  capacity numeric(14, 3) not null check (capacity > 0 and capacity <= 10000000),
  -- Ichki balandlik (yotiq va shar shaklda — diametr). Daraja (mm) shunga nisbatan
  height_mm numeric(8, 1) check (height_mm is null or height_mm between 100 and 40000),
  length_mm numeric(8, 1) check (length_mm is null or length_mm between 100 and 100000),
  width_mm numeric(8, 1) check (width_mm is null or width_mm between 100 and 100000),
  cylinders integer check (cylinders is null or cylinders between 1 and 200),
  -- Ogohlantirish chegaralari: shundan past — kam qoldi, shundan baland — to'lib ketdi
  min_percent numeric(5, 2) not null default 15,
  max_percent numeric(5, 2) not null default 95,
  -- Ishchi bosim, bar
  pressure_min numeric(6, 1) check (pressure_min is null or pressure_min between 0 and 400),
  pressure_max numeric(6, 1) check (pressure_max is null or pressure_max between 0.1 and 400),
  -- Sensor topgan qabul tasdiqsiz yozilsinmi
  auto_delivery boolean not null default false,
  -- Keyingi texnik ko'rik (tozalash, kalibrlash) sanasi
  inspection_due date,
  note text check (note is null or char_length(note) <= 300),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fuel_tanks_name_key unique (branch_id, name),
  constraint fuel_tanks_percent_check check (
    min_percent >= 0 and max_percent <= 100 and min_percent < max_percent
  ),
  constraint fuel_tanks_pressure_check check (
    pressure_min is null or pressure_max is null or pressure_min < pressure_max
  ),
  -- Gaz ballonlarida hajm bosimdan hisoblanadi — to'la bosim ma'lum bo'lishi shart
  constraint fuel_tanks_cascade_check check (shape <> 'cascade' or pressure_max is not null)
);
comment on table data.fuel_tanks is 'Yoqilg''i rezervuarlari: shakli, sig''imi va ruxsat etilgan chegaralar';
create index if not exists fuel_tanks_branch_idx on data.fuel_tanks (branch_id);
create index if not exists fuel_tanks_fuel_idx on data.fuel_tanks (fuel_category_id);

create table if not exists data.tank_readings (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete restrict,
  tank_id uuid not null references data.fuel_tanks (id) on delete cascade,
  -- device — sensor yubordi; manual — odam kiritdi
  source text not null default 'manual' check (source in ('device', 'manual')),
  recorded_at timestamptz not null default now(),
  level_mm numeric(8, 1) check (level_mm is null or level_mm between 0 and 40000),
  volume numeric(14, 3) check (volume is null or volume >= 0),
  pressure numeric(6, 1) check (pressure is null or pressure between 0 and 400),
  temperature numeric(5, 1) check (temperature is null or temperature between -60 and 90),
  -- Tubidagi suv qatlami, mm
  water_mm numeric(7, 1) check (water_mm is null or water_mm between 0 and 5000),
  note text check (note is null or char_length(note) <= 300),
  -- Sensorning o'z yozuv raqami: bir xil yozuv ikki marta saqlanmaydi
  device_ref text check (device_ref is null or char_length(device_ref) <= 80),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint tank_readings_not_empty check (
    coalesce(level_mm, volume, pressure, temperature, water_mm) is not null
  )
);
comment on table data.tank_readings is 'Rezervuar o''lchovlari: daraja, hajm, bosim, harorat, suv';
create index if not exists tank_readings_tank_idx on data.tank_readings (tank_id, recorded_at desc);
create index if not exists tank_readings_branch_idx on data.tank_readings (branch_id);
create unique index if not exists tank_readings_device_ref_key
  on data.tank_readings (tank_id, device_ref) where device_ref is not null;

-- Sensor topgan qabullar: hajm qachon va qanchaga oshdi
create table if not exists data.tank_refills (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete restrict,
  tank_id uuid not null references data.fuel_tanks (id) on delete cascade,
  started_at timestamptz not null,
  finished_at timestamptz not null,
  volume_before numeric(14, 3) not null check (volume_before >= 0),
  volume_after numeric(14, 3) not null,
  quantity numeric(14, 3) generated always as (volume_after - volume_before) stored,
  -- filling — hali quyilyapti; pending — tasdiq kutyapti; accepted — qabul yozildi; dismissed — qabul emas
  status text not null default 'filling'
    check (status in ('filling', 'pending', 'accepted', 'dismissed')),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint tank_refills_volume_check check (volume_after > volume_before),
  constraint tank_refills_time_check check (finished_at >= started_at)
);
comment on table data.tank_refills is 'Sensor o''zi topgan yoqilg''i qabullari';
create index if not exists tank_refills_tank_idx on data.tank_refills (tank_id, finished_at desc);
create index if not exists tank_refills_branch_idx on data.tank_refills (branch_id, status);
create unique index if not exists tank_refills_one_filling_idx
  on data.tank_refills (tank_id) where status = 'filling';

-- AI'ning rezervuarlar bo'yicha hisobotlari: {"status": "ok|warn|critical", "uz": {...}, "ru": {...}}
create table if not exists data.ai_tank_reports (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  content jsonb not null check (
    jsonb_typeof(content) = 'object' and content ->> 'status' in ('ok', 'warn', 'critical')
    and jsonb_typeof(content -> 'uz') = 'object' and jsonb_typeof(content -> 'ru') = 'object'
    and octet_length(content::text) <= 40000
  ),
  model text check (model is null or char_length(model) <= 80),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table data.ai_tank_reports is 'AI''ning rezervuarlar bo''yicha hisobotlari';
create index if not exists ai_tank_reports_branch_idx on data.ai_tank_reports (branch_id, created_at desc);

-- Yoqilg'i qabuli: qaysi rezervuarga va qanday o'lchandi
alter table data.fuel_deliveries
  add column if not exists tank_id uuid references data.fuel_tanks (id) on delete set null,
  add column if not exists refill_id uuid references data.tank_refills (id) on delete set null,
  -- Hujjatda (yuk xatida) yozilgan miqdor; quantity — haqiqatda qabul qilingani
  add column if not exists document_quantity numeric(14, 3),
  add column if not exists volume_before numeric(14, 3),
  add column if not exists volume_after numeric(14, 3),
  -- quantity — miqdor yozildi; levels — oldin/keyin o'lchandi; sensor — sensor topdi
  add column if not exists entry_method text not null default 'quantity';
alter table data.fuel_deliveries drop constraint if exists fuel_deliveries_tank_check;
alter table data.fuel_deliveries add constraint fuel_deliveries_tank_check check (
  entry_method in ('quantity', 'levels', 'sensor')
  and (document_quantity is null or document_quantity > 0)
  and (volume_before is null or volume_before >= 0)
  and (volume_after is null or volume_after >= 0)
);
create index if not exists fuel_deliveries_tank_idx
  on data.fuel_deliveries (tank_id, delivered_at desc) where tank_id is not null;
create unique index if not exists fuel_deliveries_refill_key
  on data.fuel_deliveries (refill_id) where refill_id is not null;

-- Sensor kalitlari: kalitning o'zi emas, faqat xeshi saqlanadi (kolonka kaliti bilan bir xil tartib)
create table if not exists private.tank_device_keys (
  tank_id uuid primary key references data.fuel_tanks (id) on delete cascade,
  key_hash bytea not null unique,
  key_hint text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz
);
revoke all on private.tank_device_keys from public, anon, authenticated;
-- Qoidasiz RLS: jadvalni faqat security definer funksiyalar (egasi nomidan) o'qiydi
alter table private.tank_device_keys enable row level security;

-- Yangi turdagi ogohlantirishlar
alter table data.ai_alerts drop constraint if exists ai_alerts_kind_check;
alter table data.ai_alerts add constraint ai_alerts_kind_check check (kind in (
  'pump_silent', 'pressure_drop', 'pressure_cold', 'kassa_device_gap', 'terminal_gap',
  'zreport_gap', 'day_loss', 'expense_spike', 'camera_silent', 'weather_cold', 'weather_hot',
  'stock_low',
  'tank_silent', 'tank_low', 'tank_high', 'tank_pressure', 'tank_water', 'tank_temperature',
  'tank_loss', 'tank_book', 'tank_inspection', 'refill_pending', 'delivery_short'
));

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Himoya: RLS, shoxobcha qulfi, public'dagi ko'rinishlar
-- ────────────────────────────────────────────────────────────────────────────

insert into private.branch_tables (name, on_branch_delete) values
  ('fuel_tanks', 'cascade'),
  ('tank_readings', 'restrict'),
  ('tank_refills', 'restrict'),
  ('ai_tank_reports', 'cascade')
on conflict (name) do nothing;

alter table data.fuel_tanks enable row level security;
alter table data.tank_readings enable row level security;
alter table data.tank_refills enable row level security;
alter table data.ai_tank_reports enable row level security;

-- Rezervuarni ko'rish — yoqilg'i bo'limi yoki kassa; sozlash — yoqilg'i "o'zgartirish"
drop policy if exists "fuel_tanks_select" on data.fuel_tanks;
create policy "fuel_tanks_select" on data.fuel_tanks for select to authenticated
  using ((select private.can('fuel', 'view')) or (select private.can('kassa', 'view')));
drop policy if exists "fuel_tanks_insert" on data.fuel_tanks;
create policy "fuel_tanks_insert" on data.fuel_tanks for insert to authenticated
  with check ((select private.can('fuel', 'edit')));
drop policy if exists "fuel_tanks_update" on data.fuel_tanks;
create policy "fuel_tanks_update" on data.fuel_tanks for update to authenticated
  using ((select private.can('fuel', 'edit')))
  with check ((select private.can('fuel', 'edit')));
drop policy if exists "fuel_tanks_delete" on data.fuel_tanks;
create policy "fuel_tanks_delete" on data.fuel_tanks for delete to authenticated
  using ((select private.can('fuel', 'delete')));

-- O'lchov: kiritish — "qo'shish" ruxsati. Yozuv o'zgartirilmaydi; qo'lda kiritilganini o'zi
-- (bir soat ichida) yoki "o'zgartirish" ruxsati bor odam o'chiradi; sensornikini — faqat admin
drop policy if exists "tank_readings_select" on data.tank_readings;
create policy "tank_readings_select" on data.tank_readings for select to authenticated
  using ((select private.can('fuel', 'view')));
drop policy if exists "tank_readings_insert" on data.tank_readings;
create policy "tank_readings_insert" on data.tank_readings for insert to authenticated
  with check (source = 'manual' and (select private.can('fuel', 'create')));
drop policy if exists "tank_readings_delete" on data.tank_readings;
create policy "tank_readings_delete" on data.tank_readings for delete to authenticated
  using (
    (select private.has_role('admin'))
    or (
      source = 'manual'
      and (
        (select private.can('fuel', 'edit'))
        or (created_by = (select auth.uid()) and created_at > now() - interval '1 hour')
      )
    )
  );

drop policy if exists "tank_refills_select" on data.tank_refills;
create policy "tank_refills_select" on data.tank_refills for select to authenticated
  using ((select private.can('fuel', 'view')));

drop policy if exists "ai_tank_reports_select" on data.ai_tank_reports;
create policy "ai_tank_reports_select" on data.ai_tank_reports for select to authenticated
  using ((select private.can('fuel', 'view')));

revoke all on data.fuel_tanks, data.tank_readings, data.tank_refills, data.ai_tank_reports
  from public, anon, authenticated;
grant select, insert, update, delete on data.fuel_tanks to authenticated;
grant select, insert, delete on data.tank_readings to authenticated;
grant select on data.tank_refills, data.ai_tank_reports to authenticated;
grant all on data.fuel_tanks, data.tank_readings, data.tank_refills, data.ai_tank_reports to service_role;

do $views$
declare
  t text;
begin
  -- fuel_deliveries ko'rinishi yangi ustunlarni ham ko'rsatishi uchun qayta yaratiladi
  foreach t in array array['fuel_tanks', 'tank_readings', 'tank_refills', 'ai_tank_reports', 'fuel_deliveries']
  loop
    execute format('drop policy if exists %I on data.%I', t || '_only_branch', t);
    execute format(
      'create policy %I on data.%I as restrictive for all to authenticated '
      'using (branch_id = (select private.current_branch())) '
      'with check (branch_id = (select private.current_branch()))',
      t || '_only_branch', t
    );
    execute format(
      'create or replace view public.%1$I with (security_invoker = true) as '
      'select * from data.%1$I where branch_id = (select private.current_branch()) '
      'with local check option', t
    );
    execute format('alter view public.%I alter column branch_id set default private.current_branch()', t);
    if t <> 'fuel_deliveries' then
      execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    end if;
  end loop;
end
$views$;

grant select, insert, update, delete on public.fuel_tanks to authenticated, service_role;
grant select, insert, delete on public.tank_readings to authenticated, service_role;
grant select on public.tank_refills, public.ai_tank_reports to authenticated, service_role;

-- Kassir qabul va o'lchovni kiritadi (faqat admin bu ruxsatni hali o'zgartirmagan bo'lsa)
update public.role_permissions
set can_create = true
where role = 'cashier' and module = 'fuel' and can_view and not can_create and updated_at = created_at;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Hajmni hisoblash
-- ────────────────────────────────────────────────────────────────────────────

-- Daraja ulushi (0..1) → hajm ulushi (0..1). Yotiq silindrda daraja yarmi = hajm yarmi,
-- lekin chorak daraja — hajmning faqat 19.5% i.
create or replace function private.tank_fraction(p_shape text, p_level numeric)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_level is null then null
    when p_level <= 0 then 0
    when p_level >= 1 then 1
    when p_shape = 'horizontal' then round((
      (acos((1 - 2 * p_level)::float8)
        - (1 - 2 * p_level)::float8 * 2 * sqrt((p_level - p_level * p_level)::float8)) / pi()
    )::numeric, 6)
    when p_shape = 'sphere' then round(3 * p_level * p_level - 2 * p_level * p_level * p_level, 6)
    else p_level
  end
$$;

-- O'lchovdan hajm: gaz ballonlarida bosimdan (15 °C ga keltirib), qolganida darajadan
create or replace function private.tank_volume(
  p_shape text,
  p_capacity numeric,
  p_height numeric,
  p_pressure_max numeric,
  p_level numeric,
  p_pressure numeric,
  p_temperature numeric
)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select case
    when p_shape = 'cascade' then round(
      p_capacity * greatest(private.pressure_at_15c(p_pressure, p_temperature), 0) / nullif(p_pressure_max, 0), 3)
    when p_level is not null and p_height is not null then
      round(p_capacity * private.tank_fraction(p_shape, p_level / p_height), 3)
  end
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Triggerlar
-- ────────────────────────────────────────────────────────────────────────────

-- Rezervuar o'z shoxobchasidagi yoqilg'i turiga bog'lanadi
create or replace function private.guard_fuel_tank()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.name := btrim(new.name);
  new.note := nullif(btrim(coalesce(new.note, '')), '');
  if tg_op = 'UPDATE' then
    new.branch_id := old.branch_id;
  end if;
  if not exists (
    select 1 from data.fuel_categories c
    where c.id = new.fuel_category_id and c.branch_id = new.branch_id
  ) then
    raise exception 'FUEL_NOT_FOUND' using errcode = '22023';
  end if;
  return new;
end;
$$;
create or replace trigger fuel_tanks_guard before insert or update on data.fuel_tanks
  for each row execute function private.guard_fuel_tank();
create or replace trigger fuel_tanks_set_updated_at before update on data.fuel_tanks
  for each row execute function private.set_updated_at();
create or replace trigger fuel_tanks_set_creator before insert or update on data.fuel_tanks
  for each row execute function private.set_creator();
create or replace trigger fuel_tanks_audit after insert or update or delete on data.fuel_tanks
  for each row execute function private.write_audit_log();

-- Yoqilg'i turining sig'imi = faol rezervuarlar sig'imi (rezervuar bo'lmasa — qo'lda yozilgani qoladi)
create or replace function private.tanks_capacity(p_fuel uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select sum(t.capacity) from data.fuel_tanks t where t.fuel_category_id = p_fuel and t.is_active
$$;

create or replace function private.keep_tank_capacity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.tank_capacity := coalesce(private.tanks_capacity(new.id), new.tank_capacity);
  return new;
end;
$$;
create or replace trigger fuel_categories_tank_capacity before update on data.fuel_categories
  for each row execute function private.keep_tank_capacity();

create or replace function private.sync_tank_capacity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fuel uuid;
  v_capacity numeric;
begin
  foreach v_fuel in array array[
    case when tg_op <> 'INSERT' then old.fuel_category_id end,
    case when tg_op <> 'DELETE' then new.fuel_category_id end
  ] loop
    v_capacity := private.tanks_capacity(v_fuel);
    if v_capacity is not null then
      update data.fuel_categories c set tank_capacity = v_capacity
      where c.id = v_fuel and c.tank_capacity is distinct from v_capacity;
    end if;
  end loop;
  return null;
end;
$$;
create or replace trigger fuel_tanks_sync_capacity
  after insert or update of capacity, is_active, fuel_category_id or delete on data.fuel_tanks
  for each row execute function private.sync_tank_capacity();

-- O'lchov: odam sensor yozuvini soxtalashtira olmaydi; hajm berilmasa — hisoblanadi
create or replace function private.guard_tank_reading()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_tank data.fuel_tanks%rowtype;
begin
  if current_user in ('authenticated', 'anon') then
    new.source := 'manual';
    new.device_ref := null;
    new.created_at := now();
  end if;
  if new.recorded_at > now() + interval '10 minutes' then
    raise exception 'TIME_IN_FUTURE' using errcode = '22023';
  end if;
  select * into v_tank from data.fuel_tanks t where t.id = new.tank_id and t.branch_id = new.branch_id;
  if not found then
    raise exception 'TANK_NOT_FOUND' using errcode = '22023';
  end if;
  if new.level_mm is not null and v_tank.height_mm is not null and new.level_mm > v_tank.height_mm * 1.02 then
    raise exception 'TANK_LEVEL_TOO_HIGH' using errcode = '22023';
  end if;
  if new.volume is null then
    new.volume := private.tank_volume(
      v_tank.shape, v_tank.capacity, v_tank.height_mm, v_tank.pressure_max,
      new.level_mm, new.pressure, new.temperature
    );
  end if;
  -- Biroz oshishi mumkin (bosim, harorat), lekin sig'imdan ancha ko'p — xato o'lchov
  if new.volume > v_tank.capacity * 1.1 then
    raise exception 'TANK_OVER_CAPACITY' using errcode = '22023';
  end if;
  new.note := nullif(btrim(coalesce(new.note, '')), '');
  return new;
end;
$$;
create or replace trigger tank_readings_guard before insert or update on data.tank_readings
  for each row execute function private.guard_tank_reading();
create or replace trigger tank_readings_set_creator before insert or update on data.tank_readings
  for each row execute function private.set_creator();
-- Sensorning har daqiqalik yozuvi jurnalni to'ldirmasin: faqat qo'lda kiritilgani va o'chirish
create or replace trigger tank_readings_audit_insert after insert on data.tank_readings
  for each row when (new.source = 'manual') execute function private.write_audit_log();
create or replace trigger tank_readings_audit_delete after delete on data.tank_readings
  for each row when (old.source = 'manual') execute function private.write_audit_log();
create or replace trigger tank_refills_audit after update on data.tank_refills
  for each row when (old.status is distinct from new.status and new.decided_by is not null)
  execute function private.write_audit_log();

-- Qo'lda yozilgan qabul va sensor topgani — bitta voqeami: vaqti yaqin, miqdor farqi 10% gacha
create or replace function private.same_refill(
  p_started timestamptz, p_finished timestamptz, p_refill numeric, p_delivered timestamptz, p_quantity numeric
)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_delivered between p_started - interval '3 hours' and p_finished + interval '12 hours'
    and abs(p_refill - p_quantity) <= p_quantity * 0.1
$$;

-- Qabul: rezervuar shu yoqilg'iniki bo'lsin; sensor topgan qabul ikki marta yozilmasin
create or replace function private.guard_delivery_tank()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_refill data.tank_refills%rowtype;
begin
  if tg_op = 'INSERT' then
    if new.refill_id is not null then
      select * into v_refill from data.tank_refills r
      where r.id = new.refill_id and r.branch_id = new.branch_id for update;
      if not found or v_refill.status <> 'pending' then
        raise exception 'REFILL_NOT_PENDING' using errcode = '22023';
      end if;
      new.tank_id := v_refill.tank_id;
      new.volume_before := v_refill.volume_before;
      new.volume_after := v_refill.volume_after;
      new.entry_method := 'sensor';
    elsif new.entry_method = 'sensor' then
      new.entry_method := 'quantity';
    end if;
    -- Shu yoqilg'ining bitta rezervuari bo'lsa — o'zi tanlanadi
    if new.tank_id is null then
      select min(t.id::text)::uuid into new.tank_id
      from data.fuel_tanks t
      where t.fuel_category_id = new.fuel_category_id and t.branch_id = new.branch_id and t.is_active
      having count(*) = 1;
    end if;
    -- Xodim qo'lda yozgan qabulni sensor ham topgan bo'lsa — bittasi hisoblanadi
    if new.refill_id is null and new.tank_id is not null then
      select * into v_refill from data.tank_refills r
      where r.tank_id = new.tank_id and r.status = 'pending'
        and private.same_refill(r.started_at, r.finished_at, r.quantity, new.delivered_at, new.quantity)
      order by abs(r.quantity - new.quantity) limit 1 for update;
      if found then
        new.refill_id := v_refill.id;
        new.volume_before := coalesce(new.volume_before, v_refill.volume_before);
        new.volume_after := coalesce(new.volume_after, v_refill.volume_after);
      end if;
    end if;
  elsif new.refill_id is distinct from old.refill_id and not (
    -- Rezervuar o'chirilganda bog'lanish uziladi; sensor keyin topgan qabulni tank_refill_close bog'laydi
    (old.refill_id is not null and not exists (select 1 from data.tank_refills r where r.id = old.refill_id))
    or (old.refill_id is null and exists (
      select 1 from data.tank_refills r
      where r.id = new.refill_id and r.tank_id = new.tank_id and r.status = 'accepted'
    ))
  ) then
    new.refill_id := old.refill_id;
  end if;

  if new.tank_id is not null
    and (tg_op = 'INSERT' or new.tank_id is distinct from old.tank_id
      or new.fuel_category_id is distinct from old.fuel_category_id)
    and not exists (
      select 1 from data.fuel_tanks t
      where t.id = new.tank_id and t.branch_id = new.branch_id and t.fuel_category_id = new.fuel_category_id
    )
  then
    raise exception 'TANK_FUEL_MISMATCH' using errcode = '22023';
  end if;
  if new.entry_method = 'levels'
    and (new.volume_before is null or new.volume_after is null or new.volume_after <= new.volume_before)
  then
    raise exception 'DELIVERY_LEVELS_INVALID' using errcode = '22023';
  end if;
  return new;
end;
$$;
create or replace trigger fuel_deliveries_guard_tank before insert or update on data.fuel_deliveries
  for each row execute function private.guard_delivery_tank();

create or replace function private.sync_refill_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    update data.tank_refills set status = 'accepted', decided_by = auth.uid(), decided_at = now()
    where id = new.refill_id;
  else
    -- Qabul o'chirilsa, sensor topgani yana tasdiq kutadi
    update data.tank_refills set status = 'pending', decided_by = auth.uid(), decided_at = now()
    where id = old.refill_id and status = 'accepted';
  end if;
  return null;
end;
$$;
create or replace trigger fuel_deliveries_refill_accept after insert on data.fuel_deliveries
  for each row when (new.refill_id is not null) execute function private.sync_refill_status();
create or replace trigger fuel_deliveries_refill_reopen after delete on data.fuel_deliveries
  for each row when (old.refill_id is not null) execute function private.sync_refill_status();

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Sensor: kalit, qabul qilish, avtomatik aniqlash
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.tank_key_issue(p_tank_id uuid)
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
  if not exists (select 1 from public.fuel_tanks t where t.id = p_tank_id) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  v_key := private.new_device_key('zr_');
  insert into private.tank_device_keys (tank_id, key_hash, key_hint, created_by, created_at, last_seen_at)
  values (p_tank_id, sha256(convert_to(v_key, 'UTF8')), 'zr_…' || right(v_key, 4), auth.uid(), now(), null)
  on conflict (tank_id) do update
    set key_hash = excluded.key_hash, key_hint = excluded.key_hint, created_by = excluded.created_by,
        created_at = excluded.created_at, last_seen_at = null;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'update', 'tank_device_keys', p_tank_id, null,
    jsonb_build_object('key_hint', 'zr_…' || right(v_key, 4)));
  return v_key;
end;
$$;

create or replace function public.tank_key_revoke(p_tank_id uuid)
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
  delete from private.tank_device_keys k
  where k.tank_id = p_tank_id and exists (select 1 from public.fuel_tanks t where t.id = k.tank_id);
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'delete', 'tank_device_keys', p_tank_id, null, null);
end;
$$;

-- Qabul tugadi: avtomatik yoziladi yoki xodim tasdig'ini kutadi
create or replace function private.tank_refill_close(p_refill uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_refill data.tank_refills%rowtype;
  v_tank data.fuel_tanks%rowtype;
  v_delivery uuid;
begin
  update data.tank_refills set status = 'pending'
  where id = p_refill and status = 'filling'
  returning * into v_refill;
  if not found then
    return;
  end if;
  select * into v_tank from data.fuel_tanks where id = v_refill.tank_id;
  -- Xodim quyish tugamasdan qabulni yozib qo'ygan bo'lsa — o'shanga bog'lanadi
  select d.id into v_delivery from data.fuel_deliveries d
  where d.tank_id = v_tank.id and d.refill_id is null
    and private.same_refill(v_refill.started_at, v_refill.finished_at, v_refill.quantity, d.delivered_at, d.quantity)
  order by abs(d.quantity - v_refill.quantity) limit 1;
  -- Qabul yozilmay qolsa ham sensor ma'lumoti yo'qolmasin: bunda u tasdiq kutadi
  begin
    if v_delivery is not null then
      update data.tank_refills set status = 'accepted', decided_at = now() where id = v_refill.id;
      update data.fuel_deliveries set refill_id = v_refill.id,
        volume_before = coalesce(volume_before, v_refill.volume_before),
        volume_after = coalesce(volume_after, v_refill.volume_after)
      where id = v_delivery;
    elsif v_tank.auto_delivery then
      insert into data.fuel_deliveries (branch_id, fuel_category_id, refill_id, quantity, delivered_at)
      values (v_refill.branch_id, v_tank.fuel_category_id, v_refill.id, v_refill.quantity, v_refill.finished_at);
    end if;
  exception when others then
    raise notice 'Avtomatik qabul yozilmadi: %', sqlerrm;
  end;
end;
$$;

-- Sensorning navbatdagi hajmi: qabul boshlandimi, davom etyaptimi, tugadimi.
--   boshlanishi — oxirgi 45 daqiqadagi eng past hajmdan sig'imning 2% iga oshsa;
--   tugashi — 10 daqiqa davomida yangi eng yuqori hajm bo'lmasa.
-- Gaz ballonlari bundan mustasno: ularni kompressor to'xtovsiz to'ldirib turadi.
create or replace function private.tank_refill_step(p_tank uuid, p_volume numeric, p_at timestamptz)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_tank data.fuel_tanks%rowtype;
  v_open data.tank_refills%rowtype;
  v_since timestamptz;
  v_low numeric;
  v_low_at timestamptz;
begin
  select * into v_tank from data.fuel_tanks where id = p_tank;
  if not found or v_tank.shape = 'cascade' then
    return;
  end if;

  select * into v_open from data.tank_refills r
  where r.tank_id = p_tank and r.status = 'filling' for update;
  if found then
    if p_at <= v_open.finished_at then
      return;
    elsif p_at - v_open.finished_at >= interval '10 minutes' then
      perform private.tank_refill_close(v_open.id);
    elsif p_volume > v_open.volume_after then
      update data.tank_refills set volume_after = p_volume, finished_at = p_at where id = v_open.id;
      return;
    else
      return;
    end if;
  end if;

  -- Oldingi qabuldan keyingi o'lchovlar bilan solishtiramiz
  select max(r.finished_at) into v_since from data.tank_refills r where r.tank_id = p_tank;
  if p_at <= v_since then
    return;
  end if;
  select r.volume, r.recorded_at into v_low, v_low_at
  from data.tank_readings r
  where r.tank_id = p_tank and r.source = 'device' and r.volume is not null
    and r.recorded_at < p_at and r.recorded_at >= p_at - interval '45 minutes'
    and (v_since is null or r.recorded_at >= v_since)
  order by r.volume, r.recorded_at desc
  limit 1;
  if v_low is null then
    -- Sensor shu orada jim turgan: undan oldingi oxirgi o'lchov
    select r.volume, r.recorded_at into v_low, v_low_at
    from data.tank_readings r
    where r.tank_id = p_tank and r.source = 'device' and r.volume is not null
      and r.recorded_at < p_at and (v_since is null or r.recorded_at >= v_since)
    order by r.recorded_at desc
    limit 1;
  end if;
  if v_low is not null and p_volume - v_low >= v_tank.capacity * 0.02 then
    insert into data.tank_refills (branch_id, tank_id, started_at, finished_at, volume_before, volume_after)
    values (v_tank.branch_id, p_tank, v_low_at, p_at, v_low, p_volume);
  end if;
end;
$$;

-- Sensor ma'lumot yuboradi. Kirish — faqat kalit bilan.
--   { "time": "2026-12-18T08:30:00+05:00", "level": 1240, "percent": 62, "volume": 12400,
--     "pressure": 7.8, "temperature": 12.4, "water": 4, "id": "yozuv-raqami" }
-- Hammasi ixtiyoriy, lekin o'lchovlardan bittasi bo'lishi shart. Bir martada 200 tagacha.
create or replace function public.tank_ingest(p_key text, p_readings jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_tank data.fuel_tanks%rowtype;
  v_items jsonb;
  v_item jsonb;
  v_index integer := 0;
  v_ids uuid[] := '{}';
  v_id uuid;
  v_at timestamptz;
  v_level numeric;
  v_percent numeric;
  v_volume numeric;
  v_pressure numeric;
  v_temperature numeric;
  v_water numeric;
  r record;
begin
  select t.* into v_tank
  from private.tank_device_keys k
  join data.fuel_tanks t on t.id = k.tank_id
  where k.key_hash = private.key_hash(p_key);
  if v_tank.id is null then
    raise exception 'TANK_KEY_INVALID' using errcode = '28000';
  end if;
  if not v_tank.is_active then
    raise exception 'TANK_INACTIVE' using errcode = '42501';
  end if;
  perform private.use_device_branch(v_tank.branch_id);

  v_items := case jsonb_typeof(p_readings)
    when 'array' then p_readings
    when 'object' then jsonb_build_array(p_readings)
  end;
  if v_items is null or jsonb_array_length(v_items) = 0 then
    raise exception 'READINGS_EMPTY' using errcode = '22023';
  end if;
  if jsonb_array_length(v_items) > 200 then
    raise exception 'TOO_MANY_READINGS' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(v_items) loop
    v_index := v_index + 1;
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'READING_INVALID %', v_index using errcode = '22023';
    end if;
    begin
      v_at := coalesce((v_item ->> 'time')::timestamptz, now());
      v_level := (v_item ->> 'level')::numeric;
      v_percent := (v_item ->> 'percent')::numeric;
      v_volume := (v_item ->> 'volume')::numeric;
      v_pressure := (v_item ->> 'pressure')::numeric;
      v_temperature := (v_item ->> 'temperature')::numeric;
      v_water := (v_item ->> 'water')::numeric;
      if v_at < now() - interval '35 days' or v_percent not between 0 and 110 then
        raise exception 'READING_INVALID';
      end if;
      v_id := null;
      insert into data.tank_readings (
        branch_id, tank_id, source, recorded_at, level_mm, volume, pressure, temperature, water_mm, device_ref
      )
      values (
        v_tank.branch_id, v_tank.id, 'device', v_at, v_level,
        coalesce(v_volume, round(v_tank.capacity * v_percent / 100, 3)),
        v_pressure, v_temperature, v_water,
        nullif(btrim(coalesce(v_item ->> 'id', '')), '')
      )
      on conflict (tank_id, device_ref) where device_ref is not null do nothing
      returning id into v_id;
    exception when others then
      raise exception 'READING_INVALID %', v_index using errcode = '22023';
    end;
    if v_id is not null then
      v_ids := v_ids || v_id;
    end if;
  end loop;

  update private.tank_device_keys set last_seen_at = now() where tank_id = v_tank.id;

  for r in
    select x.volume, x.recorded_at from data.tank_readings x
    where x.id = any (v_ids) and x.volume is not null
    order by x.recorded_at
  loop
    perform private.tank_refill_step(v_tank.id, r.volume, r.recorded_at);
  end loop;

  return jsonb_build_object(
    'ok', true, 'tank', v_tank.name, 'received', v_index,
    'saved', cardinality(v_ids), 'duplicates', v_index - cardinality(v_ids)
  );
end;
$$;

-- "Bu qabul emas" (masalan, yoqilg'i boshqa rezervuardan quyildi)
create or replace function public.tank_refill_dismiss(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.can('fuel', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.tank_refills set status = 'dismissed', decided_by = auth.uid(), decided_at = now()
  where id = p_id and status = 'pending';
  if not found then
    raise exception 'REFILL_NOT_PENDING' using errcode = '22023';
  end if;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Holat va tekshiruvlar (panel ham, AI nazorat ham shulardan foydalanadi)
-- ────────────────────────────────────────────────────────────────────────────

-- Rezervuarning oxirgi qiymatlari
create or replace function private.tank_state(p_tank uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tank data.fuel_tanks%rowtype;
  v_vol record;
  v_prs record;
  v_tmp record;
  v_wat record;
  v_first record;
  v_last_at timestamptz;
  v_seen timestamptz;
  v_has_key boolean;
  v_hours numeric;
begin
  select * into v_tank from data.fuel_tanks where id = p_tank;
  select k.last_seen_at into v_seen from private.tank_device_keys k where k.tank_id = p_tank;
  v_has_key := found;
  select max(r.recorded_at) into v_last_at from data.tank_readings r where r.tank_id = p_tank;
  select r.volume as value, r.recorded_at as at, r.source into v_vol
  from data.tank_readings r
  where r.tank_id = p_tank and r.volume is not null order by r.recorded_at desc, r.created_at desc limit 1;
  select r.pressure as value, r.recorded_at as at into v_prs
  from data.tank_readings r
  where r.tank_id = p_tank and r.pressure is not null and r.recorded_at > now() - interval '7 days'
  order by r.recorded_at desc, r.created_at desc limit 1;
  select r.temperature as value, r.recorded_at as at into v_tmp
  from data.tank_readings r
  where r.tank_id = p_tank and r.temperature is not null and r.recorded_at > now() - interval '7 days'
  order by r.recorded_at desc, r.created_at desc limit 1;
  select r.water_mm as value, r.recorded_at as at into v_wat
  from data.tank_readings r
  where r.tank_id = p_tank and r.water_mm is not null and r.recorded_at > now() - interval '30 days'
  order by r.recorded_at desc, r.created_at desc limit 1;

  -- Hozirgi sarf tezligi: oxirgi 3 soatdagi sensor o'lchovlari (oxirgi qabuldan keyin)
  select r.volume as value, r.recorded_at as at into v_first
  from data.tank_readings r
  where r.tank_id = p_tank and r.source = 'device' and r.volume is not null
    and r.recorded_at >= greatest(
      now() - interval '3 hours',
      coalesce((select max(f.finished_at) from data.tank_refills f where f.tank_id = p_tank), '-infinity')
    )
  order by r.recorded_at limit 1;
  v_hours := extract(epoch from v_vol.at - v_first.at) / 3600;

  return jsonb_build_object(
    'last_at', v_last_at,
    'volume', v_vol.value,
    'volume_at', v_vol.at,
    'volume_source', v_vol.source,
    'percent', round(v_vol.value / v_tank.capacity * 100, 1),
    'pressure', v_prs.value,
    'pressure_at', v_prs.at,
    'temperature', v_tmp.value,
    'temperature_at', v_tmp.at,
    'water', v_wat.value,
    'water_at', v_wat.at,
    'has_device', v_has_key,
    'device_last_seen_at', v_seen,
    'rate_per_hour', case when v_hours >= 0.5 and v_vol.source = 'device'
      then round((v_first.value - v_vol.value) / v_hours, 2) end
  );
end;
$$;

create or replace function private.tank_volume_near(p_tank uuid, p_at timestamptz)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select r.volume
  from data.tank_readings r
  where r.tank_id = p_tank and r.volume is not null
    and r.recorded_at between p_at - interval '3 hours' and p_at + interval '3 hours'
  order by abs(extract(epoch from r.recorded_at - p_at))
  limit 1
$$;

-- Bir kunlik balans: kun boshidagi hajm + qabul − sotuv = kun oxirida bo'lishi kerak bo'lgan hajm.
-- Hamma rezervuarda kun boshi va oxirida (±3 soat) o'lchov bo'lsagina hisoblanadi.
create or replace function private.fuel_balance(p_fuel uuid, p_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with span as (
    select private.tashkent_day_start(p_day) as t_from, private.tashkent_day_start(p_day + 1) as t_to
  ),
  tanks as (
    select t.capacity, t.shape,
      private.tank_volume_near(t.id, s.t_from) as v_start,
      private.tank_volume_near(t.id, s.t_to) as v_end
    from public.fuel_tanks t, span s
    where t.fuel_category_id = p_fuel and t.is_active
  ),
  total as (
    select count(*) as n, count(v_start) as n_start, count(v_end) as n_end,
      sum(v_start) as v_start, sum(v_end) as v_end, sum(capacity) as capacity,
      bool_or(shape = 'cascade') as gas
    from tanks
  ),
  flow as (
    select
      coalesce((select sum(d.quantity) from public.fuel_deliveries d, span s
        where d.fuel_category_id = p_fuel and d.delivered_at >= s.t_from and d.delivered_at < s.t_to), 0) as came,
      coalesce((select sum(x.quantity) from public.fuel_transactions x, span s
        where x.fuel_category_id = p_fuel and x.sold_at >= s.t_from and x.sold_at < s.t_to), 0) as sold
  )
  select case when t.n > 0 and t.n_start = t.n and t.n_end = t.n and not t.gas then
    jsonb_build_object(
      'day', p_day, 'start', t.v_start, 'came', f.came, 'sold', f.sold,
      'expected', t.v_start + f.came - f.sold, 'measured', t.v_end,
      'diff', t.v_end - (t.v_start + f.came - f.sold), 'capacity', t.capacity
    ) end
  from total t, flow f
$$;

-- Yoqilg'i turlari bo'yicha: rezervuarlarda o'lchangan jami, hisobdagi qoldiq, necha kunga yetadi
create or replace function private.tank_fuels()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with today as (select private.tashkent_day_start(private.tashkent_date(now())) as t_from),
  tanks as (
    select t.fuel_category_id, t.capacity, t.shape, private.tank_state(t.id) as st
    from public.fuel_tanks t where t.is_active
  ),
  measured as (
    select k.fuel_category_id, count(*) as tanks, sum(k.capacity) as capacity,
      bool_or(k.shape = 'cascade') as gas,
      case when count(k.st ->> 'volume') = count(*) then sum((k.st ->> 'volume')::numeric) end as volume,
      min((k.st ->> 'volume_at')::timestamptz) as volume_at
    from tanks k group by 1
  ),
  rows as (
    select c.*, m.tanks, m.capacity as tanks_capacity, m.volume, m.volume_at, coalesce(m.gas, false) as gas,
      private.fuel_book_stock(c.id, now()) as book,
      (
        exists (select 1 from public.fuel_deliveries d where d.fuel_category_id = c.id)
        or exists (select 1 from public.fuel_stock_counts s where s.fuel_category_id = c.id)
      ) as has_book,
      coalesce((select sum(x.quantity) from public.fuel_transactions x, today
        where x.fuel_category_id = c.id and x.sold_at >= today.t_from), 0) as sold_today,
      coalesce((select sum(d.quantity) from public.fuel_deliveries d, today
        where d.fuel_category_id = c.id and d.delivered_at >= today.t_from), 0) as came_today,
      coalesce((select sum(x.quantity) from public.fuel_transactions x
        where x.fuel_category_id = c.id and x.sold_at >= now() - interval '7 days'), 0) / 7.0 as per_day
    from public.fuel_categories c
    left join measured m on m.fuel_category_id = c.id
    where c.is_active or m.tanks > 0
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'kind', r.kind, 'name_uz', r.name_uz, 'name_ru', r.name_ru, 'unit', r.unit,
    'color_slot', r.color_slot, 'price', r.price_per_unit,
    'tanks', coalesce(r.tanks, 0), 'gas', r.gas,
    'capacity', coalesce(r.tanks_capacity, r.tank_capacity),
    'measured', r.volume, 'measured_at', r.volume_at,
    'book', case when r.has_book then round(r.book, 3) end,
    'sold_today', r.sold_today, 'came_today', r.came_today,
    'per_day', round(r.per_day, 2),
    'days_left', case when r.per_day > 0 and coalesce(r.volume, case when r.has_book then r.book end) is not null
      then round(greatest(coalesce(r.volume, r.book), 0) / r.per_day, 1) end
  ) order by r.sort_order, r.name_uz), '[]'::jsonb)
  from rows r
$$;

-- Bitta rezervuarning hamma tekshiruvi: [{"code": "level", "status": "ok|warn|critical|unknown", "params": {...}}]
create or replace function private.tank_checks(p_tank uuid, p_state jsonb, p_fuel jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tank data.fuel_tanks%rowtype;
  v_out jsonb := '[]'::jsonb;
  v_seen timestamptz := (p_state ->> 'device_last_seen_at')::timestamptz;
  v_last timestamptz := (p_state ->> 'last_at')::timestamptz;
  v_percent numeric := (p_state ->> 'percent')::numeric;
  v_volume numeric := (p_state ->> 'volume')::numeric;
  v_pressure numeric := (p_state ->> 'pressure')::numeric;
  v_temperature numeric := (p_state ->> 'temperature')::numeric;
  v_water numeric := (p_state ->> 'water')::numeric;
  v_balance jsonb;
  v_diff numeric;
  v_limit numeric;
  v_status text;
  v_params jsonb;
  v_days integer;
  v_waiting integer;
  v_oldest timestamptz;
begin
  select * into v_tank from data.fuel_tanks where id = p_tank;

  -- 1) Ma'lumot kelyaptimi
  if (p_state ->> 'has_device')::boolean then
    v_status := case
      when v_seen is null then 'unknown'
      when v_seen < now() - interval '3 hours' then 'critical'
      when v_seen < now() - interval '30 minutes' then 'warn'
      else 'ok' end;
    v_params := jsonb_build_object('mode', 'device', 'since', v_seen,
      'minutes', floor(extract(epoch from now() - v_seen) / 60));
  else
    v_status := case when v_last is null then 'unknown' when v_last < now() - interval '26 hours' then 'warn' else 'ok' end;
    v_params := jsonb_build_object('mode', 'manual', 'since', v_last,
      'minutes', floor(extract(epoch from now() - v_last) / 60));
  end if;
  v_out := v_out || jsonb_build_object('code', 'data', 'status', v_status, 'params', v_params);

  -- 2) Daraja
  v_status := case
    when v_percent is null then 'unknown'
    when v_percent <= v_tank.min_percent / 2 then 'critical'
    when v_percent <= v_tank.min_percent then 'warn'
    when v_percent >= least(v_tank.max_percent + 3, 99.5) then 'critical'
    when v_percent >= v_tank.max_percent then 'warn'
    else 'ok' end;
  v_out := v_out || jsonb_build_object('code', 'level', 'status', v_status, 'params', jsonb_build_object(
    'percent', v_percent, 'volume', v_volume, 'min', v_tank.min_percent, 'max', v_tank.max_percent,
    'side', case when v_percent <= v_tank.min_percent then 'low' when v_percent >= v_tank.max_percent then 'high' end));

  -- 3) Bosim (chegara qo'yilgan bo'lsa)
  v_status := case
    when v_pressure is null or (v_tank.pressure_min is null and v_tank.pressure_max is null) then 'unknown'
    when v_pressure > v_tank.pressure_max then 'critical'
    when v_pressure < v_tank.pressure_min * 0.8 then 'critical'
    when v_pressure < v_tank.pressure_min then 'warn'
    else 'ok' end;
  v_out := v_out || jsonb_build_object('code', 'pressure', 'status', v_status, 'params', jsonb_build_object(
    'pressure', v_pressure, 'min', v_tank.pressure_min, 'max', v_tank.pressure_max,
    'side', case when v_pressure < v_tank.pressure_min then 'low' when v_pressure > v_tank.pressure_max then 'high' end));

  -- 4) Harorat
  v_status := case
    when v_temperature is null then 'unknown'
    when v_temperature >= 55 then 'critical'
    when v_temperature >= 45 or v_temperature <= -35 then 'warn'
    else 'ok' end;
  v_out := v_out || jsonb_build_object('code', 'temperature', 'status', v_status,
    'params', jsonb_build_object('temperature', v_temperature));

  if v_tank.shape <> 'cascade' then
    -- 5) Tubidagi suv
    v_status := case
      when v_water is null then 'unknown' when v_water >= 60 then 'critical' when v_water >= 30 then 'warn' else 'ok' end;
    v_out := v_out || jsonb_build_object('code', 'water', 'status', v_status, 'params', jsonb_build_object('water', v_water));

    -- 6) Kechagi balans: yo'qolgan yoki ortiqcha yoqilg'i
    v_balance := private.fuel_balance(v_tank.fuel_category_id, private.tashkent_date(now()) - 1);
    v_diff := (v_balance ->> 'diff')::numeric;
    v_limit := greatest((v_balance ->> 'capacity')::numeric * 0.01, 30);
    v_status := case
      when v_balance is null then 'unknown'
      when v_diff <= -3 * v_limit then 'critical'
      when abs(v_diff) >= v_limit then 'warn'
      else 'ok' end;
    v_out := v_out || jsonb_build_object('code', 'balance', 'status', v_status,
      'params', coalesce(v_balance, '{}'::jsonb));

    -- 7) O'lchangan hajm va hisobdagi qoldiq (bugungi sotuv hali kiritilmagan bo'lishi mumkin —
    --    bir kunlik sotuvgacha farq xato hisoblanmaydi)
    v_diff := (p_fuel ->> 'measured')::numeric - (p_fuel ->> 'book')::numeric;
    v_limit := greatest((p_fuel ->> 'capacity')::numeric * 0.02, 50);
    v_status := case
      when v_diff is null then 'unknown'
      when v_diff < -(v_limit + coalesce((p_fuel ->> 'per_day')::numeric, 0)) or v_diff > v_limit then 'warn'
      else 'ok' end;
    v_out := v_out || jsonb_build_object('code', 'book', 'status', v_status, 'params', jsonb_build_object(
      'measured', p_fuel -> 'measured', 'book', p_fuel -> 'book', 'diff', round(v_diff, 1)));

    -- 8) Sensor topgan, lekin tasdiqlanmagan qabul
    select count(*), min(r.finished_at) into v_waiting, v_oldest
    from data.tank_refills r where r.tank_id = p_tank and r.status = 'pending';
    v_out := v_out || jsonb_build_object('code', 'refill',
      'status', case when v_waiting > 0 then 'warn' else 'ok' end,
      'params', jsonb_build_object('count', v_waiting, 'since', v_oldest));
  end if;

  -- 9) Texnik ko'rik
  v_days := v_tank.inspection_due - private.tashkent_date(now());
  v_status := case when v_days is null then 'unknown' when v_days < 0 then 'critical' when v_days <= 14 then 'warn' else 'ok' end;
  v_out := v_out || jsonb_build_object('code', 'inspection', 'status', v_status,
    'params', jsonb_build_object('due', v_tank.inspection_due, 'days', v_days));
  return v_out;
end;
$$;

-- AI nazorat uchun: rezervuarlardagi muammolar ro'yxati (private.ai_run_checks_one chaqiradi)
create or replace function private.ai_tank_checks()
returns table (key text, kind text, severity text, entity_id uuid, params jsonb)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_fuels jsonb;
  v_fuel jsonb;
  v_base jsonb;
  v_check jsonb;
  v_code text;
  v_status text;
  t record;
  f record;
  d record;
begin
  -- Sensor quyish tugagandan keyin jim qolgan bo'lsa — qabulni yopamiz
  for f in
    select r.id from public.tank_refills r
    where r.status = 'filling' and r.finished_at < now() - interval '15 minutes'
  loop
    perform private.tank_refill_close(f.id);
  end loop;

  v_fuels := private.tank_fuels();
  for t in select * from public.fuel_tanks x where x.is_active order by x.sort_order, x.name loop
    select value into v_fuel from jsonb_array_elements(v_fuels) where value ->> 'id' = t.fuel_category_id::text;
    v_base := jsonb_build_object('tank', t.name, 'fuel', v_fuel -> 'name_uz', 'fuel_ru', v_fuel -> 'name_ru',
      'unit', v_fuel -> 'unit');
    for v_check in select value from jsonb_array_elements(private.tank_checks(t.id, private.tank_state(t.id), v_fuel)) loop
      v_code := v_check ->> 'code';
      v_status := v_check ->> 'status';
      continue when v_status not in ('warn', 'critical');
      params := v_base || (v_check -> 'params');
      entity_id := t.id;
      severity := v_status;
      case v_code
        when 'data' then
          kind := 'tank_silent';
          key := 'tank_silent:' || t.id;
          if params ->> 'mode' = 'manual' then severity := 'info'; end if;
        when 'level' then
          kind := case when params ->> 'side' = 'low' then 'tank_low' else 'tank_high' end;
          key := kind || ':' || t.id;
        when 'balance' then
          -- Yoqilg'i bo'yicha bitta topilma (rezervuar bir nechta bo'lsa ham)
          kind := 'tank_loss';
          key := 'tank_loss:' || t.fuel_category_id || ':' || (params ->> 'day');
        when 'book' then
          kind := 'tank_book';
          key := 'tank_book:' || t.fuel_category_id;
        when 'refill' then
          continue when (params ->> 'since')::timestamptz > now() - interval '2 hours';
          kind := 'refill_pending';
          key := 'refill_pending:' || t.id;
          severity := 'info';
        else
          kind := 'tank_' || v_code;
          key := kind || ':' || t.id;
      end case;
      return next;
    end loop;
  end loop;

  -- Hujjatdagidan kam kelgan yoqilg'i (oxirgi 7 kun)
  for d in
    select x.id, x.tank_id, x.quantity, x.document_quantity, x.delivered_at, c.name_uz, c.name_ru, c.unit,
      x.document_quantity - x.quantity as diff,
      round((x.document_quantity - x.quantity) / x.document_quantity * 100, 2) as pct,
      tk.name as tank
    from public.fuel_deliveries x
    join public.fuel_categories c on c.id = x.fuel_category_id
    left join public.fuel_tanks tk on tk.id = x.tank_id
    where x.delivered_at > now() - interval '7 days'
      and x.document_quantity - x.quantity > greatest(x.document_quantity * 0.005, 10)
  loop
    key := 'delivery_short:' || d.id;
    kind := 'delivery_short';
    severity := case when d.pct >= 2 then 'critical' else 'warn' end;
    entity_id := d.tank_id;
    params := jsonb_build_object('tank', d.tank, 'fuel', d.name_uz, 'fuel_ru', d.name_ru, 'unit', d.unit,
      'document', d.document_quantity, 'accepted', d.quantity, 'diff', d.diff, 'percent', d.pct, 'at', d.delivered_at);
    return next;
  end loop;
end;
$$;

-- Claude uchun rezervuarlar holati (shaxsiy ma'lumotsiz: odam va yetkazib beruvchi nomlari yo'q)
create or replace function private.ai_tank_snapshot()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_fuels jsonb := private.tank_fuels();
begin
  return jsonb_build_object(
    'fuels', v_fuels,
    'tanks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', t.name, 'fuel', f.value ->> 'name_uz', 'unit', f.value ->> 'unit', 'shape', t.shape,
        'placement', t.placement, 'capacity', t.capacity, 'min_percent', t.min_percent, 'max_percent', t.max_percent,
        'pressure_min', t.pressure_min, 'pressure_max', t.pressure_max,
        'state', s.state, 'checks', private.tank_checks(t.id, s.state, f.value)
      ) order by t.sort_order, t.name)
      from public.fuel_tanks t
      cross join lateral (select private.tank_state(t.id) as state) s
      left join lateral (
        select e.value from jsonb_array_elements(v_fuels) e where e.value ->> 'id' = t.fuel_category_id::text
      ) f on true
      where t.is_active
    ), '[]'::jsonb)
  );
end;
$$;

-- Avvalgi AI funksiyalariga qo'shamiz
create or replace function private.patch_function(p_signature text, p_old text, p_new text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  -- Windows'dan joylangan funksiyalarda satr oxiri CRLF bo'ladi — chr(13) olib tashlanadi
  v_def text := replace(pg_get_functiondef(p_signature::regprocedure), chr(13), '');
begin
  if position(p_new in v_def) > 0 then
    return;
  end if;
  if position(p_old in v_def) = 0 then
    raise exception 'PATCH_NOT_FOUND: % in %', p_old, p_signature;
  end if;
  execute replace(v_def, p_old, p_new);
end;
$$;

select private.patch_function(
  'private.ai_run_checks_one()',
  '  -- Endi topilmagan muammolar hal bo''lgan',
  '  for r in select * from private.ai_tank_checks() loop'
    || ' v_keys := v_keys || r.key;'
    || ' if private.ai_upsert(r.key, r.kind, r.severity, r.entity_id, r.params) then v_new := v_new + 1; end if;'
    || ' end loop;' || chr(10)
    || '  -- Endi topilmagan muammolar hal bo''lgan'
);
select private.patch_function(
  'private.ai_snapshot_one(text, date)',
  '''alerts'', coalesce((',
  '''tanks'', private.ai_tank_snapshot(), ''alerts'', coalesce(('
);

drop function private.patch_function(text, text, text);

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Panel uchun so'rovlar
-- ────────────────────────────────────────────────────────────────────────────

-- Rezervuar paneli: hammasi bitta so'rovda
create or replace function public.tank_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_admin boolean := coalesce(private.user_role() = 'admin', false);
  v_fuels jsonb;
begin
  if not (private.can('fuel', 'view') or private.can('kassa', 'view')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  v_fuels := private.tank_fuels();
  return jsonb_build_object(
    'now', now(),
    'fuels', v_fuels,
    'tanks', coalesce((
      select jsonb_agg(
        to_jsonb(t) - 'branch_id' - 'created_by' - 'created_at' - 'updated_at'
        || jsonb_build_object(
          'state', s.state,
          'checks', private.tank_checks(t.id, s.state, f.value),
          'key_hint', case when v_admin then (select k.key_hint from private.tank_device_keys k where k.tank_id = t.id) end
        )
        order by t.is_active desc, t.sort_order, t.name
      )
      from public.fuel_tanks t
      cross join lateral (select private.tank_state(t.id) as state) s
      left join lateral (
        select e.value from jsonb_array_elements(v_fuels) e where e.value ->> 'id' = t.fuel_category_id::text
      ) f on true
    ), '[]'::jsonb),
    'refills', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'tank_id', r.tank_id, 'status', r.status, 'started_at', r.started_at,
        'finished_at', r.finished_at, 'volume_before', r.volume_before, 'volume_after', r.volume_after,
        'quantity', r.quantity
      ) order by r.finished_at desc)
      from public.tank_refills r where r.status in ('filling', 'pending')
    ), '[]'::jsonb),
    'alerts', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'kind', a.kind, 'severity', a.severity, 'entity_id', a.entity_id, 'params', a.params,
        'first_seen_at', a.first_seen_at, 'last_seen_at', a.last_seen_at, 'explanation', a.explanation
      ) order by array_position(array['critical', 'warn', 'info'], a.severity), a.first_seen_at desc)
      from public.ai_alerts a
      where a.resolved_at is null
        and (a.kind like 'tank\_%' or a.kind in ('refill_pending', 'delivery_short', 'stock_low'))
    ), '[]'::jsonb),
    'report', (
      select jsonb_build_object('content', x.content, 'model', x.model, 'created_at', x.created_at,
        'created_by_name', p.full_name)
      from public.ai_tank_reports x left join public.profiles p on p.id = x.created_by
      order by x.created_at desc limit 1
    )
  );
end;
$$;

-- Grafik uchun tarix: oraliq ko'pi bilan 160 bo'lakka bo'linadi, har bo'lakning oxirgi qiymati
create or replace function public.tank_history(p_tank_id uuid, p_from timestamptz, p_to timestamptz)
returns table (at timestamptz, volume numeric, pressure numeric, temperature numeric, water numeric)
language sql
stable
set search_path = ''
as $$
  with step as (
    select greatest(extract(epoch from p_to - p_from) / 160, 60) as seconds
  )
  select
    max(r.recorded_at),
    (array_agg(r.volume order by r.recorded_at desc) filter (where r.volume is not null))[1],
    (array_agg(r.pressure order by r.recorded_at desc) filter (where r.pressure is not null))[1],
    (array_agg(r.temperature order by r.recorded_at desc) filter (where r.temperature is not null))[1],
    (array_agg(r.water_mm order by r.recorded_at desc) filter (where r.water_mm is not null))[1]
  from public.tank_readings r, step
  where r.tank_id = p_tank_id and r.recorded_at >= p_from and r.recorded_at < p_to
  group by floor(extract(epoch from r.recorded_at - p_from) / step.seconds)
  order by 1
$$;

-- "Hozir tekshirish": yoqilg'i bo'limini ko'radigan har kim (natija — faqat soni)
create or replace function public.tank_check_now()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.can('fuel', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if private.current_branch() is null then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  return private.ai_run_checks_one();
end;
$$;

-- "AI tekshirsin": Claude uchun ma'lumot (bitta shoxobchaga kuniga 10 tagacha hisobot — Claude pullik)
create or replace function public.tank_ai_context()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_branch uuid := private.current_branch();
begin
  if auth.uid() is null or not private.can('fuel', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_branch is null then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.fuel_tanks t where t.is_active) then
    raise exception 'TANKS_EMPTY' using errcode = '22023';
  end if;
  if (
    select count(*) from public.ai_tank_reports r where r.created_at >= private.tashkent_day_start(v_today)
  ) >= 10 then
    raise exception 'AI_TANK_LIMIT' using errcode = 'P0001';
  end if;
  perform private.ai_run_checks_one();
  return jsonb_build_object(
    'branch', (select b.name_uz from public.branches b where b.id = v_branch),
    'now', now(),
    'state', private.ai_tank_snapshot(),
    'balance_last_7_days', coalesce((
      select jsonb_agg(b.value || jsonb_build_object('fuel', c.name_uz, 'unit', c.unit) order by g.n)
      from generate_series(1, 7) as g (n)
      cross join public.fuel_categories c
      cross join lateral (select private.fuel_balance(c.id, v_today - g.n) as value) b
      where b.value is not null
    ), '[]'::jsonb),
    'deliveries_last_14_days', coalesce((
      select jsonb_agg(jsonb_build_object(
        'fuel', c.name_uz, 'unit', c.unit, 'tank', t.name, 'at', d.delivered_at, 'method', d.entry_method,
        'accepted', d.quantity, 'document', d.document_quantity, 'before', d.volume_before, 'after', d.volume_after,
        'cost_entered', coalesce(d.total_cost, d.unit_cost) is not null
      ) order by d.delivered_at desc)
      from public.fuel_deliveries d
      join public.fuel_categories c on c.id = d.fuel_category_id
      left join public.fuel_tanks t on t.id = d.tank_id
      where d.delivered_at > now() - interval '14 days'
    ), '[]'::jsonb),
    'waiting_refills', coalesce((
      select jsonb_agg(jsonb_build_object('tank', t.name, 'quantity', r.quantity, 'at', r.finished_at, 'status', r.status))
      from public.tank_refills r join public.fuel_tanks t on t.id = r.tank_id
      where r.status in ('filling', 'pending')
    ), '[]'::jsonb),
    'open_alerts', coalesce((
      select jsonb_agg(jsonb_build_object('kind', a.kind, 'severity', a.severity, 'params', a.params, 'since', a.first_seen_at))
      from public.ai_alerts a
      where a.resolved_at is null
        and (a.kind like 'tank\_%' or a.kind in ('refill_pending', 'delivery_short', 'stock_low'))
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.tank_ai_save(p_content jsonb, p_model text default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not private.can('fuel', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if private.current_branch() is null then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  if (
    select count(*) from public.ai_tank_reports r
    where r.created_at >= private.tashkent_day_start(private.tashkent_date(now()))
  ) >= 10 then
    raise exception 'AI_TANK_LIMIT' using errcode = 'P0001';
  end if;
  insert into data.ai_tank_reports (branch_id, content, model, created_by)
  values (private.current_branch(), p_content, left(p_model, 80), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- Kassa: kolonka qurilmasidan olingan hisoblagich va oxirgi kiritishdan beri quyilgan hajm
create or replace function public.pump_meters()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can('kassa', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'pump_id', p.id, 'meter', m.meter_total, 'meter_at', m.recorded_at,
      'volume', v.volume, 'volume_at', v.last_at, 'since', s.since
    ))
    from public.pumps p
    cross join lateral (
      select greatest(
        (select max(x.sold_at) from public.fuel_transactions x where x.pump_id = p.id),
        private.tashkent_day_start(private.tashkent_date(now()))
      ) as since
    ) s
    left join lateral (
      select r.meter_total, r.recorded_at from public.pump_readings r
      where r.pump_id = p.id and r.source = 'device' and r.meter_total is not null
      order by r.recorded_at desc limit 1
    ) m on true
    left join lateral (
      select sum(r.volume) as volume, max(r.recorded_at) as last_at from public.pump_readings r
      where r.pump_id = p.id and r.source = 'device' and r.volume is not null and r.recorded_at > s.since
    ) v on true
    where p.is_active and (m.meter_total is not null or v.volume is not null)
  ), '[]'::jsonb);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Boshlang'ich rezervuarlar: sig'imi yozilgan yoqilg'i turlari uchun bittadan
-- ────────────────────────────────────────────────────────────────────────────

insert into data.fuel_tanks (branch_id, name, fuel_category_id, shape, capacity, max_percent, pressure_max, sort_order)
select c.branch_id, left(c.name_uz, 48) || ' rezervuari', c.id,
  case when c.kind = 'methane' then 'cascade' else 'horizontal' end,
  c.tank_capacity,
  case when c.kind = 'propane' then 85 else 95 end,
  case when c.kind = 'methane' then 250 end,
  c.sort_order
from data.fuel_categories c
where c.tank_capacity > 0 and c.tank_capacity <= 10000000
  and not exists (select 1 from data.fuel_tanks t where t.branch_id = c.branch_id)
on conflict do nothing;

-- ────────────────────────────────────────────────────────────────────────────
-- 9. Funksiyalarga ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.guard_fuel_tank() from public, anon, authenticated;
revoke all on function private.tanks_capacity(uuid) from public, anon, authenticated;
revoke all on function private.keep_tank_capacity() from public, anon, authenticated;
revoke all on function private.sync_tank_capacity() from public, anon, authenticated;
revoke all on function private.guard_tank_reading() from public, anon, authenticated;
revoke all on function private.same_refill(timestamptz, timestamptz, numeric, timestamptz, numeric)
  from public, anon, authenticated;
revoke all on function private.guard_delivery_tank() from public, anon, authenticated;
revoke all on function private.sync_refill_status() from public, anon, authenticated;
revoke all on function private.tank_refill_close(uuid) from public, anon, authenticated;
revoke all on function private.tank_refill_step(uuid, numeric, timestamptz) from public, anon, authenticated;
revoke all on function private.tank_state(uuid) from public, anon, authenticated;
revoke all on function private.tank_volume_near(uuid, timestamptz) from public, anon, authenticated;
revoke all on function private.fuel_balance(uuid, date) from public, anon, authenticated;
revoke all on function private.tank_fuels() from public, anon, authenticated;
revoke all on function private.tank_checks(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke all on function private.ai_tank_checks() from public, anon, authenticated;
revoke all on function private.ai_tank_snapshot() from public, anon, authenticated;
-- O'lchov triggeri chaqirgan odam nomidan ishlaydi — hajm formulalari unga ochiq bo'lishi kerak
revoke all on function private.tank_fraction(text, numeric) from public, anon;
revoke all on function private.tank_volume(text, numeric, numeric, numeric, numeric, numeric, numeric) from public, anon;
grant execute on function private.tank_fraction(text, numeric) to authenticated, service_role;
grant execute on function private.tank_volume(text, numeric, numeric, numeric, numeric, numeric, numeric)
  to authenticated, service_role;

revoke all on function public.tank_key_issue(uuid) from public, anon;
revoke all on function public.tank_key_revoke(uuid) from public, anon;
revoke all on function public.tank_refill_dismiss(uuid) from public, anon;
revoke all on function public.tank_overview() from public, anon;
revoke all on function public.tank_history(uuid, timestamptz, timestamptz) from public, anon;
revoke all on function public.tank_check_now() from public, anon;
revoke all on function public.tank_ai_context() from public, anon;
revoke all on function public.tank_ai_save(jsonb, text) from public, anon;
revoke all on function public.pump_meters() from public, anon;
grant execute on function public.tank_key_issue(uuid) to authenticated, service_role;
grant execute on function public.tank_key_revoke(uuid) to authenticated, service_role;
grant execute on function public.tank_refill_dismiss(uuid) to authenticated, service_role;
grant execute on function public.tank_overview() to authenticated, service_role;
grant execute on function public.tank_history(uuid, timestamptz, timestamptz) to authenticated, service_role;
grant execute on function public.tank_check_now() to authenticated, service_role;
grant execute on function public.tank_ai_context() to authenticated, service_role;
grant execute on function public.tank_ai_save(jsonb, text) to authenticated, service_role;
grant execute on function public.pump_meters() to authenticated, service_role;
-- Sensor tizimga kirmaydi (anon): uni faqat kalit himoya qiladi
revoke all on function public.tank_ingest(text, jsonb) from public;
grant execute on function public.tank_ingest(text, jsonb) to anon, authenticated, service_role;

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
