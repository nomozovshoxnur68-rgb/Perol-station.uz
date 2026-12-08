-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — Mijozlar (oddiy foydalanuvchilar) va filiallar
--
-- Nima qo'shadi:
--   1. Mijozlar (customers): saytda o'zi ro'yxatdan o'tgan yoki Google orqali kirgan
--      har bir odam. Ular XODIM EMAS: profiles jadvalida yo'q, shuning uchun
--      user_role() ular uchun NULL — sotuv, kassa, moliya va boshqa ichki
--      ma'lumotlarning hech birini ko'rmaydi (barcha eski RLS qoidalari o'zgarmaydi).
--      Xodim akkauntini faqat admin yaratadi (admin-users server funksiyasi
--      akkauntga "zapravka_staff" belgisini qo'yadi — uni brauzerdan qo'yib bo'lmaydi).
--   2. Mijozning mashinalari (customer_vehicles): davlat raqami. Tashriflar soni
--      shoxobchada yozilgan mashinalar (vehicles) ichidan shu raqam bo'yicha sanaladi.
--      Bitta raqamni faqat bitta mijoz qo'sha oladi (begona mashina tarixini ko'rmaslik uchun).
--   3. Filiallar (branches): nomi, manzili, xaritadagi joyi, telefoni, ish vaqti,
--      ochiq/yopiq holati (avtomatik — ish vaqtidan, yoki qo'lda).
--   4. Filial yoqilg'ilari (branch_fuels): narx, bosim (atm), bor/yo'q, qachon yangilangani.
--      Ko'rish — tizimga kirgan har kim; o'zgartirish — faqat admin.
--   5. Mijoz bosh sahifasi uchun customer_dashboard(), admin uchun admin_customers()
--      va admin_customer_to_staff() (mijoz akkauntini xodimga aylantirish).
--
-- Qanday ishga tushiriladi: 20261212120000_kassa_terminal.sql dan KEYIN,
--   Supabase → SQL Editor → shu faylni to'liq joylab → Run.
--   (Yoki: npm run sql:build → supabase/sql-editor/bazani-yangilash.sql.)
--   Qayta ishga tushirsa ham zarar qilmaydi.
--
-- MUHIM: shu fayldan KEYIN Supabase'da "Allow new users to sign up" ni yoqing va
--   admin-users server funksiyasini yangilang (aks holda yangi xodim mijoz bo'lib qoladi).
-- ════════════════════════════════════════════════════════════════════════════

begin;

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Mijozlar
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.customers (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text not null default '' check (char_length(full_name) <= 120),
  phone text check (phone is null or char_length(phone) <= 30),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.customers is 'Mijozlar: saytda o''zi ro''yxatdan o''tgan odamlar (xodim emas)';

create index if not exists customers_created_idx on public.customers (created_at desc);

alter table public.customers enable row level security;

-- Ko'rish: o'zini; admin va ega — hammasini
drop policy if exists "customers_select" on public.customers;
create policy "customers_select" on public.customers for select to authenticated
  using (id = (select auth.uid()) or (select private.has_role('admin', 'owner')));
-- O'zgartirish: faqat o'z ismi va telefoni (ustun ruxsati pastda)
drop policy if exists "customers_update" on public.customers;
create policy "customers_update" on public.customers for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create or replace trigger customers_set_updated_at before update on public.customers
  for each row execute function private.set_updated_at();

grant select on public.customers to authenticated;
revoke insert, update, delete, truncate, references, trigger on public.customers from authenticated;
grant update (full_name, phone) on public.customers to authenticated;
grant select, insert, update, delete on public.customers to service_role;
revoke all on public.customers from anon;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Mijozning mashinalari (davlat raqamlari)
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.customer_vehicles (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  -- vehicles.plate_number bilan bir xil ko'rinishda: bo'sh joysiz, katta harflarda
  plate_number text not null check (plate_number ~ '^[0-9A-ZА-ЯЁ]{2,15}$'),
  label text check (label is null or char_length(label) <= 60),
  created_at timestamptz not null default now(),
  -- Bitta raqam — bitta mijozda (boshqa odamning mashinasi tarixini ko'rib bo'lmasin)
  constraint customer_vehicles_plate_key unique (plate_number)
);
comment on table public.customer_vehicles is 'Mijozning mashinalari: tashriflar shu raqam bo''yicha sanaladi';

create index if not exists customer_vehicles_customer_idx
  on public.customer_vehicles (customer_id, created_at);

-- Raqamni bir xil ko'rinishga keltiradi va bitta mijozda 5 tadan ko'p bo'lishiga yo'l qo'ymaydi
create or replace function private.prepare_customer_vehicle()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.plate_number := private.normalize_plate(new.plate_number);
  new.label := nullif(btrim(coalesce(new.label, '')), '');
  if current_user in ('authenticated', 'anon') then
    new.created_at := now();
  end if;
  if tg_op = 'INSERT' and (
    select count(*) from public.customer_vehicles cv where cv.customer_id = new.customer_id
  ) >= 5 then
    raise exception 'TOO_MANY_PLATES' using errcode = 'P0001',
      hint = 'Bitta akkauntga 5 tagacha mashina qo''shish mumkin';
  end if;
  return new;
end;
$$;

create or replace trigger customer_vehicles_prepare before insert or update on public.customer_vehicles
  for each row execute function private.prepare_customer_vehicle();

alter table public.customer_vehicles enable row level security;

drop policy if exists "customer_vehicles_select" on public.customer_vehicles;
create policy "customer_vehicles_select" on public.customer_vehicles for select to authenticated
  using (customer_id = (select auth.uid()) or (select private.has_role('admin', 'owner')));
-- Qo'shish: faqat o'ziga (xodimlarda mijoz yozuvi yo'q — tashqi kalit ularni to'xtatadi)
drop policy if exists "customer_vehicles_insert" on public.customer_vehicles;
create policy "customer_vehicles_insert" on public.customer_vehicles for insert to authenticated
  with check (customer_id = (select auth.uid()));
-- O'chirish: o'zi yoki admin (masalan, kimdir begona raqamni qo'shib olgan bo'lsa)
drop policy if exists "customer_vehicles_delete" on public.customer_vehicles;
create policy "customer_vehicles_delete" on public.customer_vehicles for delete to authenticated
  using (customer_id = (select auth.uid()) or (select private.has_role('admin')));

grant select, insert, delete on public.customer_vehicles to authenticated;
revoke update, truncate, references, trigger on public.customer_vehicles from authenticated;
grant select, insert, update, delete on public.customer_vehicles to service_role;
revoke all on public.customer_vehicles from anon;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Yangi akkaunt: xodimmi yoki mijozmi?
-- ────────────────────────────────────────────────────────────────────────────

-- Supabase Auth'da yangi akkaunt yaratilganda:
--   • bazadagi birinchi akkaunt — faol administrator (yangi o'rnatish uchun);
--   • admin panelda yaratilgan akkaunt (app_metadata.zapravka_staff = true; bu belgini
--     faqat server kaliti qo'ya oladi) — faol emas xodim (rolini admin beradi);
--   • qolgan hammasi (saytda ro'yxatdan o'tgan, Google orqali kirgan) — mijoz.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_first boolean;
  is_staff boolean := coalesce(new.raw_app_meta_data ->> 'zapravka_staff', '') = 'true';
  display_name text := left(coalesce(
    nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, ''), '@', 1)
  ), 120);
begin
  -- Bir vaqtda ikkita "birinchi" foydalanuvchi paydo bo'lmasligi uchun
  lock table public.profiles in share row exclusive mode;
  is_first := not exists (select 1 from public.profiles);

  if is_first or is_staff then
    insert into public.profiles (id, email, full_name, role, is_active)
    values (
      new.id,
      new.email,
      display_name,
      case when is_first then 'admin' else 'operator' end::public.app_role,
      is_first
    );
  else
    insert into public.customers (id, email, full_name)
    values (new.id, new.email, display_name)
    on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

-- Auth'da email o'zgarsa, profildagi (yoki mijozdagi) nusxasini ham yangilaydi
create or replace function private.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  update public.customers set email = new.email where id = new.id;
  return new;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Filiallar
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  name_uz text not null check (char_length(btrim(name_uz)) between 1 and 80),
  name_ru text not null default '' check (char_length(name_ru) <= 80),
  address_uz text check (address_uz is null or char_length(address_uz) <= 300),
  address_ru text check (address_ru is null or char_length(address_ru) <= 300),
  phone text check (phone is null or char_length(phone) <= 30),
  -- Xaritadagi joyi (ikkalasi birga bo'ladi yoki ikkalasi ham bo'sh)
  latitude numeric(9, 6) check (latitude is null or latitude between -90 and 90),
  longitude numeric(9, 6) check (longitude is null or longitude between -180 and 180),
  -- Ish vaqti (Toshkent vaqti). closes_at < opens_at — tun bo'yi (masalan, 06:00–02:00)
  is_24h boolean not null default false,
  opens_at time not null default '07:00',
  closes_at time not null default '23:00',
  -- Dam olish kunlari: 1 — dushanba ... 7 — yakshanba
  days_off smallint[] not null default '{}',
  -- auto — ish vaqtiga qarab; open / closed — qo'lda (masalan, ta'mirlash)
  status_mode text not null default 'auto' check (status_mode in ('auto', 'open', 'closed')),
  status_note text check (status_note is null or char_length(status_note) <= 200),
  is_main boolean not null default false,
  -- Mijozlarga ko'rinadimi
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint branches_coordinates_pair check ((latitude is null) = (longitude is null)),
  constraint branches_days_off_valid check (days_off <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[]),
  constraint branches_hours_differ check (is_24h or opens_at <> closes_at)
);
comment on table public.branches is 'Filiallar: manzil, xaritadagi joy, ish vaqti, ochiq/yopiq holati';

create unique index if not exists branches_name_uz_key on public.branches (lower(btrim(name_uz)));
-- Asosiy filial faqat bitta
create unique index if not exists branches_single_main_idx on public.branches (is_main) where is_main;
create index if not exists branches_order_idx on public.branches (sort_order, name_uz);

alter table public.branches enable row level security;

-- Ko'rish: tizimga kirgan har kim (mijoz ham) — faol filiallarni; admin — hammasini
drop policy if exists "branches_select" on public.branches;
create policy "branches_select" on public.branches for select to authenticated
  using (is_active or (select private.has_role('admin')));
drop policy if exists "branches_insert" on public.branches;
create policy "branches_insert" on public.branches for insert to authenticated
  with check ((select private.has_role('admin')));
drop policy if exists "branches_update" on public.branches;
create policy "branches_update" on public.branches for update to authenticated
  using ((select private.has_role('admin')))
  with check ((select private.has_role('admin')));
drop policy if exists "branches_delete" on public.branches;
create policy "branches_delete" on public.branches for delete to authenticated
  using ((select private.has_role('admin')));

create or replace trigger branches_set_updated_at before update on public.branches
  for each row execute function private.set_updated_at();
create or replace trigger branches_set_creator before insert or update on public.branches
  for each row execute function private.set_creator();
create or replace trigger branches_audit after insert or update or delete on public.branches
  for each row execute function private.write_audit_log();

grant select, insert, update, delete on public.branches to authenticated;
revoke truncate, references, trigger on public.branches from authenticated;
grant select, insert, update, delete on public.branches to service_role;
revoke all on public.branches from anon;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Filial yoqilg'ilari: narx, bosim, bor/yo'q
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.branch_fuels (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null references public.branches (id) on delete cascade,
  kind public.fuel_kind not null,
  name_uz text not null check (char_length(btrim(name_uz)) between 1 and 60),
  name_ru text not null default '' check (char_length(name_ru) <= 60),
  unit public.fuel_unit not null,
  price numeric(14, 2) not null default 0 check (price >= 0),
  -- Bosim (atmosfera): metan/propan uchun; benzin va dizelda odatda bo'sh
  pressure numeric(5, 1) check (pressure is null or pressure between 0 and 400),
  is_available boolean not null default true,
  sort_order integer not null default 0,
  -- Mijoz "qachon yangilangan"ini ko'radi
  price_updated_at timestamptz not null default now(),
  pressure_updated_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.branch_fuels is 'Filialdagi yoqilg''ilar: narx, bosim, bor/yo''qligi';

create unique index if not exists branch_fuels_name_key
  on public.branch_fuels (branch_id, lower(btrim(name_uz)));
create index if not exists branch_fuels_branch_idx on public.branch_fuels (branch_id, sort_order);

-- Narx yoki bosim o'zgarganda "yangilangan vaqt" ni server o'zi qo'yadi
create or replace function private.stamp_branch_fuel()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.price_updated_at := now();
    new.pressure_updated_at := case when new.pressure is null then null else now() end;
  else
    new.price_updated_at := case
      when new.price is distinct from old.price then now() else old.price_updated_at end;
    new.pressure_updated_at := case
      when new.pressure is distinct from old.pressure
        then case when new.pressure is null then null else now() end
      else old.pressure_updated_at end;
  end if;
  return new;
end;
$$;

create or replace trigger branch_fuels_stamp before insert or update on public.branch_fuels
  for each row execute function private.stamp_branch_fuel();

alter table public.branch_fuels enable row level security;

drop policy if exists "branch_fuels_select" on public.branch_fuels;
create policy "branch_fuels_select" on public.branch_fuels for select to authenticated
  using (
    exists (
      select 1 from public.branches b
      where b.id = branch_id and (b.is_active or (select private.has_role('admin')))
    )
  );
drop policy if exists "branch_fuels_insert" on public.branch_fuels;
create policy "branch_fuels_insert" on public.branch_fuels for insert to authenticated
  with check ((select private.has_role('admin')));
drop policy if exists "branch_fuels_update" on public.branch_fuels;
create policy "branch_fuels_update" on public.branch_fuels for update to authenticated
  using ((select private.has_role('admin')))
  with check ((select private.has_role('admin')));
drop policy if exists "branch_fuels_delete" on public.branch_fuels;
create policy "branch_fuels_delete" on public.branch_fuels for delete to authenticated
  using ((select private.has_role('admin')));

create or replace trigger branch_fuels_set_updated_at before update on public.branch_fuels
  for each row execute function private.set_updated_at();
create or replace trigger branch_fuels_set_creator before insert or update on public.branch_fuels
  for each row execute function private.set_creator();
create or replace trigger branch_fuels_audit after insert or update or delete on public.branch_fuels
  for each row execute function private.write_audit_log();

grant select, insert, update, delete on public.branch_fuels to authenticated;
revoke truncate, references, trigger on public.branch_fuels from authenticated;
grant select, insert, update, delete on public.branch_fuels to service_role;
revoke all on public.branch_fuels from anon;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Mijoz bosh sahifasi: necha marta kelgan, qancha yoqilg'i olgan
-- ────────────────────────────────────────────────────────────────────────────

-- Faqat o'zi haqida: o'z mashinalari raqamlari bo'yicha shoxobchada yozilgan tashriflar.
-- Boshqa mashinalar, xodimlar yoki kassa ma'lumotlari qaytmaydi.
create or replace function public.customer_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_plates text[];
  v_this_month date := date_trunc('month', private.tashkent_date(now()))::date;
begin
  if v_uid is null or not exists (select 1 from public.customers c where c.id = v_uid) then
    raise exception 'NOT_CUSTOMER' using errcode = '42501';
  end if;

  select coalesce(array_agg(cv.plate_number order by cv.created_at), '{}')
  into v_plates
  from public.customer_vehicles cv
  where cv.customer_id = v_uid;

  return (
    with visits as (
      select
        v.id,
        v.recorded_at,
        v.plate_number,
        date_trunc('month', private.tashkent_date(v.recorded_at))::date as month
      from public.vehicles v
      where v.plate_number = any (v_plates)
    ),
    sales as (
      select
        ft.vehicle_id,
        ft.quantity,
        ft.amount,
        fc.kind,
        fc.unit,
        fc.name_uz,
        fc.name_ru
      from public.fuel_transactions ft
      join visits on visits.id = ft.vehicle_id
      join public.fuel_categories fc on fc.id = ft.fuel_category_id
    )
    select jsonb_build_object(
      'plates', to_jsonb(v_plates),
      'total', (select count(*) from visits),
      'this_month', (select count(*) from visits where month = v_this_month),
      'last_month', (
        select count(*) from visits where month = (v_this_month - interval '1 month')::date
      ),
      'first_visit', (select min(recorded_at) from visits),
      'last_visit', (select max(recorded_at) from visits),
      'spent', (select coalesce(sum(amount), 0) from sales),
      'fuels', (
        select coalesce(jsonb_agg(f order by f.amount desc), '[]'::jsonb)
        from (
          select
            s.kind, s.unit, s.name_uz, s.name_ru,
            sum(s.quantity) as quantity,
            sum(s.amount) as amount,
            count(distinct s.vehicle_id) as visits
          from sales s
          group by s.kind, s.unit, s.name_uz, s.name_ru
        ) f
      ),
      'months', (
        select jsonb_agg(
          jsonb_build_object(
            'month', to_char(m.month, 'YYYY-MM'),
            'visits', (select count(*) from visits where visits.month = m.month)
          )
          order by m.month
        )
        from (
          select generate_series(
            (v_this_month - interval '11 months')::timestamp,
            v_this_month::timestamp,
            interval '1 month'
          )::date as month
        ) m
      ),
      'recent', (
        select coalesce(jsonb_agg(r order by r.at desc), '[]'::jsonb)
        from (
          select
            v.recorded_at as at,
            v.plate_number as plate,
            (
              select coalesce(
                jsonb_agg(jsonb_build_object(
                  'name_uz', s.name_uz, 'name_ru', s.name_ru, 'unit', s.unit,
                  'quantity', s.quantity, 'amount', s.amount
                )),
                '[]'::jsonb
              )
              from sales s where s.vehicle_id = v.id
            ) as fuels
          from visits v
          order by v.recorded_at desc
          limit 10
        ) r
      )
    )
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Admin: mijozlar ro'yxati va mijozni xodimga aylantirish
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.admin_customers()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin', 'owner') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;

  return (
    select coalesce(jsonb_agg(row_data order by created_at desc), '[]'::jsonb)
    from (
      select
        c.created_at,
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
          'visits', (
            select count(*) from public.vehicles v
            join public.customer_vehicles cv on cv.plate_number = v.plate_number
            where cv.customer_id = c.id
          ),
          'last_visit', (
            select max(v.recorded_at) from public.vehicles v
            join public.customer_vehicles cv on cv.plate_number = v.plate_number
            where cv.customer_id = c.id
          )
        ) as row_data
      from public.customers c
    ) list
  );
end;
$$;

-- Mijoz akkauntini xodimga aylantiradi (masalan, xodim avval o'zi ro'yxatdan o'tgan bo'lsa
-- yoki akkaunt Supabase saytida qo'lda yaratilgan bo'lsa). Natija: faol emas "operator";
-- rolini va faolligini admin Foydalanuvchilar bo'limida beradi. Faqat admin.
create or replace function public.admin_customer_to_staff(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_customer public.customers%rowtype;
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;

  select * into v_customer from public.customers where id = p_user_id for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  insert into public.profiles (id, email, full_name, phone, role, is_active)
  values (
    v_customer.id,
    v_customer.email,
    left(coalesce(nullif(btrim(v_customer.full_name), ''), split_part(coalesce(v_customer.email, ''), '@', 1)), 120),
    v_customer.phone,
    'operator',
    false
  )
  on conflict (id) do nothing;

  delete from public.customers where id = p_user_id;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Funksiyalar ruxsati
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.prepare_customer_vehicle() from public, anon;
revoke all on function private.stamp_branch_fuel() from public, anon;
revoke all on function public.customer_dashboard() from public, anon;
revoke all on function public.admin_customers() from public, anon;
revoke all on function public.admin_customer_to_staff(uuid) from public, anon;

grant execute on function private.prepare_customer_vehicle() to authenticated, service_role;
grant execute on function private.stamp_branch_fuel() to authenticated, service_role;
grant execute on function public.customer_dashboard() to authenticated, service_role;
grant execute on function public.admin_customers() to authenticated, service_role;
grant execute on function public.admin_customer_to_staff(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
