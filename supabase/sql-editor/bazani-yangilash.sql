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
--     20261217120000_zapravkalar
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
  if to_regclass('public.branch_staff') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261216120000_shoxobchalar.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regclass('public.stations') is not null then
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
-- A. I bosqich: har bir zapravka alohida (STIR bilan), ichida o'z shoxobchalari
--   (manba: supabase/migrations/20261217120000_zapravkalar.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Zapravkalar
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.stations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  -- STIR: 9 ta raqam. Xodim kirishda shuni yozadi. Bo'sh bo'lishi faqat eski (birinchi)
  -- zapravkada mumkin — admin kiritguncha xodimlardan STIR so'ralmaydi.
  tax_id text constraint stations_tax_id_format check (tax_id is null or tax_id ~ '^[0-9]{9}$'),
  address text check (address is null or char_length(address) <= 300),
  -- Zapravkaning o'z telefoni
  phone text check (phone is null or char_length(phone) <= 30),
  owner_first_name text not null default '' check (char_length(owner_first_name) <= 60),
  owner_last_name text not null default '' check (char_length(owner_last_name) <= 60),
  owner_phone text check (owner_phone is null or char_length(owner_phone) <= 30),
  -- Ishchilar soni (admin yozgan son; saytdagi akkauntlar soni alohida sanaladi)
  staff_count integer check (staff_count is null or staff_count between 0 and 100000),
  currency_code text not null default 'UZS' check (currency_code ~ '^[A-Z]{3}$'),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint stations_tax_id_key unique (tax_id)
);
comment on table public.stations is 'Zapravkalar (har biri alohida korxona: o''z STIRi, egasi, shoxobchalari, xodimlari)';
create index if not exists stations_created_by_idx on public.stations (created_by);

create or replace trigger stations_set_updated_at before update on public.stations
  for each row execute function private.set_updated_at();
create or replace trigger stations_set_creator before insert or update on public.stations
  for each row execute function private.set_creator();

-- Hozirgi sozlamalar (station_settings) → birinchi zapravka
do $first$
begin
  if exists (
    select 1 from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relname = 'station_settings' and c.relkind = 'r'
  ) then
    execute $sql$
      insert into public.stations (name, tax_id, address, phone, currency_code)
      select s.station_name, s.tax_id, s.address, s.phone, s.currency_code
      from public.station_settings s
      where s.id = 1 and not exists (select 1 from public.stations)
    $sql$;
    -- Ma'lumoti yuqorida ko'chirildi; o'rniga pastda shu nomli ko'rinish (view) yaratiladi
    drop table public.station_settings;
  end if;
  if not exists (select 1 from public.stations) then
    insert into public.stations (name) values ('Zapravka');
  end if;
end
$first$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Shoxobcha va xodim qaysi zapravkaniki
-- ────────────────────────────────────────────────────────────────────────────

alter table public.branches add column if not exists station_id uuid
  references public.stations (id) on delete cascade;
alter table public.profiles add column if not exists station_id uuid
  references public.stations (id) on delete restrict;
comment on column public.profiles.station_id is 'Xodim ishlaydigan zapravka (admin uchun bo''sh — u hammasini ko''radi)';

-- Hozir bor shoxobcha va xodimlar — birinchi (yagona) zapravkada
update public.branches set station_id = (select s.id from public.stations s order by s.created_at, s.id limit 1)
where station_id is null;
update public.profiles set station_id = (select s.id from public.stations s order by s.created_at, s.id limit 1)
where station_id is null and role <> 'admin' and (select count(*) from public.stations) = 1;

alter table public.branches alter column station_id set not null;
create index if not exists branches_station_idx on public.branches (station_id);
create index if not exists profiles_station_idx on public.profiles (station_id);

-- Shoxobcha nomi va "asosiy" belgisi endi bitta zapravka ichida takrorlanmaydi
drop index if exists public.branches_name_uz_key;
create unique index branches_name_uz_key on public.branches (station_id, lower(btrim(name_uz)));
drop index if exists public.branches_single_main_idx;
create unique index branches_single_main_idx on public.branches (station_id) where is_main;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Kim qayerga kira oladi
-- ────────────────────────────────────────────────────────────────────────────

-- Asosiy shoxobcha (tizimga kirmagan server vazifalari uchun): birinchi zapravkaniki
create or replace function private.main_branch()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.id
  from public.branches b
  join public.stations s on s.id = b.station_id
  order by s.created_at, s.id, b.is_main desc, b.sort_order, b.created_at
  limit 1
$$;

-- Bu odam shu shoxobchaga kira oladimi:
--   admin — hammasiga; ega — faqat o'z zapravkasining hamma shoxobchasiga;
--   boshqa xodim — o'z zapravkasida o'zi biriktirilgan shoxobchaga.
create or replace function private.branch_allowed(p_user uuid, p_branch uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join public.branches b on b.id = p_branch
    where p.id = p_user
      and p.is_active
      and (
        p.role = 'admin'
        or (
          p.station_id = b.station_id
          and (
            p.role = 'owner'
            or exists (
              select 1 from public.branch_staff s where s.user_id = p_user and s.branch_id = p_branch
            )
          )
        )
      )
  )
$$;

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
  join public.stations s on s.id = b.station_id
  where private.branch_allowed(v_uid, b.id)
  order by s.created_at, s.id, b.is_main desc, b.sort_order, b.created_at
  limit 1;
  return v_branch;
end;
$$;

-- Hozirgi so'rov qaysi zapravka uchun: xodim — o'zi ishlaydigani; admin, qurilma va server
-- vazifasi — hozirgi shoxobchaning zapravkasi; mijoz — hech qaysi (null).
create or replace function private.current_station()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_station uuid;
begin
  if v_uid is not null then
    select p.station_id into v_station
    from public.profiles p
    where p.id = v_uid and p.is_active and p.role <> 'admin';
    if found then
      return v_station;
    end if;
  end if;
  select b.station_id into v_station from public.branches b where b.id = private.current_branch();
  return v_station;
end;
$$;

-- Shoxobcha menga tegishli zapravkadami (admin uchun — har doim)
create or replace function private.branch_in_scope(p_branch uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role('admin') or exists (
    select 1 from public.branches b
    where b.id = p_branch and b.station_id = private.current_station()
  )
$$;

revoke all on function private.current_station() from public, anon;
revoke all on function private.branch_in_scope(uuid) from public, anon;
grant execute on function private.current_station() to authenticated, service_role;
grant execute on function private.branch_in_scope(uuid) to authenticated, service_role;

alter table public.branches alter column station_id set default private.current_station();

-- Shoxobchani boshqa zapravkaga ko'chirib bo'lmaydi (ma'lumotlari aralashib ketmasin)
create or replace function private.guard_branch_station()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.station_id is distinct from old.station_id then
    raise exception 'BRANCH_STATION_IMMUTABLE' using errcode = '42501';
  end if;
  return new;
end;
$$;
create or replace trigger branches_station_guard before update on public.branches
  for each row execute function private.guard_branch_station();

-- Xodim faqat o'z zapravkasining shoxobchasiga biriktiriladi
create or replace function private.guard_branch_staff()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p
    join public.branches b on b.station_id = p.station_id
    where p.id = new.user_id and b.id = new.branch_id
  ) then
    raise exception 'BRANCH_OTHER_STATION' using errcode = '42501';
  end if;
  return new;
end;
$$;
create or replace trigger branch_staff_guard before insert or update on public.branch_staff
  for each row execute function private.guard_branch_staff();

-- Kolonkaga ham faqat shu zapravkaning xodimi biriktiriladi
create or replace function private.check_pump_access()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.profiles p
    where p.id = new.user_id and p.role = any (private.panel_roles('kolonka'))
  ) then
    raise exception 'PUMP_ACCESS_ROLE' using errcode = 'P0001',
      hint = 'Kolonkaga faqat ega, kassir yoki operator biriktiriladi';
  end if;
  if not exists (
    select 1 from public.profiles p
    join public.branches b on b.station_id = p.station_id
    where p.id = new.user_id and b.id = new.branch_id
  ) then
    raise exception 'BRANCH_OTHER_STATION' using errcode = '42501';
  end if;
  if current_user in ('authenticated', 'anon') then
    new.created_by := auth.uid();
    new.created_at := now();
  end if;
  return new;
end;
$$;

-- Zapravka bitta bo'lsa, yangi xodim avtomatik o'shaniki; shoxobchasi ham bitta bo'lsa — biriktiriladi
create or replace function private.profile_default_station()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.station_id is null and new.role <> 'admin' and (select count(*) from public.stations) = 1 then
    select s.id into new.station_id from public.stations s;
  end if;
  return new;
end;
$$;
create or replace trigger profiles_default_station before insert on public.profiles
  for each row execute function private.profile_default_station();

create or replace function private.profile_default_branch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role not in ('admin', 'owner') and new.station_id is not null
    and (select count(*) from public.branches b where b.station_id = new.station_id) = 1
  then
    insert into public.branch_staff (branch_id, user_id)
    select b.id, new.id from public.branches b where b.station_id = new.station_id
    on conflict do nothing;
  end if;
  return new;
end;
$$;

-- Xodim boshqa zapravkaga o'tkazilsa — eski zapravkadagi hamma biriktirishlar olib tashlanadi
create or replace function private.profile_station_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.branch_staff s
  using public.branches b
  where s.user_id = new.id and b.id = s.branch_id and b.station_id is distinct from new.station_id;
  delete from private.branch_choice c
  using public.branches b
  where c.user_id = new.id and b.id = c.branch_id and b.station_id is distinct from new.station_id;
  delete from data.pump_access a
  using public.branches b
  where a.user_id = new.id and b.id = a.branch_id and b.station_id is distinct from new.station_id;
  return null;
end;
$$;
create or replace trigger profiles_station_changed after update of station_id on public.profiles
  for each row when (old.station_id is distinct from new.station_id)
  execute function private.profile_station_changed();

-- Zapravkani faqat admin o'zgartiradi (o'zini boshqa zapravkaga o'tkazib bo'lmaydi)
create or replace function private.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id is distinct from old.id then
    raise exception 'PROFILE_ID_IMMUTABLE' using errcode = '42501';
  end if;
  new.created_at := old.created_at;

  if current_user in ('authenticated', 'anon') then
    if new.email is distinct from old.email then
      raise exception 'PROFILE_EMAIL_READONLY' using errcode = '42501';
    end if;
    if new.station_id is distinct from old.station_id and not private.has_role('admin') then
      raise exception 'ONLY_ADMIN' using errcode = '42501';
    end if;
    if new.role is distinct from old.role and not private.has_role('admin') then
      raise exception 'ONLY_ADMIN_CAN_CHANGE_ROLE' using errcode = '42501';
    end if;
    -- Admin faqat bitta: hech kim (admin ham) boshqa odamga admin rolini bera olmaydi
    if new.role = 'admin' and old.role is distinct from 'admin' then
      raise exception 'ADMIN_IS_UNIQUE' using errcode = '42501';
    end if;
    -- Ega faqat oddiy xodimlarni (admin va boshqa egani emas) faollashtira oladi
    if new.is_active is distinct from old.is_active
       and not private.has_role('admin')
       and not (
         private.has_role('owner')
         and old.role not in ('admin', 'owner')
         and old.id <> auth.uid()
       ) then
      raise exception 'ONLY_ADMIN_CAN_CHANGE_ROLE' using errcode = '42501';
    end if;
  end if;

  if old.role = 'admin' and old.is_active
     and (new.role <> 'admin' or not new.is_active)
     and not exists (
       select 1 from public.profiles p
       where p.role = 'admin' and p.is_active and p.id <> old.id
     ) then
    raise exception 'LAST_ADMIN' using errcode = 'P0001',
      hint = 'Kamida bitta faol administrator qolishi shart';
  end if;

  return new;
end;
$$;

-- STIR va ega ma'lumotlarini faqat admin o'zgartiradi (ega — nomi, manzili va telefonini)
create or replace function private.guard_station_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and not private.has_role('admin') and (
    new.tax_id is distinct from old.tax_id
    or new.owner_first_name is distinct from old.owner_first_name
    or new.owner_last_name is distinct from old.owner_last_name
    or new.owner_phone is distinct from old.owner_phone
    or new.staff_count is distinct from old.staff_count
    or new.currency_code is distinct from old.currency_code
  ) then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  -- STIR bir marta yozilgandan keyin o'chirib tashlanmaydi (kirishda kerak)
  if old.tax_id is not null and new.tax_id is null then
    raise exception 'STATION_TAX_ID_REQUIRED' using errcode = '23514';
  end if;
  return new;
end;
$$;
create or replace trigger stations_guard before update on public.stations
  for each row execute function private.guard_station_update();

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Kirim/xarajat turkumlari — har bir zapravkada o'ziniki
-- ────────────────────────────────────────────────────────────────────────────

do $finance$
begin
  if exists (
    select 1 from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relname = 'finance_categories' and c.relkind = 'r'
  ) then
    alter table public.finance_categories set schema data;
  end if;
end
$finance$;

alter table data.finance_categories add column if not exists station_id uuid
  references public.stations (id) on delete cascade;
update data.finance_categories
set station_id = (select s.id from public.stations s order by s.created_at, s.id limit 1)
where station_id is null;
alter table data.finance_categories alter column station_id set not null;
alter table data.finance_categories alter column station_id set default private.current_station();
alter table data.finance_categories drop constraint if exists finance_categories_code_key;
alter table data.finance_categories add constraint finance_categories_code_key unique (station_id, code);
alter table data.finance_categories drop constraint if exists finance_categories_type_name_uz_key;
alter table data.finance_categories
  add constraint finance_categories_type_name_uz_key unique (station_id, type, name_uz);
revoke all on data.finance_categories from anon;
revoke truncate, references, trigger on data.finance_categories from authenticated;

create or replace view public.finance_categories with (security_invoker = true) as
  select * from data.finance_categories where station_id = (select private.current_station())
  with local check option;
alter view public.finance_categories alter column station_id set default private.current_station();
revoke all on public.finance_categories from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.finance_categories to authenticated, service_role;

-- Yangi zapravka: tizimning tayyor turkumlari (boshqa zapravka qo'shganlari ko'chmaydi)
create or replace function private.station_seed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into data.finance_categories (station_id, type, code, name_uz, name_ru, sort_order)
  select new.id, d.type::public.finance_category_type, d.code, d.name_uz, d.name_ru, d.sort_order
  from (values
    ('expense', 'salary', 'Ish haqi', 'Заработная плата', 10),
    ('expense', 'fuel_purchase', 'Yoqilgʻi xaridi', 'Закупка топлива', 20),
    ('expense', 'electricity', 'Elektr energiyasi', 'Электроэнергия', 30),
    ('expense', 'utilities', 'Kommunal xizmatlar', 'Коммунальные услуги', 40),
    ('expense', 'rent', 'Ijara', 'Аренда', 50),
    ('expense', 'maintenance', 'Taʼmirlash va xizmat koʻrsatish', 'Ремонт и обслуживание', 60),
    ('expense', 'taxes', 'Soliqlar va toʻlovlar', 'Налоги и сборы', 70),
    ('expense', 'other_expense', 'Boshqa xarajatlar', 'Прочие расходы', 100),
    ('income', 'car_wash', 'Avtomoyka', 'Автомойка', 10),
    ('income', 'shop', 'Doʻkon', 'Магазин', 20),
    ('income', 'services', 'Xizmatlar', 'Услуги', 30),
    ('income', 'other_income', 'Boshqa kirimlar', 'Прочие доходы', 100)
  ) as d (type, code, name_uz, name_ru, sort_order)
  on conflict do nothing;
  return null;
end;
$$;
create or replace trigger stations_seed after insert on public.stations
  for each row execute function private.station_seed();

-- Yangi shoxobchaga yoqilg'i turlari faqat O'Z zapravkasining asosiy shoxobchasidan nusxalanadi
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
  where b.id <> new.id and b.station_id = new.station_id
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

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Zapravka sozlamalari — hozirgi zapravkaniki (ilova avvalgidek station_settings'dan o'qiydi)
-- ────────────────────────────────────────────────────────────────────────────

create or replace view public.station_settings with (security_invoker = true) as
  select
    1::smallint as id,
    s.name as station_name,
    s.address,
    s.phone,
    s.tax_id,
    s.currency_code,
    s.updated_at
  from public.stations s
  where s.id = (select private.current_station())
  with local check option;
revoke all on public.station_settings from public, anon, authenticated, service_role;
grant select, update on public.station_settings to authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Faollik jurnali: yozuv qaysi zapravka va shoxobchaga tegishli
-- ────────────────────────────────────────────────────────────────────────────

-- Havola (foreign key) ataylab yo'q: zapravka o'chirilsa ham jurnal qoladi
alter table public.audit_logs add column if not exists station_id uuid;
alter table public.audit_logs add column if not exists branch_id uuid;

update public.audit_logs l
set
  station_id = (select s.id from public.stations s order by s.created_at, s.id limit 1),
  branch_id = case
    when l.table_name in ('profiles', 'station_settings', 'finance_categories', 'user_permissions') then null
    when l.table_name = 'branches' then nullif(l.record_id, '')::uuid
    else coalesce(
      nullif(coalesce(l.new_data, l.old_data) ->> 'branch_id', '')::uuid,
      private.main_branch()
    )
  end
where l.station_id is null
  and l.table_name not in ('role_permissions', 'security_settings')
  and (select count(*) from public.stations) = 1;

create index if not exists audit_logs_station_idx on public.audit_logs (station_id, occurred_at desc);
create index if not exists audit_logs_branch_idx on public.audit_logs (branch_id, occurred_at desc);

create or replace function private.audit_scope()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row jsonb := coalesce(new.new_data, new.old_data, '{}'::jsonb);
begin
  if new.table_name in ('role_permissions', 'security_settings') then
    -- Butun tizimga tegishli — faqat admin ko'radi
    return new;
  elsif new.table_name = 'stations' then
    new.station_id := nullif(v_row ->> 'id', '')::uuid;
  elsif new.table_name in ('profiles', 'finance_categories') then
    new.station_id := nullif(v_row ->> 'station_id', '')::uuid;
  elsif new.table_name = 'user_permissions' then
    select p.station_id into new.station_id
    from public.profiles p where p.id = nullif(v_row ->> 'user_id', '')::uuid;
  elsif new.table_name = 'branches' then
    new.branch_id := nullif(v_row ->> 'id', '')::uuid;
    new.station_id := nullif(v_row ->> 'station_id', '')::uuid;
  else
    new.branch_id := coalesce(nullif(v_row ->> 'branch_id', '')::uuid, private.current_branch());
    select b.station_id into new.station_id from public.branches b where b.id = new.branch_id;
    new.station_id := coalesce(new.station_id, private.current_station());
  end if;
  return new;
end;
$$;
create or replace trigger audit_logs_scope before insert on public.audit_logs
  for each row execute function private.audit_scope();

create or replace trigger stations_audit after insert or update or delete on public.stations
  for each row execute function private.write_audit_log();

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Ko'rish va o'zgartirish qoidalari (RLS)
-- ────────────────────────────────────────────────────────────────────────────

alter table public.stations enable row level security;
drop policy if exists "stations_select" on public.stations;
create policy "stations_select" on public.stations for select to authenticated
  using (
    (select private.has_role('admin'))
    or ((select private.is_active_user()) and id = (select private.current_station()))
  );
drop policy if exists "stations_update" on public.stations;
create policy "stations_update" on public.stations for update to authenticated
  using (
    (select private.has_role('admin'))
    or ((select private.has_role('owner')) and id = (select private.current_station()))
  )
  with check (
    (select private.has_role('admin'))
    or ((select private.has_role('owner')) and id = (select private.current_station()))
  );
drop policy if exists "stations_delete" on public.stations;
create policy "stations_delete" on public.stations for delete to authenticated
  using ((select private.has_role('admin')));
-- Qo'shish — faqat admin_create_station orqali (shoxobcha va yoqilg'ilari bilan birga)
revoke all on public.stations from public, anon, authenticated;
grant select, update, delete on public.stations to authenticated;
grant select, insert, update, delete on public.stations to service_role;

-- Xodimlar ro'yxati: admin — hammani, xodim — faqat o'z zapravkasidagilarni
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select to authenticated
  using (
    id = (select auth.uid())
    or (select private.has_role('admin'))
    or ((select private.is_active_user()) and station_id = (select private.current_station()))
  );
drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_update" on public.profiles for update to authenticated
  using (
    (id = (select auth.uid()) and (select private.is_active_user()))
    or (select private.has_role('admin'))
    or (
      (select private.has_role('owner'))
      and role not in ('admin', 'owner')
      and station_id = (select private.current_station())
    )
  )
  with check (
    id = (select auth.uid())
    or (select private.has_role('admin'))
    or (
      (select private.has_role('owner'))
      and role not in ('admin', 'owner')
      and station_id = (select private.current_station())
    )
  );

-- Shoxobchalar: mijoz — hamma faol shoxobchani; xodim — faqat o'z zapravkasinikini; admin — hammasini
drop policy if exists "branches_select" on public.branches;
create policy "branches_select" on public.branches for select to authenticated
  using (
    (select private.has_role('admin'))
    or (is_active and not (select private.is_active_user()))
    or (
      station_id = (select private.current_station())
      and (is_active or (select private.can('branches', 'view')))
    )
  );
drop policy if exists "branches_insert" on public.branches;
create policy "branches_insert" on public.branches for insert to authenticated
  with check (
    (select private.can('branches', 'create'))
    and ((select private.has_role('admin')) or station_id = (select private.current_station()))
  );
drop policy if exists "branches_update" on public.branches;
create policy "branches_update" on public.branches for update to authenticated
  using (
    (select private.can('branches', 'edit'))
    and ((select private.has_role('admin')) or station_id = (select private.current_station()))
  )
  with check (
    (select private.can('branches', 'edit'))
    and ((select private.has_role('admin')) or station_id = (select private.current_station()))
  );
drop policy if exists "branches_delete" on public.branches;
create policy "branches_delete" on public.branches for delete to authenticated
  using (
    (select private.can('branches', 'delete'))
    and ((select private.has_role('admin')) or station_id = (select private.current_station()))
  );

drop policy if exists "branch_fuels_insert" on public.branch_fuels;
create policy "branch_fuels_insert" on public.branch_fuels for insert to authenticated
  with check ((select private.can('branches', 'edit')) and private.branch_in_scope(branch_id));
drop policy if exists "branch_fuels_update" on public.branch_fuels;
create policy "branch_fuels_update" on public.branch_fuels for update to authenticated
  using ((select private.can('branches', 'edit')) and private.branch_in_scope(branch_id))
  with check ((select private.can('branches', 'edit')) and private.branch_in_scope(branch_id));
drop policy if exists "branch_fuels_delete" on public.branch_fuels;
create policy "branch_fuels_delete" on public.branch_fuels for delete to authenticated
  using ((select private.can('branches', 'edit')) and private.branch_in_scope(branch_id));

drop policy if exists "branch_staff_select" on public.branch_staff;
create policy "branch_staff_select" on public.branch_staff for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select private.has_role('admin'))
    or ((select private.has_role('owner')) and private.branch_in_scope(branch_id))
  );

-- Faollik jurnali: admin — hammasi; ega — o'z zapravkasi; boshqalar (ruxsat berilsa) — o'z shoxobchasi
drop policy if exists "audit_logs_select" on public.audit_logs;
create policy "audit_logs_select" on public.audit_logs for select to authenticated
  using (
    (select private.can('audit', 'view'))
    and (
      (select private.has_role('admin'))
      or (
        station_id = (select private.current_station())
        and (
          (select private.has_role('owner'))
          or branch_id = (select private.current_branch())
        )
      )
    )
  );

-- Ish jadvallariga qo'shimcha qulf: ko'rinishni (view) chetlab o'tilsa ham, boshqa shoxobcha yopiq
do $lock$
declare
  t record;
begin
  for t in select name from private.branch_tables order by name loop
    execute format('drop policy if exists %I on data.%I', t.name || '_only_branch', t.name);
    execute format(
      'create policy %I on data.%I as restrictive for all to authenticated '
      'using (branch_id = (select private.current_branch())) '
      'with check (branch_id = (select private.current_branch()))',
      t.name || '_only_branch', t.name
    );
  end loop;
end
$lock$;
drop policy if exists "finance_categories_only_station" on data.finance_categories;
create policy "finance_categories_only_station" on data.finance_categories as restrictive for all to authenticated
  using (station_id = (select private.current_station()))
  with check (station_id = (select private.current_station()));

-- Mijozlar bo'limi berilgan xodim faqat o'z zapravkasiga kelgan mijozlarni ko'radi (admin — hammasini)
create or replace function private.customer_in_scope(p_customer uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.has_role('admin') or exists (
    select 1
    from public.customer_vehicles cv
    join data.vehicles v on v.plate_number = cv.plate_number
    join public.branches b on b.id = v.branch_id
    where cv.customer_id = p_customer and b.station_id = private.current_station()
  )
$$;
revoke all on function private.customer_in_scope(uuid) from public, anon;
grant execute on function private.customer_in_scope(uuid) to authenticated, service_role;

drop policy if exists "customers_select" on public.customers;
create policy "customers_select" on public.customers for select to authenticated
  using (
    id = (select auth.uid())
    or ((select private.can('customers', 'view')) and private.customer_in_scope(id))
  );
drop policy if exists "customer_vehicles_select" on public.customer_vehicles;
create policy "customer_vehicles_select" on public.customer_vehicles for select to authenticated
  using (
    customer_id = (select auth.uid())
    or ((select private.can('customers', 'view')) and private.customer_in_scope(customer_id))
  );
drop policy if exists "customer_vehicles_delete" on public.customer_vehicles;
create policy "customer_vehicles_delete" on public.customer_vehicles for delete to authenticated
  using (
    customer_id = (select auth.uid())
    or ((select private.can('customers', 'delete')) and private.customer_in_scope(customer_id))
  );

create or replace function public.admin_customers()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_admin boolean := private.has_role('admin');
  v_station uuid := private.current_station();
begin
  if not private.can('customers', 'view') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'id', c.id,
        'email', c.email,
        'full_name', c.full_name,
        'phone', c.phone,
        'created_at', c.created_at,
        'plates', (
          select coalesce(
            jsonb_agg(
              jsonb_build_object('id', cv.id, 'plate_number', cv.plate_number, 'label', cv.label)
              order by cv.created_at
            ),
            '[]'::jsonb
          )
          from public.customer_vehicles cv where cv.customer_id = c.id
        ),
        'visits', seen.visits,
        'last_visit', seen.last_visit
      )
      order by c.created_at desc
    ), '[]'::jsonb)
    from public.customers c
    cross join lateral (
      select count(*) as visits, max(v.recorded_at) as last_visit
      from public.customer_vehicles cv
      join data.vehicles v on v.plate_number = cv.plate_number
      join public.branches b on b.id = v.branch_id
      where cv.customer_id = c.id and (v_admin or b.station_id = v_station)
    ) seen
    where v_admin or seen.visits > 0
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Hamma shoxobchani aylanib chiqadigan funksiyalar — endi zapravka ichida
-- ────────────────────────────────────────────────────────────────────────────

-- Funksiya matnidagi bir bo'lakni almashtiradi (faqat shu migratsiya uchun yordamchi)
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

-- Shoxobchalarni solishtirish: faqat hozirgi zapravkaning shoxobchalari
select private.patch_function(
  'public.branches_overview(date, date)',
  'v_rows jsonb := ''[]''::jsonb;',
  'v_rows jsonb := ''[]''::jsonb; v_station uuid := private.current_station();'
);
select private.patch_function(
  'public.branches_overview(date, date)',
  'select br.* from public.branches br order by',
  'select br.* from public.branches br where br.station_id = v_station order by'
);
-- Ob-havo manzillari: baza (kalit) — hammasi; odam — faqat o'zi kira oladiganlari
select private.patch_function(
  'public.ai_targets(text)',
  'and b.longitude is not null and b.is_active',
  'and b.longitude is not null and b.is_active and (private.ai_is_tick(p_secret) or private.branch_allowed(auth.uid(), b.id))'
);
-- Admin bosh sahifasi: foydalanuvchilar va o'zgarishlar ham hozirgi zapravkaniki
-- (hali zapravkaga biriktirilmaganlar ham ko'rinadi — admin ularni biriktirishi kerak)
select private.patch_function(
  'public.admin_overview()',
  'v_result jsonb;',
  'v_result jsonb; v_station uuid := private.current_station();'
);
select private.patch_function(
  'public.admin_overview()',
  'where l.occurred_at >= v_since',
  'where (l.station_id = v_station or l.station_id is null) and l.occurred_at >= v_since'
);
select private.patch_function(
  'public.admin_overview()',
  'where p2.is_active',
  'where (p2.station_id = v_station or p2.station_id is null) and p2.is_active'
);
select private.patch_function(
  'public.admin_overview()',
  'from public.profiles p' || chr(10),
  'from public.profiles p where p.station_id = v_station or p.station_id is null' || chr(10)
);
select private.patch_function(
  'public.admin_overview()',
  '(select count(*) from public.audit_logs)',
  '(select count(*) from public.audit_logs l where l.station_id = v_station or l.station_id is null)'
);
select private.patch_function(
  'public.admin_overview()',
  '(select max(l.occurred_at) from public.audit_logs l)',
  '(select max(l.occurred_at) from public.audit_logs l where l.station_id = v_station or l.station_id is null)'
);

drop function private.patch_function(text, text, text);

-- ────────────────────────────────────────────────────────────────────────────
-- 9. Kirish: STIR orqali o'z zapravkasiga
-- ────────────────────────────────────────────────────────────────────────────

-- Kirmagan odamga zapravkalar ro'yxati endi umuman ko'rsatilmaydi
drop function if exists public.login_branches();

-- Men ishlaydigan zapravka. Admin, mijoz yoki biriktirilmagan xodim uchun — null.
create or replace function public.my_station()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', s.id, 'name', s.name, 'needs_tax_id', s.tax_id is not null)
  from public.profiles p
  join public.stations s on s.id = p.station_id
  where p.id = auth.uid() and p.is_active and p.role <> 'admin'
$$;

-- Parol to'g'ri kiritilgandan keyin: yozilgan STIR xodimning O'Z zapravkasinikimi?
--   to'g'ri    → zapravka ma'lumoti (admin STIR yozsa — o'sha zapravkaga o'tadi);
--   noto'g'ri  → STATION_TAX_ID_WRONG (boshqa zapravkaning STIRi ham — noto'g'ri);
--   mijoz yoki faol bo'lmagan xodim → null (ularga STIR kerak emas).
create or replace function public.enter_station(p_tax_id text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_tax_id text := regexp_replace(coalesce(p_tax_id, ''), '[^0-9]', '', 'g');
  v_role public.app_role;
  v_station public.stations%rowtype;
  v_branch uuid;
begin
  if v_uid is null then
    raise exception 'NOT_AUTHENTICATED' using errcode = '28000';
  end if;
  select p.role into v_role from public.profiles p where p.id = v_uid and p.is_active;
  if not found then
    return null;
  end if;

  if v_role = 'admin' then
    if v_tax_id = '' then
      return null;
    end if;
    select s.* into v_station from public.stations s where s.tax_id = v_tax_id;
    if not found then
      raise exception 'STATION_TAX_ID_WRONG' using errcode = 'P0001';
    end if;
    select b.id into v_branch
    from public.branches b
    where b.station_id = v_station.id
    order by b.is_main desc, b.sort_order, b.created_at
    limit 1;
    if v_branch is not null then
      insert into private.branch_choice (user_id, branch_id, updated_at)
      values (v_uid, v_branch, now())
      on conflict (user_id) do update set branch_id = excluded.branch_id, updated_at = excluded.updated_at;
    end if;
  else
    select s.* into v_station
    from public.stations s join public.profiles p on p.station_id = s.id
    where p.id = v_uid;
    if not found then
      raise exception 'STATION_NOT_ASSIGNED' using errcode = 'P0001';
    end if;
    if v_station.tax_id is not null and v_station.tax_id <> v_tax_id then
      raise exception 'STATION_TAX_ID_WRONG' using errcode = 'P0001';
    end if;
  end if;

  return jsonb_build_object(
    'id', v_station.id, 'name', v_station.name, 'needs_tax_id', v_station.tax_id is not null
  );
end;
$$;

-- Men kira oladigan shoxobchalar — zapravkasi bilan (admin yuqoridagi tugmada guruhlab ko'radi)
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
      'station_id', s.id, 'station_name', s.name,
      'current', b.id = v_current
    ) order by s.created_at, s.id, b.is_main desc, b.sort_order, b.name_uz)
    from public.branches b
    join public.stations s on s.id = b.station_id
    where private.branch_allowed(v_uid, b.id)
  ), '[]'::jsonb);
end;
$$;

-- Shoxobcha kartasida zapravka nomi (mijoz sahifasi uchun): branches?select=*,station_title
create or replace function public.station_title(public.branches)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.name from public.stations s where s.id = $1.station_id
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 10. Admin: zapravka qo'shish, xodimni biriktirish
-- ────────────────────────────────────────────────────────────────────────────

-- Yangi zapravka bitta amalda: zapravka + birinchi (asosiy) shoxobcha + yoqilg'ilari.
-- Biror joyi xato bo'lsa — hech narsa yaratilmaydi.
--   p_data:  {name, tax_id, address, owner_first_name, owner_last_name, owner_phone, staff_count}
--   p_fuels: [{kind, name_uz, name_ru, unit, price}]  (narx noma'lum bo'lsa — 0)
create or replace function public.admin_create_station(p_data jsonb, p_fuels jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_station uuid;
  v_branch uuid;
  v_name text := btrim(coalesce(p_data ->> 'name', ''));
  v_tax_id text := regexp_replace(coalesce(p_data ->> 'tax_id', ''), '[^0-9]', '', 'g');
  v_address text := btrim(coalesce(p_data ->> 'address', ''));
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  if v_name = '' or v_address = '' or v_tax_id !~ '^[0-9]{9}$'
    or btrim(coalesce(p_data ->> 'owner_first_name', '')) = ''
    or btrim(coalesce(p_data ->> 'owner_last_name', '')) = ''
    or btrim(coalesce(p_data ->> 'owner_phone', '')) = ''
  then
    raise exception 'STATION_INVALID' using errcode = '22023';
  end if;
  if jsonb_typeof(p_fuels) is distinct from 'array'
    or jsonb_array_length(p_fuels) not between 1 and 20
  then
    raise exception 'STATION_FUELS_INVALID' using errcode = '22023';
  end if;

  insert into public.stations (
    name, tax_id, address, owner_first_name, owner_last_name, owner_phone, staff_count, created_by
  ) values (
    v_name,
    v_tax_id,
    v_address,
    btrim(p_data ->> 'owner_first_name'),
    btrim(p_data ->> 'owner_last_name'),
    btrim(p_data ->> 'owner_phone'),
    nullif(p_data ->> 'staff_count', '')::integer,
    auth.uid()
  ) returning id into v_station;

  -- Eganing telefoni shaxsiy — mijozlar ko'radigan shoxobcha kartasiga yozilmaydi
  insert into public.branches (station_id, name_uz, name_ru, address_uz, is_main, created_by)
  values (v_station, left(v_name, 80), left(v_name, 80), v_address, true, auth.uid())
  returning id into v_branch;

  -- Kassa va hisobotlar uchun yoqilg'i turlari
  insert into data.fuel_categories (
    branch_id, kind, name_uz, name_ru, unit, price_per_unit, color_slot, sort_order, created_by
  )
  select
    v_branch,
    (f.value ->> 'kind')::public.fuel_kind,
    btrim(f.value ->> 'name_uz'),
    coalesce(nullif(btrim(f.value ->> 'name_ru'), ''), btrim(f.value ->> 'name_uz')),
    (f.value ->> 'unit')::public.fuel_unit,
    coalesce(nullif(f.value ->> 'price', '')::numeric, 0),
    ((f.ordinality - 1) % 8 + 1)::smallint,
    f.ordinality::integer * 10,
    auth.uid()
  from jsonb_array_elements(p_fuels) with ordinality as f;

  -- Mijozlar sahifasi uchun narxlar (narxi kiritilmagani — hozircha "yo'q")
  insert into public.branch_fuels (branch_id, kind, name_uz, name_ru, unit, price, is_available, sort_order, created_by)
  select c.branch_id, c.kind, c.name_uz, c.name_ru, c.unit, c.price_per_unit, c.price_per_unit > 0, c.sort_order, auth.uid()
  from data.fuel_categories c
  where c.branch_id = v_branch;

  return jsonb_build_object('station_id', v_station, 'branch_id', v_branch);
end;
$$;

-- Xodim qaysi zapravkada (va uning qaysi shoxobchalarida) ishlaydi. Faqat admin.
-- Boshqa zapravkaga o'tkazilsa, eski zapravkadagi biriktirishlar o'zi o'chadi.
create or replace function public.admin_set_user_station(p_user uuid, p_station uuid, p_branches uuid[] default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_role public.app_role;
  v_list uuid[] := coalesce(p_branches, '{}');
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  select p.role into v_role from public.profiles p where p.id = p_user for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_role = 'admin' then
    raise exception 'ADMIN_HAS_NO_STATION' using errcode = '22023';
  end if;
  if p_station is null or not exists (select 1 from public.stations s where s.id = p_station) then
    raise exception 'STATION_NOT_FOUND' using errcode = 'P0002';
  end if;
  if exists (
    select 1 from unnest(v_list) x
    where not exists (select 1 from public.branches b where b.id = x and b.station_id = p_station)
  ) then
    raise exception 'BRANCH_OTHER_STATION' using errcode = '42501';
  end if;
  update public.profiles set station_id = p_station where id = p_user and station_id is distinct from p_station;
  delete from public.branch_staff where user_id = p_user and not (branch_id = any (v_list));
  insert into public.branch_staff (branch_id, user_id, created_by)
  select distinct x, p_user, auth.uid() from unnest(v_list) x
  on conflict do nothing;
end;
$$;

-- Admin yoki ega: xodim o'z zapravkasining qaysi shoxobchalarida ishlaydi.
-- Ega faqat o'z zapravkasidagi oddiy xodimlarni biriktiradi.
create or replace function public.admin_set_user_branches(p_user uuid, p_branches uuid[])
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_list uuid[] := coalesce(p_branches, '{}');
  v_admin boolean := private.has_role('admin');
  v_target public.profiles%rowtype;
begin
  if not private.has_role('admin', 'owner') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  select p.* into v_target from public.profiles p where p.id = p_user;
  -- Ega uchun boshqa zapravkaning xodimi "umuman yo'q"
  if not found or (not v_admin and v_target.station_id is distinct from private.current_station()) then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not v_admin and v_target.role in ('admin', 'owner') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  if exists (
    select 1 from unnest(v_list) x
    where not exists (
      select 1 from public.branches b where b.id = x and (v_admin or b.station_id = v_target.station_id)
    )
  ) then
    raise exception 'BRANCH_NOT_FOUND' using errcode = 'P0002';
  end if;
  delete from public.branch_staff where user_id = p_user and not (branch_id = any (v_list));
  insert into public.branch_staff (branch_id, user_id, created_by)
  select distinct x, p_user, auth.uid() from unnest(v_list) x
  on conflict do nothing;
end;
$$;

-- Shoxobcha kartasidagi "Yoqilg'i turlaridan olish": faqat SHU shoxobchaning o'z turlari va narxlari
create or replace function public.branch_fuels_import(p_branch uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not private.can('branches', 'edit') or not private.branch_in_scope(p_branch) then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  insert into public.branch_fuels (branch_id, kind, name_uz, name_ru, unit, price, is_available, sort_order, created_by)
  select f.branch_id, f.kind, f.name_uz, f.name_ru, f.unit, f.price_per_unit, f.price_per_unit > 0, f.sort_order, auth.uid()
  from data.fuel_categories f
  where f.branch_id = p_branch and f.is_active
  on conflict do nothing;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 11. Funksiyalarga ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.guard_branch_station() from public, anon, authenticated;
revoke all on function private.guard_branch_staff() from public, anon, authenticated;
revoke all on function private.profile_default_station() from public, anon, authenticated;
revoke all on function private.profile_station_changed() from public, anon, authenticated;
revoke all on function private.guard_station_update() from public, anon, authenticated;
revoke all on function private.station_seed() from public, anon, authenticated;
revoke all on function private.audit_scope() from public, anon, authenticated;

revoke all on function public.my_station() from public, anon;
revoke all on function public.enter_station(text) from public, anon;
revoke all on function public.station_title(public.branches) from public, anon;
revoke all on function public.admin_create_station(jsonb, jsonb) from public, anon;
revoke all on function public.admin_set_user_station(uuid, uuid, uuid[]) from public, anon;
revoke all on function public.branch_fuels_import(uuid) from public, anon;
grant execute on function public.my_station() to authenticated, service_role;
grant execute on function public.enter_station(text) to authenticated, service_role;
grant execute on function public.station_title(public.branches) to authenticated, service_role;
grant execute on function public.admin_create_station(jsonb, jsonb) to authenticated, service_role;
grant execute on function public.admin_set_user_station(uuid, uuid, uuid[]) to authenticated, service_role;
grant execute on function public.branch_fuels_import(uuid) to authenticated, service_role;

-- API yangi ustun va funksiyalarni darhol ko'rsin

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
