-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — L bosqich: har rolning ish tartibi, vazifalar, nasiya,
--                    nosozliklar, avtomatik/qo'lda rejimlar va jonli zapravka
--
-- Nima qiladi:
--   1) Uchta yangi bo'lim ruxsati: "tasks" (vazifalar), "credit" (nasiya), "faults" (nosozliklar).
--      Operator endi smenalar jadvalini ko'radi. Kassa, Terminal va Rahbar cheklovlari o'zgarmaydi.
--   2) Vazifalar: rahbar rolga yoki odamga vazifa beradi (bir martalik, har kuni, har hafta).
--      my_work() — bosh sahifa: smena, bugungi ishlarning holati (o'zi tekshiriladi), vazifalar.
--   3) Nasiya: kim qancha qarzga oldi, qancha qaytardi, muddati va limiti. Nasiya kassadagi
--      kutilgan naqddan ayiriladi, qaytarilgani qo'shiladi.
--   4) Nosozliklar: kolonka, rezervuar, terminal va boshqa uskunalar ta'miri (xarajati bilan).
--   5) Ish rejimi (avtomatik / qo'lda): kolonka savdosi, terminal, yoqilg'i qabuli,
--      smenani yopish, kunni yopish.
--   6) station_live() — 3D zapravka uchun kolonka va rezervuarlarning hozirgi holati.
--
-- Qanday ishga tushiriladi: oldingi migratsiyalardan KEYIN, Supabase → SQL Editor →
--   shu faylni to'liq joylab → Run.
-- ════════════════════════════════════════════════════════════════════════════

begin;

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Yangi bo'limlar va ruxsatlar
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
    'branches', 'customers', 'kolonka', 'ai', 'payroll',
    'tasks', 'credit', 'faults'
  ]::text[]
$$;

insert into public.role_permissions (role, module, can_view, can_create, can_edit, can_delete)
select r.role::public.app_role, r.module,
  position('V' in r.flags) > 0,
  position('C' in r.flags) > 0,
  position('E' in r.flags) > 0,
  position('D' in r.flags) > 0
from (values
  ('owner', 'tasks', 'VCED'), ('manager', 'tasks', 'VCED'), ('accountant', 'tasks', 'V'),
  ('cashier', 'tasks', 'V'), ('operator', 'tasks', 'V'),
  ('owner', 'credit', 'VCED'), ('manager', 'credit', 'VCED'), ('accountant', 'credit', 'VCE'),
  ('cashier', 'credit', 'VC'), ('operator', 'credit', ''),
  ('owner', 'faults', 'VCED'), ('manager', 'faults', 'VCED'), ('accountant', 'faults', 'V'),
  ('cashier', 'faults', 'VC'), ('operator', 'faults', 'VCE')
) as r (role, module, flags)
on conflict (role, module) do nothing;

-- Operator qachon kelishini jadvaldan ko'radi (faqat admin bu ruxsatni hali o'zgartirmagan bo'lsa)
update public.role_permissions
set can_view = true
where role = 'operator' and module = 'shifts' and not can_view and updated_at = created_at;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Jadvallar
-- ────────────────────────────────────────────────────────────────────────────

-- Vazifalar: rolga, bitta odamga yoki (ikkalasi ham bo'sh) hammaga
create table if not exists data.staff_tasks (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 160),
  note text check (note is null or char_length(note) <= 1000),
  role public.app_role check (role is null or role <> 'admin'),
  profile_id uuid references public.profiles (id) on delete cascade,
  -- once — bir marta (bajarilguncha turadi); day — har kuni; week — haftaning bitta kuni
  repeat text not null default 'once' check (repeat in ('once', 'day', 'week')),
  week_day smallint check (week_day is null or week_day between 1 and 7),
  -- once: muddati; day/week: shu kundan boshlanadi
  due_on date not null default private.tashkent_date(now()),
  urgent boolean not null default false,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_tasks_who_check check (role is null or profile_id is null),
  constraint staff_tasks_week_check check (repeat <> 'week' or week_day is not null)
);
comment on table data.staff_tasks is 'Rahbar bergan vazifalar';
create index if not exists staff_tasks_branch_idx on data.staff_tasks (branch_id) where is_active;
create index if not exists staff_tasks_profile_idx on data.staff_tasks (profile_id) where profile_id is not null;

create table if not exists data.staff_task_marks (
  task_id uuid not null references data.staff_tasks (id) on delete cascade,
  -- Bir martalik vazifada — uning muddati, qolganida — bajarilgan kun
  day date not null,
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  done_by uuid references public.profiles (id) on delete set null,
  done_at timestamptz not null default now(),
  primary key (task_id, day)
);
comment on table data.staff_task_marks is 'Vazifa bajarilgani haqidagi belgilar';
create index if not exists staff_task_marks_branch_idx on data.staff_task_marks (branch_id, day);

-- Nasiyaga oladigan mijozlar (odam yoki korxona)
create table if not exists data.credit_clients (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete restrict,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  kind text not null default 'person' check (kind in ('person', 'company')),
  phone text check (phone is null or char_length(phone) <= 30),
  -- Korxonaning STIRi
  tax_id text check (tax_id is null or tax_id ~ '^[0-9]{9}$'),
  -- Mashina raqamlari (erkin matn: "01 A 123 BC, 01 B 456 CD")
  plates text check (plates is null or char_length(plates) <= 300),
  -- Eng ko'p qarz. Bo'sh — cheklanmagan
  credit_limit numeric(16, 2) check (credit_limit is null or credit_limit >= 0),
  -- Necha kunda qaytarishi kerak
  due_days smallint not null default 30 check (due_days between 1 and 365),
  note text check (note is null or char_length(note) <= 500),
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint credit_clients_name_key unique (branch_id, name)
);
comment on table data.credit_clients is 'Nasiyaga oladigan mijozlar';

-- Nasiya harakati. Faqat credit_sell / credit_pay / credit_cancel orqali yoziladi
create table if not exists data.credit_entries (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete restrict,
  client_id uuid not null references data.credit_clients (id) on delete restrict,
  -- sale — qarzga oldi; payment — qaytardi (yoki oldindan to'ladi)
  type text not null check (type in ('sale', 'payment')),
  amount numeric(16, 2) not null check (amount > 0),
  fuel_category_id uuid references data.fuel_categories (id) on delete set null,
  quantity numeric(14, 3) check (quantity is null or quantity > 0),
  unit_price numeric(14, 2) check (unit_price is null or unit_price > 0),
  plate text check (plate is null or char_length(plate) <= 30),
  due_on date,
  -- To'lov usuli: cash — naqd; terminal — karta yoki QR; transfer — bank orqali
  method text check (method is null or method in ('cash', 'terminal', 'transfer')),
  terminal_payment_id uuid references data.terminal_payments (id) on delete set null,
  note text check (note is null or char_length(note) <= 300),
  happened_at timestamptz not null default now(),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  -- Xato yozuv o'chirilmaydi, bekor qilinadi (sababi bilan)
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles (id) on delete set null,
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) <= 300),
  constraint credit_entries_fields_check check (
    (type = 'sale' and method is null and due_on is not null)
    or (type = 'payment' and method is not null and fuel_category_id is null and quantity is null)
  )
);
comment on table data.credit_entries is 'Nasiya: qarzga berilgan yoqilg''i va qaytarilgan pul';
create index if not exists credit_entries_client_idx on data.credit_entries (client_id, happened_at desc);
create index if not exists credit_entries_day_idx on data.credit_entries (branch_id, happened_at desc);
create index if not exists credit_entries_fuel_idx on data.credit_entries (fuel_category_id)
  where fuel_category_id is not null;
create index if not exists credit_entries_terminal_idx on data.credit_entries (terminal_payment_id)
  where terminal_payment_id is not null;

-- Uskunalar nosozligi va ta'miri
create table if not exists data.faults (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 2 and 160),
  note text check (note is null or char_length(note) <= 1000),
  equipment text not null default 'other' check (equipment in (
    'pump', 'tank', 'compressor', 'terminal', 'camera', 'electric', 'building', 'other'
  )),
  pump_id uuid references data.pumps (id) on delete set null,
  tank_id uuid references data.fuel_tanks (id) on delete set null,
  -- stop — uskuna ishlamayapti; normal — ishlayapti, lekin tuzatish kerak; low — shoshilmasa bo'ladi
  priority text not null default 'normal' check (priority in ('stop', 'normal', 'low')),
  status text not null default 'open' check (status in ('open', 'work', 'done')),
  started_at timestamptz,
  fixed_at timestamptz,
  fixed_by uuid references public.profiles (id) on delete set null,
  result text check (result is null or char_length(result) <= 1000),
  cost numeric(16, 2) check (cost is null or cost >= 0),
  expense_id uuid references data.expenses (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint faults_done_check check ((status = 'done') = (fixed_at is not null))
);
comment on table data.faults is 'Uskunalar nosozligi va ta''miri';
create index if not exists faults_branch_idx on data.faults (branch_id, status, created_at desc);
create index if not exists faults_pump_idx on data.faults (pump_id) where pump_id is not null;
create index if not exists faults_tank_idx on data.faults (tank_id) where tank_id is not null;
create index if not exists faults_expense_idx on data.faults (expense_id) where expense_id is not null;

-- Ish rejimi: qator yo'q bo'lsa — private.work_mode() dagi boshlang'ich qiymat
create table if not exists data.work_modes (
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  area text not null check (area in ('pump_sales', 'terminal', 'shift_close', 'day_close')),
  mode text not null check (mode in ('auto', 'manual')),
  -- Shu rejim qachon yoqilgan: undan oldingi ma'lumot avtomatik yozilmaydi
  since timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null,
  last_run_at timestamptz,
  last_count integer not null default 0,
  primary key (branch_id, area)
);
comment on table data.work_modes is 'Qaysi ish o''zi bajariladi, qaysisi qo''lda';

-- Kolonka savdosi: odam yozdimi yoki qurilmadan o'zi yozildimi
alter table data.fuel_transactions add column if not exists source text not null default 'manual';
alter table data.fuel_transactions drop constraint if exists fuel_transactions_source_check;
alter table data.fuel_transactions add constraint fuel_transactions_source_check check (
  source in ('manual', 'device')
);
-- Terminal to'lovi: qurilmadan o'zi yozilgan bo'lsa — qaysi tranzaksiyadan
alter table data.terminal_payments add column if not exists transaction_id uuid
  references data.terminal_transactions (id) on delete cascade;
create unique index if not exists terminal_payments_transaction_key
  on data.terminal_payments (transaction_id) where transaction_id is not null;

alter table data.ai_alerts drop constraint if exists ai_alerts_kind_check;
alter table data.ai_alerts add constraint ai_alerts_kind_check check (kind in (
  'pump_silent', 'pressure_drop', 'pressure_cold', 'kassa_device_gap', 'terminal_gap',
  'zreport_gap', 'day_loss', 'expense_spike', 'camera_silent', 'weather_cold', 'weather_hot',
  'stock_low',
  'tank_silent', 'tank_low', 'tank_high', 'tank_pressure', 'tank_water', 'tank_temperature',
  'tank_loss', 'tank_book', 'tank_inspection', 'refill_pending', 'delivery_short',
  'post_empty', 'shift_late', 'shift_long', 'cash_gap', 'cash_uncounted', 'doc_expiring',
  'salary_due', 'money_pending',
  'credit_overdue', 'credit_limit', 'fault_stop', 'fault_old'
));

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Himoya: RLS, shoxobcha qulfi, public'dagi ko'rinishlar
-- ────────────────────────────────────────────────────────────────────────────

insert into private.branch_tables (name, on_branch_delete) values
  ('staff_tasks', 'cascade'),
  ('staff_task_marks', 'cascade'),
  ('credit_clients', 'restrict'),
  ('credit_entries', 'restrict'),
  ('faults', 'cascade'),
  ('work_modes', 'cascade')
on conflict (name) do nothing;

alter table data.staff_tasks enable row level security;
alter table data.staff_task_marks enable row level security;
alter table data.credit_clients enable row level security;
alter table data.credit_entries enable row level security;
alter table data.faults enable row level security;
alter table data.work_modes enable row level security;

-- Bu vazifa joriy foydalanuvchigami: o'ziga, roliga yoki hammaga
create or replace function private.task_is_mine(p_role public.app_role, p_profile uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_active_user() and case
    when p_profile is not null then p_profile = auth.uid()
    when p_role is not null then p_role = private.user_role()
    else true
  end
$$;

drop policy if exists "staff_tasks_select" on data.staff_tasks;
create policy "staff_tasks_select" on data.staff_tasks for select to authenticated
  using ((select private.can('tasks', 'edit')) or private.task_is_mine(role, profile_id));
drop policy if exists "staff_tasks_insert" on data.staff_tasks;
create policy "staff_tasks_insert" on data.staff_tasks for insert to authenticated
  with check ((select private.can('tasks', 'create')));
drop policy if exists "staff_tasks_update" on data.staff_tasks;
create policy "staff_tasks_update" on data.staff_tasks for update to authenticated
  using ((select private.can('tasks', 'edit')))
  with check ((select private.can('tasks', 'edit')));
drop policy if exists "staff_tasks_delete" on data.staff_tasks;
create policy "staff_tasks_delete" on data.staff_tasks for delete to authenticated
  using ((select private.can('tasks', 'delete')));
drop policy if exists "staff_task_marks_select" on data.staff_task_marks;
create policy "staff_task_marks_select" on data.staff_task_marks for select to authenticated
  using (exists (select 1 from data.staff_tasks t where t.id = task_id));

drop policy if exists "credit_clients_select" on data.credit_clients;
create policy "credit_clients_select" on data.credit_clients for select to authenticated
  using ((select private.can('credit', 'view')));
drop policy if exists "credit_clients_insert" on data.credit_clients;
create policy "credit_clients_insert" on data.credit_clients for insert to authenticated
  with check ((select private.can('credit', 'create')));
drop policy if exists "credit_clients_update" on data.credit_clients;
create policy "credit_clients_update" on data.credit_clients for update to authenticated
  using ((select private.can('credit', 'edit')))
  with check ((select private.can('credit', 'edit')));
drop policy if exists "credit_clients_delete" on data.credit_clients;
create policy "credit_clients_delete" on data.credit_clients for delete to authenticated
  using ((select private.can('credit', 'delete')));
drop policy if exists "credit_entries_select" on data.credit_entries;
create policy "credit_entries_select" on data.credit_entries for select to authenticated
  using ((select private.can('credit', 'view')));

drop policy if exists "faults_select" on data.faults;
create policy "faults_select" on data.faults for select to authenticated
  using ((select private.can('faults', 'view')));
drop policy if exists "faults_insert" on data.faults;
create policy "faults_insert" on data.faults for insert to authenticated
  with check ((select private.can('faults', 'create')) and status = 'open');
drop policy if exists "faults_update" on data.faults;
create policy "faults_update" on data.faults for update to authenticated
  using ((select private.can('faults', 'edit')))
  with check ((select private.can('faults', 'edit')));
drop policy if exists "faults_delete" on data.faults;
create policy "faults_delete" on data.faults for delete to authenticated
  using ((select private.can('faults', 'delete')));

drop policy if exists "work_modes_select" on data.work_modes;
create policy "work_modes_select" on data.work_modes for select to authenticated
  using ((select private.is_active_user()));

revoke all on data.staff_tasks, data.staff_task_marks, data.credit_clients, data.credit_entries,
  data.faults, data.work_modes from public, anon, authenticated;
grant select, insert, update, delete on data.staff_tasks, data.credit_clients to authenticated;
-- Holat, natija va xarajat faqat fault_move() orqali o'zgaradi
grant select, insert, delete on data.faults to authenticated;
grant update (title, note, equipment, pump_id, tank_id, priority, updated_at) on data.faults to authenticated;
grant select on data.staff_task_marks, data.credit_entries, data.work_modes to authenticated;
grant all on data.staff_tasks, data.staff_task_marks, data.credit_clients, data.credit_entries,
  data.faults, data.work_modes to service_role;

do $views$
declare
  t text;
  v_new constant text[] := array[
    'staff_tasks', 'staff_task_marks', 'credit_clients', 'credit_entries', 'faults', 'work_modes'
  ];
begin
  foreach t in array v_new loop
    execute format('drop policy if exists %I on data.%I', t || '_only_branch', t);
    execute format(
      'create policy %I on data.%I as restrictive for all to authenticated '
      'using (branch_id = (select private.current_branch())) '
      'with check (branch_id = (select private.current_branch()))',
      t || '_only_branch', t
    );
  end loop;
  -- Yangi ustun qo'shilgan jadvallarning ko'rinishi ham qayta yaratiladi
  foreach t in array v_new || array['fuel_transactions', 'terminal_payments'] loop
    execute format(
      'create or replace view public.%1$I with (security_invoker = true) as '
      'select * from data.%1$I where branch_id = (select private.current_branch()) '
      'with local check option', t
    );
    execute format('alter view public.%I alter column branch_id set default private.current_branch()', t);
    if t = any (v_new) then
      execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
    end if;
  end loop;
end
$views$;

grant select, insert, update, delete on public.staff_tasks, public.credit_clients to authenticated, service_role;
grant select, insert, delete on public.faults to authenticated, service_role;
grant update (title, note, equipment, pump_id, tank_id, priority) on public.faults to authenticated;
grant update on public.faults to service_role;
grant select on public.staff_task_marks, public.credit_entries, public.work_modes to authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Triggerlar
-- ────────────────────────────────────────────────────────────────────────────

do $triggers$
declare
  t text;
begin
  foreach t in array array['staff_tasks', 'credit_clients', 'faults'] loop
    execute format('create or replace trigger %I before update on data.%I '
      'for each row execute function private.set_updated_at()', t || '_set_updated_at', t);
    execute format('create or replace trigger %I before insert or update on data.%I '
      'for each row execute function private.set_creator()', t || '_set_creator', t);
  end loop;
  foreach t in array array['staff_tasks', 'credit_clients', 'credit_entries', 'faults'] loop
    execute format('create or replace trigger %I after insert or update or delete on data.%I '
      'for each row execute function private.write_audit_log()', t || '_audit', t);
  end loop;
end
$triggers$;

-- Vazifa boshqa zapravkadagi odamga berilmasin
create or replace function private.guard_staff_task()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.profile_id is not null and not private.branch_allowed(new.profile_id, new.branch_id) then
    raise exception 'TASK_PERSON_WRONG' using errcode = '22023';
  end if;
  return new;
end;
$$;
create or replace trigger staff_tasks_guard before insert or update of profile_id, branch_id on data.staff_tasks
  for each row execute function private.guard_staff_task();

-- Qarz limitini "credit edit" ruxsati bor odam qo'yadi. Kassir qo'shgan mijozga limit qo'yilguncha nasiya berilmaydi
create or replace function private.guard_credit_client()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user = 'authenticated' and not private.can('credit', 'edit') then
    new.credit_limit := 0;
  end if;
  return new;
end;
$$;
create or replace trigger credit_clients_guard before insert on data.credit_clients
  for each row execute function private.guard_credit_client();

-- Nosozlik faqat shu shoxobchaning kolonkasi va rezervuariga bog'lanadi; uskuna turi o'zi tanlanadi
create or replace function private.guard_fault()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.pump_id is not null then
    if not exists (select 1 from data.pumps p where p.id = new.pump_id and p.branch_id = new.branch_id) then
      raise exception 'PUMP_NOT_FOUND' using errcode = '22023';
    end if;
    new.equipment := 'pump';
    new.tank_id := null;
  elsif new.tank_id is not null then
    if not exists (select 1 from data.fuel_tanks k where k.id = new.tank_id and k.branch_id = new.branch_id) then
      raise exception 'NOT_FOUND' using errcode = '22023';
    end if;
    new.equipment := 'tank';
  end if;
  return new;
end;
$$;
create or replace trigger faults_guard before insert or update on data.faults
  for each row execute function private.guard_fault();

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Nasiya
-- ────────────────────────────────────────────────────────────────────────────

-- Kunlar bo'yicha nasiya jami (faqat summalar): kassadagi naqdni hisoblash uchun.
-- auth.uid() bo'sh — server o'zi (kunni yopish vazifasi) chaqirgan.
create or replace function private.credit_totals(p_from timestamptz, p_to timestamptz)
returns table (day date, given numeric, back_cash numeric, back_card numeric, back_transfer numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.tashkent_date(e.happened_at) as day,
    coalesce(sum(e.amount) filter (where e.type = 'sale'), 0),
    coalesce(sum(e.amount) filter (where e.method = 'cash'), 0),
    coalesce(sum(e.amount) filter (where e.method = 'terminal'), 0),
    coalesce(sum(e.amount) filter (where e.method = 'transfer'), 0)
  from public.credit_entries e
  where e.happened_at >= p_from and e.happened_at < p_to and e.cancelled_at is null
    and (select
      auth.uid() is null
      or private.can('credit', 'view')
      or private.can('vehicles', 'view')
      or private.can('finance', 'view')
      or private.can('kassa', 'view'))
  group by 1
$$;

-- Mijozning qarzi. Muddati o'tgani: to'lovlar eng eski qarzdan boshlab yopiladi
create or replace function private.credit_state(p_client uuid)
returns table (taken numeric, paid numeric, balance numeric, overdue numeric, overdue_since date, last_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with
  e as (
    select * from data.credit_entries x where x.client_id = p_client and x.cancelled_at is null
  ),
  s as (
    select
      coalesce(sum(e.amount) filter (where e.type = 'sale'), 0) as taken,
      coalesce(sum(e.amount) filter (where e.type = 'payment'), 0) as paid,
      max(e.happened_at) as last_at
    from e
  ),
  -- Har bir qarzning to'lanmay qolgan qismi
  open_sales as (
    select q.due_on, least(q.amount, q.upto - s.paid) as left_amount
    from (
      select e.due_on, e.amount, sum(e.amount) over (order by e.due_on, e.happened_at, e.id) as upto
      from e where e.type = 'sale'
    ) q, s
    where q.upto > s.paid
  )
  select s.taken, s.paid, s.taken - s.paid,
    coalesce((select sum(o.left_amount) from open_sales o where o.due_on < private.tashkent_date(now())), 0),
    (select min(o.due_on) from open_sales o where o.due_on < private.tashkent_date(now())),
    s.last_at
  from s
$$;

create or replace function public.credit_panel()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := private.tashkent_day_start(private.tashkent_date(now()));
begin
  if not private.can('credit', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'today', private.tashkent_date(now()),
    'given_today', (select coalesce(sum(x.given), 0) from private.credit_totals(v_start, v_start + interval '1 day') x),
    'back_today', (select coalesce(sum(x.back_cash + x.back_card + x.back_transfer), 0)
      from private.credit_totals(v_start, v_start + interval '1 day') x),
    'clients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id, 'name', c.name, 'kind', c.kind, 'phone', c.phone, 'tax_id', c.tax_id, 'plates', c.plates,
        'credit_limit', c.credit_limit, 'due_days', c.due_days, 'note', c.note, 'is_active', c.is_active,
        'taken', s.taken, 'paid', s.paid, 'balance', s.balance, 'overdue', s.overdue,
        'overdue_since', s.overdue_since, 'last_at', s.last_at
      ) order by s.overdue desc, s.balance desc, c.name)
      from public.credit_clients c cross join lateral private.credit_state(c.id) s
    ), '[]'::jsonb),
    'fuels', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'name_uz', f.name_uz, 'name_ru', f.name_ru, 'unit', f.unit,
        'price', f.price_per_unit, 'color_slot', f.color_slot) order by f.sort_order, f.name_uz)
      from public.fuel_categories f where f.is_active
    ), '[]'::jsonb)
  );
end;
$$;

-- Bitta mijozning harakatlari (oxirgi 200 ta)
create or replace function public.credit_history(p_client uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can('credit', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(x.item order by x.happened_at desc, x.created_at desc)
    from (
      select e.happened_at, e.created_at, jsonb_build_object(
        'id', e.id, 'type', e.type, 'amount', e.amount, 'fuel_category_id', e.fuel_category_id,
        'quantity', e.quantity, 'unit_price', e.unit_price, 'plate', e.plate, 'due_on', e.due_on,
        'method', e.method, 'note', e.note, 'happened_at', e.happened_at, 'by', p.full_name,
        'cancelled_at', e.cancelled_at, 'cancel_reason', e.cancel_reason) as item
      from public.credit_entries e left join public.profiles p on p.id = e.created_by
      where e.client_id = p_client
      order by e.happened_at desc, e.created_at desc
      limit 200
    ) x
  ), '[]'::jsonb);
end;
$$;

-- Qarzga berish. Yoqilg'i tanlansa narx bazadan olinadi: miqdor yoki summadan bittasi yetarli.
-- Limitdan oshsa kassir yoza olmaydi; "credit edit" ruxsati bor odam p_force bilan yozadi.
create or replace function public.credit_sell(
  p_client uuid,
  p_amount numeric default null,
  p_fuel uuid default null,
  p_quantity numeric default null,
  p_plate text default null,
  p_note text default null,
  p_force boolean default false
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c data.credit_clients%rowtype;
  v_price numeric;
  v_amount numeric := round(p_amount, 2);
  v_quantity numeric := round(p_quantity, 3);
  v_balance numeric;
  v_id uuid;
begin
  if not private.can('credit', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  -- Bir vaqtda ikki kassir yozsa ham limit oshib ketmasin
  select x.* into c from data.credit_clients x
  where x.id = p_client and x.branch_id = private.current_branch() for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  if not c.is_active then
    raise exception 'CREDIT_CLIENT_OFF' using errcode = 'P0001';
  end if;
  if p_fuel is not null then
    select f.price_per_unit into v_price from public.fuel_categories f where f.id = p_fuel and f.is_active;
    if not found then
      raise exception 'FUEL_NOT_FOUND' using errcode = '22023';
    end if;
    if v_price is null or v_price <= 0 then
      raise exception 'NO_PRICE' using errcode = '22023';
    end if;
    if v_quantity is not null then
      v_amount := round(v_quantity * v_price, 2);
    elsif v_amount is not null then
      v_quantity := round(v_amount / v_price, 3);
    end if;
  else
    v_quantity := null;
  end if;
  if v_amount is null or v_amount <= 0 or v_amount > 10000000000 or v_quantity <= 0 then
    raise exception 'AMOUNT_INVALID' using errcode = '22023';
  end if;
  select s.balance into v_balance from private.credit_state(c.id) s;
  if c.credit_limit is not null and v_balance + v_amount > c.credit_limit
    and not (coalesce(p_force, false) and private.can('credit', 'edit'))
  then
    raise exception 'CREDIT_LIMIT' using errcode = 'P0001',
      detail = greatest(c.credit_limit - v_balance, 0)::text;
  end if;
  insert into public.credit_entries (
    client_id, type, amount, fuel_category_id, quantity, unit_price, plate, due_on, note, created_by
  )
  values (
    c.id, 'sale', v_amount, p_fuel, v_quantity, v_price, nullif(left(btrim(p_plate), 30), ''),
    private.tashkent_date(now()) + c.due_days, nullif(left(btrim(p_note), 300), ''), auth.uid()
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- Qarzni qaytarish. Terminal orqali bo'lsa, terminal to'lovi ham o'zi yoziladi (terminal rejimi
-- avtomatik bo'lsa — uni qurilma yozadi). Qarzdan ko'p to'lansa — ortig'i oldindan to'lov bo'ladi.
create or replace function public.credit_pay(
  p_client uuid,
  p_amount numeric,
  p_method text default 'cash',
  p_kind text default null,
  p_note text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_amount numeric := round(p_amount, 2);
  v_name text;
  v_payment uuid;
  v_id uuid;
begin
  if not private.can('credit', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select x.name into v_name from data.credit_clients x
  where x.id = p_client and x.branch_id = private.current_branch() for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  if v_amount is null or v_amount <= 0 or v_amount > 10000000000
    or p_method is null or p_method not in ('cash', 'terminal', 'transfer')
    or (p_method = 'terminal' and coalesce(p_kind, '') not in ('uzcard', 'humo', 'click', 'payme', 'other'))
  then
    raise exception 'AMOUNT_INVALID' using errcode = '22023';
  end if;
  if p_method = 'terminal' and private.work_mode('terminal') = 'manual' then
    insert into public.terminal_payments (kind, amount, paid_at, note, created_by)
    values (p_kind, v_amount, now(), left('Nasiya / Долг: ' || v_name, 300), auth.uid())
    returning id into v_payment;
  end if;
  insert into public.credit_entries (client_id, type, amount, method, terminal_payment_id, note, created_by)
  values (p_client, 'payment', v_amount, p_method, v_payment, nullif(left(btrim(p_note), 300), ''), auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- Xato yozuvni bekor qilish (sababi bilan). Terminalga yozilgan to'lov ham o'chadi
create or replace function public.credit_cancel(p_entry uuid, p_reason text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_payment uuid;
begin
  if not private.can('credit', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  select e.terminal_payment_id into v_payment from public.credit_entries e
  where e.id = p_entry and e.cancelled_at is null for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  update public.credit_entries
  set cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = left(btrim(p_reason), 300),
    terminal_payment_id = null
  where id = p_entry;
  if v_payment is not null then
    delete from public.terminal_payments where id = v_payment;
  end if;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Nosozliklar
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.faults_panel()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can('faults', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'faults', coalesce((
      select jsonb_agg(x.item order by x.ord, x.created_at desc)
      from (
        select f.created_at, case f.status when 'open' then 0 when 'work' then 1 else 2 end as ord,
          jsonb_build_object(
            'id', f.id, 'title', f.title, 'note', f.note, 'equipment', f.equipment,
            'pump_id', f.pump_id, 'pump', p.name, 'tank_id', f.tank_id, 'tank', k.name,
            'priority', f.priority, 'status', f.status, 'created_at', f.created_at, 'by', r.full_name,
            'started_at', f.started_at, 'fixed_at', f.fixed_at, 'fixed_by', w.full_name,
            'result', f.result, 'cost', f.cost, 'in_expenses', f.expense_id is not null
          ) as item
        from public.faults f
        left join public.pumps p on p.id = f.pump_id
        left join public.fuel_tanks k on k.id = f.tank_id
        left join public.profiles r on r.id = f.created_by
        left join public.profiles w on w.id = f.fixed_by
        -- Ochiqlari hammasi, tuzatilganlari oxirgi 90 kunda
        where f.status <> 'done' or f.fixed_at > now() - interval '90 days'
        order by 2, f.created_at desc
        limit 300
      ) x
    ), '[]'::jsonb),
    'pumps', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.sort_order, p.name)
      from public.pumps p
    ), '[]'::jsonb),
    'tanks', coalesce((
      select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name) order by k.sort_order, k.name)
      from public.fuel_tanks k
    ), '[]'::jsonb)
  );
end;
$$;

-- Holatni o'zgartirish. Tuzatildi deb belgilanganda xarajat yozilsa, u "Ta'mirlash" xarajatiga tushadi
-- (xarajat yozish ruxsati bo'lmasa — faqat nosozlikda ko'rinadi).
create or replace function public.fault_move(
  p_id uuid,
  p_status text,
  p_result text default null,
  p_cost numeric default null,
  p_method text default 'cash'
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  f data.faults%rowtype;
  v_cost numeric := nullif(round(p_cost, 2), 0);
  v_category uuid;
  v_expense uuid;
begin
  if not private.can('faults', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select x.* into f from data.faults x
  where x.id = p_id and x.branch_id = private.current_branch() for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  if p_status is null or p_status not in ('open', 'work', 'done')
    or v_cost < 0 or v_cost > 10000000000
    or coalesce(p_method, '') not in ('cash', 'card', 'transfer')
  then
    raise exception 'AMOUNT_INVALID' using errcode = '22023';
  end if;
  v_expense := f.expense_id;
  if p_status = 'done' and v_cost is not null and v_expense is null and private.can('finance', 'create') then
    select c.id into v_category from public.finance_categories c
    where c.type = 'expense' and c.code = 'maintenance' limit 1;
    if v_category is not null then
      insert into public.expenses (category_id, amount, payment_method, spent_at, description, created_by)
      values (v_category, v_cost, p_method::public.payment_method, now(), left(f.title, 500), auth.uid())
      returning id into v_expense;
    end if;
  end if;
  update data.faults
  set status = p_status,
    started_at = case when p_status = 'open' then null else coalesce(started_at, now()) end,
    fixed_at = case when p_status = 'done' then coalesce(fixed_at, now()) end,
    fixed_by = case when p_status = 'done' then coalesce(fixed_by, auth.uid()) end,
    result = case when p_status = 'done' then coalesce(nullif(left(btrim(p_result), 1000), ''), result) end,
    cost = case when p_status = 'done' then coalesce(v_cost, cost) end,
    expense_id = v_expense
  where id = p_id;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Ish rejimi: avtomatik yoki qo'lda
-- ────────────────────────────────────────────────────────────────────────────

-- Boshlang'ich: kun o'zi yopiladi (avvalgidek), qolgani qo'lda
create or replace function private.work_mode(p_area text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select m.mode from data.work_modes m where m.branch_id = private.current_branch() and m.area = p_area),
    case when p_area = 'day_close' then 'auto' else 'manual' end
  )
$$;

create or replace function public.work_mode_set(p_area text, p_mode text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin', 'owner') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_mode is null or p_mode not in ('auto', 'manual') then
    raise exception 'AMOUNT_INVALID' using errcode = '22023';
  end if;
  if p_area = 'refills' then
    update public.fuel_tanks set auto_delivery = (p_mode = 'auto')
    where shape <> 'cascade' and auto_delivery is distinct from (p_mode = 'auto');
    return;
  end if;
  insert into public.work_modes as m (area, mode, updated_by)
  values (p_area, p_mode, auth.uid())
  on conflict (branch_id, area) do update
    set mode = excluded.mode, updated_by = excluded.updated_by,
      since = case when m.mode = excluded.mode then m.since else now() end;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'update', 'work_modes', null, null,
    jsonb_build_object('branch_id', private.current_branch(), 'area', p_area, 'mode', p_mode));
end;
$$;

-- Avtomatlashtirish sahifasi: har bir ish qaysi rejimda, qurilmasi ulanganmi, oxirgi marta qachon ishlagan
create or replace function public.work_modes_panel()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'can_edit', private.has_role('admin', 'owner'),
    'areas', (
      select jsonb_object_agg(a.area, jsonb_build_object('mode', private.work_mode(a.area),
        'since', m.since, 'last_run_at', m.last_run_at, 'last_count', coalesce(m.last_count, 0)))
      from unnest(array['pump_sales', 'terminal', 'shift_close', 'day_close']) a (area)
      left join public.work_modes m on m.area = a.area
    ) || jsonb_build_object('refills', (
      select jsonb_build_object(
        'mode', case when count(*) > 0 and bool_and(t.auto_delivery) then 'auto' else 'manual' end,
        'total', count(*), 'auto', count(*) filter (where t.auto_delivery))
      from public.fuel_tanks t where t.is_active and t.shape <> 'cascade'
    )),
    -- Qurilmalar: jami, kaliti bor, oxirgi 30 daqiqada signal bergan
    'devices', jsonb_build_object(
      'pumps', (
        select jsonb_build_object('total', count(*), 'linked', count(k.pump_id),
          'live', count(*) filter (where k.last_seen_at > now() - interval '30 minutes'), 'last_at', max(k.last_seen_at))
        from public.pumps p left join private.pump_device_keys k on k.pump_id = p.id where p.is_active
      ),
      'tanks', (
        select jsonb_build_object('total', count(*), 'linked', count(k.tank_id),
          'live', count(*) filter (where k.last_seen_at > now() - interval '30 minutes'), 'last_at', max(k.last_seen_at))
        from public.fuel_tanks t left join private.tank_device_keys k on k.tank_id = t.id where t.is_active
      ),
      -- Terminal faqat to'lov bo'lganda yuboradi — shuning uchun bir kun
      'terminals', (
        select jsonb_build_object('total', count(*), 'linked', count(k.source_id),
          'live', count(*) filter (where k.last_seen_at > now() - interval '1 day'), 'last_at', max(k.last_seen_at))
        from public.terminal_sources s left join private.terminal_source_keys k on k.source_id = s.id
      ),
      'cameras', (
        select jsonb_build_object('total', count(*), 'linked', count(k.camera_id),
          'live', count(*) filter (where k.last_seen_at > now() - interval '30 minutes'), 'last_at', max(k.last_seen_at))
        from public.cameras c left join private.camera_device_keys k on k.camera_id = c.id where c.is_active
      )
    ),
    'rules', (
      select jsonb_build_object('total', count(*), 'auto', count(*) filter (where r.auto))
      from public.money_rules r where r.is_active
    ),
    'ai', jsonb_build_object(
      'alerts', (select count(*) from public.ai_alerts a where a.resolved_at is null),
      'last_summary', (select max(s.created_at) from public.ai_summaries s)
    )
  );
end;
$$;

-- Kolonka savdosi: qurilma ko'rsatgan hajm soatiga bir marta (va yarim tundan oldin) savdoga yoziladi.
-- Kassir qo'lda yozgan bo'lsa, faqat undan keyingi qismi qo'shiladi — ikki marta hisoblanmaydi.
create or replace function private.auto_pump_sales()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_since timestamptz;
  v_late boolean := private.tashkent_date(now() + interval '15 minutes') > private.tashkent_date(now());
  v_count integer := 0;
  v_last_at timestamptz;
  v_last_meter numeric;
  v_end numeric;
  v_qty numeric;
  p record;
begin
  select m.since into v_since from public.work_modes m where m.area = 'pump_sales' and m.mode = 'auto';
  if not found then
    return 0;
  end if;
  for p in
    select x.*, f.price_per_unit from public.pumps x
    join public.fuel_categories f on f.id = x.fuel_category_id and f.is_active and f.price_per_unit > 0
    where x.is_active and exists (select 1 from private.pump_device_keys k where k.pump_id = x.id)
    order by x.id
    for update of x
  loop
    select max(t.sold_at) into v_last_at from public.fuel_transactions t where t.pump_id = p.id;
    if v_last_at > now() - (case when v_late then interval '5 minutes' else interval '55 minutes' end) then
      continue;
    end if;
    v_end := null;
    v_last_meter := null;
    if p.has_meter then
      select t.meter_end into v_last_meter from public.fuel_transactions t
      where t.pump_id = p.id and t.meter_end is not null order by t.sold_at desc, t.created_at desc limit 1;
      v_last_meter := coalesce(v_last_meter, p.initial_meter);
      select r.meter_total into v_end from public.pump_readings r
      where r.pump_id = p.id and r.source = 'device' and r.meter_total is not null and r.recorded_at >= v_since
      order by r.recorded_at desc limit 1;
      v_qty := round(v_end, 3) - v_last_meter;
    else
      select round(sum(r.volume), 3) into v_qty from public.pump_readings r
      where r.pump_id = p.id and r.source = 'device' and r.volume > 0
        and r.recorded_at > greatest(v_since, coalesce(v_last_at, v_since)) and r.recorded_at <= now();
    end if;
    if v_qty is null or v_qty <= 0 then
      continue;
    end if;
    insert into public.fuel_transactions (
      fuel_category_id, quantity, unit_price, amount, payment_method, sold_at, pump_id, meter_start, meter_end, source
    )
    values (
      p.fuel_category_id, v_qty, p.price_per_unit, round(v_qty * p.price_per_unit, 2), 'mixed', now(),
      p.id, case when p.has_meter then v_last_meter end, case when p.has_meter then round(v_end, 3) end, 'device'
    );
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Vaqti o'tib ketgan smenani yopish: tugashi rejalangan vaqt bilan (soatbay oylik oshib ketmasin)
create or replace function private.auto_shift_close()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if private.work_mode('shift_close') <> 'auto' then
    return 0;
  end if;
  update public.shifts s
  set status = 'closed', closed_at = greatest(s.scheduled_end, s.opened_at + interval '1 second'),
    notes = left(concat_ws(E'\n', s.notes, 'Oʻzi yopildi / Закрыта автоматически'), 500)
  where s.status = 'open' and s.scheduled_end < now() - interval '30 minutes';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Har 10 daqiqada (AI tekshiruvlari bilan birga). Bittasi xato bersa ham qolgani ishlaydi
create or replace function private.auto_run()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  begin
    v_count := private.auto_pump_sales();
    update public.work_modes set last_run_at = now(), last_count = v_count
    where area = 'pump_sales' and mode = 'auto' and v_count > 0;
  exception when others then
    raise warning 'auto_pump_sales: %', sqlerrm;
  end;
  begin
    v_count := private.auto_shift_close();
    update public.work_modes set last_run_at = now(), last_count = v_count
    where area = 'shift_close' and mode = 'auto' and v_count > 0;
  exception when others then
    raise warning 'auto_shift_close: %', sqlerrm;
  end;
end;
$$;

-- Terminal avtomatik rejimda: qurilma yuborgan har bir to'lov o'zi yoziladi, kassir qo'lda yozmaydi.
-- Avtomoyka yoki do'kon terminali kirimga tushadi (terminal_to_income) — bu yerda hisoblanmaydi.
create or replace function private.terminal_to_payment()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.origin <> 'device' or not exists (
    select 1 from data.work_modes m
    where m.branch_id = new.branch_id and m.area = 'terminal' and m.mode = 'auto' and m.since <= new.occurred_at
  ) or exists (
    select 1 from data.terminal_sources s where s.id = new.source_id and s.income_category_id is not null
  ) then
    return null;
  end if;
  insert into data.terminal_payments (branch_id, kind, amount, is_refund, paid_at, receipt_no, note, transaction_id)
  values (new.branch_id, new.kind, new.amount, new.direction = 'out', new.occurred_at,
    left(new.reference, 40), left(new.description, 300), new.id)
  on conflict do nothing;
  update data.work_modes set last_run_at = now(), last_count = 1
  where branch_id = new.branch_id and area = 'terminal';
  return null;
end;
$$;
create or replace trigger terminal_transactions_payment after insert on data.terminal_transactions
  for each row execute function private.terminal_to_payment();

-- Kunni yopish: "qo'lda" rejimdagi shoxobcha tashlab ketiladi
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
    if private.work_mode('day_close') = 'manual' then
      continue;
    end if;
    perform private.close_day(p_day, null);
    update public.work_modes set last_run_at = now(), last_count = 1 where area = 'day_close';
    v_count := v_count + 1;
  end loop;
  perform set_config('app.branch_id', coalesce(v_prev, ''), true);
  return v_count;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Kassa hisobi: nasiya ham hisobga olinadi
-- ────────────────────────────────────────────────────────────────────────────

-- Qaytarilgan naqd qarz ham kassaga tushadi (src/features/finance/calc.ts bilan bir xil)
create or replace function private.cash_state(p_day jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'flow', f.flow,
    'expected', (p_day ->> 'opening')::numeric + f.flow,
    'gap', (p_day ->> 'closing')::numeric - ((p_day ->> 'opening')::numeric + f.flow)
  )
  from (
    select coalesce((p_day ->> 'fuel_cash')::numeric, 0) + coalesce((p_day ->> 'income_cash')::numeric, 0)
      - coalesce((p_day ->> 'expense_cash')::numeric, 0)
      + coalesce((p_day ->> 'cash_in')::numeric, 0) - coalesce((p_day ->> 'cash_out')::numeric, 0)
      + coalesce((p_day ->> 'credit_cash')::numeric, 0) as flow
  ) f
$$;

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

-- Kunlik hisob: nasiyaga berilgani naqddan ayiriladi; terminal orqali qaytarilgan qarz — bugungi savdo emas.
-- Tartib muhim: avval jadval (credit) va uning ulanishi, keyin ustunlar — har qadamda funksiya to'liq bo'lsin.
select private.patch_function('private.finance_days(date, date)',
  '  till as (',
  '  credit as (select x.* from span s, private.credit_totals(s.t_from, s.t_to) x),' || chr(10) || '  till as (');
select private.patch_function('private.finance_days(date, date)',
  'left join till c on c.day = d.day',
  'left join credit cr on cr.day = d.day' || chr(10) || '  left join till c on c.day = d.day');
select private.patch_function('private.finance_days(date, date)',
  '''fuel_cash'', coalesce(sa.cash, 0)',
  '''fuel_cash'', coalesce(sa.cash, 0) - coalesce(cr.given, 0) + coalesce(cr.back_card, 0)');
select private.patch_function('private.finance_days(date, date)',
  '''fuel_card'', coalesce(sa.card, 0)',
  '''fuel_card'', coalesce(sa.card, 0) - coalesce(cr.back_card, 0)');
select private.patch_function('private.finance_days(date, date)',
  '''fuel_mixed'', ',
  '''fuel_credit'', coalesce(cr.given, 0), ''credit_cash'', coalesce(cr.back_cash, 0),'
    || ' ''credit_card'', coalesce(cr.back_card, 0), ''credit_transfer'', coalesce(cr.back_transfer, 0),'
    || chr(10) || '        ''fuel_mixed'', ');

-- Kassa paneli
select private.patch_function('public.kassa_day(date)',
  'from span s, totals tt',
  'from span s, totals tt, lateral (select coalesce(sum(x.given), 0) as given, coalesce(sum(x.back_cash), 0) as back_cash,'
    || ' coalesce(sum(x.back_card), 0) as back_card, coalesce(sum(x.back_transfer), 0) as back_transfer'
    || ' from private.credit_totals(s.t_from, s.t_to) x) cr');
select private.patch_function('public.kassa_day(date)',
  '''cash_expected'', tt.sales - tt.terminal_net,',
  '''cash_expected'', tt.sales - tt.terminal_net - cr.given + cr.back_card, ''credit'', to_jsonb(cr),');
select private.patch_function('public.kassa_day(date)',
  '''edit_reason'', e.edit_reason,', '''edit_reason'', e.edit_reason, ''source'', e.source,');

-- Bosh sahifadagi bugungi pul: nasiya naqddan ayiriladi, qaytarilgani tushgan usuliga qo'shiladi
select private.patch_function('public.dashboard_summary()',
  '- (select tt.net from terminal_today tt),',
  '- (select tt.net from terminal_today tt) - (select coalesce(sum(x.given - x.back_card - x.back_cash), 0)'
    || ' from private.credit_totals(private.tashkent_day_start(b.today), private.tashkent_day_start(b.today + 1)) x),');
select private.patch_function('public.dashboard_summary()',
  '''transfer'', coalesce((select sum(r.amount) from revenue r where r.day = b.today and r.payment_method = ''transfer''), 0)',
  '''transfer'', coalesce((select sum(r.amount) from revenue r where r.day = b.today and r.payment_method = ''transfer''), 0)'
    || ' + (select coalesce(sum(x.back_transfer), 0)'
    || ' from private.credit_totals(private.tashkent_day_start(b.today), private.tashkent_day_start(b.today + 1)) x)');

-- ────────────────────────────────────────────────────────────────────────────
-- 9. Vazifalar
-- ────────────────────────────────────────────────────────────────────────────

-- Shu kuni qilinadigan vazifalar. Bir martalik vazifa bajarilguncha turadi (bajarilgan kuni ham ko'rinadi)
create or replace function private.tasks_on(p_day date)
returns table (id uuid, mark_day date, done_at timestamptz, done_by text)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, d.mark_day, m.done_at, p.full_name
  from public.staff_tasks t
  cross join lateral (select case when t.repeat = 'once' then t.due_on else p_day end as mark_day) d
  left join public.staff_task_marks m on m.task_id = t.id and m.day = d.mark_day
  left join public.profiles p on p.id = m.done_by
  where t.is_active and (
    (t.repeat = 'once' and (m.done_at is null or private.tashkent_date(m.done_at) = p_day))
    or (t.repeat = 'day' and t.due_on <= p_day)
    or (t.repeat = 'week' and t.due_on <= p_day and t.week_day = extract(isodow from p_day))
  )
$$;

create or replace function private.task_json(t public.staff_tasks)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('id', t.id, 'title', t.title, 'note', t.note, 'role', t.role, 'profile_id', t.profile_id,
    'person', (select p.full_name from public.profiles p where p.id = t.profile_id),
    'repeat', t.repeat, 'week_day', t.week_day, 'due_on', t.due_on, 'urgent', t.urgent, 'is_active', t.is_active)
$$;

-- Vazifa bajarildi (yoki belgi olib tashlandi)
create or replace function public.task_mark(p_task uuid, p_done boolean default true)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  t data.staff_tasks%rowtype;
  v_day date;
begin
  select x.* into t from data.staff_tasks x where x.id = p_task and x.branch_id = private.current_branch();
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  if not (private.task_is_mine(t.role, t.profile_id) or private.can('tasks', 'edit')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  v_day := case when t.repeat = 'once' then t.due_on else private.tashkent_date(now()) end;
  if coalesce(p_done, true) then
    insert into public.staff_task_marks (task_id, day, done_by) values (t.id, v_day, auth.uid())
    on conflict (task_id, day) do nothing;
  else
    delete from public.staff_task_marks where task_id = t.id and day = v_day;
  end if;
end;
$$;

-- Vazifalar sahifasi (rahbar): hamma vazifalar, oxirgi 7 kun va kimga berish mumkinligi
create or replace function public.tasks_panel()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
begin
  if not private.can('tasks', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'today', v_today,
    'tasks', coalesce((
      select jsonb_agg(private.task_json(t) || jsonb_build_object(
        'due_today', o.id is not null, 'done_at', o.done_at, 'done_by', o.done_by,
        'done_week', (select count(*) from public.staff_task_marks m where m.task_id = t.id and m.day > v_today - 7)
      ) order by t.is_active desc, t.urgent desc, t.due_on, t.created_at)
      from public.staff_tasks t left join private.tasks_on(v_today) o on o.id = t.id
      -- Bajarilgan bir martalik vazifa 30 kundan keyin ro'yxatdan tushadi
      where t.repeat <> 'once' or not exists (
        select 1 from public.staff_task_marks m where m.task_id = t.id and m.done_at < now() - interval '30 days'
      )
    ), '[]'::jsonb),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'role', p.role) order by p.role, p.full_name)
      from public.profiles p
      where p.is_active and p.role <> 'admin' and private.branch_allowed(p.id, private.current_branch())
    ), '[]'::jsonb)
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 10. Bosh sahifa: mening ishim
-- ────────────────────────────────────────────────────────────────────────────

-- Bugungi ishlarning holati. Har bir tekshiruv faqat shu bo'limni ko'ra oladigan odamga hisoblanadi:
--   {"opening": {"done": true, ...}, ...}. Vazifalar ro'yxati (qaysi rolga qaysi ish) — saytda.
create or replace function private.work_checks()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_from timestamptz := private.tashkent_day_start(private.tashkent_date(now()));
  v jsonb := '{}'::jsonb;
begin
  if private.can('cash', 'view') or private.can('kassa', 'view') then
    v := v || jsonb_build_object(
      'opening', (select jsonb_build_object('done', count(*) > 0) from public.cash_records c
        where c.record_type = 'opening' and c.recorded_at >= v_from),
      'closing', (select jsonb_build_object('done', count(*) > 0) from public.cash_records c
        where c.record_type = 'closing' and c.recorded_at >= v_from));
  end if;
  if private.can('vehicles', 'view') or private.can('kassa', 'view') then
    v := v || jsonb_build_object('sales', (
      select jsonb_build_object('done', count(*) > 0, 'count', count(*), 'last_at', max(t.sold_at))
      from public.fuel_transactions t where t.sold_at >= v_from));
  end if;
  if private.can('kolonka', 'view') or private.can('kassa', 'view') then
    v := v || jsonb_build_object('pumps', (
      select jsonb_build_object('total', count(*), 'count', count(*) filter (where x.seen),
        'done', count(*) > 0 and bool_and(x.seen))
      from (
        select exists (select 1 from public.pump_readings r where r.pump_id = p.id and r.recorded_at >= v_from)
          or exists (select 1 from public.fuel_transactions t where t.pump_id = p.id and t.sold_at >= v_from) as seen
        from public.pumps p where p.is_active
      ) x));
  end if;
  if private.can('terminal', 'view') then
    -- Bugun to'lov bo'lgan har bir tur uchun Z-hisobot
    v := v || jsonb_build_object('zreport', (
      select jsonb_build_object('total', count(*), 'count', count(z.kind), 'done', count(*) > 0 and count(*) = count(z.kind))
      from (select distinct p.kind from public.terminal_payments p where p.paid_at >= v_from) k
      left join public.terminal_zreports z on z.kind = k.kind and z.day = v_today));
  end if;
  if private.can('fuel', 'view') then
    v := v || jsonb_build_object(
      'tanks', (
        select jsonb_build_object('total', count(*), 'count', count(*) filter (where x.seen),
          'done', count(*) > 0 and bool_and(x.seen))
        from (
          select exists (select 1 from public.tank_readings r where r.tank_id = t.id and r.recorded_at >= v_from) as seen
          from public.fuel_tanks t where t.is_active
        ) x),
      'refills', (select jsonb_build_object('count', count(*), 'done', count(*) = 0)
        from public.tank_refills r where r.status = 'pending'));
  end if;
  if private.can('finance', 'edit') then
    v := v || jsonb_build_object(
      'drafts', (select jsonb_build_object('count', count(*), 'done', count(*) = 0)
        from public.money_drafts d where d.status = 'pending' and d.day <= v_today),
      'day_closed', (select jsonb_build_object('done', count(*) > 0, 'day', v_today - 1)
        from public.daily_closings c where c.day = v_today - 1));
  end if;
  if private.can('shifts', 'view') then
    v := v || jsonb_build_object('team', (
      select jsonb_build_object(
        'now', count(*) filter (where x.value ->> 'state' = 'now'),
        'late', count(*) filter (where x.value ->> 'state' in ('late', 'absent')),
        'total', count(*) filter (where x.value ->> 'state' <> 'cancelled'),
        'done', count(*) filter (where x.value ->> 'state' in ('late', 'absent')) = 0
          and count(*) filter (where x.value ->> 'state' = 'now') > 0)
      from jsonb_array_elements(private.shift_rows(v_today, v_today)) x));
  end if;
  if private.can('shifts', 'edit') then
    v := v || jsonb_build_object('plan', (
      select jsonb_build_object('count', count(*), 'done', count(*) > 0)
      from public.shifts s
      where s.status = 'scheduled' and s.scheduled_start >= v_from + interval '1 day'
        and s.scheduled_start < v_from + interval '2 days'));
  end if;
  if private.can('payroll', 'view') then
    v := v || jsonb_build_object('salary', (
      select jsonb_build_object('count', count(*), 'done', count(*) = 0)
      from public.employees e
      where (e.is_active or e.left_on >= (date_trunc('month', v_today) - interval '1 month')::date)
        and exists (select 1 from public.pay_rates p where p.employee_id = e.id)
        and (private.pay_month(e.id, (date_trunc('month', v_today) - interval '1 month')::date) ->> 'left_full')::numeric >= 1000));
  end if;
  if private.can('faults', 'view') then
    v := v || jsonb_build_object('faults', (
      select jsonb_build_object('count', count(*), 'stop', count(*) filter (where f.priority = 'stop'), 'done', count(*) = 0)
      from public.faults f where f.status <> 'done'));
  end if;
  if private.can('credit', 'view') then
    v := v || jsonb_build_object('credit', (
      select jsonb_build_object('count', count(*) filter (where s.overdue > 0), 'amount', coalesce(sum(s.overdue), 0),
        'balance', coalesce(sum(greatest(s.balance, 0)), 0), 'done', count(*) filter (where s.overdue > 0) = 0)
      from public.credit_clients c cross join lateral private.credit_state(c.id) s));
  end if;
  if private.can('ai', 'view') then
    v := v || jsonb_build_object('alerts', (
      select jsonb_build_object('count', count(*), 'critical', count(*) filter (where a.severity = 'critical'), 'done', count(*) = 0)
      from public.ai_alerts a
      where a.resolved_at is null and a.acknowledged_at is null and a.severity in ('warn', 'critical')));
  end if;
  return v;
end;
$$;

-- Ishga tushirish uchun nima kiritilgan (ega va admin ko'radi, hammasi tayyor bo'lguncha)
create or replace function private.setup_state()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'tax_id', exists (select 1 from public.stations s where s.id = private.current_station() and s.tax_id is not null),
    'address', exists (select 1 from public.branches b where b.id = private.current_branch()
      and b.address_uz is not null and b.latitude is not null),
    'fuels', (select count(*) from public.fuel_categories f where f.is_active),
    'no_price', (select count(*) from public.fuel_categories f where f.is_active and coalesce(f.price_per_unit, 0) <= 0),
    'pumps', (select count(*) from public.pumps p where p.is_active),
    'tanks', (select count(*) from public.fuel_tanks t where t.is_active),
    'employees', (select count(*) from public.employees e where e.is_active),
    'unlinked', (select count(*) from public.employees e where e.is_active and e.profile_id is null
      and e.position_key in ('manager', 'accountant', 'cashier', 'operator')),
    'accounts', (select count(*) from public.profiles p where p.is_active and p.role <> 'admin'
      and private.branch_allowed(p.id, private.current_branch())),
    'deliveries', (select count(*) from (select 1 from public.fuel_deliveries limit 1) x),
    'sales', (select count(*) from (select 1 from public.fuel_transactions limit 1) x)
  )
$$;

create or replace function public.my_work()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
begin
  if not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'day', v_today,
    'now', now(),
    'employee', (
      select jsonb_build_object('id', e.id, 'name', e.full_name, 'position_key', e.position_key)
      from public.employees e where e.profile_id = auth.uid() and e.is_active limit 1
    ),
    -- Ochiq smena; bo'lmasa — eng yaqin rejadagisi
    'shift', (
      select jsonb_build_object('id', s.id, 'status', s.status, 'post', s.post, 'opened_at', s.opened_at,
        'scheduled_start', s.scheduled_start, 'scheduled_end', s.scheduled_end)
      from public.shifts s join public.employees e on e.id = s.employee_id
      where e.profile_id = auth.uid()
        and (s.status = 'open' or (s.status = 'scheduled' and s.scheduled_end > now()))
      order by s.status = 'open' desc, s.scheduled_start
      limit 1
    ),
    'checks', private.work_checks(),
    'tasks', coalesce((
      select jsonb_agg(private.task_json(t) || jsonb_build_object('done_at', o.done_at, 'done_by', o.done_by)
        order by o.done_at is not null, t.urgent desc, t.due_on, t.created_at)
      from private.tasks_on(v_today) o join public.staff_tasks t on t.id = o.id
      where private.task_is_mine(t.role, t.profile_id)
    ), '[]'::jsonb),
    'modes', jsonb_build_object(
      'pump_sales', private.work_mode('pump_sales'), 'terminal', private.work_mode('terminal'),
      'shift_close', private.work_mode('shift_close'), 'day_close', private.work_mode('day_close')),
    'setup', case when private.has_role('admin', 'owner') then private.setup_state() end
  );
end;
$$;

-- Jonli zapravka (3D): kolonka va rezervuarlarning holati. Pul va savdo summasi yo'q —
-- shuning uchun hamma xodim ko'radi.
create or replace function public.station_live()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'now', now(),
    'fuels', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'name_uz', f.name_uz, 'name_ru', f.name_ru, 'kind', f.kind,
        'unit', f.unit, 'price', f.price_per_unit, 'color_slot', f.color_slot) order by f.sort_order, f.name_uz)
      from public.fuel_categories f where f.is_active
    ), '[]'::jsonb),
    --   off — o'chirilgan; fault — nosoz; busy — hozir quyilyapti; ready — qurilma ishlayapti;
    --   silent — qurilma jim; manual — qurilmasiz, qo'lda yuritiladi
    'pumps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'fuel_category_id', p.fuel_category_id,
        'state', case
          when not p.is_active then 'off'
          when exists (select 1 from public.faults f
            where f.pump_id = p.id and f.status <> 'done' and f.priority = 'stop') then 'fault'
          when k.pump_id is null then 'manual'
          when l.at > now() - interval '4 minutes' and l.volume > 0 then 'busy'
          when k.last_seen_at > now() - interval '30 minutes' then 'ready'
          else 'silent'
        end,
        'pressure', l.pressure, 'last_at', greatest(l.at, k.last_seen_at)
      ) order by p.sort_order, p.name)
      from public.pumps p
      left join private.pump_device_keys k on k.pump_id = p.id
      left join lateral (
        select r.recorded_at as at, r.volume, r.pressure from public.pump_readings r
        where r.pump_id = p.id and r.source = 'device' and r.recorded_at > now() - interval '1 day'
        order by r.recorded_at desc limit 1
      ) l on true
    ), '[]'::jsonb),
    'tanks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'fuel_category_id', t.fuel_category_id, 'shape', t.shape,
        'percent', s.state -> 'percent', 'pressure', s.state -> 'pressure', 'last_at', s.state -> 'last_at',
        'low', t.min_percent
      ) order by t.sort_order, t.name)
      from public.fuel_tanks t cross join lateral (select private.tank_state(t.id) as state) s
      where t.is_active
    ), '[]'::jsonb)
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 11. AI nazorat: nasiya va nosozliklar
-- ────────────────────────────────────────────────────────────────────────────

-- Mijoz ismi yozilmaydi: faqat soni va summasi (params Claude'ga ham boradi)
create or replace function private.ai_work_checks()
returns table (key text, kind text, severity text, entity_id uuid, params jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_n integer;
  v_sum numeric;
  v_since date;
  r record;
begin
  select count(*), sum(s.overdue), min(s.overdue_since) into v_n, v_sum, v_since
  from public.credit_clients c cross join lateral private.credit_state(c.id) s where s.overdue >= 1000;
  if v_n > 0 then
    key := 'credit_overdue';
    kind := 'credit_overdue';
    severity := case when v_since < v_today - 30 then 'critical' else 'warn' end;
    entity_id := null;
    params := jsonb_build_object('count', v_n, 'amount', v_sum, 'days', v_today - v_since);
    return next;
  end if;
  select count(*) into v_n
  from public.credit_clients c cross join lateral private.credit_state(c.id) s
  where c.is_active and c.credit_limit > 0 and s.balance >= c.credit_limit * 0.9;
  if v_n > 0 then
    key := 'credit_limit';
    kind := 'credit_limit';
    severity := 'info';
    entity_id := null;
    params := jsonb_build_object('count', v_n);
    return next;
  end if;

  for r in
    select f.id, f.equipment, f.priority, f.created_at, coalesce(p.name, k.name) as name
    from public.faults f
    left join public.pumps p on p.id = f.pump_id left join public.fuel_tanks k on k.id = f.tank_id
    where f.status <> 'done' and (f.priority = 'stop' or f.created_at < now() - interval '7 days')
  loop
    entity_id := r.id;
    if r.priority = 'stop' then
      key := 'fault_stop:' || r.id;
      kind := 'fault_stop';
      severity := case when r.created_at < now() - interval '1 day' then 'critical' else 'warn' end;
    else
      key := 'fault_old:' || r.id;
      kind := 'fault_old';
      severity := 'info';
    end if;
    params := jsonb_build_object('equipment', r.equipment, 'name', r.name,
      'hours', floor(extract(epoch from now() - r.created_at) / 3600),
      'days', floor(extract(epoch from now() - r.created_at) / 86400));
    return next;
  end loop;
end;
$$;

-- Avval avtomatik ishlar bajariladi, keyin tekshiriladi
select private.patch_function(
  'private.ai_run_checks_one()',
  '  for r in select * from private.ai_team_checks() loop',
  '  perform private.auto_run();' || chr(10)
    || '  for r in select * from private.ai_work_checks() loop'
    || ' v_keys := v_keys || r.key;'
    || ' if private.ai_upsert(r.key, r.kind, r.severity, r.entity_id, r.params) then v_new := v_new + 1; end if;'
    || ' end loop;' || chr(10)
    || '  for r in select * from private.ai_team_checks() loop'
);

drop function private.patch_function(text, text, text);

-- ────────────────────────────────────────────────────────────────────────────
-- 12. Funksiyalarga ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

-- RLS qoidasi va chaqirgan odam nomidan ishlaydigan hisobotlar shularni chaqiradi
revoke all on function private.task_is_mine(public.app_role, uuid) from public, anon;
revoke all on function private.credit_totals(timestamptz, timestamptz) from public, anon;
grant execute on function private.task_is_mine(public.app_role, uuid) to authenticated, service_role;
grant execute on function private.credit_totals(timestamptz, timestamptz) to authenticated, service_role;

do $grants$
declare
  f text;
begin
  foreach f in array array[
    'private.guard_staff_task()', 'private.guard_fault()', 'private.guard_credit_client()', 'private.credit_state(uuid)',
    'private.work_mode(text)', 'private.auto_pump_sales()', 'private.auto_shift_close()', 'private.auto_run()',
    'private.terminal_to_payment()', 'private.close_day_all(date)', 'private.cash_state(jsonb)',
    'private.tasks_on(date)', 'private.task_json(public.staff_tasks)', 'private.work_checks()',
    'private.setup_state()', 'private.ai_work_checks()'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array[
    'public.credit_panel()', 'public.credit_history(uuid)',
    'public.credit_sell(uuid, numeric, uuid, numeric, text, text, boolean)',
    'public.credit_pay(uuid, numeric, text, text, text)', 'public.credit_cancel(uuid, text)',
    'public.faults_panel()', 'public.fault_move(uuid, text, text, numeric, text)',
    'public.work_mode_set(text, text)', 'public.work_modes_panel()',
    'public.task_mark(uuid, boolean)', 'public.tasks_panel()', 'public.my_work()', 'public.station_live()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end
$grants$;

notify pgrst, 'reload schema';

commit;
