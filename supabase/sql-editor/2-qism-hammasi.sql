-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — 2-qism: HAMMASI BITTA FAYLDA (Supabase SQL Editor uchun)
--
-- Qanday ishlatiladi:
--   Supabase → SQL Editor → New query → shu faylning HAMMASINI joylang
--   (fayl ichida Ctrl+A, Ctrl+C, so'ng Editor'da Ctrl+V) → Run.
--   "Potential issue detected ... destructive operation" degan oyna chiqsa —
--   "Run this query" ni bosing: faqat eski ruxsat qoidalari yangisiga almashadi,
--   hech qanday yozuv o'chmaydi.
--
-- Ichida, tartib bilan, quyidagi 4 ta migratsiya bor (ularni alohida ishga tushirish
--   shart emas):
--     20261209120000_reports_and_admin   — hisobot va admin panel funksiyalari
--     20261210120000_owner_role          — yangi "Ega" (owner) roli
--     20261210130000_permissions         — rollar va ruxsatlar jadvali
--     20261210140000_daily_finance       — kunlik hisob va kunni avtomatik yopish
--
-- Qayta ishga tushirsa ham zarar qilmaydi: bor narsa qaytadan yaratilmaydi, faqat
--   yangilanadi.
--
-- "type public.app_role does not exist" yoki "NOTOʻGʻRI LOYIHA" xatosi — SQL Editor
--   boshqa loyihada ochilgan: chap yuqoridagi tanlagichdan Zapravka loyihasini tanlang.
--
-- Nega 1-qadam alohida: PostgreSQL rollar ro'yxatiga qo'shilgan yangi qiymatni
--   ("owner") o'sha tranzaksiyaning o'zida ishlatishga ruxsat bermaydi
--   (xato: unsafe use of new value "owner" of enum type app_role).
--   Shuning uchun avval rol qo'shilib saqlanadi (commit), qolgani keyin.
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
  if to_regclass('public.fuel_transactions') is null
     or to_regprocedure('private.tashkent_day_start(date)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261208120000_fuel_and_vehicles.sql ni Run qiling, keyin shu faylni';
  end if;
end
$guard$;

-- ────────────────────────────────────────────────────────────────────────────
-- 1-qadam: yangi "owner" (Ega) roli — darhol saqlanadi
--   ("there is no transaction in progress" degan ogohlantirish chiqsa — bu normal)
-- ────────────────────────────────────────────────────────────────────────────

alter type public.app_role add value if not exists 'owner' after 'admin';
commit;

-- ────────────────────────────────────────────────────────────────────────────
-- 2-qadam: qolgan hammasi bitta tranzaksiyada: biror joyda xato bo'lsa,
--   hech narsa yarim qolmaydi (hammasi bekor bo'ladi)
-- ────────────────────────────────────────────────────────────────────────────

begin;

-- ════════════════════════════════════════════════════════════════════════════
-- A. Hisobot va admin panel funksiyalari
--   (manba: supabase/migrations/20261209120000_reports_and_admin.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Hisobot: kunlar oralig'i bo'yicha raqamlar
-- ────────────────────────────────────────────────────────────────────────────

-- Sanalar Toshkent vaqti bo'yicha, ikkala chet ham kiradi. Oraliq ko'pi bilan 800 kun
-- (yil + o'tgan yil bilan solishtirish uchun).
create or replace function public.report_summary(p_from date, p_to date)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with
  bounds as (
    select
      least(p_from, p_to) as d_from,
      least(greatest(p_from, p_to), least(p_from, p_to) + 799) as d_to
  ),
  span as (
    select
      b.d_from,
      b.d_to,
      private.tashkent_day_start(b.d_from) as t_from,
      private.tashkent_day_start(b.d_to + 1) as t_to
    from bounds b
  ),
  days as (
    select g::date as day
    from span s, generate_series(s.d_from::timestamp, s.d_to::timestamp, interval '1 day') as g
  ),
  sales as (
    select private.tashkent_date(t.sold_at) as day, t.fuel_category_id, t.quantity, t.amount
    from public.fuel_transactions t, span s
    where t.sold_at >= s.t_from and t.sold_at < s.t_to
  ),
  arrivals as (
    select private.tashkent_date(v.recorded_at) as day, count(*) as vehicles
    from public.vehicles v, span s
    where v.recorded_at >= s.t_from and v.recorded_at < s.t_to
    group by 1
  ),
  other_income as (
    select private.tashkent_date(i.received_at) as day, sum(i.amount) as amount
    from public.income i, span s
    where i.received_at >= s.t_from and i.received_at < s.t_to
    group by 1
  ),
  spent as (
    select private.tashkent_date(x.spent_at) as day, x.category_id, x.amount
    from public.expenses x, span s
    where x.spent_at >= s.t_from and x.spent_at < s.t_to
  ),
  sales_by_day as (
    select day, sum(amount) as amount from sales group by day
  ),
  spent_by_day as (
    select day, sum(amount) as amount from spent group by day
  ),
  fuel_by_day as (
    select day, fuel_category_id, sum(quantity) as quantity, sum(amount) as amount
    from sales
    group by day, fuel_category_id
  ),
  fuel_totals as (
    select fuel_category_id, sum(quantity) as quantity, sum(amount) as amount
    from sales
    group by fuel_category_id
  )
  select jsonb_build_object(
    'from', s.d_from,
    'to', s.d_to,
    'days', (
      select jsonb_agg(
        jsonb_build_object(
          'day', d.day,
          'vehicles', coalesce(a.vehicles, 0),
          'fuel_revenue', coalesce(sd.amount, 0),
          'other_income', coalesce(oi.amount, 0),
          'expenses', coalesce(sp.amount, 0)
        )
        order by d.day
      )
      from days d
      left join arrivals a on a.day = d.day
      left join sales_by_day sd on sd.day = d.day
      left join other_income oi on oi.day = d.day
      left join spent_by_day sp on sp.day = d.day
    ),
    'fuel_daily', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'day', f.day,
          'fuel_category_id', f.fuel_category_id,
          'quantity', f.quantity,
          'amount', f.amount
        )
        order by f.day, f.fuel_category_id
      )
      from fuel_by_day f
    ), '[]'::jsonb),
    -- Faol turlar + shu davrda sotilgan (keyin o'chirilgan/faolsizlantirilgan) turlar
    'fuel', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'name_uz', c.name_uz,
          'name_ru', c.name_ru,
          'kind', c.kind,
          'unit', c.unit,
          'color_slot', c.color_slot,
          'quantity', coalesce(ft.quantity, 0),
          'amount', coalesce(ft.amount, 0)
        )
        order by c.sort_order, c.name_uz
      )
      from public.fuel_categories c
      left join fuel_totals ft on ft.fuel_category_id = c.id
      where c.is_active or ft.fuel_category_id is not null
    ), '[]'::jsonb),
    'expense_categories', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', x.category_id, 'name_uz', fc.name_uz, 'name_ru', fc.name_ru, 'amount', x.amount)
        order by x.amount desc
      )
      from (select category_id, sum(amount) as amount from spent group by category_id) x
      join public.finance_categories fc on fc.id = x.category_id
    ), '[]'::jsonb)
  )
  from span s
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Admin panel bosh sahifasi
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_since timestamptz := private.tashkent_day_start(private.tashkent_date(now()) - 13);
  v_result jsonb;
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;

  with
  days as (
    select (v_today - g)::date as day from generate_series(0, 13) as g
  ),
  arrivals as (
    select private.tashkent_date(v.recorded_at) as day, count(*) as n
    from public.vehicles v
    where v.recorded_at >= v_since
    group by 1
  ),
  revenue as (
    select private.tashkent_date(t.sold_at) as day, sum(t.amount) as amount
    from public.fuel_transactions t
    where t.sold_at >= v_since
    group by 1
  ),
  changes as (
    select private.tashkent_date(l.occurred_at) as day, count(*) as n
    from public.audit_logs l
    where l.occurred_at >= v_since
    group by 1
  )
  select jsonb_build_object(
    'today', v_today,
    'users', (
      select jsonb_build_object(
        'total', count(*),
        'active', count(*) filter (where p.is_active),
        'pending', count(*) filter (where not p.is_active),
        'by_role', coalesce((
          select jsonb_object_agg(r.role, r.n)
          from (
            select p2.role, count(*) as n
            from public.profiles p2
            where p2.is_active
            group by p2.role
          ) r
        ), '{}'::jsonb)
      )
      from public.profiles p
    ),
    'activity', (
      select jsonb_agg(
        jsonb_build_object(
          'day', d.day,
          'vehicles', coalesce(a.n, 0),
          'revenue', coalesce(r.amount, 0),
          'changes', coalesce(c.n, 0)
        )
        order by d.day
      )
      from days d
      left join arrivals a on a.day = d.day
      left join revenue r on r.day = d.day
      left join changes c on c.day = d.day
    ),
    'tables', jsonb_build_object(
      'vehicles', (select count(*) from public.vehicles),
      'fuel_transactions', (select count(*) from public.fuel_transactions),
      'fuel_deliveries', (select count(*) from public.fuel_deliveries),
      'fuel_categories', (select count(*) from public.fuel_categories),
      'employees', (select count(*) from public.employees),
      'shifts', (select count(*) from public.shifts),
      'income', (select count(*) from public.income),
      'expenses', (select count(*) from public.expenses),
      'camera_events', (select count(*) from public.camera_events),
      'audit_logs', (select count(*) from public.audit_logs)
    ),
    'last_change_at', (select max(l.occurred_at) from public.audit_logs l)
  )
  into v_result;

  return v_result;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Ruxsatlar: faqat tizimga kirganlar va server
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function public.report_summary(date, date) from public, anon;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.report_summary(date, date) to authenticated, service_role;
grant execute on function public.admin_overview() to authenticated, service_role;

-- ════════════════════════════════════════════════════════════════════════════
-- B. Rollar va ruxsatlar
--   (manba: supabase/migrations/20261210130000_permissions.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Bo'limlar ro'yxati va jadvallar
-- ────────────────────────────────────────────────────────────────────────────

-- Ruxsat beriladigan bo'limlar (ilovadagi src/features/auth/permissions.ts bilan bir xil)
create or replace function private.permission_modules()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'dashboard', 'vehicles', 'fuel', 'finance', 'cash',
    'employees', 'shifts', 'reports', 'excel', 'cameras', 'audit'
  ]::text[]
$$;

create table if not exists public.role_permissions (
  id uuid primary key default gen_random_uuid(),
  role public.app_role not null check (role <> 'admin'),
  module text not null check (module = any (private.permission_modules())),
  can_view boolean not null default false,
  can_create boolean not null default false,
  can_edit boolean not null default false,
  can_delete boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (role, module),
  -- Ko'ra olmaydigan narsani qo'shish/o'zgartirish/o'chirish ma'nosiz
  constraint role_permissions_view_first check (can_view or not (can_create or can_edit or can_delete))
);
comment on table public.role_permissions is 'Rollar bo''yicha ruxsatlar (admin panelda o''zgartiriladi)';

create table if not exists public.user_permissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  module text not null check (module = any (private.permission_modules())),
  -- null — rol bo'yicha; true — ruxsat bor; false — ruxsat yo'q
  can_view boolean,
  can_create boolean,
  can_edit boolean,
  can_delete boolean,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, module)
);
comment on table public.user_permissions is 'Alohida foydalanuvchi uchun ruxsat istisnolari';

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Boshlang'ich ruxsatlar (avvalgi RLS qoidalariga mos)
--    V — ko'rish, C — qo'shish, E — o'zgartirish, D — o'chirish
-- ────────────────────────────────────────────────────────────────────────────

insert into public.role_permissions (role, module, can_view, can_create, can_edit, can_delete)
select r.role::public.app_role, r.module,
  position('V' in r.flags) > 0,
  position('C' in r.flags) > 0,
  position('E' in r.flags) > 0,
  position('D' in r.flags) > 0
from (values
  -- Ega: hammasini ko'radi va tuzatadi
  ('owner', 'dashboard', 'V'), ('owner', 'vehicles', 'VCED'), ('owner', 'fuel', 'VCED'),
  ('owner', 'finance', 'VCED'), ('owner', 'cash', 'VCED'), ('owner', 'employees', 'VCED'),
  ('owner', 'shifts', 'VCED'), ('owner', 'reports', 'VCED'), ('owner', 'excel', 'VCED'),
  ('owner', 'cameras', 'VCED'), ('owner', 'audit', 'V'),
  -- Menejer
  ('manager', 'dashboard', 'V'), ('manager', 'vehicles', 'VCED'), ('manager', 'fuel', 'VCED'),
  ('manager', 'finance', 'VCED'), ('manager', 'cash', 'VCED'), ('manager', 'employees', 'VCE'),
  ('manager', 'shifts', 'VCE'), ('manager', 'reports', 'VC'), ('manager', 'excel', 'VC'),
  ('manager', 'cameras', 'VCE'), ('manager', 'audit', ''),
  -- Kassir: kiritadi, lekin keyin o'zgartira olmaydi
  ('cashier', 'dashboard', 'V'), ('cashier', 'vehicles', 'VC'), ('cashier', 'fuel', 'V'),
  ('cashier', 'finance', 'VC'), ('cashier', 'cash', 'VC'), ('cashier', 'employees', ''),
  ('cashier', 'shifts', ''), ('cashier', 'reports', ''), ('cashier', 'excel', ''),
  ('cashier', 'cameras', ''), ('cashier', 'audit', ''),
  -- Operator
  ('operator', 'dashboard', 'V'), ('operator', 'vehicles', 'VC'), ('operator', 'fuel', 'VC'),
  ('operator', 'finance', ''), ('operator', 'cash', ''), ('operator', 'employees', ''),
  ('operator', 'shifts', ''), ('operator', 'reports', ''), ('operator', 'excel', ''),
  ('operator', 'cameras', 'VCE'), ('operator', 'audit', ''),
  -- Buxgalter
  ('accountant', 'dashboard', 'V'), ('accountant', 'vehicles', 'V'), ('accountant', 'fuel', 'V'),
  ('accountant', 'finance', 'VCE'), ('accountant', 'cash', 'VCE'), ('accountant', 'employees', 'V'),
  ('accountant', 'shifts', 'V'), ('accountant', 'reports', 'VC'), ('accountant', 'excel', 'VC'),
  ('accountant', 'cameras', ''), ('accountant', 'audit', '')
) as r (role, module, flags)
on conflict (role, module) do nothing;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. "Mumkinmi?" funksiyasi
-- ────────────────────────────────────────────────────────────────────────────

-- Joriy foydalanuvchi shu bo'limda shu amalni bajara oladimi?
--   admin → doim ha; faol emas → doim yo'q;
--   aks holda: alohida istisno (bo'lsa) → rol ruxsati → yo'q.
create or replace function private.can(p_module text, p_action text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select p.id, p.role from public.profiles p where p.id = auth.uid() and p.is_active
  )
  select coalesce(
    (select true from me where me.role = 'admin'),
    (
      select case p_action
        when 'view' then up.can_view
        when 'create' then up.can_create
        when 'edit' then up.can_edit
        when 'delete' then up.can_delete
      end
      from public.user_permissions up join me on up.user_id = me.id
      where up.module = p_module
    ),
    (
      select case p_action
        when 'view' then rp.can_view
        when 'create' then rp.can_create
        when 'edit' then rp.can_edit
        when 'delete' then rp.can_delete
      end
      from public.role_permissions rp join me on rp.role = me.role
      where rp.module = p_module
    ),
    false
  )
$$;

-- Ilova uchun: joriy foydalanuvchining hamma bo'limdagi haqiqiy ruxsatlari
create or replace function public.my_permissions()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_object_agg(
      m.module,
      jsonb_build_object(
        'view', private.can(m.module, 'view'),
        'create', private.can(m.module, 'create'),
        'edit', private.can(m.module, 'edit'),
        'delete', private.can(m.module, 'delete')
      )
    ),
    '{}'::jsonb
  )
  from unnest(private.permission_modules()) as m (module)
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Ega: xodimlarni faollashtiradi, lekin rol va ruxsatlarni faqat admin beradi
-- ────────────────────────────────────────────────────────────────────────────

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
    if new.role is distinct from old.role and not private.has_role('admin') then
      raise exception 'ONLY_ADMIN_CAN_CHANGE_ROLE' using errcode = '42501';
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

drop policy if exists "profiles_update" on public.profiles;
create policy "profiles_update" on public.profiles for update to authenticated
  using (
    (id = (select auth.uid()) and (select private.is_active_user()))
    or (select private.has_role('admin'))
    or ((select private.has_role('owner')) and role not in ('admin', 'owner'))
  )
  with check (
    id = (select auth.uid())
    or (select private.has_role('admin'))
    or ((select private.has_role('owner')) and role not in ('admin', 'owner'))
  );

-- Shoxobcha sozlamalarini ega ham o'zgartira oladi
drop policy if exists "station_settings_update" on public.station_settings;
create policy "station_settings_update" on public.station_settings for update to authenticated
  using ((select private.has_role('admin', 'owner')))
  with check ((select private.has_role('admin', 'owner')));

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Jadvallar endi private.can() orqali himoyalanadi
-- ────────────────────────────────────────────────────────────────────────────

-- employees (o'qish — hamma faol foydalanuvchi, ism-familiya kerak)
drop policy if exists "employees_insert" on public.employees;
drop policy if exists "employees_update" on public.employees;
drop policy if exists "employees_delete" on public.employees;
create policy "employees_insert" on public.employees for insert to authenticated
  with check ((select private.can('employees', 'create')));
create policy "employees_update" on public.employees for update to authenticated
  using ((select private.can('employees', 'edit')))
  with check ((select private.can('employees', 'edit')));
create policy "employees_delete" on public.employees for delete to authenticated
  using ((select private.can('employees', 'delete')));

-- shifts: ruxsati borlar — hammasi; xodim — o'z smenasini ochadi va yopadi
drop policy if exists "shifts_insert" on public.shifts;
drop policy if exists "shifts_update" on public.shifts;
drop policy if exists "shifts_delete" on public.shifts;
create policy "shifts_insert" on public.shifts for insert to authenticated
  with check (
    (select private.can('shifts', 'create'))
    or (
      (select private.is_active_user())
      and status = 'open'
      and (select private.owns_employee(employee_id))
    )
  );
create policy "shifts_update" on public.shifts for update to authenticated
  using (
    (select private.can('shifts', 'edit'))
    or (
      (select private.is_active_user())
      and status = 'open'
      and (select private.owns_employee(employee_id))
    )
  )
  with check (
    (select private.can('shifts', 'edit'))
    or (
      (select private.is_active_user())
      and status in ('open', 'closed')
      and (select private.owns_employee(employee_id))
    )
  );
create policy "shifts_delete" on public.shifts for delete to authenticated
  using ((select private.can('shifts', 'delete')));

-- fuel_categories (o'qish — hamma faol foydalanuvchi; narx va turni o'zgartirish — "fuel/edit")
drop policy if exists "fuel_categories_insert" on public.fuel_categories;
drop policy if exists "fuel_categories_update" on public.fuel_categories;
drop policy if exists "fuel_categories_delete" on public.fuel_categories;
create policy "fuel_categories_insert" on public.fuel_categories for insert to authenticated
  with check ((select private.can('fuel', 'edit')));
create policy "fuel_categories_update" on public.fuel_categories for update to authenticated
  using ((select private.can('fuel', 'edit')))
  with check ((select private.can('fuel', 'edit')));
create policy "fuel_categories_delete" on public.fuel_categories for delete to authenticated
  using ((select private.can('fuel', 'delete')));

-- finance_categories (o'qish — hamma faol foydalanuvchi)
drop policy if exists "finance_categories_insert" on public.finance_categories;
drop policy if exists "finance_categories_update" on public.finance_categories;
drop policy if exists "finance_categories_delete" on public.finance_categories;
create policy "finance_categories_insert" on public.finance_categories for insert to authenticated
  with check ((select private.can('finance', 'edit')));
create policy "finance_categories_update" on public.finance_categories for update to authenticated
  using ((select private.can('finance', 'edit')))
  with check ((select private.can('finance', 'edit')));
create policy "finance_categories_delete" on public.finance_categories for delete to authenticated
  using ((select private.can('finance', 'delete')));

-- vehicles + fuel_transactions → "vehicles" (mashinalar va sotuvlar)
drop policy if exists "vehicles_select" on public.vehicles;
drop policy if exists "vehicles_insert" on public.vehicles;
drop policy if exists "vehicles_update" on public.vehicles;
drop policy if exists "vehicles_delete" on public.vehicles;
create policy "vehicles_select" on public.vehicles for select to authenticated
  using ((select private.can('vehicles', 'view')));
create policy "vehicles_insert" on public.vehicles for insert to authenticated
  with check ((select private.can('vehicles', 'create')));
create policy "vehicles_update" on public.vehicles for update to authenticated
  using ((select private.can('vehicles', 'edit')))
  with check ((select private.can('vehicles', 'edit')));
create policy "vehicles_delete" on public.vehicles for delete to authenticated
  using ((select private.can('vehicles', 'delete')));

drop policy if exists "fuel_transactions_select" on public.fuel_transactions;
drop policy if exists "fuel_transactions_insert" on public.fuel_transactions;
drop policy if exists "fuel_transactions_update" on public.fuel_transactions;
drop policy if exists "fuel_transactions_delete" on public.fuel_transactions;
create policy "fuel_transactions_select" on public.fuel_transactions for select to authenticated
  using ((select private.can('vehicles', 'view')));
create policy "fuel_transactions_insert" on public.fuel_transactions for insert to authenticated
  with check ((select private.can('vehicles', 'create')));
create policy "fuel_transactions_update" on public.fuel_transactions for update to authenticated
  using ((select private.can('vehicles', 'edit')))
  with check ((select private.can('vehicles', 'edit')));
create policy "fuel_transactions_delete" on public.fuel_transactions for delete to authenticated
  using ((select private.can('vehicles', 'delete')));

-- fuel_deliveries → "fuel"
drop policy if exists "fuel_deliveries_select" on public.fuel_deliveries;
drop policy if exists "fuel_deliveries_insert" on public.fuel_deliveries;
drop policy if exists "fuel_deliveries_update" on public.fuel_deliveries;
drop policy if exists "fuel_deliveries_delete" on public.fuel_deliveries;
create policy "fuel_deliveries_select" on public.fuel_deliveries for select to authenticated
  using ((select private.can('fuel', 'view')));
create policy "fuel_deliveries_insert" on public.fuel_deliveries for insert to authenticated
  with check ((select private.can('fuel', 'create')));
create policy "fuel_deliveries_update" on public.fuel_deliveries for update to authenticated
  using ((select private.can('fuel', 'edit')))
  with check ((select private.can('fuel', 'edit')));
create policy "fuel_deliveries_delete" on public.fuel_deliveries for delete to authenticated
  using ((select private.can('fuel', 'delete')));

-- fuel_stock_counts → "fuel" (o'lchov — narx kabi boshqaruv ishi: "edit")
drop policy if exists "fuel_stock_counts_select" on public.fuel_stock_counts;
drop policy if exists "fuel_stock_counts_insert" on public.fuel_stock_counts;
drop policy if exists "fuel_stock_counts_update" on public.fuel_stock_counts;
drop policy if exists "fuel_stock_counts_delete" on public.fuel_stock_counts;
create policy "fuel_stock_counts_select" on public.fuel_stock_counts for select to authenticated
  using ((select private.can('fuel', 'view')));
create policy "fuel_stock_counts_insert" on public.fuel_stock_counts for insert to authenticated
  with check ((select private.can('fuel', 'edit')));
create policy "fuel_stock_counts_update" on public.fuel_stock_counts for update to authenticated
  using ((select private.can('fuel', 'edit')))
  with check ((select private.can('fuel', 'edit')));
create policy "fuel_stock_counts_delete" on public.fuel_stock_counts for delete to authenticated
  using ((select private.can('fuel', 'delete')));

-- income → "finance"
drop policy if exists "income_select" on public.income;
drop policy if exists "income_insert" on public.income;
drop policy if exists "income_update" on public.income;
drop policy if exists "income_delete" on public.income;
create policy "income_select" on public.income for select to authenticated
  using ((select private.can('finance', 'view')));
create policy "income_insert" on public.income for insert to authenticated
  with check ((select private.can('finance', 'create')));
create policy "income_update" on public.income for update to authenticated
  using ((select private.can('finance', 'edit')))
  with check ((select private.can('finance', 'edit')));
create policy "income_delete" on public.income for delete to authenticated
  using ((select private.can('finance', 'delete')));

-- expenses → "finance"; kassir faqat o'zi kiritgan xarajatlarni ko'radi (ish haqi maxfiy)
drop policy if exists "expenses_select" on public.expenses;
drop policy if exists "expenses_insert" on public.expenses;
drop policy if exists "expenses_update" on public.expenses;
drop policy if exists "expenses_delete" on public.expenses;
create policy "expenses_select" on public.expenses for select to authenticated
  using (
    (select private.can('finance', 'view'))
    and (not (select private.has_role('cashier')) or created_by = (select auth.uid()))
  );
create policy "expenses_insert" on public.expenses for insert to authenticated
  with check ((select private.can('finance', 'create')));
create policy "expenses_update" on public.expenses for update to authenticated
  using ((select private.can('finance', 'edit')))
  with check ((select private.can('finance', 'edit')));
create policy "expenses_delete" on public.expenses for delete to authenticated
  using ((select private.can('finance', 'delete')));

-- cash_records → "cash"
drop policy if exists "cash_records_select" on public.cash_records;
drop policy if exists "cash_records_insert" on public.cash_records;
drop policy if exists "cash_records_update" on public.cash_records;
drop policy if exists "cash_records_delete" on public.cash_records;
create policy "cash_records_select" on public.cash_records for select to authenticated
  using ((select private.can('cash', 'view')));
create policy "cash_records_insert" on public.cash_records for insert to authenticated
  with check ((select private.can('cash', 'create')));
create policy "cash_records_update" on public.cash_records for update to authenticated
  using ((select private.can('cash', 'edit')))
  with check ((select private.can('cash', 'edit')));
create policy "cash_records_delete" on public.cash_records for delete to authenticated
  using ((select private.can('cash', 'delete')));

-- camera_events → "cameras"
drop policy if exists "camera_events_select" on public.camera_events;
drop policy if exists "camera_events_insert" on public.camera_events;
drop policy if exists "camera_events_update" on public.camera_events;
drop policy if exists "camera_events_delete" on public.camera_events;
create policy "camera_events_select" on public.camera_events for select to authenticated
  using ((select private.can('cameras', 'view')));
create policy "camera_events_insert" on public.camera_events for insert to authenticated
  with check ((select private.can('cameras', 'create')));
create policy "camera_events_update" on public.camera_events for update to authenticated
  using ((select private.can('cameras', 'edit')))
  with check ((select private.can('cameras', 'edit')));
create policy "camera_events_delete" on public.camera_events for delete to authenticated
  using ((select private.can('cameras', 'delete')));

-- reports → "reports"; o'zi yaratgan hisobotni muallif ham o'zgartira oladi
drop policy if exists "reports_select" on public.reports;
drop policy if exists "reports_insert" on public.reports;
drop policy if exists "reports_update" on public.reports;
drop policy if exists "reports_delete" on public.reports;
create policy "reports_select" on public.reports for select to authenticated
  using ((select private.can('reports', 'view')));
create policy "reports_insert" on public.reports for insert to authenticated
  with check ((select private.can('reports', 'create')));
create policy "reports_update" on public.reports for update to authenticated
  using (
    (select private.can('reports', 'edit'))
    or ((select private.can('reports', 'create')) and created_by = (select auth.uid()))
  )
  with check ((select private.can('reports', 'create')) or (select private.can('reports', 'edit')));
create policy "reports_delete" on public.reports for delete to authenticated
  using (
    (select private.can('reports', 'delete'))
    or ((select private.can('reports', 'create')) and created_by = (select auth.uid()))
  );

-- audit_logs → "audit" (ega ham kim nima qilganini ko'radi)
drop policy if exists "audit_logs_select" on public.audit_logs;
create policy "audit_logs_select" on public.audit_logs for select to authenticated
  using ((select private.can('audit', 'view')));

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Ruxsat jadvallarining o'z himoyasi: o'zgartirish — faqat admin
-- ────────────────────────────────────────────────────────────────────────────

alter table public.role_permissions enable row level security;
alter table public.user_permissions enable row level security;

drop policy if exists "role_permissions_select" on public.role_permissions;
create policy "role_permissions_select" on public.role_permissions for select to authenticated
  using ((select private.is_active_user()));
drop policy if exists "role_permissions_insert" on public.role_permissions;
create policy "role_permissions_insert" on public.role_permissions for insert to authenticated
  with check ((select private.has_role('admin')));
drop policy if exists "role_permissions_update" on public.role_permissions;
create policy "role_permissions_update" on public.role_permissions for update to authenticated
  using ((select private.has_role('admin')))
  with check ((select private.has_role('admin')));
drop policy if exists "role_permissions_delete" on public.role_permissions;
create policy "role_permissions_delete" on public.role_permissions for delete to authenticated
  using ((select private.has_role('admin')));

drop policy if exists "user_permissions_select" on public.user_permissions;
create policy "user_permissions_select" on public.user_permissions for select to authenticated
  using ((select private.has_role('admin')) or user_id = (select auth.uid()));
drop policy if exists "user_permissions_insert" on public.user_permissions;
create policy "user_permissions_insert" on public.user_permissions for insert to authenticated
  with check ((select private.has_role('admin')));
drop policy if exists "user_permissions_update" on public.user_permissions;
create policy "user_permissions_update" on public.user_permissions for update to authenticated
  using ((select private.has_role('admin')))
  with check ((select private.has_role('admin')));
drop policy if exists "user_permissions_delete" on public.user_permissions;
create policy "user_permissions_delete" on public.user_permissions for delete to authenticated
  using ((select private.has_role('admin')));

-- Har bir o'zgarish jurnalga yoziladi (kim, qachon, nimani)
create or replace trigger role_permissions_set_updated_at before update on public.role_permissions
  for each row execute function private.set_updated_at();
create or replace trigger role_permissions_audit after insert or update or delete on public.role_permissions
  for each row execute function private.write_audit_log();
create or replace trigger user_permissions_set_updated_at before update on public.user_permissions
  for each row execute function private.set_updated_at();
create or replace trigger user_permissions_audit after insert or update or delete on public.user_permissions
  for each row execute function private.write_audit_log();

create index if not exists user_permissions_user_idx on public.user_permissions (user_id);

-- ────────────────────────────────────────────────────────────────────────────
-- 7. API ruxsatlari (yangi jadvallar avtomatik ochilmaydi)
-- ────────────────────────────────────────────────────────────────────────────

grant select, insert, update, delete on public.role_permissions, public.user_permissions
  to authenticated, service_role;
revoke truncate, references, trigger on public.role_permissions, public.user_permissions
  from authenticated;
revoke all on public.role_permissions, public.user_permissions from anon;

revoke all on function private.permission_modules() from public, anon;
revoke all on function private.can(text, text) from public, anon;
revoke all on function public.my_permissions() from public, anon;
grant execute on function private.permission_modules() to authenticated, service_role;
grant execute on function private.can(text, text) to authenticated, service_role;
grant execute on function public.my_permissions() to authenticated, service_role;

-- ════════════════════════════════════════════════════════════════════════════
-- C. Kunlik hisob va kunni avtomatik yopish
--   (manba: supabase/migrations/20261210140000_daily_finance.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Kunlar bo'yicha hisob (bitta joyda yozilgan — ham sahifa, ham server ishlatadi)
-- ────────────────────────────────────────────────────────────────────────────

-- Chaqirgan foydalanuvchi huquqi bilan ishlaydi (security invoker).
-- Oraliq ko'pi bilan 400 kun.
create or replace function private.finance_days(p_from date, p_to date)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with
  bounds as (
    select
      least(p_from, p_to) as d_from,
      least(greatest(p_from, p_to), least(p_from, p_to) + 399) as d_to
  ),
  span as (
    select
      b.d_from,
      b.d_to,
      private.tashkent_day_start(b.d_from) as t_from,
      private.tashkent_day_start(b.d_to + 1) as t_to
    from bounds b
  ),
  days as (
    select g::date as day
    from span s, generate_series(s.d_from::timestamp, s.d_to::timestamp, interval '1 day') as g
  ),
  arrivals as (
    select private.tashkent_date(v.recorded_at) as day, count(*) as n
    from public.vehicles v, span s
    where v.recorded_at >= s.t_from and v.recorded_at < s.t_to
    group by 1
  ),
  sales as (
    select
      private.tashkent_date(t.sold_at) as day,
      sum(t.amount) as total,
      sum(t.amount) filter (where t.payment_method = 'cash') as cash,
      sum(t.amount) filter (where t.payment_method = 'card') as card,
      sum(t.amount) filter (where t.payment_method = 'transfer') as transfer
    from public.fuel_transactions t, span s
    where t.sold_at >= s.t_from and t.sold_at < s.t_to
    group by 1
  ),
  inc as (
    select
      private.tashkent_date(i.received_at) as day,
      sum(i.amount) as total,
      sum(i.amount) filter (where i.payment_method = 'cash') as cash,
      sum(i.amount) filter (where i.payment_method = 'card') as card,
      sum(i.amount) filter (where i.payment_method = 'transfer') as transfer
    from public.income i, span s
    where i.received_at >= s.t_from and i.received_at < s.t_to
    group by 1
  ),
  exp as (
    select
      private.tashkent_date(e.spent_at) as day,
      sum(e.amount) as total,
      sum(e.amount) filter (where e.payment_method = 'cash') as cash,
      sum(e.amount) filter (where e.payment_method = 'card') as card,
      sum(e.amount) filter (where e.payment_method = 'transfer') as transfer
    from public.expenses e, span s
    where e.spent_at >= s.t_from and e.spent_at < s.t_to
    group by 1
  ),
  till as (
    select
      private.tashkent_date(c.recorded_at) as day,
      sum(c.amount) filter (where c.record_type = 'cash_in') as cash_in,
      sum(c.amount) filter (where c.record_type = 'cash_out') as cash_out,
      -- Kun boshidagi birinchi va kun oxiridagi oxirgi sanoq
      (array_agg(c.amount order by c.recorded_at) filter (where c.record_type = 'opening'))[1] as opening,
      (array_agg(c.amount order by c.recorded_at desc) filter (where c.record_type = 'closing'))[1] as closing
    from public.cash_records c, span s
    where c.recorded_at >= s.t_from and c.recorded_at < s.t_to
    group by 1
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'day', d.day,
        'vehicles', coalesce(a.n, 0),
        'fuel_total', coalesce(sa.total, 0),
        'fuel_cash', coalesce(sa.cash, 0),
        'fuel_card', coalesce(sa.card, 0),
        'fuel_transfer', coalesce(sa.transfer, 0),
        'income_total', coalesce(i.total, 0),
        'income_cash', coalesce(i.cash, 0),
        'income_card', coalesce(i.card, 0),
        'income_transfer', coalesce(i.transfer, 0),
        'expense_total', coalesce(e.total, 0),
        'expense_cash', coalesce(e.cash, 0),
        'expense_card', coalesce(e.card, 0),
        'expense_transfer', coalesce(e.transfer, 0),
        'cash_in', coalesce(c.cash_in, 0),
        'cash_out', coalesce(c.cash_out, 0),
        'opening', c.opening,
        'closing', c.closing
      )
      order by d.day
    ),
    '[]'::jsonb
  )
  from days d
  left join arrivals a on a.day = d.day
  left join sales sa on sa.day = d.day
  left join inc i on i.day = d.day
  left join exp e on e.day = d.day
  left join till c on c.day = d.day
$$;

-- Sahifalar uchun: ruxsatlar doirasidagi kunlik hisob
create or replace function public.daily_finance(p_from date, p_to date)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'from', least(p_from, p_to),
    'to', greatest(p_from, p_to),
    'days', private.finance_days(p_from, p_to)
  )
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Yopilgan kunlar
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.daily_closings (
  id uuid primary key default gen_random_uuid(),
  day date not null unique,
  -- Shu kunning to'liq hisobi (finance_days bilan bir xil ko'rinishda), yopilgan paytdagi holat
  data jsonb not null,
  -- null — server avtomatik yopgan
  closed_by uuid references public.profiles (id) on delete set null,
  closed_at timestamptz not null default now()
);
comment on table public.daily_closings is 'Yopilgan kunlar: kunlik hisobning saqlangan nusxasi';

create index if not exists daily_closings_day_idx on public.daily_closings (day desc);

-- Kunni yopadi yoki qayta yopadi (to'liq raqamlar bilan, RLS'siz — shuning uchun faqat
-- server va quyidagi public.close_day() orqali chaqiriladi)
create or replace function private.close_day(p_day date, p_by uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_data jsonb := private.finance_days(p_day, p_day) -> 0;
begin
  insert into public.daily_closings (day, data, closed_by, closed_at)
  values (p_day, v_data, p_by, now())
  on conflict (day) do update
    set data = excluded.data, closed_by = excluded.closed_by, closed_at = excluded.closed_at;
  return v_data;
end;
$$;

-- Admin yoki ega kunni qo'lda yopadi (masalan, kechagi sanoq kiritilgandan keyin)
create or replace function public.close_day(p_day date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin', 'owner') then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  if p_day > private.tashkent_date(now()) then
    raise exception 'TIME_IN_FUTURE' using errcode = '22023';
  end if;
  return private.close_day(p_day, auth.uid());
end;
$$;

alter table public.daily_closings enable row level security;

-- Ko'rish: moliyani tuzata oladiganlar va ega (kassir emas — unda faqat o'z yozuvlari)
drop policy if exists "daily_closings_select" on public.daily_closings;
create policy "daily_closings_select" on public.daily_closings for select to authenticated
  using ((select private.can('finance', 'edit')) or (select private.has_role('owner')));
-- Yozish faqat close_day() orqali; o'chirish — admin
drop policy if exists "daily_closings_delete" on public.daily_closings;
create policy "daily_closings_delete" on public.daily_closings for delete to authenticated
  using ((select private.has_role('admin')));

create or replace trigger daily_closings_audit after insert or update or delete on public.daily_closings
  for each row execute function private.write_audit_log();

grant select, delete on public.daily_closings to authenticated;
grant select, insert, update, delete on public.daily_closings to service_role;
revoke truncate, references, trigger on public.daily_closings from authenticated;
revoke all on public.daily_closings from anon;

revoke all on function private.finance_days(date, date) from public, anon;
revoke all on function private.close_day(date, uuid) from public, anon, authenticated;
revoke all on function public.daily_finance(date, date) from public, anon;
revoke all on function public.close_day(date) from public, anon;
grant execute on function private.finance_days(date, date) to authenticated, service_role;
grant execute on function private.close_day(date, uuid) to service_role;
grant execute on function public.daily_finance(date, date) to authenticated, service_role;
grant execute on function public.close_day(date) to authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Server vazifasi: har kuni 00:05 da (Toshkent = UTC+5 → 19:05 UTC) kechagi kunni yopish
-- ────────────────────────────────────────────────────────────────────────────

do $cron$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron yoʻq: kunlar avtomatik yopilmaydi, admin paneldan qoʻlda yoping';
    return;
  end if;
  begin
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule(
      'zapravka-close-day',
      '5 19 * * *',
      'select private.close_day(private.tashkent_date(now()) - 1, null)'
    );
  exception when others then
    -- Bu holda: Supabase → Integrations → Cron ni yoqing, so'ng SQL Editor'da bitta qator:
    --   select cron.schedule('zapravka-close-day', '5 19 * * *',
    --     'select private.close_day(private.tashkent_date(now()) - 1, null)');
    raise notice 'pg_cron vazifasini qoʻshib boʻlmadi (%). Cron ni yoqib, shu fayldagi 3-boʻlim izohidagi bitta qatorni ishga tushiring', sqlerrm;
  end;
end
$cron$;

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
