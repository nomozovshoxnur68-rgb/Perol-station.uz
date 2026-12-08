-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — ruxsatlar tizimi (2-qism)
--
-- Nima qiladi:
--   1. role_permissions  — har bir rol uchun bo'limlar bo'yicha 4 ta amal:
--        ko'rish (view), qo'shish (create), o'zgartirish (edit), o'chirish (delete).
--      Admin (super admin) jadvalda yo'q — unga hamma narsa doim ruxsat.
--   2. user_permissions  — alohida odam uchun istisno: null = "rol bo'yicha",
--        true = "ruxsat bor", false = "ruxsat yo'q" (rolda bo'lsa ham).
--   3. private.can(bo'lim, amal) — yuqoridagi ikkalasini birlashtirib "mumkinmi?" deydi.
--      Jadvallardagi RLS qoidalari endi shu funksiya orqali ishlaydi: admin panelda
--      belgini o'zgartirsangiz, bazaning o'zi darhol shunga amal qiladi.
--   4. my_permissions()  — ilova menyu va tugmalarni shunga qarab ko'rsatadi.
--   5. "Ega" (owner): xodimlarni faollashtiradi / to'xtatadi, lekin rol va ruxsatlarni
--      faqat admin beradi yoki oladi.
--
-- Ma'lumotnoma jadvallar (yoqilg'i turlari, kirim/xarajat turkumlari, xodimlar, smenalar)
--   har bir faol foydalanuvchiga o'qish uchun ochiq qoladi: masalan, kassir sotuv kiritishi
--   uchun yoqilg'i nomlari va narxini bilishi kerak.
--
-- Qanday ishga tushiriladi: 20261210120000_owner_role.sql dan KEYIN,
--   Supabase → SQL Editor → shu faylni to'liq joylab → Run.
-- ════════════════════════════════════════════════════════════════════════════

begin;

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

commit;
