-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — H bosqich: bir nechta shoxobcha, har birining ma'lumoti alohida
--
-- Nima qiladi:
--   1) Asosiy shoxobcha: bazada hali shoxobcha bo'lmasa — stansiya nomi bilan yaratiladi.
--      Hozirgi barcha ma'lumotlar (sotuvlar, kassa, kolonkalar, kameralar ...) shunga tegishli bo'ladi.
--   2) Ish jadvallari "data" sxemasiga ko'chadi va har biriga branch_id (shoxobcha) qo'shiladi.
--      public'da xuddi shu nomli "ko'rinish" (view) qoladi: u faqat tanlangan shoxobchaning
--      qatorlarini ko'rsatadi va yangi qatorga shu shoxobchani o'zi yozadi. Shuning uchun sayt,
--      hisobotlar va avvalgi funksiyalar o'zgarishsiz ishlaydi — lekin har biri faqat o'z
--      shoxobchasini ko'radi.
--   3) Xodim ↔ shoxobcha (branch_staff): admin qaysi xodim qaysi shoxobchada ishlashini belgilaydi.
--      Admin va ega — hamma shoxobchaga kiradi. Kirishda xodim shoxobchani tanlaydi
--      (select_branch), keyin tizim faqat o'sha shoxobchani ko'rsatadi.
--   4) Qurilmalar (kolonka, kamera, terminal) kaliti qaysi shoxobchaniki bo'lsa, ma'lumot o'shanga yoziladi.
--      Kunni yopish va AI tekshiruvlari har bir shoxobcha uchun alohida ishlaydi.
--   5) AI'ga savol berish (ai_questions) va shoxobchalarni solishtirish (branches_overview).
--
-- Qanday ishga tushiriladi: oldingi migratsiyalardan KEYIN, Supabase → SQL Editor →
--   shu faylni to'liq joylab → Run. Bir marta ishga tushiriladi.
-- ════════════════════════════════════════════════════════════════════════════

begin;

create schema if not exists data;
comment on schema data is 'Shoxobchalarga bo''lingan ish jadvallari (API faqat public''dagi ko''rinishlar orqali ko''radi)';
revoke all on schema data from public, anon;
grant usage on schema data to authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Asosiy shoxobcha
-- ────────────────────────────────────────────────────────────────────────────

insert into public.branches (name_uz, name_ru, address_uz, phone, is_main)
select left(btrim(s.station_name), 80), left(btrim(s.station_name), 80), s.address, s.phone, true
from public.station_settings s
where s.id = 1 and not exists (select 1 from public.branches);

insert into public.branches (name_uz, name_ru, is_main)
select 'Asosiy shoxobcha', 'Основной филиал', true
where not exists (select 1 from public.branches);

update public.branches set is_main = true
where id = (select b.id from public.branches b order by b.sort_order, b.created_at limit 1)
  and not exists (select 1 from public.branches b where b.is_main);

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Xodim ↔ shoxobcha va tanlangan shoxobcha
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.branch_staff (
  branch_id uuid not null references public.branches (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (branch_id, user_id)
);
comment on table public.branch_staff is 'Qaysi xodim qaysi shoxobchada ishlaydi (admin va ega — hammasida)';
create index if not exists branch_staff_user_idx on public.branch_staff (user_id);

create or replace trigger branch_staff_audit after insert or update or delete on public.branch_staff
  for each row execute function private.write_audit_log();

-- Kirishda tanlangan shoxobcha (profilga yozilmaydi — har kirishda faollik jurnali to'lmasin)
create table if not exists private.branch_choice (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  branch_id uuid not null references public.branches (id) on delete cascade,
  updated_at timestamptz not null default now()
);

-- Asosiy shoxobcha (bo'lmasa — birinchisi)
create or replace function private.main_branch()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.id from public.branches b order by b.is_main desc, b.sort_order, b.created_at limit 1
$$;

-- Bu odam shu shoxobchaga kira oladimi
create or replace function private.branch_allowed(p_user uuid, p_branch uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user is not null and p_branch is not null
    and exists (select 1 from public.branches b where b.id = p_branch)
    and exists (
      select 1 from public.profiles p
      where p.id = p_user
        and p.is_active
        and (
          p.role in ('admin', 'owner')
          or exists (
            select 1 from public.branch_staff s where s.user_id = p_user and s.branch_id = p_branch
          )
        )
    )
$$;

-- Hozirgi so'rov qaysi shoxobcha uchun:
--   1) bazaning o'z funksiyalari qo'ygan "app.branch_id" (qurilma, server vazifasi) —
--      tizimga kirgan odam uchun faqat o'zi kira oladigan shoxobcha bo'lsa;
--   2) qurilma yoki server (tizimga kirmagan) — asosiy shoxobcha;
--   3) odam kirishda tanlagani; bo'lmasa — kira oladigan birinchisi; umuman bo'lmasa — null.
create or replace function private.current_branch()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_setting text := nullif(current_setting('app.branch_id', true), '');
  v_uid uuid := auth.uid();
  v_branch uuid;
begin
  if v_setting is not null then
    v_branch := v_setting::uuid;
    if v_uid is null or private.branch_allowed(v_uid, v_branch) then
      return v_branch;
    end if;
  end if;
  if v_uid is null then
    return private.main_branch();
  end if;
  select c.branch_id into v_branch from private.branch_choice c where c.user_id = v_uid;
  if v_branch is not null and private.branch_allowed(v_uid, v_branch) then
    return v_branch;
  end if;
  select b.id into v_branch
  from public.branches b
  where private.branch_allowed(v_uid, b.id)
  order by b.is_main desc, b.sort_order, b.created_at
  limit 1;
  return v_branch;
end;
$$;

-- Bazaning o'z funksiyalari ichida shoxobchani almashtirish (tranzaksiya oxirigacha)
create or replace function private.use_branch(p_branch uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_branch is null then
    perform set_config('app.branch_id', '', true);
    return private.current_branch();
  end if;
  if not exists (select 1 from public.branches b where b.id = p_branch) then
    raise exception 'BRANCH_NOT_FOUND' using errcode = 'P0002';
  end if;
  if auth.uid() is not null and not private.branch_allowed(auth.uid(), p_branch) then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  perform set_config('app.branch_id', p_branch::text, true);
  return p_branch;
end;
$$;

-- Hozir bor xodimlar — asosiy shoxobchada
insert into public.branch_staff (branch_id, user_id)
select private.main_branch(), p.id
from public.profiles p
where p.role not in ('admin', 'owner')
on conflict do nothing;

-- Shoxobcha bitta bo'lsa, yangi xodim avtomatik o'shanga biriktiriladi
create or replace function private.profile_default_branch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role not in ('admin', 'owner') and (select count(*) from public.branches) = 1 then
    insert into public.branch_staff (branch_id, user_id)
    select b.id, new.id from public.branches b
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create or replace trigger profiles_default_branch after insert on public.profiles
  for each row execute function private.profile_default_branch();

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Ish jadvallari → data sxemasi + branch_id + public'da ko'rinish
-- ────────────────────────────────────────────────────────────────────────────

-- Shoxobcha o'chirilganda: sozlamalar (yoqilg'i turlari, kolonka, kamera ...) birga o'chadi;
-- sotuv, kassa, hisobot kabi yozuvlar bo'lsa — shoxobchani o'chirib bo'lmaydi.
create table if not exists private.branch_tables (
  name text primary key,
  on_branch_delete text not null check (on_branch_delete in ('cascade', 'restrict'))
);
insert into private.branch_tables (name, on_branch_delete) values
  ('employees', 'cascade'),
  ('shifts', 'restrict'),
  ('fuel_categories', 'cascade'),
  ('vehicles', 'restrict'),
  ('fuel_transactions', 'restrict'),
  ('fuel_deliveries', 'restrict'),
  ('income', 'restrict'),
  ('expenses', 'restrict'),
  ('cash_records', 'restrict'),
  ('camera_events', 'restrict'),
  ('reports', 'restrict'),
  ('fuel_stock_counts', 'restrict'),
  ('daily_closings', 'restrict'),
  ('pumps', 'cascade'),
  ('pump_readings', 'restrict'),
  ('pump_access', 'cascade'),
  ('terminal_payments', 'restrict'),
  ('terminal_zreports', 'restrict'),
  ('terminal_bank_arrivals', 'restrict'),
  ('cameras', 'cascade'),
  ('terminal_sources', 'cascade'),
  ('terminal_transactions', 'restrict'),
  ('ai_alerts', 'cascade'),
  ('ai_summaries', 'cascade'),
  ('weather_readings', 'cascade')
on conflict (name) do nothing;

do $move$
declare
  t record;
  v_main uuid := private.main_branch();
begin
  for t in select name, on_branch_delete from private.branch_tables order by name loop
    -- Jadval hali public'da bo'lsa — data'ga ko'chiramiz (indeks, trigger, RLS birga ko'chadi)
    if exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relname = t.name and c.relkind = 'r'
    ) then
      execute format('alter table public.%I set schema data', t.name);
    end if;

    -- weather_readings'da branch_id avvaldan bor (bo'sh bo'lishi mumkin edi)
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'data' and table_name = t.name and column_name = 'branch_id'
    ) then
      execute format(
        'alter table data.%I add column branch_id uuid references public.branches (id) on delete %s',
        t.name, t.on_branch_delete
      );
    end if;
    execute format('update data.%I set branch_id = $1 where branch_id is null', t.name) using v_main;
    execute format('alter table data.%I alter column branch_id set not null', t.name);
    execute format('alter table data.%I alter column branch_id set default private.current_branch()', t.name);
    execute format('create index if not exists %I on data.%I (branch_id)', t.name || '_branch_idx', t.name);
    execute format('revoke truncate, references, trigger on data.%I from anon, authenticated', t.name);
    execute format('revoke all on data.%I from anon', t.name);
  end loop;
end
$move$;

-- Bir xil nom/kun/kalit endi faqat bitta shoxobcha ichida takrorlanmaydi (nomlari o'sha-o'sha)
do $uniq$
declare
  u record;
begin
  for u in
    select * from (values
      ('ai_alerts', 'ai_alerts_key_key', 'branch_id, key'),
      ('ai_summaries', 'ai_summaries_day_key', 'branch_id, day'),
      ('cameras', 'cameras_name_key', 'branch_id, name'),
      ('daily_closings', 'daily_closings_day_key', 'branch_id, day'),
      ('employees', 'employees_profile_id_key', 'branch_id, profile_id'),
      ('fuel_categories', 'fuel_categories_name_uz_key', 'branch_id, name_uz'),
      ('pumps', 'pumps_name_key', 'branch_id, name'),
      ('terminal_sources', 'terminal_sources_name_key', 'branch_id, name'),
      ('terminal_transactions', 'terminal_transactions_dedup_key_key', 'branch_id, dedup_key'),
      ('terminal_zreports', 'terminal_zreports_day_kind_key', 'branch_id, day, kind')
    ) as list (tbl, con, cols)
  loop
    if exists (
      select 1 from pg_constraint c
      where c.conname = u.con and c.conrelid = format('data.%I', u.tbl)::regclass
        and pg_get_constraintdef(c.oid) like 'UNIQUE (branch_id,%'
    ) then
      continue;
    end if;
    if exists (
      select 1 from pg_constraint c
      where c.conname = u.con and c.conrelid = format('data.%I', u.tbl)::regclass
    ) then
      execute format('alter table data.%I drop constraint %I', u.tbl, u.con);
    else
      execute format('drop index if exists data.%I', u.con);
    end if;
    execute format('alter table data.%I add constraint %I unique (%s)', u.tbl, u.con, u.cols);
  end loop;
end
$uniq$;

-- AI'ga berilgan savollar va javoblar (har kim o'zinikini ko'radi; admin va ega — hammasini)
create table if not exists data.ai_questions (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  user_id uuid default auth.uid() references public.profiles (id) on delete set null,
  question text not null check (char_length(btrim(question)) between 2 and 1000),
  answer text not null check (char_length(answer) between 1 and 8000),
  lang text not null default 'uz' check (lang in ('uz', 'ru')),
  model text check (model is null or char_length(model) <= 80),
  created_at timestamptz not null default now()
);
comment on table data.ai_questions is 'AI''ga berilgan savollar va javoblar';
create index if not exists ai_questions_branch_idx on data.ai_questions (branch_id, user_id, created_at desc);
create index if not exists ai_questions_user_day_idx on data.ai_questions (user_id, created_at);
alter table data.ai_questions enable row level security;
drop policy if exists "ai_questions_select" on data.ai_questions;
create policy "ai_questions_select" on data.ai_questions for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_role('admin', 'owner')));
drop policy if exists "ai_questions_delete" on data.ai_questions;
create policy "ai_questions_delete" on data.ai_questions for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on data.ai_questions from public, anon, authenticated;
grant select, delete on data.ai_questions to authenticated;
grant all on data.ai_questions to service_role;
insert into private.branch_tables (name, on_branch_delete) values ('ai_questions', 'cascade')
on conflict (name) do nothing;

-- public'dagi ko'rinishlar: faqat hozirgi shoxobcha; yangi qatorga shoxobcha o'zi yoziladi;
-- boshqa shoxobchaga qator qo'shish yoki ko'chirish mumkin emas (check option)
do $views$
declare
  t record;
  g record;
begin
  for t in select name from private.branch_tables order by name loop
    execute format(
      'create or replace view public.%1$I with (security_invoker = true) as '
      'select * from data.%1$I where branch_id = (select private.current_branch()) '
      'with local check option',
      t.name
    );
    execute format(
      'alter view public.%I alter column branch_id set default private.current_branch()', t.name
    );
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t.name);
    -- Ko'rinishga jadvaldagi ruxsatlarning o'zi beriladi
    for g in
      select a.privilege_type, r.rolname
      from pg_class c
      cross join lateral aclexplode(c.relacl) a
      join pg_roles r on r.oid = a.grantee
      where c.oid = format('data.%I', t.name)::regclass
        and r.rolname in ('authenticated', 'service_role')
        and a.privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE')
    loop
      execute format('grant %s on public.%I to %I', g.privilege_type, t.name, g.rolname);
    end loop;
  end loop;
end
$views$;

-- Qoldiq ko'rinishi endi shoxobchadagi yoqilg'i turlari bo'yicha
create or replace view public.fuel_stock
with (security_invoker = true)
as
select
  c.id as fuel_category_id,
  private.fuel_book_stock(c.id, 'infinity'::timestamptz) as stock,
  (
    select max(s.counted_at) from public.fuel_stock_counts s where s.fuel_category_id = c.id
  ) as last_counted_at
from public.fuel_categories c;
-- Eski standart ruxsatlardan qolgan keraksizlari
revoke all on public.fuel_stock from anon;
revoke truncate, references, trigger on public.fuel_stock from authenticated, service_role;

-- Yangi shoxobchaga asosiy shoxobchadagi yoqilg'i turlari (nomi, narxi, rangi) nusxalanadi
create or replace function private.branch_seed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from uuid;
begin
  select b.id into v_from
  from public.branches b
  where b.id <> new.id
  order by b.is_main desc, b.sort_order, b.created_at
  limit 1;
  if v_from is not null then
    insert into data.fuel_categories (
      branch_id, kind, name_uz, name_ru, unit, price_per_unit, color_slot, sort_order, is_active
    )
    select new.id, f.kind, f.name_uz, f.name_ru, f.unit, f.price_per_unit, f.color_slot, f.sort_order, f.is_active
    from data.fuel_categories f
    where f.branch_id = v_from
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create or replace trigger branches_seed after insert on public.branches
  for each row execute function private.branch_seed();

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Avvalgi funksiyalarni shoxobchaga moslash
-- ────────────────────────────────────────────────────────────────────────────

-- Funksiya matnidagi bir bo'lakni almashtiradi (faqat shu migratsiya uchun yordamchi)
create or replace function private.patch_function(p_signature text, p_old text, p_new text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_def text := pg_get_functiondef(p_signature::regprocedure);
begin
  if position(p_old in v_def) = 0 then
    if position(p_new in v_def) > 0 then
      return;
    end if;
    raise exception 'PATCH_NOT_FOUND: % in %', p_old, p_signature;
  end if;
  execute replace(v_def, p_old, p_new);
end;
$$;

select private.patch_function(
  'private.close_day(date, uuid)', 'on conflict (day)', 'on conflict (branch_id, day)'
);
-- Topilma to'g'ridan-to'g'ri jadvalga (ko'rinish orqali "yangi yozuvmi" belgisi — xmax — ko'rinmaydi)
select private.patch_function(
  'private.ai_upsert(text, text, text, uuid, jsonb)',
  'insert into public.ai_alerts as a (key, kind,',
  'insert into data.ai_alerts as a (branch_id, key, kind,'
);
select private.patch_function(
  'private.ai_upsert(text, text, text, uuid, jsonb)',
  'values (p_key, p_kind,',
  'values (private.current_branch(), p_key, p_kind,'
);
select private.patch_function(
  'private.ai_upsert(text, text, text, uuid, jsonb)', 'on conflict (key)', 'on conflict (branch_id, key)'
);
select private.patch_function(
  'private.terminal_add(jsonb, integer, text, uuid, text, text)',
  'on conflict (dedup_key)', 'on conflict (branch_id, dedup_key)'
);
-- Mijoz hamma shoxobchadagi tashriflarini ko'radi
select private.patch_function('public.customer_dashboard()', 'public.vehicles ', 'data.vehicles ');
select private.patch_function(
  'public.customer_dashboard()', 'public.fuel_transactions ', 'data.fuel_transactions '
);
select private.patch_function(
  'public.customer_dashboard()', 'public.fuel_categories ', 'data.fuel_categories '
);
select private.patch_function('public.admin_customers()', 'public.vehicles ', 'data.vehicles ');
-- Havo harorati — shu shoxobchaniki
select private.patch_function(
  'private.air_temperature_at(timestamptz)',
  'where w.observed_at between',
  'where w.branch_id = (select private.current_branch()) and w.observed_at between'
);

drop function private.patch_function(text, text, text);

-- Kunni yopish: har bir shoxobcha alohida
create or replace function private.close_day_all(p_day date)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_prev text := current_setting('app.branch_id', true);
  v_count integer := 0;
  b record;
begin
  for b in select br.id from public.branches br order by br.is_main desc, br.sort_order, br.created_at loop
    perform set_config('app.branch_id', b.id::text, true);
    perform private.close_day(p_day, null);
    v_count := v_count + 1;
  end loop;
  perform set_config('app.branch_id', coalesce(v_prev, ''), true);
  return v_count;
end;
$$;

-- Qurilma funksiyalari: kalit qaysi shoxobchaniki bo'lsa, o'sha shoxobchada ishlaydi.
-- Eski funksiya private.<nom>_one bo'lib qoladi, yangisi avval shoxobchani tanlaydi.
do $rename$
begin
  if to_regprocedure('private.pump_ingest_one(text, jsonb)') is null then
    alter function public.pump_ingest(text, jsonb) rename to pump_ingest_one;
    alter function public.pump_ingest_one(text, jsonb) set schema private;
  end if;
  if to_regprocedure('private.camera_ingest_one(text, jsonb)') is null then
    alter function public.camera_ingest(text, jsonb) rename to camera_ingest_one;
    alter function public.camera_ingest_one(text, jsonb) set schema private;
  end if;
  if to_regprocedure('private.camera_key_check_one(text)') is null then
    alter function public.camera_key_check(text) rename to camera_key_check_one;
    alter function public.camera_key_check_one(text) set schema private;
  end if;
  if to_regprocedure('private.terminal_ingest_one(text, jsonb)') is null then
    alter function public.terminal_ingest(text, jsonb) rename to terminal_ingest_one;
    alter function public.terminal_ingest_one(text, jsonb) set schema private;
  end if;
  if to_regprocedure('private.ai_snapshot_one(text, date)') is null then
    alter function public.ai_snapshot(text, date) rename to ai_snapshot_one;
    alter function public.ai_snapshot_one(text, date) set schema private;
  end if;
  if to_regprocedure('private.ai_run_checks_one()') is null then
    alter function private.ai_run_checks() rename to ai_run_checks_one;
  end if;
end
$rename$;

revoke all on function private.pump_ingest_one(text, jsonb) from public, anon, authenticated;
revoke all on function private.camera_ingest_one(text, jsonb) from public, anon, authenticated;
revoke all on function private.camera_key_check_one(text) from public, anon, authenticated;
revoke all on function private.terminal_ingest_one(text, jsonb) from public, anon, authenticated;
revoke all on function private.ai_snapshot_one(text, date) from public, anon, authenticated;
revoke all on function private.ai_run_checks_one() from public, anon, authenticated;

create or replace function private.key_hash(p_key text)
returns bytea
language sql
immutable
set search_path = ''
as $$
  select case when p_key is not null and char_length(p_key) between 20 and 200
    then sha256(convert_to(p_key, 'UTF8')) end
$$;

-- Qurilma kalitining shoxobchasi (topilmasa — hech narsa qilinmaydi, eski funksiya "kalit xato" deydi)
create or replace function private.use_device_branch(p_branch uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_branch is not null then
    perform set_config('app.branch_id', p_branch::text, true);
  end if;
end;
$$;

create or replace function public.pump_ingest(p_key text, p_readings jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.use_device_branch((
    select p.branch_id from private.pump_device_keys k
    join data.pumps p on p.id = k.pump_id
    where k.key_hash = private.key_hash(p_key)
  ));
  return private.pump_ingest_one(p_key, p_readings);
end;
$$;

create or replace function public.camera_ingest(p_key text, p_events jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.use_device_branch((
    select c.branch_id from private.camera_device_keys k
    join data.cameras c on c.id = k.camera_id
    where k.key_hash = private.key_hash(p_key)
  ));
  return private.camera_ingest_one(p_key, p_events);
end;
$$;

create or replace function public.camera_key_check(p_key text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.use_device_branch((
    select c.branch_id from private.camera_device_keys k
    join data.cameras c on c.id = k.camera_id
    where k.key_hash = private.key_hash(p_key)
  ));
  return private.camera_key_check_one(p_key);
end;
$$;

create or replace function public.terminal_ingest(p_key text, p_items jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.use_device_branch((
    select s.branch_id from private.terminal_source_keys k
    join data.terminal_sources s on s.id = k.source_id
    where k.key_hash = private.key_hash(p_key)
  ));
  return private.terminal_ingest_one(p_key, p_items);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. AI: har bir shoxobcha alohida
-- ────────────────────────────────────────────────────────────────────────────

-- Server vazifasi: hamma shoxobchalarni tekshiradi (tizimga kirgan odam — faqat o'zinikilarni)
create or replace function private.ai_run_checks()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_prev text := current_setting('app.branch_id', true);
  v_uid uuid := auth.uid();
  v_one jsonb;
  v_branches integer := 0;
  v_active integer := 0;
  v_new integer := 0;
  v_resolved integer := 0;
  b record;
begin
  for b in select br.id from public.branches br order by br.is_main desc, br.sort_order, br.created_at loop
    if v_uid is not null and not private.branch_allowed(v_uid, b.id) then
      continue;
    end if;
    perform set_config('app.branch_id', b.id::text, true);
    v_one := private.ai_run_checks_one();
    v_branches := v_branches + 1;
    v_active := v_active + coalesce((v_one ->> 'active')::integer, 0);
    v_new := v_new + coalesce((v_one ->> 'new')::integer, 0);
    v_resolved := v_resolved + coalesce((v_one ->> 'resolved')::integer, 0);
  end loop;
  perform set_config('app.branch_id', coalesce(v_prev, ''), true);
  return jsonb_build_object(
    'branches', v_branches, 'active', v_active, 'new', v_new, 'resolved', v_resolved, 'checked_at', now()
  );
end;
$$;

-- Sahifadagi "Hozir tekshirish" — faqat tanlangan shoxobcha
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
  if private.current_branch() is null then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  return private.ai_run_checks_one();
end;
$$;

-- Kim chaqiryapti: baza (maxfiy kalit) — hamma shoxobcha; odam — faqat tanlangani
create or replace function private.ai_is_tick(p_secret text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_secret is not null
    and char_length(p_secret) between 32 and 200
    and exists (select 1 from private.ai_config c where c.tick_secret = p_secret)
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
  v_branch uuid;
  v_tick boolean := private.ai_is_tick(p_secret);
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) > 50 then
    raise exception 'WEATHER_INVALID' using errcode = '22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    begin
      v_branch := coalesce(nullif(v_item ->> 'branch_id', '')::uuid, private.main_branch());
      -- Odam faqat o'zi kira oladigan shoxobchaning havosini yozadi
      if not v_tick and not private.branch_allowed(auth.uid(), v_branch) then
        continue;
      end if;
      insert into data.weather_readings (branch_id, observed_at, temperature, humidity, wind_speed)
      values (
        v_branch,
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
  return jsonb_build_object('saved', v_saved, 'checks', private.ai_run_checks());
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
declare
  v_tick boolean := private.ai_is_tick(p_secret);
  v_branch uuid := private.current_branch();
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'severity', a.severity,
      'params', a.params, 'since', a.first_seen_at, 'branch', a.branch_name))
    from (
      select a.*, b.name_uz as branch_name
      from data.ai_alerts a
      join public.branches b on b.id = a.branch_id
      where a.resolved_at is null and a.explanation is null
        and (v_tick or a.branch_id = v_branch)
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
  v_tick boolean := private.ai_is_tick(p_secret);
  v_branch uuid := private.current_branch();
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
    update data.ai_alerts
    set explanation = jsonb_build_object('uz', v_item ->> 'uz', 'ru', v_item ->> 'ru', 'model', p_model),
        explained_at = now()
    where id = (v_item ->> 'id')::uuid and resolved_at is null
      and (v_tick or branch_id = v_branch);
    if found then v_saved := v_saved + 1; end if;
  end loop;
  return v_saved;
end;
$$;

-- Kunning qisqa manzarasi — berilgan shoxobcha uchun (bo'lmasa — hozirgisi)
create or replace function public.ai_snapshot(p_secret text, p_day date default null, p_branch uuid default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_branch uuid;
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  v_branch := private.use_branch(p_branch);
  return private.ai_snapshot_one(p_secret, p_day) || jsonb_build_object(
    'branch', (select b.name_uz from public.branches b where b.id = v_branch),
    'branch_id', v_branch
  );
end;
$$;

-- Xulosa yozish kerak bo'lgan shoxobchalar:
--   baza (kalit) — kechqurun 21:00 dan keyin, bugun hali yozilmaganlar;
--   tugma (p_force) — tanlangan shoxobcha, oxirgi xulosadan 10 daqiqa o'tgan bo'lsa.
drop function if exists public.ai_summary_due(text, boolean);
create or replace function public.ai_summary_due(p_secret text default null, p_force boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_branch uuid;
begin
  if not private.ai_allowed(p_secret, 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_force then
    v_branch := private.current_branch();
    if v_branch is null or exists (
      select 1 from data.ai_summaries s
      where s.branch_id = v_branch and s.created_at > now() - interval '10 minutes'
    ) then
      return '[]'::jsonb;
    end if;
    return jsonb_build_array(v_branch);
  end if;
  if now() < private.tashkent_day_start(v_today) + interval '21 hours' then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(b.id order by b.is_main desc, b.sort_order, b.created_at)
    from public.branches b
    where (private.ai_is_tick(p_secret) or b.id = private.current_branch())
      and not exists (select 1 from data.ai_summaries s where s.branch_id = b.id and s.day = v_today)
  ), '[]'::jsonb);
end;
$$;

drop function if exists public.ai_summary_save(text, date, jsonb, text);
create or replace function public.ai_summary_save(
  p_secret text,
  p_day date,
  p_content jsonb,
  p_model text default null,
  p_branch uuid default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_branch uuid;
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
  v_branch := private.use_branch(p_branch);
  if v_branch is null then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  insert into data.ai_summaries (branch_id, day, content, model, created_by, created_at)
  values (v_branch, p_day, p_content, p_model, auth.uid(), now())
  on conflict (branch_id, day) do update
    set content = excluded.content, model = excluded.model, created_by = excluded.created_by,
        created_at = excluded.created_at;
end;
$$;

-- AI'ga savol: kerakli raqamlar (shaxsiy ma'lumotsiz) va oxirgi savol-javoblar.
-- Kuniga bir odamdan 30 tagacha savol (Claude pullik).
create or replace function public.ai_ask_context(p_question text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := private.tashkent_date(now());
  v_branch uuid := private.current_branch();
begin
  if v_uid is null or not private.can('ai', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_branch is null then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  if p_question is null or char_length(btrim(p_question)) not between 2 and 1000 then
    raise exception 'AI_QUESTION_INVALID' using errcode = '22023';
  end if;
  if (
    select count(*) from data.ai_questions q
    where q.user_id = v_uid and q.created_at >= private.tashkent_day_start(v_today)
  ) >= 30 then
    raise exception 'AI_ASK_LIMIT' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'branch', (select b.name_uz from public.branches b where b.id = v_branch),
    'today', private.ai_snapshot_one(null, v_today),
    'last_30_days', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', d ->> 'day',
        'vehicles', d -> 'vehicles',
        'fuel_total', d -> 'fuel_total',
        'income_total', d -> 'income_total',
        'expense_total', d -> 'expense_total',
        'fuels', d -> 'fuels'
      )), '[]'::jsonb)
      from jsonb_array_elements(private.finance_days(v_today - 29, v_today)) d
    ),
    'stock', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'fuel', f.name_uz, 'unit', f.unit, 'stock', round(s.stock, 1), 'price', f.price_per_unit
      )), '[]'::jsonb)
      from public.fuel_stock s join public.fuel_categories f on f.id = s.fuel_category_id
      where f.is_active
    ),
    'open_alerts', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'kind', a.kind, 'severity', a.severity, 'params', a.params, 'since', a.first_seen_at
      )), '[]'::jsonb)
      from public.ai_alerts a where a.resolved_at is null
    ),
    'history', (
      select coalesce(jsonb_agg(jsonb_build_object('q', h.question, 'a', h.answer) order by h.created_at), '[]'::jsonb)
      from (
        select q.question, q.answer, q.created_at from public.ai_questions q
        where q.user_id = v_uid order by q.created_at desc limit 4
      ) h
    )
  );
end;
$$;

create or replace function public.ai_ask_save(
  p_question text,
  p_answer text,
  p_lang text default 'uz',
  p_model text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not private.can('ai', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if private.current_branch() is null then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  insert into public.ai_questions (question, answer, lang, model, user_id)
  values (btrim(p_question), btrim(p_answer), coalesce(p_lang, 'uz'), p_model, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Kirish va shoxobcha tanlash
-- ────────────────────────────────────────────────────────────────────────────

-- Kirish sahifasidagi ro'yxat (faqat nomlari)
create or replace function public.login_branches()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object('id', b.id, 'name_uz', b.name_uz, 'name_ru', b.name_ru, 'is_main', b.is_main)
    order by b.is_main desc, b.sort_order, b.name_uz
  ), '[]'::jsonb)
  from public.branches b
$$;

-- Men kira oladigan shoxobchalar (hozirgisi belgilangan)
create or replace function public.my_branches()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_current uuid;
begin
  if v_uid is null then
    return '[]'::jsonb;
  end if;
  v_current := private.current_branch();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', b.id, 'name_uz', b.name_uz, 'name_ru', b.name_ru, 'is_main', b.is_main,
      'current', b.id = v_current
    ) order by b.is_main desc, b.sort_order, b.name_uz)
    from public.branches b
    where private.branch_allowed(v_uid, b.id)
  ), '[]'::jsonb);
end;
$$;

-- Shoxobchani tanlash (kirishda va yuqoridagi tugmadan). Mijoz yoki nofaol xodim uchun — hech narsa.
create or replace function public.select_branch(p_branch uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '28000';
  end if;
  if not exists (select 1 from public.profiles p where p.id = v_uid and p.is_active) then
    return null;
  end if;
  if p_branch is null or not private.branch_allowed(v_uid, p_branch) then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  insert into private.branch_choice (user_id, branch_id, updated_at)
  values (v_uid, p_branch, now())
  on conflict (user_id) do update set branch_id = excluded.branch_id, updated_at = excluded.updated_at;
  return p_branch;
end;
$$;

-- Admin (yoki ega): xodim qaysi shoxobchalarda ishlaydi
create or replace function public.admin_set_user_branches(p_user uuid, p_branches uuid[])
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_list uuid[] := coalesce(p_branches, '{}');
begin
  if not private.has_role('admin', 'owner') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from unnest(v_list) x where not exists (select 1 from public.branches b where b.id = x)
  ) then
    raise exception 'BRANCH_NOT_FOUND' using errcode = 'P0002';
  end if;
  delete from public.branch_staff where user_id = p_user and not (branch_id = any (v_list));
  insert into public.branch_staff (branch_id, user_id, created_by)
  select distinct x, p_user, auth.uid() from unnest(v_list) x
  on conflict do nothing;
end;
$$;

-- Shoxobchalarni solishtirish (admin va ega): tanlangan davr bo'yicha asosiy raqamlar
create or replace function public.branches_overview(p_from date, p_to date)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_prev text := current_setting('app.branch_id', true);
  v_rows jsonb := '[]'::jsonb;
  v_days jsonb;
  v_profit numeric;
  v_known boolean;
  v_day_profit jsonb;
  d date;
  b record;
begin
  if not private.has_role('admin', 'owner') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then
    raise exception 'RANGE_INVALID' using errcode = '22023';
  end if;
  for b in
    select br.* from public.branches br order by br.is_main desc, br.sort_order, br.name_uz
  loop
    perform set_config('app.branch_id', b.id::text, true);
    v_days := private.finance_days(p_from, p_to);
    v_profit := 0;
    v_known := true;
    for d in select generate_series(p_from, p_to, interval '1 day')::date loop
      v_day_profit := private.day_profit(d);
      if v_day_profit is null or v_day_profit ->> 'profit' is null then
        v_known := false;
      else
        v_profit := v_profit + (v_day_profit ->> 'profit')::numeric;
      end if;
    end loop;
    v_rows := v_rows || jsonb_build_array(jsonb_build_object(
      'id', b.id,
      'name_uz', b.name_uz,
      'name_ru', b.name_ru,
      'is_main', b.is_main,
      'vehicles', (select coalesce(sum((x ->> 'vehicles')::numeric), 0) from jsonb_array_elements(v_days) x),
      'fuel_total', (select coalesce(sum((x ->> 'fuel_total')::numeric), 0) from jsonb_array_elements(v_days) x),
      'income_total', (select coalesce(sum((x ->> 'income_total')::numeric), 0) from jsonb_array_elements(v_days) x),
      'expense_total', (select coalesce(sum((x ->> 'expense_total')::numeric), 0) from jsonb_array_elements(v_days) x),
      'profit', case when v_known then v_profit end,
      'staff', (select count(*) from public.branch_staff s where s.branch_id = b.id),
      'open_alerts', (select count(*) from data.ai_alerts a where a.branch_id = b.id and a.resolved_at is null),
      'critical_alerts', (
        select count(*) from data.ai_alerts a
        where a.branch_id = b.id and a.resolved_at is null and a.severity = 'critical'
      ),
      'last_sale_at', (select max(t.sold_at) from data.fuel_transactions t where t.branch_id = b.id),
      'days', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'day', x ->> 'day',
          'total', coalesce((x ->> 'fuel_total')::numeric, 0) + coalesce((x ->> 'income_total')::numeric, 0)
        ) order by x ->> 'day'), '[]'::jsonb)
        from jsonb_array_elements(v_days) x
      )
    ));
  end loop;
  perform set_config('app.branch_id', coalesce(v_prev, ''), true);
  return v_rows;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

alter table public.branch_staff enable row level security;
drop policy if exists "branch_staff_select" on public.branch_staff;
create policy "branch_staff_select" on public.branch_staff for select to authenticated
  using (user_id = (select auth.uid()) or (select private.has_role('admin', 'owner')));

revoke all on public.branch_staff from public, anon, authenticated;
grant select on public.branch_staff to authenticated;
grant all on public.branch_staff to service_role;
revoke all on private.branch_choice, private.branch_tables from public, anon, authenticated;

revoke all on function private.main_branch() from public, anon;
revoke all on function private.branch_allowed(uuid, uuid) from public, anon;
revoke all on function private.current_branch() from public, anon;
revoke all on function private.use_branch(uuid) from public, anon, authenticated;
revoke all on function private.use_device_branch(uuid) from public, anon, authenticated;
revoke all on function private.key_hash(text) from public, anon, authenticated;
revoke all on function private.profile_default_branch() from public, anon, authenticated;
revoke all on function private.branch_seed() from public, anon, authenticated;
revoke all on function private.close_day_all(date) from public, anon, authenticated;
revoke all on function private.ai_run_checks() from public, anon, authenticated;
revoke all on function private.ai_is_tick(text) from public, anon, authenticated;
-- Ko'rinishlar (view) har so'rovda shularni chaqiradi
grant execute on function private.main_branch() to authenticated, service_role;
grant execute on function private.branch_allowed(uuid, uuid) to authenticated, service_role;
grant execute on function private.current_branch() to authenticated, service_role;

revoke all on function public.pump_ingest(text, jsonb) from public;
revoke all on function public.camera_ingest(text, jsonb) from public;
revoke all on function public.camera_key_check(text) from public;
revoke all on function public.terminal_ingest(text, jsonb) from public;
revoke all on function public.ai_weather_save(text, jsonb) from public;
revoke all on function public.ai_pending(text) from public;
revoke all on function public.ai_explain_save(text, jsonb, text) from public;
revoke all on function public.ai_snapshot(text, date, uuid) from public;
revoke all on function public.ai_summary_due(text, boolean) from public;
revoke all on function public.ai_summary_save(text, date, jsonb, text, uuid) from public;
revoke all on function public.login_branches() from public;
grant execute on function public.pump_ingest(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.camera_ingest(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.camera_key_check(text) to anon, authenticated, service_role;
grant execute on function public.terminal_ingest(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.ai_weather_save(text, jsonb) to anon, authenticated, service_role;
grant execute on function public.ai_pending(text) to anon, authenticated, service_role;
grant execute on function public.ai_explain_save(text, jsonb, text) to anon, authenticated, service_role;
grant execute on function public.ai_snapshot(text, date, uuid) to anon, authenticated, service_role;
grant execute on function public.ai_summary_due(text, boolean) to anon, authenticated, service_role;
grant execute on function public.ai_summary_save(text, date, jsonb, text, uuid) to anon, authenticated, service_role;
grant execute on function public.login_branches() to anon, authenticated, service_role;

revoke all on function public.ai_run_now() from public, anon;
revoke all on function public.ai_ask_context(text) from public, anon;
revoke all on function public.ai_ask_save(text, text, text, text) from public, anon;
revoke all on function public.my_branches() from public, anon;
revoke all on function public.select_branch(uuid) from public, anon;
revoke all on function public.admin_set_user_branches(uuid, uuid[]) from public, anon;
revoke all on function public.branches_overview(date, date) from public, anon;
grant execute on function public.ai_run_now() to authenticated, service_role;
grant execute on function public.ai_ask_context(text) to authenticated, service_role;
grant execute on function public.ai_ask_save(text, text, text, text) to authenticated, service_role;
grant execute on function public.my_branches() to authenticated, service_role;
grant execute on function public.select_branch(uuid) to authenticated, service_role;
grant execute on function public.admin_set_user_branches(uuid, uuid[]) to authenticated, service_role;
grant execute on function public.branches_overview(date, date) to authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Server vazifasi: kunni yopish endi har bir shoxobcha uchun
-- ────────────────────────────────────────────────────────────────────────────

do $cron$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then
    return;
  end if;
  begin
    perform cron.schedule(
      'zapravka-close-day',
      '5 19 * * *',
      'select private.close_day_all(private.tashkent_date(now()) - 1)'
    );
  exception when others then
    raise notice 'Kun yopish vazifasini yangilab boʻlmadi (%)', sqlerrm;
  end;
end
$cron$;

commit;
