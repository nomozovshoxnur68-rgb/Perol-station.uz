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
-- Ichida, tartib bilan, quyidagi 2 ta migratsiya bor (ularni alohida ishga
--   tushirish shart emas):
--     20261219120000_jamoa_moliya
--     20261220120000_ish_tartibi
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
  if to_regclass('public.fuel_tanks') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261218120000_rezervuar.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regclass('public.credit_entries') is not null then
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
-- A. K bosqich: xodimlar, oylik, smenalar, AI kamera jurnali,
--   (manba: supabase/migrations/20261219120000_jamoa_moliya.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. "payroll" (oylik) bo'limi va kassirga yangi ruxsatlar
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
    'branches', 'customers', 'kolonka', 'ai', 'payroll'
  ]::text[]
$$;

insert into public.role_permissions (role, module, can_view, can_create, can_edit, can_delete)
select r.role::public.app_role, 'payroll',
  position('V' in r.flags) > 0,
  position('C' in r.flags) > 0,
  position('E' in r.flags) > 0,
  position('D' in r.flags) > 0
from (values
  ('owner', 'VCED'), ('manager', 'VCE'), ('accountant', 'VCE'), ('cashier', ''), ('operator', '')
) as r (role, flags)
on conflict (role, module) do nothing;

-- Kassir xodimlar va smenalarni ko'radi (faqat admin bu ruxsatni hali o'zgartirmagan bo'lsa)
update public.role_permissions
set can_view = true
where role = 'cashier' and module in ('employees', 'shifts') and not can_view and updated_at = created_at;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Jadvallar: xodim kartasi va oylik
-- ────────────────────────────────────────────────────────────────────────────

alter table data.employees
  -- Lavozim turi (ro'yxatdan); job_title — erkin yozilgan aniq nomi
  add column if not exists position_key text not null default 'other',
  add column if not exists left_on date,
  -- Xodim ish joyidagi AI kamera haqida qachon ogohlantirilgan. Bo'sh bo'lsa, kamera yozuvi unga bog'lanmaydi
  add column if not exists camera_notice_on date;
alter table data.employees drop constraint if exists employees_position_check;
alter table data.employees add constraint employees_position_check check (position_key in (
  'manager', 'accountant', 'cashier', 'operator', 'security', 'cleaner', 'technician', 'driver', 'other'
));
alter table data.employees drop constraint if exists employees_left_check;
alter table data.employees add constraint employees_left_check check (
  left_on is null or hired_on is null or left_on >= hired_on
);

-- Shaxsiy hujjatlar: faqat xodimlarni tahrirlaydigan, oylik yuritadigan va xodimning o'zi ko'radi
create table if not exists data.employee_private (
  employee_id uuid primary key references data.employees (id) on delete cascade,
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  birth_date date check (birth_date is null or birth_date >= date '1920-01-01'),
  doc_type text not null default 'id_card' check (doc_type in ('id_card', 'passport', 'other')),
  doc_number text check (doc_number is null or doc_number ~ '^[A-Z0-9]{4,20}$'),
  doc_issued_on date,
  doc_expires_on date,
  doc_issued_by text check (doc_issued_by is null or char_length(doc_issued_by) <= 160),
  -- JSHSHIR (PINFL) — 14 raqam
  pinfl text check (pinfl is null or pinfl ~ '^[0-9]{14}$'),
  address text check (address is null or char_length(address) <= 300),
  emergency_name text check (emergency_name is null or char_length(emergency_name) <= 120),
  emergency_phone text check (emergency_phone is null or char_length(emergency_phone) <= 30),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint employee_private_doc_dates check (
    doc_issued_on is null or doc_expires_on is null or doc_expires_on > doc_issued_on
  )
);
comment on table data.employee_private is 'Xodimning shaxsiy hujjatlari (ID karta, JSHSHIR, manzil)';
create index if not exists employee_private_branch_idx on data.employee_private (branch_id);
create unique index if not exists employee_private_pinfl_key
  on data.employee_private (branch_id, pinfl) where pinfl is not null;

-- Rasm (kichraytirilgan, ~40 KB). Alohida: ro'yxat tez ochilsin va jurnalga tushmasin
create table if not exists data.employee_photos (
  employee_id uuid primary key references data.employees (id) on delete cascade,
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  image text not null check (
    char_length(image) <= 150000 and image ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$'
  ),
  updated_at timestamptz not null default now()
);
comment on table data.employee_photos is 'Xodim rasmi (kichraytirilgan)';
create index if not exists employee_photos_branch_idx on data.employee_photos (branch_id);

-- Stavka: qaysi sanadan boshlab qancha
create table if not exists data.pay_rates (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  employee_id uuid not null references data.employees (id) on delete cascade,
  starts_on date not null,
  -- month — oylik maosh; shift — har bir ishlangan smenaga; hour — har bir soatga
  kind text not null default 'month' check (kind in ('month', 'shift', 'hour')),
  amount numeric(14, 2) not null check (amount >= 0 and amount <= 1000000000),
  -- O'zi qilgan savdodan foiz
  sales_percent numeric(5, 2) not null default 0 check (sales_percent between 0 and 20),
  note text check (note is null or char_length(note) <= 300),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pay_rates_start_key unique (employee_id, starts_on)
);
comment on table data.pay_rates is 'Xodim stavkasi (qaysi sanadan boshlab)';
create index if not exists pay_rates_branch_idx on data.pay_rates (branch_id);

-- Bonus, jarima, qo'shimcha to'lov — oy bo'yicha
create table if not exists data.pay_items (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  employee_id uuid not null references data.employees (id) on delete cascade,
  month date not null check (month = date_trunc('month', month)::date),
  -- bonus — mukofot; allowance — qo'shimcha (ovqat, yo'l puli); fine — ushlab qolish
  kind text not null check (kind in ('bonus', 'allowance', 'fine')),
  amount numeric(14, 2) not null check (amount > 0 and amount <= 1000000000),
  note text not null check (char_length(btrim(note)) between 2 and 300),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table data.pay_items is 'Oylikka qo''shiladigan bonuslar va ushlab qolishlar';
create index if not exists pay_items_employee_idx on data.pay_items (employee_id, month);
create index if not exists pay_items_branch_idx on data.pay_items (branch_id, month);

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Jadvallar: smenalar va AI kamera jurnali
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists data.shift_templates (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  starts_at time not null,
  -- Tugash vaqti boshlanishidan kichik yoki teng bo'lsa — ertasi kuni tugaydi (tungi smena)
  ends_at time not null,
  color_slot smallint not null default 1 check (color_slot between 1 and 8),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shift_templates_name_key unique (branch_id, name)
);
comment on table data.shift_templates is 'Smena turlari: kunduzgi, tungi va boshqalar';

alter table data.shifts
  add column if not exists template_id uuid references data.shift_templates (id) on delete set null,
  -- Ish joyi: kassa, kolonkalar, hovli, kirish, ofis
  add column if not exists post text not null default 'other';
alter table data.shifts drop constraint if exists shifts_post_check;
alter table data.shifts add constraint shifts_post_check check (
  post in ('cashbox', 'pumps', 'yard', 'gate', 'office', 'other')
);
create index if not exists shifts_template_idx on data.shifts (template_id) where template_id is not null;
create index if not exists shifts_post_idx on data.shifts (branch_id, post, status);

-- Kamera qaysi ish joyini kuzatadi (bo'sh — xodimlarni kuzatmaydi) va necha daqiqada bir marta
alter table data.cameras
  add column if not exists watch_post text,
  add column if not exists watch_every smallint not null default 5;
alter table data.cameras drop constraint if exists cameras_watch_check;
alter table data.cameras add constraint cameras_watch_check check (
  (watch_post is null or watch_post in ('cashbox', 'pumps', 'yard', 'gate', 'office', 'other'))
  and watch_every between 2 and 120
);
alter table private.camera_device_keys add column if not exists last_work_at timestamptz;

create table if not exists data.work_logs (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  camera_id uuid references data.cameras (id) on delete set null,
  -- Bo'sh — o'sha joyda bir nechta odam ishlagan yoki xodim kamera haqida ogohlantirilmagan
  shift_id uuid references data.shifts (id) on delete cascade,
  post text not null check (post in ('cashbox', 'pumps', 'yard', 'gate', 'office', 'other')),
  source text not null default 'camera' check (source in ('camera', 'manual')),
  activity text not null check (activity in (
    'serving', 'cash', 'cleaning', 'unloading', 'repair', 'waiting', 'phone', 'absent', 'other'
  )),
  people smallint check (people is null or people between 0 and 100),
  confidence smallint check (confidence is null or confidence between 0 and 100),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  -- Nechta rasmda ko'rilgan (ketma-ket bir xil ish bitta yozuvga yig'iladi)
  frames integer not null default 1 check (frames > 0),
  note_uz text check (note_uz is null or char_length(note_uz) <= 500),
  note_ru text check (note_ru is null or char_length(note_ru) <= 500),
  model text check (model is null or char_length(model) <= 80),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint work_logs_time_check check (ended_at >= started_at)
);
comment on table data.work_logs is 'Ish jurnali: AI kamera ko''rgan yoki xodim o''zi yozgan ishlar (rasm saqlanmaydi)';
create index if not exists work_logs_time_idx on data.work_logs (branch_id, started_at desc);
create index if not exists work_logs_shift_idx on data.work_logs (shift_id, started_at) where shift_id is not null;
create index if not exists work_logs_camera_idx on data.work_logs (camera_id, ended_at desc) where camera_id is not null;

-- AI yozgan smena hisoboti: {"uz": {...}, "ru": {...}}
create table if not exists data.shift_reports (
  shift_id uuid primary key references data.shifts (id) on delete cascade,
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  content jsonb not null check (
    jsonb_typeof(content) = 'object'
    and jsonb_typeof(content -> 'uz') = 'object' and jsonb_typeof(content -> 'ru') = 'object'
    and octet_length(content::text) <= 30000
  ),
  model text check (model is null or char_length(model) <= 80),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);
comment on table data.shift_reports is 'AI yozgan smena hisobotlari';
create index if not exists shift_reports_branch_idx on data.shift_reports (branch_id);

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Jadvallar: avtomatik kirim va xarajat
-- ────────────────────────────────────────────────────────────────────────────

-- Xizmatlar narxlari: avtomoyka, shina, do'kon — bitta bosishda kirim yoziladi
create table if not exists data.services (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  category_id uuid not null,
  category_type public.finance_category_type not null default 'income' check (category_type = 'income'),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  price numeric(14, 2) not null check (price > 0 and price <= 1000000000),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint services_name_key unique (branch_id, name),
  foreign key (category_id, category_type) references data.finance_categories (id, type) on delete restrict
);
comment on table data.services is 'Xizmatlar narxlari (tez kirim tugmalari)';
create index if not exists services_category_idx on data.services (category_id);

-- Takrorlanadigan kirim/xarajat: ijara, internet, oylik to'lov
create table if not exists data.money_rules (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  type public.finance_category_type not null,
  category_id uuid not null,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  amount numeric(14, 2) not null check (amount > 0 and amount <= 10000000000),
  payment_method public.payment_method not null default 'cash' check (payment_method <> 'mixed'),
  every text not null default 'month' check (every in ('day', 'week', 'month')),
  week_day smallint check (week_day is null or week_day between 1 and 7),
  -- 31 tanlansa, qisqa oylarda oyning oxirgi kuni
  month_day smallint check (month_day is null or month_day between 1 and 31),
  starts_on date not null default private.tashkent_date(now()),
  ends_on date,
  -- true — o'zi yoziladi; false — odam summasini tekshirib tasdiqlaydi (masalan, elektr)
  auto boolean not null default false,
  -- Shu kungacha (o'zi ham kiradi) hisoblangan
  last_day date,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint money_rules_when_check check (
    (every <> 'week' or week_day is not null) and (every <> 'month' or month_day is not null)
  ),
  constraint money_rules_dates_check check (ends_on is null or ends_on >= starts_on),
  foreign key (category_id, type) references data.finance_categories (id, type) on delete restrict
);
comment on table data.money_rules is 'Takrorlanadigan kirim va xarajatlar';
create index if not exists money_rules_branch_idx on data.money_rules (branch_id) where is_active;
create index if not exists money_rules_category_idx on data.money_rules (category_id);

-- Tasdiq kutayotgan yozuvlar
create table if not exists data.money_drafts (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  rule_id uuid not null references data.money_rules (id) on delete cascade,
  day date not null,
  status text not null default 'pending' check (status in ('pending', 'saved', 'skipped')),
  decided_by uuid references public.profiles (id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  constraint money_drafts_day_key unique (rule_id, day)
);
comment on table data.money_drafts is 'Takrorlanadigan yozuvlar: tasdiq kutayotganlari';
create index if not exists money_drafts_branch_idx on data.money_drafts (branch_id, status);

alter table data.income
  -- manual — odam yozdi; service — xizmat tugmasi; rule — takrorlanadigan; terminal — terminaldan keldi
  add column if not exists source text not null default 'manual',
  add column if not exists service_id uuid references data.services (id) on delete set null,
  add column if not exists quantity numeric(10, 2),
  add column if not exists rule_id uuid references data.money_rules (id) on delete set null,
  add column if not exists rule_day date,
  add column if not exists terminal_transaction_id uuid
    references data.terminal_transactions (id) on delete cascade;
alter table data.income drop constraint if exists income_source_check;
alter table data.income add constraint income_source_check check (
  source in ('manual', 'service', 'rule', 'terminal') and (quantity is null or quantity > 0)
);
create unique index if not exists income_rule_day_key on data.income (rule_id, rule_day) where rule_id is not null;
create unique index if not exists income_terminal_key
  on data.income (terminal_transaction_id) where terminal_transaction_id is not null;
create index if not exists income_service_idx on data.income (service_id) where service_id is not null;

alter table data.expenses
  -- payroll — oylik to'lovi (payroll_pay)
  add column if not exists source text not null default 'manual',
  add column if not exists rule_id uuid references data.money_rules (id) on delete set null,
  add column if not exists rule_day date,
  add column if not exists terminal_transaction_id uuid
    references data.terminal_transactions (id) on delete cascade;
alter table data.expenses drop constraint if exists expenses_source_check;
alter table data.expenses add constraint expenses_source_check check (
  source in ('manual', 'rule', 'terminal', 'payroll')
);
create unique index if not exists expenses_rule_day_key on data.expenses (rule_id, rule_day) where rule_id is not null;
create unique index if not exists expenses_terminal_key
  on data.expenses (terminal_transaction_id) where terminal_transaction_id is not null;
create index if not exists expenses_salary_idx
  on data.expenses (employee_id, period_month) where employee_id is not null;

-- Terminal avtomoyka yoki do'konda tursa: unga kelgan pul shu turkumdagi kirim bo'lib yoziladi
alter table data.terminal_sources
  add column if not exists income_category_id uuid references data.finance_categories (id) on delete set null;

-- Kassa sanog'i: qaysi kupyuradan nechta ({"100000": 12, ...})
alter table data.cash_records add column if not exists banknotes jsonb;
alter table data.cash_records drop constraint if exists cash_records_banknotes_check;
alter table data.cash_records add constraint cash_records_banknotes_check check (
  banknotes is null or (jsonb_typeof(banknotes) = 'object' and octet_length(banknotes::text) <= 600)
);

alter table data.daily_closings add column if not exists note text;
alter table data.daily_closings drop constraint if exists daily_closings_note_check;
alter table data.daily_closings add constraint daily_closings_note_check check (
  note is null or char_length(note) <= 500
);

-- Pullik AI so'rovlarining kunlik sanog'i (limit uchun)
create table if not exists private.ai_usage (
  branch_id uuid not null references public.branches (id) on delete cascade,
  day date not null,
  task text not null,
  used integer not null default 1,
  primary key (branch_id, day, task)
);
revoke all on private.ai_usage from public, anon, authenticated;
alter table private.ai_usage enable row level security;

alter table data.ai_alerts drop constraint if exists ai_alerts_kind_check;
alter table data.ai_alerts add constraint ai_alerts_kind_check check (kind in (
  'pump_silent', 'pressure_drop', 'pressure_cold', 'kassa_device_gap', 'terminal_gap',
  'zreport_gap', 'day_loss', 'expense_spike', 'camera_silent', 'weather_cold', 'weather_hot',
  'stock_low',
  'tank_silent', 'tank_low', 'tank_high', 'tank_pressure', 'tank_water', 'tank_temperature',
  'tank_loss', 'tank_book', 'tank_inspection', 'refill_pending', 'delivery_short',
  'post_empty', 'shift_late', 'shift_long', 'cash_gap', 'cash_uncounted', 'doc_expiring',
  'salary_due', 'money_pending'
));

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Himoya: RLS, shoxobcha qulfi, public'dagi ko'rinishlar
-- ────────────────────────────────────────────────────────────────────────────

insert into private.branch_tables (name, on_branch_delete) values
  ('employee_private', 'cascade'),
  ('employee_photos', 'cascade'),
  ('pay_rates', 'cascade'),
  ('pay_items', 'cascade'),
  ('shift_templates', 'cascade'),
  ('work_logs', 'cascade'),
  ('shift_reports', 'cascade'),
  ('services', 'cascade'),
  ('money_rules', 'cascade'),
  ('money_drafts', 'cascade')
on conflict (name) do nothing;

alter table data.employee_private enable row level security;
alter table data.employee_photos enable row level security;
alter table data.pay_rates enable row level security;
alter table data.pay_items enable row level security;
alter table data.shift_templates enable row level security;
alter table data.work_logs enable row level security;
alter table data.shift_reports enable row level security;
alter table data.services enable row level security;
alter table data.money_rules enable row level security;
alter table data.money_drafts enable row level security;

-- Bu smena joriy foydalanuvchinikimi?
create or replace function private.owns_shift(p_shift uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shifts s join public.employees e on e.id = s.employee_id
    where s.id = p_shift and e.profile_id = auth.uid()
  )
$$;

drop policy if exists "employee_private_select" on data.employee_private;
create policy "employee_private_select" on data.employee_private for select to authenticated
  using (
    (select private.can('employees', 'edit')) or (select private.can('payroll', 'view'))
    or private.owns_employee(employee_id)
  );
drop policy if exists "employee_private_insert" on data.employee_private;
create policy "employee_private_insert" on data.employee_private for insert to authenticated
  with check ((select private.can('employees', 'create')) or (select private.can('employees', 'edit')));
drop policy if exists "employee_private_update" on data.employee_private;
create policy "employee_private_update" on data.employee_private for update to authenticated
  using ((select private.can('employees', 'edit')))
  with check ((select private.can('employees', 'edit')));

drop policy if exists "employee_photos_select" on data.employee_photos;
create policy "employee_photos_select" on data.employee_photos for select to authenticated
  using (
    (select private.can('employees', 'view')) or (select private.can('shifts', 'view'))
    or private.owns_employee(employee_id)
  );
drop policy if exists "employee_photos_insert" on data.employee_photos;
create policy "employee_photos_insert" on data.employee_photos for insert to authenticated
  with check ((select private.can('employees', 'create')) or (select private.can('employees', 'edit')));
drop policy if exists "employee_photos_update" on data.employee_photos;
create policy "employee_photos_update" on data.employee_photos for update to authenticated
  using ((select private.can('employees', 'edit')))
  with check ((select private.can('employees', 'edit')));
drop policy if exists "employee_photos_delete" on data.employee_photos;
create policy "employee_photos_delete" on data.employee_photos for delete to authenticated
  using ((select private.can('employees', 'edit')));

-- Stavka va bonus: "oylik" ruxsati; xodim o'zinikini faqat ko'radi
do $pay$
declare
  t text;
begin
  foreach t in array array['pay_rates', 'pay_items'] loop
    execute format('drop policy if exists %I on data.%I', t || '_select', t);
    execute format('create policy %I on data.%I for select to authenticated using '
      '((select private.can(''payroll'', ''view'')) or private.owns_employee(employee_id))', t || '_select', t);
    execute format('drop policy if exists %I on data.%I', t || '_insert', t);
    execute format('create policy %I on data.%I for insert to authenticated with check '
      '((select private.can(''payroll'', ''create'')))', t || '_insert', t);
    execute format('drop policy if exists %I on data.%I', t || '_update', t);
    execute format('create policy %I on data.%I for update to authenticated using '
      '((select private.can(''payroll'', ''edit''))) with check ((select private.can(''payroll'', ''edit'')))',
      t || '_update', t);
    execute format('drop policy if exists %I on data.%I', t || '_delete', t);
    execute format('create policy %I on data.%I for delete to authenticated using '
      '((select private.can(''payroll'', ''delete'')))', t || '_delete', t);
  end loop;
end
$pay$;

-- Smena turlarini hamma ko'radi (jadvalda nomi chiqadi), smenani sozlaydigan odam o'zgartiradi
drop policy if exists "shift_templates_select" on data.shift_templates;
create policy "shift_templates_select" on data.shift_templates for select to authenticated
  using ((select private.is_active_user()));
drop policy if exists "shift_templates_insert" on data.shift_templates;
create policy "shift_templates_insert" on data.shift_templates for insert to authenticated
  with check ((select private.can('shifts', 'edit')));
drop policy if exists "shift_templates_update" on data.shift_templates;
create policy "shift_templates_update" on data.shift_templates for update to authenticated
  using ((select private.can('shifts', 'edit')))
  with check ((select private.can('shifts', 'edit')));
drop policy if exists "shift_templates_delete" on data.shift_templates;
create policy "shift_templates_delete" on data.shift_templates for delete to authenticated
  using ((select private.can('shifts', 'edit')));

-- Ish jurnali: rahbar hammasini, xodim faqat o'z smenasini ko'radi (o'zi haqida nima yozilganini bilishi kerak)
drop policy if exists "work_logs_select" on data.work_logs;
create policy "work_logs_select" on data.work_logs for select to authenticated
  using ((select private.can('shifts', 'edit')) or (shift_id is not null and private.owns_shift(shift_id)));
drop policy if exists "work_logs_delete" on data.work_logs;
create policy "work_logs_delete" on data.work_logs for delete to authenticated
  using ((select private.can('shifts', 'delete')));
drop policy if exists "shift_reports_select" on data.shift_reports;
create policy "shift_reports_select" on data.shift_reports for select to authenticated
  using ((select private.can('shifts', 'edit')) or private.owns_shift(shift_id));

drop policy if exists "services_select" on data.services;
create policy "services_select" on data.services for select to authenticated
  using ((select private.can('finance', 'view')) or (select private.can('kassa', 'view')));
drop policy if exists "services_insert" on data.services;
create policy "services_insert" on data.services for insert to authenticated
  with check ((select private.can('finance', 'edit')));
drop policy if exists "services_update" on data.services;
create policy "services_update" on data.services for update to authenticated
  using ((select private.can('finance', 'edit')))
  with check ((select private.can('finance', 'edit')));
drop policy if exists "services_delete" on data.services;
create policy "services_delete" on data.services for delete to authenticated
  using ((select private.can('finance', 'delete')));

-- Qoidalar — moliyani tuzata oladiganlar (kassir ijara va oylik summalarini ko'rmaydi)
drop policy if exists "money_rules_select" on data.money_rules;
create policy "money_rules_select" on data.money_rules for select to authenticated
  using ((select private.can('finance', 'edit')));
drop policy if exists "money_rules_insert" on data.money_rules;
create policy "money_rules_insert" on data.money_rules for insert to authenticated
  with check ((select private.can('finance', 'edit')));
drop policy if exists "money_rules_update" on data.money_rules;
create policy "money_rules_update" on data.money_rules for update to authenticated
  using ((select private.can('finance', 'edit')))
  with check ((select private.can('finance', 'edit')));
drop policy if exists "money_rules_delete" on data.money_rules;
create policy "money_rules_delete" on data.money_rules for delete to authenticated
  using ((select private.can('finance', 'delete')));
drop policy if exists "money_drafts_select" on data.money_drafts;
create policy "money_drafts_select" on data.money_drafts for select to authenticated
  using ((select private.can('finance', 'edit')));

revoke all on data.employee_private, data.employee_photos, data.pay_rates, data.pay_items,
  data.shift_templates, data.work_logs, data.shift_reports, data.services, data.money_rules,
  data.money_drafts from public, anon, authenticated;
grant select, insert, update on data.employee_private to authenticated;
grant select, insert, update, delete on data.employee_photos, data.pay_rates, data.pay_items,
  data.shift_templates, data.services, data.money_rules to authenticated;
grant select, delete on data.work_logs to authenticated;
grant select on data.shift_reports, data.money_drafts to authenticated;
grant all on data.employee_private, data.employee_photos, data.pay_rates, data.pay_items,
  data.shift_templates, data.work_logs, data.shift_reports, data.services, data.money_rules,
  data.money_drafts to service_role;

do $views$
declare
  t text;
  v_new constant text[] := array[
    'employee_private', 'employee_photos', 'pay_rates', 'pay_items', 'shift_templates',
    'work_logs', 'shift_reports', 'services', 'money_rules', 'money_drafts'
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
  foreach t in array v_new || array[
    'employees', 'shifts', 'cameras', 'income', 'expenses', 'terminal_sources', 'cash_records', 'daily_closings'
  ] loop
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

grant select, insert, update on public.employee_private to authenticated, service_role;
grant select, insert, update, delete on public.employee_photos, public.pay_rates, public.pay_items,
  public.shift_templates, public.services, public.money_rules to authenticated, service_role;
grant select, delete on public.work_logs to authenticated, service_role;
grant select on public.shift_reports, public.money_drafts to authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Triggerlar
-- ────────────────────────────────────────────────────────────────────────────

do $triggers$
declare
  t text;
begin
  foreach t in array array[
    'employee_private', 'pay_rates', 'pay_items', 'shift_templates', 'services', 'money_rules'
  ] loop
    execute format('create or replace trigger %I before update on data.%I '
      'for each row execute function private.set_updated_at()', t || '_set_updated_at', t);
    execute format('create or replace trigger %I before insert or update on data.%I '
      'for each row execute function private.set_creator()', t || '_set_creator', t);
  end loop;
  foreach t in array array['pay_rates', 'pay_items', 'shift_templates', 'services', 'money_rules'] loop
    execute format('create or replace trigger %I after insert or update or delete on data.%I '
      'for each row execute function private.write_audit_log()', t || '_audit', t);
  end loop;
end
$triggers$;
create or replace trigger work_logs_audit after delete on data.work_logs
  for each row when (auth.uid() is not null) execute function private.write_audit_log();
create or replace trigger employee_photos_set_updated_at before update on data.employee_photos
  for each row execute function private.set_updated_at();

-- Shaxsiy hujjatlar jurnali: qiymatlar emas, faqat qaysi maydonlar o'zgargani yoziladi
create or replace function private.audit_employee_private()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}'::jsonb end;
  v_new jsonb := to_jsonb(new);
  v_fields text;
begin
  select string_agg(k.key, ', ' order by k.key) into v_fields
  from jsonb_each(v_new) k
  where k.key not in ('employee_id', 'branch_id', 'created_by', 'created_at', 'updated_at')
    and k.value is distinct from coalesce(v_old -> k.key, 'null'::jsonb);
  if v_fields is null then
    return null;
  end if;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (
    auth.uid(), (select p.role from public.profiles p where p.id = auth.uid()),
    lower(tg_op)::public.audit_action, 'employee_private', new.employee_id::text, null,
    jsonb_build_object('branch_id', new.branch_id, 'employee_id', new.employee_id, 'changed_fields', v_fields)
  );
  return null;
end;
$$;
create or replace trigger employee_private_audit after insert or update on data.employee_private
  for each row execute function private.audit_employee_private();

-- Xodim shu shoxobchaniki bo'lishi shart
create or replace function private.guard_team_branch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from data.employees e where e.id = new.employee_id and e.branch_id = new.branch_id
  ) then
    raise exception 'EMPLOYEE_NOT_FOUND' using errcode = '23503';
  end if;
  return new;
end;
$$;
create or replace trigger employee_private_branch before insert or update on data.employee_private
  for each row execute function private.guard_team_branch();
create or replace trigger employee_photos_branch before insert or update on data.employee_photos
  for each row execute function private.guard_team_branch();
create or replace trigger pay_rates_branch before insert or update on data.pay_rates
  for each row execute function private.guard_team_branch();
create or replace trigger pay_items_branch before insert or update on data.pay_items
  for each row execute function private.guard_team_branch();

-- Lavozimga mos ish joyi
create or replace function private.default_post(p_position text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_position
    when 'cashier' then 'cashbox'
    when 'operator' then 'pumps'
    when 'security' then 'gate'
    when 'cleaner' then 'yard'
    when 'manager' then 'office'
    when 'accountant' then 'office'
    else 'other'
  end
$$;

-- Bitta xodimning rejadagi smenalari ustma-ust tushmasin
create or replace function private.guard_shift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.template_id is not null and not exists (
    select 1 from data.shift_templates t where t.id = new.template_id and t.branch_id = new.branch_id
  ) then
    raise exception 'SHIFT_TEMPLATE_NOT_FOUND' using errcode = '23503';
  end if;
  if new.status in ('scheduled', 'open') and new.scheduled_start is not null and new.scheduled_end is not null
    and (
      tg_op = 'INSERT'
      or (new.scheduled_start, new.scheduled_end, new.employee_id, new.status)
        is distinct from (old.scheduled_start, old.scheduled_end, old.employee_id, old.status)
    )
    and exists (
      select 1 from data.shifts s
      where s.employee_id = new.employee_id and s.id <> new.id and s.status in ('scheduled', 'open')
        and s.scheduled_start < new.scheduled_end and s.scheduled_end > new.scheduled_start
    )
  then
    raise exception 'SHIFT_OVERLAP' using errcode = '23P01';
  end if;
  return new;
end;
$$;
create or replace trigger shifts_guard before insert or update on data.shifts
  for each row execute function private.guard_shift();

-- Kirim, xarajat va kassa yozuvi: kim kiritayotgan bo'lsa, uning ochiq smenasiga bog'lanadi.
-- Xarajatda xodim ustuni — pul KIMGA berilgani (oylik), shuning uchun u to'ldirilmaydi.
create or replace function private.fill_money_shift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_employee uuid;
begin
  if auth.uid() is null or new.shift_id is not null then
    return new;
  end if;
  select e.id into v_employee from data.employees e
  where e.profile_id = auth.uid() and e.branch_id = new.branch_id and e.is_active;
  if v_employee is null then
    return new;
  end if;
  select s.id into new.shift_id from data.shifts s where s.employee_id = v_employee and s.status = 'open';
  if tg_table_name <> 'expenses' then
    new.employee_id := coalesce(new.employee_id, v_employee);
  end if;
  return new;
end;
$$;
create or replace trigger income_fill_shift before insert on data.income
  for each row execute function private.fill_money_shift();
create or replace trigger expenses_fill_shift before insert on data.expenses
  for each row execute function private.fill_money_shift();
create or replace trigger cash_records_fill_shift before insert on data.cash_records
  for each row execute function private.fill_money_shift();

-- "Qayerdan kelgani" belgisini odam soxtalashtira olmaydi: uni faqat server funksiyalari qo'yadi
create or replace function private.guard_income_source()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.source := 'manual';
    new.service_id := null;
    new.quantity := null;
    new.rule_id := null;
    new.rule_day := null;
    new.terminal_transaction_id := null;
  else
    new.source := old.source;
    new.service_id := old.service_id;
    new.quantity := old.quantity;
    new.rule_id := old.rule_id;
    new.rule_day := old.rule_day;
    new.terminal_transaction_id := old.terminal_transaction_id;
  end if;
  return new;
end;
$$;
create or replace trigger income_guard_source before insert or update on data.income
  for each row execute function private.guard_income_source();

create or replace function private.guard_expense_source()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.source := 'manual';
    new.rule_id := null;
    new.rule_day := null;
    new.terminal_transaction_id := null;
  else
    new.source := old.source;
    new.rule_id := old.rule_id;
    new.rule_day := old.rule_day;
    new.terminal_transaction_id := old.terminal_transaction_id;
  end if;
  return new;
end;
$$;
create or replace trigger expenses_guard_source before insert or update on data.expenses
  for each row execute function private.guard_expense_source();

-- Terminaldan kelgan pul: manba avtomoyka yoki do'konga biriktirilgan bo'lsa — o'zi kirim bo'ladi.
-- Qaytarilgan pul — "Boshqa xarajatlar"ga.
create or replace function private.terminal_to_income()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_category uuid;
  v_name text;
  v_station uuid;
  v_other uuid;
begin
  if new.source_id is null then
    return null;
  end if;
  select s.income_category_id, s.name, c.station_id into v_category, v_name, v_station
  from data.terminal_sources s
  left join data.finance_categories c on c.id = s.income_category_id
  where s.id = new.source_id;
  if v_category is null then
    return null;
  end if;
  if new.direction = 'in' then
    insert into data.income (
      branch_id, category_id, amount, payment_method, received_at, description, source, terminal_transaction_id
    )
    values (
      new.branch_id, v_category, new.amount, 'card', new.occurred_at,
      left(concat_ws(' · ', v_name, new.description), 500), 'terminal', new.id
    )
    on conflict do nothing;
  else
    select c.id into v_other from data.finance_categories c
    where c.station_id = v_station and c.code = 'other_expense';
    if v_other is not null then
      insert into data.expenses (
        branch_id, category_id, amount, payment_method, spent_at, description, source, terminal_transaction_id
      )
      values (
        new.branch_id, v_other, new.amount, 'card', new.occurred_at,
        left(concat_ws(' · ', v_name, coalesce(new.description, 'Qaytarildi / Возврат')), 500), 'terminal', new.id
      )
      on conflict do nothing;
    end if;
  end if;
  return null;
end;
$$;
create or replace trigger terminal_transactions_income after insert on data.terminal_transactions
  for each row execute function private.terminal_to_income();

-- Terminal manbasining turkumi: shu zapravkaning KIRIM turkumi bo'lishi shart
create or replace function private.guard_terminal_category()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.income_category_id is not null and not exists (
    select 1 from data.finance_categories c join public.branches b on b.station_id = c.station_id
    where c.id = new.income_category_id and c.type = 'income' and b.id = new.branch_id
  ) then
    raise exception 'CATEGORY_NOT_FOUND' using errcode = '23503';
  end if;
  return new;
end;
$$;
create or replace trigger terminal_sources_category before insert or update on data.terminal_sources
  for each row execute function private.guard_terminal_category();

-- Har bir shoxobchaga ikkita tayyor smena turi
create or replace function private.branch_seed_shifts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into data.shift_templates (branch_id, name, starts_at, ends_at, color_slot, sort_order) values
    (new.id, 'Kunduzgi', '08:00', '20:00', 2, 10),
    (new.id, 'Tungi', '20:00', '08:00', 1, 20)
  on conflict do nothing;
  return null;
end;
$$;
create or replace trigger branches_seed_shifts after insert on public.branches
  for each row execute function private.branch_seed_shifts();
insert into data.shift_templates (branch_id, name, starts_at, ends_at, color_slot, sort_order)
select b.id, x.name, x.starts_at::time, x.ends_at::time, x.color_slot, x.sort_order
from public.branches b
cross join (values ('Kunduzgi', '08:00', '20:00', 2, 10), ('Tungi', '20:00', '08:00', 1, 20))
  as x (name, starts_at, ends_at, color_slot, sort_order)
where not exists (select 1 from data.shift_templates t where t.branch_id = b.id)
on conflict do nothing;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Xodim kartasi: hammasi bitta saqlashda
-- ────────────────────────────────────────────────────────────────────────────

-- Chaqirgan odam nomidan ishlaydi: har bir jadvalning o'z qoidasi (RLS) tekshiradi.
--   p_private null — hujjatlarga tegilmaydi; p_photo null — tegilmaydi, '' — rasm o'chiriladi;
--   p_rate null — stavkaga tegilmaydi. Biror qismi o'tmasa, hech narsa saqlanmaydi.
create or replace function public.employee_save(
  p_id uuid,
  p_card jsonb,
  p_private jsonb default null,
  p_photo text default null,
  p_rate jsonb default null
)
returns uuid
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_start date;
begin
  if v_id is null then
    insert into public.employees (
      full_name, position_key, job_title, phone, profile_id, hired_on, left_on, camera_notice_on, is_active, notes
    )
    values (
      p_card ->> 'full_name', coalesce(p_card ->> 'position_key', 'other'), p_card ->> 'job_title',
      p_card ->> 'phone', (p_card ->> 'profile_id')::uuid, (p_card ->> 'hired_on')::date,
      (p_card ->> 'left_on')::date, (p_card ->> 'camera_notice_on')::date,
      coalesce((p_card ->> 'is_active')::boolean, true), p_card ->> 'notes'
    )
    returning id into v_id;
  else
    update public.employees set
      full_name = p_card ->> 'full_name',
      position_key = coalesce(p_card ->> 'position_key', 'other'),
      job_title = p_card ->> 'job_title',
      phone = p_card ->> 'phone',
      profile_id = (p_card ->> 'profile_id')::uuid,
      hired_on = (p_card ->> 'hired_on')::date,
      left_on = (p_card ->> 'left_on')::date,
      camera_notice_on = (p_card ->> 'camera_notice_on')::date,
      is_active = coalesce((p_card ->> 'is_active')::boolean, true),
      notes = p_card ->> 'notes'
    where id = v_id;
    if not found then
      raise exception 'FORBIDDEN' using errcode = '42501';
    end if;
  end if;

  if p_private is not null then
    if p_id is not null and exists (select 1 from public.employee_private x where x.employee_id = v_id) then
      update public.employee_private set
        birth_date = (p_private ->> 'birth_date')::date,
        doc_type = coalesce(p_private ->> 'doc_type', 'id_card'),
        doc_number = p_private ->> 'doc_number',
        doc_issued_on = (p_private ->> 'doc_issued_on')::date,
        doc_expires_on = (p_private ->> 'doc_expires_on')::date,
        doc_issued_by = p_private ->> 'doc_issued_by',
        pinfl = p_private ->> 'pinfl',
        address = p_private ->> 'address',
        emergency_name = p_private ->> 'emergency_name',
        emergency_phone = p_private ->> 'emergency_phone'
      where employee_id = v_id;
      if not found then
        raise exception 'FORBIDDEN' using errcode = '42501';
      end if;
    else
      insert into public.employee_private (
        employee_id, birth_date, doc_type, doc_number, doc_issued_on, doc_expires_on, doc_issued_by,
        pinfl, address, emergency_name, emergency_phone
      )
      values (
        v_id, (p_private ->> 'birth_date')::date, coalesce(p_private ->> 'doc_type', 'id_card'),
        p_private ->> 'doc_number', (p_private ->> 'doc_issued_on')::date, (p_private ->> 'doc_expires_on')::date,
        p_private ->> 'doc_issued_by', p_private ->> 'pinfl', p_private ->> 'address',
        p_private ->> 'emergency_name', p_private ->> 'emergency_phone'
      );
    end if;
  end if;

  if p_photo = '' then
    delete from public.employee_photos where employee_id = v_id;
  elsif p_photo is not null then
    update public.employee_photos set image = p_photo where employee_id = v_id;
    if not found then
      insert into public.employee_photos (employee_id, image) values (v_id, p_photo);
    end if;
  end if;

  if p_rate is not null then
    v_start := coalesce((p_rate ->> 'starts_on')::date, date_trunc('month', private.tashkent_date(now()))::date);
    update public.pay_rates set
      kind = p_rate ->> 'kind',
      amount = (p_rate ->> 'amount')::numeric,
      sales_percent = coalesce((p_rate ->> 'sales_percent')::numeric, 0),
      note = p_rate ->> 'note'
    where employee_id = v_id and starts_on = v_start;
    if not found then
      insert into public.pay_rates (employee_id, starts_on, kind, amount, sales_percent, note)
      values (
        v_id, v_start, p_rate ->> 'kind', (p_rate ->> 'amount')::numeric,
        coalesce((p_rate ->> 'sales_percent')::numeric, 0), p_rate ->> 'note'
      );
    end if;
  end if;
  return v_id;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Oylik hisobi
-- ────────────────────────────────────────────────────────────────────────────

-- Bitta xodimning bitta oydagi hisobi. Stavka oy o'rtasida o'zgarsa, har bir kun (smena, sotuv)
-- o'sha kuni amal qilgan stavka bilan hisoblanadi. "now" — bugungacha, "full" — oy oxirigacha.
create or replace function private.pay_month(p_employee uuid, p_month date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e record;
  r record;
  v_from date := date_trunc('month', p_month)::date;
  v_to date := (date_trunc('month', p_month) + interval '1 month')::date - 1;
  v_today date := private.tashkent_date(now());
  v_first date;
  v_last date;
  v_month_full numeric;
  v_month_now numeric;
  v_shifts integer;
  v_hours numeric;
  v_late integer;
  v_shift_pay numeric;
  v_sales numeric;
  v_percent numeric;
  v_bonus numeric;
  v_allowance numeric;
  v_fine numeric;
  v_paid numeric;
  v_rest numeric;
begin
  select * into e from public.employees x where x.id = p_employee;
  if not found then
    return null;
  end if;
  v_first := greatest(v_from, coalesce(e.hired_on, v_from));
  v_last := least(v_to, coalesce(e.left_on, v_to));

  select coalesce(sum(p.amount), 0) / extract(day from v_to)::numeric,
    coalesce(sum(p.amount) filter (where d.day::date <= v_today), 0) / extract(day from v_to)::numeric
    into v_month_full, v_month_now
  from generate_series(v_first::timestamp, v_last::timestamp, interval '1 day') as d (day)
  cross join lateral (
    select x.kind, x.amount from public.pay_rates x
    where x.employee_id = p_employee and x.starts_on <= d.day::date
    order by x.starts_on desc limit 1
  ) p
  where p.kind = 'month';

  select count(*), coalesce(sum(w.hours), 0),
    count(*) filter (where s.opened_at > s.scheduled_start + interval '15 minutes'),
    coalesce(sum(case p.kind when 'shift' then p.amount when 'hour' then p.amount * w.hours end), 0)
    into v_shifts, v_hours, v_late, v_shift_pay
  from public.shifts s
  cross join lateral (
    select round(extract(epoch from s.closed_at - s.opened_at)::numeric / 3600, 2) as hours
  ) w
  left join lateral (
    select x.kind, x.amount from public.pay_rates x
    where x.employee_id = p_employee and x.starts_on <= private.tashkent_date(s.opened_at)
    order by x.starts_on desc limit 1
  ) p on true
  where s.employee_id = p_employee and s.status = 'closed'
    and s.opened_at >= private.tashkent_day_start(v_from) and s.opened_at < private.tashkent_day_start(v_to + 1);

  select coalesce(sum(t.amount), 0), coalesce(sum(t.amount * coalesce(p.sales_percent, 0) / 100), 0)
    into v_sales, v_percent
  from public.fuel_transactions t
  left join lateral (
    select x.sales_percent from public.pay_rates x
    where x.employee_id = p_employee and x.starts_on <= private.tashkent_date(t.sold_at)
    order by x.starts_on desc limit 1
  ) p on true
  where t.employee_id = p_employee
    and t.sold_at >= private.tashkent_day_start(v_from) and t.sold_at < private.tashkent_day_start(v_to + 1);

  select coalesce(sum(i.amount) filter (where i.kind = 'bonus'), 0),
    coalesce(sum(i.amount) filter (where i.kind = 'allowance'), 0),
    coalesce(sum(i.amount) filter (where i.kind = 'fine'), 0)
    into v_bonus, v_allowance, v_fine
  from public.pay_items i where i.employee_id = p_employee and i.month = v_from;

  select coalesce(sum(x.amount), 0) into v_paid
  from public.expenses x
  join public.finance_categories c on c.id = x.category_id and c.code = 'salary'
  where x.employee_id = p_employee
    and coalesce(x.period_month, date_trunc('month', private.tashkent_date(x.spent_at))::date) = v_from;

  -- Oy oxirida amal qiladigan stavka
  select x.* into r from public.pay_rates x
  where x.employee_id = p_employee and x.starts_on <= v_to
  order by x.starts_on desc limit 1;

  v_rest := round(v_shift_pay) + round(v_percent) + v_bonus + v_allowance - v_fine;
  return jsonb_build_object(
    'employee_id', p_employee, 'month', v_from,
    'rate', case when r.id is not null then jsonb_build_object(
      'kind', r.kind, 'amount', r.amount, 'sales_percent', r.sales_percent, 'starts_on', r.starts_on) end,
    'shifts', v_shifts, 'hours', v_hours, 'late', v_late,
    'base_now', round(v_month_now) + round(v_shift_pay), 'base_full', round(v_month_full) + round(v_shift_pay),
    'sales', v_sales, 'percent', round(v_percent),
    'bonus', v_bonus, 'allowance', v_allowance, 'fine', v_fine,
    'total_now', round(v_month_now) + v_rest, 'total_full', round(v_month_full) + v_rest,
    'paid', v_paid, 'left_now', round(v_month_now) + v_rest - v_paid, 'left_full', round(v_month_full) + v_rest - v_paid
  );
end;
$$;

-- Oylik sahifasi: "payroll" ruxsati bo'lsa — hamma xodim, aks holda — faqat o'ziniki
create or replace function public.payroll_month(p_month date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', coalesce(p_month, private.tashkent_date(now())))::date;
  v_all boolean := private.can('payroll', 'view');
begin
  if not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'month', v_month,
    'today', private.tashkent_date(now()),
    'all', v_all,
    'rows', coalesce((
      select jsonb_agg(
        private.pay_month(e.id, v_month) || jsonb_build_object(
          'full_name', e.full_name, 'position_key', e.position_key, 'job_title', e.job_title,
          'is_active', e.is_active, 'mine', coalesce(e.profile_id = auth.uid(), false),
          'items', coalesce((
            select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'amount', i.amount, 'note', i.note,
              'created_at', i.created_at) order by i.created_at desc)
            from public.pay_items i where i.employee_id = e.id and i.month = v_month
          ), '[]'::jsonb),
          'payments', coalesce((
            select jsonb_agg(jsonb_build_object('id', x.id, 'amount', x.amount, 'payment_method', x.payment_method,
              'spent_at', x.spent_at, 'description', x.description) order by x.spent_at desc)
            from public.expenses x
            join public.finance_categories c on c.id = x.category_id and c.code = 'salary'
            where x.employee_id = e.id
              and coalesce(x.period_month, date_trunc('month', private.tashkent_date(x.spent_at))::date) = v_month
          ), '[]'::jsonb)
        )
        order by e.is_active desc, e.full_name
      )
      from public.employees e
      where (v_all or e.profile_id = auth.uid())
        and (e.hired_on is null or e.hired_on < (v_month + interval '1 month')::date)
        and (
          e.is_active or e.left_on >= v_month
          or exists (select 1 from public.pay_items i where i.employee_id = e.id and i.month = v_month)
          or exists (select 1 from public.expenses x where x.employee_id = e.id and x.period_month = v_month)
        )
    ), '[]'::jsonb)
  );
end;
$$;

-- Oylik yoki avans berildi: "Ish haqi" xarajati bo'lib yoziladi (kassa va kunlik hisobotga o'zi tushadi)
create or replace function public.payroll_pay(
  p_employee uuid,
  p_month date,
  p_amount numeric,
  p_method text default 'cash',
  p_note text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_category uuid;
  v_id uuid;
begin
  if not private.can('payroll', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not exists (select 1 from public.employees e where e.id = p_employee) then
    raise exception 'EMPLOYEE_NOT_FOUND' using errcode = '23503';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1000000000 or p_month is null
    or p_method is null or p_method not in ('cash', 'card', 'transfer')
  then
    raise exception 'PAYMENT_INVALID' using errcode = '22023';
  end if;
  select c.id into v_category from public.finance_categories c where c.code = 'salary';
  if v_category is null then
    raise exception 'CATEGORY_NOT_FOUND' using errcode = '23503';
  end if;
  insert into public.expenses (
    category_id, amount, payment_method, spent_at, employee_id, period_month, description, source, created_by
  )
  values (
    v_category, round(p_amount, 2), p_method::public.payment_method, now(), p_employee,
    date_trunc('month', p_month)::date, nullif(left(btrim(coalesce(p_note, '')), 500), ''), 'payroll', auth.uid()
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 9. Smenalar
-- ────────────────────────────────────────────────────────────────────────────

-- Jadvalni saqlash: [{"employee_id", "template_id", "post", "start", "end"}, ...] — 400 tagacha.
-- Xodimning shu vaqtda smenasi bo'lsa, o'sha qator tashlab ketiladi.
create or replace function public.shift_plan(p_items jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_employee record;
  v_start timestamptz;
  v_end timestamptz;
  v_added integer := 0;
  v_skipped integer := 0;
begin
  if not private.can('shifts', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 400 then
    raise exception 'PLAN_INVALID' using errcode = '22023';
  end if;
  for v_item in select value from jsonb_array_elements(p_items) loop
    select e.id, e.position_key into v_employee
    from public.employees e where e.id = (v_item ->> 'employee_id')::uuid and e.is_active;
    if not found then
      raise exception 'EMPLOYEE_NOT_FOUND' using errcode = '23503';
    end if;
    v_start := (v_item ->> 'start')::timestamptz;
    v_end := (v_item ->> 'end')::timestamptz;
    if v_start is null or v_end is null or v_end <= v_start or v_end > v_start + interval '48 hours'
      or v_start > now() + interval '370 days'
    then
      raise exception 'PLAN_INVALID' using errcode = '22023';
    end if;
    begin
      insert into public.shifts (
        employee_id, status, scheduled_start, scheduled_end, template_id, post, created_by
      )
      values (
        v_employee.id, 'scheduled', v_start, v_end, (v_item ->> 'template_id')::uuid,
        coalesce(v_item ->> 'post', private.default_post(v_employee.position_key)), auth.uid()
      );
      v_added := v_added + 1;
    exception when exclusion_violation then
      v_skipped := v_skipped + 1;
    end;
  end loop;
  return jsonb_build_object('added', v_added, 'skipped', v_skipped);
end;
$$;

-- Smenani boshlash: xodim o'zi (p_employee bo'sh) yoki smenalarni yurituvchi odam.
-- Rejada yaqin smena bo'lsa (6 soat oldin — tugashigacha), o'sha ochiladi; bo'lmasa — yangisi yaratiladi.
create or replace function public.shift_start(p_employee uuid default null, p_post text default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  e record;
  v_id uuid;
begin
  if p_employee is null then
    select x.* into e from public.employees x where x.profile_id = auth.uid() and x.is_active;
    if not found then
      raise exception 'EMPLOYEE_NOT_LINKED' using errcode = 'P0001';
    end if;
  else
    select x.* into e from public.employees x where x.id = p_employee and x.is_active;
    if not found then
      raise exception 'EMPLOYEE_NOT_FOUND' using errcode = '23503';
    end if;
  end if;
  if e.profile_id is distinct from auth.uid() and not private.can('shifts', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if exists (select 1 from public.shifts s where s.employee_id = e.id and s.status = 'open') then
    raise exception 'SHIFT_ALREADY_OPEN' using errcode = 'P0001';
  end if;
  select s.id into v_id
  from public.shifts s
  where s.employee_id = e.id and s.status = 'scheduled'
    and s.scheduled_start < now() + interval '6 hours' and s.scheduled_end > now()
  order by s.scheduled_start
  limit 1;
  if v_id is not null then
    update public.shifts set status = 'open', opened_at = now(), post = coalesce(p_post, post) where id = v_id;
  else
    insert into public.shifts (employee_id, status, opened_at, post, created_by)
    values (e.id, 'open', now(), coalesce(p_post, private.default_post(e.position_key)), auth.uid())
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

create or replace function public.shift_finish(p_shift uuid, p_note text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not (private.owns_shift(p_shift) or private.can('shifts', 'edit')) or not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update public.shifts
  set status = 'closed', closed_at = greatest(now(), opened_at + interval '1 second'),
    notes = left(concat_ws(E'\n', notes, v_note), 500)
  where id = p_shift and status = 'open';
  if not found then
    raise exception 'SHIFT_NOT_OPEN' using errcode = 'P0001';
  end if;
end;
$$;

-- Xodim (yoki rahbar) ochiq smenaga qo'lda ish qaydini yozadi
create or replace function public.work_note_add(p_shift uuid, p_text text, p_activity text default 'other')
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  s record;
  v_text text := btrim(coalesce(p_text, ''));
  v_id uuid;
begin
  if not (private.owns_shift(p_shift) or private.can('shifts', 'edit')) or not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if char_length(v_text) not between 2 and 500 then
    raise exception 'NOTE_INVALID' using errcode = '22023';
  end if;
  select x.* into s from public.shifts x where x.id = p_shift and x.opened_at is not null;
  if not found then
    raise exception 'SHIFT_NOT_OPEN' using errcode = 'P0001';
  end if;
  insert into public.work_logs (shift_id, post, source, activity, started_at, ended_at, note_uz, note_ru, created_by)
  values (s.id, s.post, 'manual', coalesce(p_activity, 'other'),
    coalesce(least(s.closed_at, now()), now()), coalesce(least(s.closed_at, now()), now()), v_text, v_text, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- Smenalar ro'yxati (bitta joyda: jadval, kunlik hisobot va panellar shundan oladi)
--   state: planned | late (hali kelmagan) | now | done | absent (kelmagan) | cancelled
create or replace function private.shift_rows(p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', s.id, 'employee_id', s.employee_id, 'employee', e.full_name, 'position_key', e.position_key,
      'job_title', e.job_title, 'mine', coalesce(e.profile_id = auth.uid(), false),
      'status', s.status, 'post', s.post, 'template_id', s.template_id,
      'scheduled_start', s.scheduled_start, 'scheduled_end', s.scheduled_end,
      'opened_at', s.opened_at, 'closed_at', s.closed_at, 'notes', s.notes,
      'state', case
        when s.status = 'cancelled' then 'cancelled'
        when s.status = 'closed' then 'done'
        when s.status = 'open' then 'now'
        when s.scheduled_end <= now() then 'absent'
        when s.scheduled_start < now() - interval '15 minutes' then 'late'
        else 'planned'
      end,
      'late_minutes', case
        when s.opened_at > s.scheduled_start + interval '15 minutes'
          then floor(extract(epoch from s.opened_at - s.scheduled_start) / 60)
        when s.status = 'scheduled' and s.scheduled_start < now() - interval '15 minutes' and s.scheduled_end > now()
          then floor(extract(epoch from now() - s.scheduled_start) / 60)
      end,
      'early_minutes', case
        when s.closed_at < s.scheduled_end - interval '15 minutes'
          then floor(extract(epoch from s.scheduled_end - s.closed_at) / 60)
      end,
      'hours', case when s.opened_at is not null
        then round(extract(epoch from coalesce(s.closed_at, now()) - s.opened_at)::numeric / 3600, 2) end,
      'sales_count', x.n, 'sales_amount', x.amount,
      'income_amount', (select coalesce(sum(i.amount), 0) from public.income i where i.shift_id = s.id),
      'work', case when private.can('shifts', 'edit') or e.profile_id = auth.uid() then (
        select jsonb_agg(jsonb_build_object('activity', w.activity, 'minutes', w.minutes) order by w.minutes desc)
        from (
          select l.activity, round(sum(extract(epoch from l.ended_at - l.started_at)) / 60) as minutes
          from public.work_logs l where l.shift_id = s.id and l.source = 'camera' group by l.activity
        ) w
      ) end,
      'has_report', exists (select 1 from public.shift_reports r where r.shift_id = s.id)
    )
    order by coalesce(s.scheduled_start, s.opened_at), e.full_name
  ), '[]'::jsonb)
  from public.shifts s
  join public.employees e on e.id = s.employee_id
  cross join lateral (
    select count(*) as n, coalesce(sum(t.amount), 0) as amount
    from public.fuel_transactions t where t.shift_id = s.id
  ) x
  where coalesce(s.scheduled_start, s.opened_at, s.created_at) >= private.tashkent_day_start(p_from)
    and coalesce(s.scheduled_start, s.opened_at, s.created_at) < private.tashkent_day_start(p_to + 1)
    -- Kechagi tungi smena bugun ham davom etayotgan bo'lsa, u ham kerak
    or (s.status = 'open' and s.opened_at < private.tashkent_day_start(p_to + 1)
      and private.tashkent_date(now()) between p_from and p_to)
$$;

create or replace function public.shift_board(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from date := least(p_from, p_to);
  v_to date := least(greatest(p_from, p_to), least(p_from, p_to) + 62);
  v_rows jsonb;
begin
  if not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  v_rows := private.shift_rows(v_from, v_to);
  -- "Smenalar" ruxsati bo'lmagan xodim faqat o'zinikini ko'radi
  if not private.can('shifts', 'view') then
    v_rows := coalesce((
      select jsonb_agg(r.value order by r.ordinality)
      from jsonb_array_elements(v_rows) with ordinality r
      where (r.value ->> 'mine')::boolean
    ), '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'now', now(),
    'me', (
      select jsonb_build_object('id', e.id, 'full_name', e.full_name, 'position_key', e.position_key,
        'camera_notice_on', e.camera_notice_on,
        'open_shift', (select s.id from public.shifts s where s.employee_id = e.id and s.status = 'open'))
      from public.employees e where e.profile_id = auth.uid() and e.is_active limit 1
    ),
    'shifts', v_rows,
    'templates', coalesce((
      select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name,
        'starts_at', to_char(t.starts_at, 'HH24:MI'), 'ends_at', to_char(t.ends_at, 'HH24:MI'),
        'color_slot', t.color_slot, 'sort_order', t.sort_order, 'is_active', t.is_active)
        order by t.sort_order, t.starts_at)
      from public.shift_templates t
    ), '[]'::jsonb),
    'cameras', case when private.can('shifts', 'edit') then coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'post', c.watch_post,
        'every', c.watch_every, 'connected', k.camera_id is not null, 'last_seen_at', k.last_seen_at,
        'last_work_at', k.last_work_at) order by c.name)
      from public.cameras c left join private.camera_device_keys k on k.camera_id = c.id
      where c.is_active and c.watch_post is not null
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 10. AI kamera jurnali
-- ────────────────────────────────────────────────────────────────────────────

-- Shu paytda shu joyda kim navbatda (avval — smenani ochganlar, bo'lmasa — rejadagilar)
create or replace function private.on_duty(p_post text, p_at timestamptz)
returns table (shift_id uuid, noticed boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with duty as (
    select s.id, s.status <> 'scheduled' as opened,
      e.camera_notice_on is not null and e.camera_notice_on <= private.tashkent_date(p_at) as noticed
    from public.shifts s join public.employees e on e.id = s.employee_id
    where s.post = p_post and (
      (s.status = 'open' and s.opened_at <= p_at and s.opened_at > p_at - interval '24 hours')
      or (s.status = 'closed' and p_at between s.opened_at and s.closed_at)
      or (s.status = 'scheduled' and p_at >= s.scheduled_start and p_at < s.scheduled_end)
    )
  )
  select d.id, d.noticed from duty d
  where d.opened or not exists (select 1 from duty x where x.opened)
$$;

-- Kamera rasm yubordi: kalitni tekshiradi va Claude'dan nima so'rash kerakligini aytadi.
--   plates — mashina raqami o'qilsinmi; work — ish joyi kuzatilsinmi (vaqti kelgan va navbatda odam bor bo'lsa).
-- Ikkalasi ham kerak bo'lmasa, pullik so'rov umuman yuborilmaydi.
create or replace function public.camera_image_plan(p_key text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c record;
  v_work boolean := false;
begin
  select x.* into c from private.camera_device_keys k
  join data.cameras x on x.id = k.camera_id
  where k.key_hash = private.key_hash(p_key);
  perform private.use_device_branch(c.branch_id);
  -- Kalit yaroqsiz yoki kamera o'chirilgan bo'lsa, shu yerda to'xtaydi
  perform private.camera_key_check_one(p_key);
  update private.camera_device_keys set last_seen_at = now() where camera_id = c.id;
  if c.watch_post is not null and exists (select 1 from private.on_duty(c.watch_post, now())) then
    -- Navbatni bitta so'rov oladi: bir vaqtda kelgan ikkita rasm ikki marta to'lanmaydi
    update private.camera_device_keys set last_work_at = now()
    where camera_id = c.id
      and (last_work_at is null or last_work_at <= now() - make_interval(mins => c.watch_every) + interval '10 seconds');
    v_work := found;
  end if;
  return jsonb_build_object(
    'ok', true, 'camera', c.name,
    'plates', c.watch_post is null or c.place <> 'other',
    'work', case when v_work then jsonb_build_object('post', c.watch_post) end
  );
end;
$$;

-- Claude ko'rgan ishni jurnalga yozadi. Ketma-ket bir xil ish bitta yozuvga yig'iladi.
create or replace function public.camera_work_save(p_key text, p_data jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c record;
  v_at timestamptz;
  v_activity text := p_data ->> 'activity';
  v_people smallint;
  v_confidence smallint;
  v_shift uuid;
  v_count integer;
  v_noticed boolean;
  v_last record;
  v_gap interval;
begin
  select x.* into c from private.camera_device_keys k
  join data.cameras x on x.id = k.camera_id
  where k.key_hash = private.key_hash(p_key);
  perform private.use_device_branch(c.branch_id);
  perform private.camera_key_check_one(p_key);
  if c.watch_post is null then
    return jsonb_build_object('saved', false, 'reason', 'NOT_WATCHED');
  end if;
  begin
    v_at := coalesce((p_data ->> 'time')::timestamptz, now());
    v_people := (p_data ->> 'people')::smallint;
    v_confidence := (p_data ->> 'confidence')::smallint;
  exception when others then
    raise exception 'EVENT_INVALID 1' using errcode = '22023';
  end;
  if v_at > now() + interval '10 minutes' or v_at < now() - interval '1 day'
    or v_activity is null or v_activity not in (
      'serving', 'cash', 'cleaning', 'unloading', 'repair', 'waiting', 'phone', 'absent', 'other')
  then
    raise exception 'EVENT_INVALID 1' using errcode = '22023';
  end if;
  -- AI ishonchi past bo'lsa, odam haqida yozuv qoldirilmaydi
  if coalesce(v_confidence, 0) < 60 then
    return jsonb_build_object('saved', false, 'reason', 'LOW_CONFIDENCE');
  end if;

  select count(*), bool_and(d.noticed), (array_agg(d.shift_id))[1] into v_count, v_noticed, v_shift
  from private.on_duty(c.watch_post, v_at) d;
  if v_count = 0 then
    return jsonb_build_object('saved', false, 'reason', 'NOBODY_ON_DUTY');
  end if;
  -- Kim ekani faqat bitta odam navbatda va u ogohlantirilgan bo'lsa yoziladi
  if v_count > 1 or not v_noticed then
    v_shift := null;
  end if;

  v_gap := greatest(make_interval(mins => c.watch_every * 3), interval '15 minutes');
  select l.* into v_last from public.work_logs l
  where l.camera_id = c.id and l.source = 'camera'
  order by l.ended_at desc limit 1
  for update;
  if found and v_last.activity = v_activity and v_last.shift_id is not distinct from v_shift
    and v_last.post = c.watch_post and v_at >= v_last.ended_at and v_at - v_last.ended_at <= v_gap
  then
    update public.work_logs set
      ended_at = v_at, frames = frames + 1, people = v_people, confidence = v_confidence,
      note_uz = coalesce(left(nullif(btrim(p_data ->> 'note_uz'), ''), 500), note_uz),
      note_ru = coalesce(left(nullif(btrim(p_data ->> 'note_ru'), ''), 500), note_ru)
    where id = v_last.id;
    return jsonb_build_object('saved', true, 'merged', true, 'activity', v_activity);
  end if;
  -- Oldingi ish yangisi ko'ringunicha davom etgan. "Joyida yo'q" uzaytirilmaydi: shubha xodim foydasiga
  if found and v_last.activity <> 'absent' and v_last.shift_id is not distinct from v_shift
    and v_at > v_last.ended_at and v_at - v_last.ended_at <= v_gap
  then
    update public.work_logs set ended_at = v_at where id = v_last.id;
  end if;
  insert into public.work_logs (
    camera_id, shift_id, post, source, activity, people, confidence, started_at, ended_at, note_uz, note_ru, model
  )
  values (
    c.id, v_shift, c.watch_post, 'camera', v_activity, v_people, v_confidence, v_at, v_at,
    left(nullif(btrim(p_data ->> 'note_uz'), ''), 500), left(nullif(btrim(p_data ->> 'note_ru'), ''), 500),
    left(p_data ->> 'model', 80)
  );
  return jsonb_build_object('saved', true, 'merged', false, 'activity', v_activity);
end;
$$;

-- Pullik AI so'rovidan oldin kunlik limitdan bittasini oladi
create or replace function private.ai_take(p_task text, p_limit integer)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_branch uuid := private.current_branch();
  v_used integer;
begin
  if v_branch is null then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  insert into private.ai_usage as u (branch_id, day, task)
  values (v_branch, private.tashkent_date(now()), p_task)
  on conflict (branch_id, day, task) do update set used = u.used + 1 where u.used < p_limit
  returning u.used into v_used;
  delete from private.ai_usage where branch_id = v_branch and day < private.tashkent_date(now()) - 40;
  return v_used is not null;
end;
$$;

-- Smena haqida Claude uchun ma'lumot: ism, telefon va hujjatlarsiz
create or replace function public.shift_ai_context(p_shift uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  s record;
begin
  if not private.can('shifts', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select x.*, e.position_key into s
  from public.shifts x join public.employees e on e.id = x.employee_id
  where x.id = p_shift and x.opened_at is not null;
  if not found then
    raise exception 'SHIFT_NOT_OPEN' using errcode = 'P0001';
  end if;
  if not private.ai_take('shift', 40) then
    raise exception 'AI_TASK_LIMIT' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'position', s.position_key, 'workplace', s.post,
    'planned_start', s.scheduled_start, 'planned_end', s.scheduled_end,
    'started', s.opened_at, 'finished', s.closed_at,
    'hours', round(extract(epoch from coalesce(s.closed_at, now()) - s.opened_at)::numeric / 3600, 1),
    'sales', (
      select jsonb_build_object('count', count(*), 'amount_uzs', coalesce(sum(t.amount), 0))
      from public.fuel_transactions t where t.shift_id = s.id
    ),
    'other_income', (
      select jsonb_build_object('count', count(*), 'amount_uzs', coalesce(sum(i.amount), 0))
      from public.income i where i.shift_id = s.id
    ),
    'camera_minutes', coalesce((
      select jsonb_object_agg(w.activity, w.minutes) from (
        select l.activity, round(sum(extract(epoch from l.ended_at - l.started_at)) / 60) as minutes
        from public.work_logs l where l.shift_id = s.id and l.source = 'camera' group by l.activity
      ) w
    ), '{}'::jsonb),
    'journal', coalesce((
      select jsonb_agg(jsonb_build_object('from', l.started_at, 'to', l.ended_at, 'source', l.source,
        'activity', l.activity, 'note', l.note_uz, 'frames', l.frames) order by l.started_at)
      from (
        select * from public.work_logs l where l.shift_id = s.id order by l.started_at desc limit 80
      ) l
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.shift_ai_save(p_shift uuid, p_content jsonb, p_model text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.can('shifts', 'edit') or not exists (select 1 from public.shifts s where s.id = p_shift) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  insert into data.shift_reports (shift_id, branch_id, content, model, created_by)
  values (p_shift, private.current_branch(), p_content, left(p_model, 80), auth.uid())
  on conflict (shift_id) do update
    set content = excluded.content, model = excluded.model, created_by = excluded.created_by, created_at = now();
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 11. Avtomatik kirim va xarajat
-- ────────────────────────────────────────────────────────────────────────────

-- Xizmat tugmasi: narx bazadan olinadi (kassir uni o'zgartira olmaydi)
create or replace function public.service_sell(
  p_service uuid,
  p_quantity numeric default 1,
  p_method text default 'cash',
  p_note text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  s record;
  v_id uuid;
  v_amount numeric;
begin
  if not private.can('finance', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select x.* into s from public.services x where x.id = p_service and x.is_active;
  if not found then
    raise exception 'SERVICE_NOT_FOUND' using errcode = '23503';
  end if;
  if p_quantity is null or p_quantity <= 0 or p_quantity > 1000
    or p_method is null or p_method not in ('cash', 'card', 'transfer')
  then
    raise exception 'SERVICE_INVALID' using errcode = '22023';
  end if;
  v_amount := round(s.price * round(p_quantity, 2), 2);
  insert into public.income (
    category_id, amount, payment_method, received_at, description, source, service_id, quantity, created_by
  )
  values (
    s.category_id, v_amount, p_method::public.payment_method, now(),
    left(concat_ws(' · ', s.name || case when p_quantity <> 1 then ' × ' || trim_scale(round(p_quantity, 2)) else '' end,
      nullif(btrim(coalesce(p_note, '')), '')), 500),
    'service', s.id, round(p_quantity, 2), auth.uid()
  )
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'amount', v_amount);
end;
$$;

create or replace function private.rule_is_due(p_every text, p_week_day smallint, p_month_day smallint, p_day date)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_every
    when 'day' then true
    when 'week' then extract(isodow from p_day) = p_week_day
    else extract(day from p_day) = least(
      p_month_day, extract(day from (date_trunc('month', p_day) + interval '1 month' - interval '1 day'))
    )
  end
$$;

-- Yozuv vaqti: o'sha kuni soat 9:00 (hali 9 bo'lmagan bo'lsa — hozir)
create or replace function private.rule_record(
  p_rule data.money_rules, p_day date, p_amount numeric, p_method public.payment_method, p_by uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_at timestamptz := least(now(), private.tashkent_day_start(p_day) + interval '9 hours');
begin
  if p_rule.type = 'income' then
    insert into data.income (branch_id, category_id, amount, payment_method, received_at, description,
      source, rule_id, rule_day, created_by)
    values (p_rule.branch_id, p_rule.category_id, p_amount, p_method, v_at, p_rule.name, 'rule', p_rule.id, p_day, p_by)
    on conflict do nothing;
  else
    insert into data.expenses (branch_id, category_id, amount, payment_method, spent_at, description,
      source, rule_id, rule_day, created_by)
    values (p_rule.branch_id, p_rule.category_id, p_amount, p_method, v_at, p_rule.name, 'rule', p_rule.id, p_day, p_by)
    on conflict do nothing;
  end if;
end;
$$;

-- "Qaysi kungacha hisoblangani"ni odam o'zgartira olmaydi. To'xtatib qo'yilgan qoida qayta yoqilsa,
-- to'xtab turgan kunlar yozilmaydi — bugundan davom etadi.
create or replace function private.guard_money_rule()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.last_day := case when tg_op = 'UPDATE' then old.last_day end;
  end if;
  if tg_op = 'UPDATE' and new.is_active and not old.is_active then
    new.last_day := private.tashkent_date(now()) - 1;
  end if;
  return new;
end;
$$;
create or replace trigger money_rules_guard before insert or update on data.money_rules
  for each row execute function private.guard_money_rule();

-- Vaqti kelgan takrorlanadigan yozuvlar (shu shoxobcha). O'tkazib yuborilgan kunlar ham yoziladi (45 kungacha).
create or replace function private.money_rules_run()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  r data.money_rules;
  v_day date;
  v_today date := private.tashkent_date(now());
  v_count integer := 0;
begin
  for r in
    select x.* from data.money_rules x
    where x.branch_id = private.current_branch() and x.is_active
      and (x.last_day is null or x.last_day < v_today) and x.starts_on <= v_today
    for update skip locked
  loop
    for v_day in
      select g::date from generate_series(
        greatest(r.starts_on, coalesce(r.last_day + 1, r.starts_on), v_today - 45)::timestamp,
        least(v_today, coalesce(r.ends_on, v_today))::timestamp, interval '1 day'
      ) g
    loop
      continue when not private.rule_is_due(r.every, r.week_day, r.month_day, v_day);
      if r.auto then
        perform private.rule_record(r, v_day, r.amount, r.payment_method, null);
      else
        insert into data.money_drafts (branch_id, rule_id, day) values (r.branch_id, r.id, v_day)
        on conflict do nothing;
      end if;
      v_count := v_count + 1;
    end loop;
    update data.money_rules set last_day = v_today where id = r.id;
  end loop;
  return v_count;
end;
$$;

-- Tasdiqlash yoki o'tkazib yuborish (summa shu yerda aniqlanadi)
create or replace function public.money_draft_resolve(
  p_id uuid, p_save boolean, p_amount numeric default null, p_method text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  d record;
  r data.money_rules;
begin
  if not private.can('finance', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select x.* into d from public.money_drafts x where x.id = p_id and x.status = 'pending' for update;
  if not found then
    raise exception 'DRAFT_DONE' using errcode = 'P0001';
  end if;
  select x.* into r from data.money_rules x where x.id = d.rule_id;
  if p_save then
    if coalesce(p_amount, r.amount) <= 0 or coalesce(p_amount, r.amount) > 10000000000
      or coalesce(p_method, 'cash') not in ('cash', 'card', 'transfer')
    then
      raise exception 'PAYMENT_INVALID' using errcode = '22023';
    end if;
    perform private.rule_record(r, d.day, round(coalesce(p_amount, r.amount), 2),
      coalesce(p_method::public.payment_method, r.payment_method), auth.uid());
  end if;
  update public.money_drafts
  set status = case when p_save then 'saved' else 'skipped' end, decided_by = auth.uid(), decided_at = now()
  where id = p_id;
end;
$$;

-- Kirim va Xarajat sahifalari uchun: xizmatlar, qoidalar, tasdiq kutayotganlar, terminal manbalari.
-- Ochilganda vaqti kelgan takrorlanadigan yozuvlar ham qo'shiladi.
create or replace function public.money_panel()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_edit boolean := private.can('finance', 'edit');
begin
  if not (private.can('finance', 'view') or private.can('kassa', 'view')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  perform private.money_rules_run();
  return jsonb_build_object(
    'services', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'price', s.price, 'category_id', s.category_id,
        'sort_order', s.sort_order, 'is_active', s.is_active,
        'sold_today', (
          select coalesce(sum(i.quantity), 0) from public.income i
          where i.service_id = s.id and i.received_at >= private.tashkent_day_start(private.tashkent_date(now()))
        )) order by s.is_active desc, s.sort_order, s.name)
      from public.services s where s.is_active or v_edit
    ), '[]'::jsonb),
    'rules', case when v_edit then coalesce((
      select jsonb_agg(to_jsonb(r) - 'branch_id' - 'created_by' - 'created_at' - 'updated_at'
        order by r.is_active desc, r.name)
      from public.money_rules r
    ), '[]'::jsonb) else '[]'::jsonb end,
    'drafts', case when v_edit then coalesce((
      select jsonb_agg(jsonb_build_object('id', d.id, 'day', d.day, 'rule_id', r.id, 'type', r.type, 'name', r.name,
        'category_id', r.category_id, 'amount', r.amount, 'payment_method', r.payment_method) order by d.day, r.name)
      from public.money_drafts d join public.money_rules r on r.id = d.rule_id
      where d.status = 'pending'
    ), '[]'::jsonb) else '[]'::jsonb end,
    'sources', case when v_edit then coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'is_active', s.is_active,
        'income_category_id', s.income_category_id) order by s.name)
      from public.terminal_sources s
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;

-- Chekni AI o'qishi: ruxsat va kunlik limit, javob uchun turkumlar ro'yxati
create or replace function public.receipt_ai_context(p_type text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.can('finance', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_type is null or p_type not in ('income', 'expense') then
    raise exception 'RECEIPT_INVALID' using errcode = '22023';
  end if;
  if not private.ai_take('receipt', 60) then
    raise exception 'AI_TASK_LIMIT' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'today', private.tashkent_date(now()),
    'categories', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name_uz) order by c.sort_order)
      from public.finance_categories c
      where c.type = p_type::public.finance_category_type and c.is_active
    ), '[]'::jsonb)
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 12. Kunlik hisobot va kunni yopish
-- ────────────────────────────────────────────────────────────────────────────

-- Kassada bo'lishi kerak bo'lgan naqd va sanoq farqi (src/features/finance/calc.ts bilan bir xil)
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
      + coalesce((p_day ->> 'cash_in')::numeric, 0) - coalesce((p_day ->> 'cash_out')::numeric, 0) as flow
  ) f
$$;

-- Kunni yopishdan oldingi tekshiruvlar: [{"code", "status": ok|warn|critical|unknown, "params"}]
create or replace function private.day_checks(p_day date, p_data jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_past boolean := p_day < private.tashkent_date(now());
  v_from timestamptz := private.tashkent_day_start(p_day);
  v_to timestamptz := private.tashkent_day_start(p_day + 1);
  v_cash jsonb := private.cash_state(p_data);
  v_gap numeric := (v_cash ->> 'gap')::numeric;
  v_has_cash boolean := coalesce((p_data ->> 'fuel_cash')::numeric, 0) <> 0
    or coalesce((p_data ->> 'income_cash')::numeric, 0) <> 0 or coalesce((p_data ->> 'expense_cash')::numeric, 0) <> 0;
  v_list jsonb := '[]'::jsonb;
  v_n integer;
  v_m integer;
  v_manual numeric;
  v_z numeric;
  v_missing integer;
begin
  -- Savdo kiritilganmi
  v_list := v_list || jsonb_build_object('code', 'sales', 'status', case
      when coalesce((p_data ->> 'fuel_total')::numeric, 0) > 0 then 'ok' when v_past then 'warn' else 'unknown' end,
    'params', jsonb_build_object('amount', p_data -> 'fuel_total'));

  -- Kun boshidagi va oxiridagi sanoq, farq
  v_list := v_list || jsonb_build_object('code', 'opening', 'status', case
      when p_data ->> 'opening' is not null then 'ok' when v_has_cash then 'warn' else 'unknown' end,
    'params', jsonb_build_object('amount', p_data -> 'opening'));
  v_list := v_list || jsonb_build_object('code', 'closing', 'status', case
      when p_data ->> 'closing' is not null then 'ok' when v_past and v_has_cash then 'warn' else 'unknown' end,
    'params', jsonb_build_object('amount', p_data -> 'closing', 'expected', v_cash -> 'expected'));
  v_list := v_list || jsonb_build_object('code', 'cash', 'status', case
      when v_gap is null then 'unknown' when abs(v_gap) < 1000 then 'ok'
      when abs(v_gap) < 100000 then 'warn' else 'critical' end,
    'params', jsonb_build_object('gap', v_gap, 'expected', v_cash -> 'expected', 'closing', p_data -> 'closing'));

  -- Terminal: Z-hisobot kiritilganmi va kassirnikiga tengmi
  select coalesce(sum(m.net), 0), sum(z.z_total) filter (where z.z_total is not null),
    count(*) filter (where m.net > 0 and z.z_total is null)
    into v_manual, v_z, v_missing
  from (
    select p.kind, sum(case when p.is_refund then -p.amount else p.amount end) as net
    from public.terminal_payments p where p.paid_at >= v_from and p.paid_at < v_to group by p.kind
  ) m
  full join (select z.kind, z.z_total from public.terminal_zreports z where z.day = p_day) z on z.kind = m.kind;
  if v_manual <> 0 or v_z is not null then
    v_list := v_list || jsonb_build_object('code', 'terminal', 'status', case
        when v_missing > 0 then case when v_past then 'warn' else 'unknown' end
        when abs(v_z - v_manual) < 1000 then 'ok' when abs(v_z - v_manual) < 100000 then 'warn' else 'critical' end,
      'params', jsonb_build_object('manual', v_manual, 'z', v_z, 'missing', v_missing,
        'gap', case when v_missing = 0 then v_z - v_manual end));
  end if;

  -- Smenalar: kunning smenasi yopilganmi, kim kelmadi
  select count(*) filter (where s.status = 'open'),
    count(*) filter (where s.status = 'scheduled' and s.scheduled_end <= now())
    into v_n, v_m
  from public.shifts s
  where coalesce(s.scheduled_start, s.opened_at) >= v_from and coalesce(s.scheduled_start, s.opened_at) < v_to;
  if exists (
    select 1 from public.shifts s
    where coalesce(s.scheduled_start, s.opened_at) >= v_from and coalesce(s.scheduled_start, s.opened_at) < v_to
      and s.status <> 'cancelled'
  ) then
    v_list := v_list || jsonb_build_object('code', 'shifts', 'status', case
        when v_m > 0 or (v_past and exists (
          select 1 from public.shifts s where s.status = 'open' and s.opened_at >= v_from and s.opened_at < v_to
            and coalesce(s.scheduled_end, s.opened_at + interval '16 hours') < now()
        )) then 'warn' else 'ok' end,
      'params', jsonb_build_object('open', v_n, 'absent', v_m));
  end if;

  -- Sensor topgan, lekin hali yozilmagan yoqilg'i qabuli
  select count(*) into v_n from public.tank_refills r
  where r.status = 'pending' and r.finished_at >= v_from and r.finished_at < v_to;
  if v_n > 0 then
    v_list := v_list || jsonb_build_object('code', 'refills', 'status', 'warn',
      'params', jsonb_build_object('count', v_n));
  end if;

  -- Tasdiq kutayotgan takrorlanadigan yozuvlar
  if private.can('finance', 'edit') then
    select count(*) into v_n from public.money_drafts d where d.status = 'pending' and d.day <= p_day;
    if v_n > 0 then
      v_list := v_list || jsonb_build_object('code', 'drafts', 'status', 'warn',
        'params', jsonb_build_object('count', v_n));
    end if;
  end if;
  return v_list;
end;
$$;

-- Bitta kunning to'liq hisoboti. Kassir karta/o'tkazma xarajatlarini (oylik, ijara) va foydani ko'rmaydi,
-- lekin kassadan chiqqan naqd hisobda bo'ladi — aks holda sanoq unga hech qachon to'g'ri chiqmaydi.
create or replace function public.day_report(p_day date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_day date := coalesce(p_day, v_today);
  v_limited boolean := private.has_role('cashier');
  v_from timestamptz := private.tashkent_day_start(v_day);
  v_to timestamptz := private.tashkent_day_start(v_day + 1);
  v_days jsonb;
  v_data jsonb;
  v_closing jsonb;
begin
  if not private.can('finance', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_day > v_today then
    raise exception 'TIME_IN_FUTURE' using errcode = '22023';
  end if;
  v_days := private.finance_days(v_day - 7, v_day);
  v_data := v_days -> 7;

  select jsonb_build_object('closed_at', c.closed_at, 'by', p.full_name, 'auto', c.closed_by is null, 'note', c.note,
    'data', case when v_limited then null else c.data end)
    into v_closing
  from public.daily_closings c left join public.profiles p on p.id = c.closed_by where c.day = v_day;

  return jsonb_build_object(
    'day', v_day, 'today', v_today, 'limited', v_limited,
    'can_close', private.has_role('admin', 'owner') and v_day <= v_today,
    'data', case when v_limited then v_data || jsonb_build_object('expense_total', v_data -> 'expense_cash',
      'expense_card', 0, 'expense_transfer', 0) else v_data end,
    'cash', private.cash_state(v_data),
    -- Solishtirish: kecha va bir hafta oldingi shu kun
    'yesterday', jsonb_build_object('fuel_total', v_days -> 6 -> 'fuel_total', 'income_total', v_days -> 6 -> 'income_total',
      'closing', v_days -> 6 -> 'closing'),
    'last_week', jsonb_build_object('fuel_total', v_days -> 0 -> 'fuel_total', 'income_total', v_days -> 0 -> 'income_total'),
    'profit', case when not v_limited then private.day_profit(v_day) end,
    'fuels', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'name_uz', f.name_uz, 'name_ru', f.name_ru, 'unit', f.unit,
        'color_slot', f.color_slot, 'quantity', x.value -> 'quantity', 'amount', x.value -> 'amount')
        order by (x.value ->> 'amount')::numeric desc)
      from jsonb_array_elements(coalesce(v_data -> 'fuels', '[]'::jsonb)) x
      join public.fuel_categories f on f.id = (x.value ->> 'fuel_category_id')::uuid
    ), '[]'::jsonb),
    'income', coalesce((
      select jsonb_agg(jsonb_build_object('id', g.category_id, 'name_uz', c.name_uz, 'name_ru', c.name_ru,
        'amount', g.amount, 'count', g.n, 'auto', g.auto) order by g.amount desc)
      from (
        select i.category_id, sum(i.amount) as amount, count(*) as n, count(*) filter (where i.source <> 'manual') as auto
        from public.income i where i.received_at >= v_from and i.received_at < v_to group by i.category_id
      ) g join public.finance_categories c on c.id = g.category_id
    ), '[]'::jsonb),
    'expenses', case when not v_limited then coalesce((
      select jsonb_agg(jsonb_build_object('id', g.category_id, 'name_uz', c.name_uz, 'name_ru', c.name_ru,
        'amount', g.amount, 'count', g.n, 'auto', g.auto) order by g.amount desc)
      from (
        select e.category_id, sum(e.amount) as amount, count(*) as n, count(*) filter (where e.source <> 'manual') as auto
        from public.expenses e where e.spent_at >= v_from and e.spent_at < v_to group by e.category_id
      ) g join public.finance_categories c on c.id = g.category_id
    ), '[]'::jsonb) end,
    -- Savdo soatlar bo'yicha (Toshkent vaqti)
    'hours', coalesce((
      select jsonb_agg(jsonb_build_object('hour', h.hour, 'amount', h.amount, 'count', h.n) order by h.hour)
      from (
        select extract(hour from t.sold_at at time zone 'UTC' + interval '5 hours')::integer as hour,
          sum(t.amount) as amount, count(*) as n
        from public.fuel_transactions t where t.sold_at >= v_from and t.sold_at < v_to group by 1
      ) h
    ), '[]'::jsonb),
    'shifts', case when private.can('shifts', 'view') then private.shift_rows(v_day, v_day) else '[]'::jsonb end,
    'cash_records', case when private.can('cash', 'view') then coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'type', r.record_type, 'amount', r.amount, 'at', r.recorded_at,
        'description', r.description, 'banknotes', r.banknotes, 'by', p.full_name) order by r.recorded_at)
      from public.cash_records r left join public.profiles p on p.id = r.created_by
      where r.recorded_at >= v_from and r.recorded_at < v_to
    ), '[]'::jsonb) end,
    'checks', private.day_checks(v_day, v_data),
    'closing', v_closing
  );
end;
$$;

-- Kunni yopish endi izoh bilan (izohsiz chaqirish ham ishlaydi; eski izoh saqlanib qoladi)
drop function if exists public.close_day(date);
create or replace function public.close_day(p_day date, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_data jsonb;
begin
  if not private.has_role('admin', 'owner') then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  if p_day > private.tashkent_date(now()) then
    raise exception 'TIME_IN_FUTURE' using errcode = '22023';
  end if;
  v_data := private.close_day(p_day, auth.uid());
  if p_note is not null then
    update public.daily_closings set note = nullif(left(btrim(p_note), 500), '') where day = p_day;
  end if;
  return v_data;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 13. AI nazorat: smena, ish joyi, kassa va to'lovlar
-- ────────────────────────────────────────────────────────────────────────────

-- params ichidagi "employee" (ism) faqat saytda ko'rinadi — Claude'ga yuborishda olib tashlanadi
create or replace function private.ai_team_checks()
returns table (key text, kind text, severity text, entity_id uuid, params jsonb)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_month date := (date_trunc('month', private.tashkent_date(now())) - interval '1 month')::date;
  v_days jsonb;
  v_day jsonb;
  v_cash jsonb;
  v_gap numeric;
  v_n integer;
  r record;
begin
  -- Takrorlanadigan yozuvlar. Bittasi xato bersa ham, qolgan tekshiruvlar to'xtamasin
  begin
    perform private.money_rules_run();
  exception when others then
    raise warning 'money_rules_run: %', sqlerrm;
  end;
  -- Ish jurnali 90 kun saqlanadi
  delete from data.work_logs l
  where l.branch_id = private.current_branch() and l.ended_at < now() - interval '90 days';

  -- Ish joyi bo'sh: navbatda odam bor, kamera esa ketma-ket hech kimni ko'rmayapti
  for r in
    select distinct on (c.id) c.id, c.name, c.watch_post, l.activity, l.started_at, l.ended_at, l.frames
    from public.cameras c join public.work_logs l on l.camera_id = c.id and l.source = 'camera'
    where c.is_active and c.watch_post is not null
    order by c.id, l.ended_at desc
  loop
    if r.activity = 'absent' and r.frames >= 3 and r.ended_at > now() - interval '40 minutes'
      and r.ended_at - r.started_at >= interval '15 minutes'
    then
      key := 'post_empty:' || r.id;
      kind := 'post_empty';
      severity := case when r.ended_at - r.started_at >= interval '45 minutes' then 'critical' else 'warn' end;
      entity_id := r.id;
      params := jsonb_build_object('camera', r.name, 'post', r.watch_post,
        'minutes', floor(extract(epoch from r.ended_at - r.started_at) / 60));
      return next;
    end if;
  end loop;

  -- Smenaga kelmagan yoki smenani yopmagan
  for r in
    select s.id, s.status, s.post, s.scheduled_start, s.scheduled_end, s.opened_at, e.full_name
    from public.shifts s join public.employees e on e.id = s.employee_id
    where (s.status = 'scheduled' and s.scheduled_start < now() - interval '15 minutes' and s.scheduled_end > now())
      or (s.status = 'open' and coalesce(s.scheduled_end + interval '2 hours', s.opened_at + interval '16 hours') < now())
  loop
    entity_id := r.id;
    if r.status = 'scheduled' then
      key := 'shift_late:' || r.id;
      kind := 'shift_late';
      severity := case when r.scheduled_start < now() - interval '1 hour' then 'critical' else 'warn' end;
      params := jsonb_build_object('employee', r.full_name, 'post', r.post,
        'minutes', floor(extract(epoch from now() - r.scheduled_start) / 60));
    else
      key := 'shift_long:' || r.id;
      kind := 'shift_long';
      severity := 'warn';
      params := jsonb_build_object('employee', r.full_name, 'post', r.post,
        'minutes', floor(extract(epoch from now() - r.opened_at) / 60));
    end if;
    return next;
  end loop;

  -- Kassa sanog'i: kecha va bugun
  v_days := private.finance_days(v_today - 1, v_today);
  for v_day in select value from jsonb_array_elements(v_days) loop
    v_cash := private.cash_state(v_day);
    v_gap := (v_cash ->> 'gap')::numeric;
    if abs(v_gap) >= 10000 then
      key := 'cash_gap:' || (v_day ->> 'day');
      kind := 'cash_gap';
      severity := case when abs(v_gap) >= 100000 then 'critical' else 'warn' end;
      entity_id := null;
      params := jsonb_build_object('day', v_day -> 'day', 'diff', v_gap, 'expected', v_cash -> 'expected',
        'counted', v_day -> 'closing');
      return next;
    end if;
  end loop;
  -- Kecha naqd savdo bo'lgan, lekin kassa sanalmagan (sanoq odatda yuritiladigan shoxobchada)
  v_day := v_days -> 0;
  if v_day ->> 'closing' is null and coalesce((v_day ->> 'fuel_cash')::numeric, 0) > 0
    and exists (select 1 from public.cash_records c
      where c.record_type = 'closing' and c.recorded_at > now() - interval '30 days')
  then
    key := 'cash_uncounted:' || (v_day ->> 'day');
    kind := 'cash_uncounted';
    severity := 'info';
    entity_id := null;
    params := jsonb_build_object('day', v_day -> 'day');
    return next;
  end if;

  -- Hujjat muddati 30 kun ichida tugaydi
  for r in
    select e.id, e.full_name, p.doc_expires_on
    from public.employee_private p join public.employees e on e.id = p.employee_id
    where e.is_active and p.doc_expires_on <= v_today + 30
  loop
    key := 'doc_expiring:' || r.id;
    kind := 'doc_expiring';
    severity := case when r.doc_expires_on < v_today then 'warn' else 'info' end;
    entity_id := r.id;
    params := jsonb_build_object('employee', r.full_name, 'due', r.doc_expires_on, 'days', r.doc_expires_on - v_today);
    return next;
  end loop;

  -- O'tgan oyning oyligi 10-sanagacha to'liq berilmagan (summa yozilmaydi)
  if extract(day from v_today) >= 10 then
    select count(*) into v_n from public.employees e
    where (e.is_active or e.left_on >= v_month)
      and exists (select 1 from public.pay_rates p where p.employee_id = e.id)
      and (private.pay_month(e.id, v_month) ->> 'left_full')::numeric >= 1000;
    if v_n > 0 then
      key := 'salary_due:' || v_month;
      kind := 'salary_due';
      severity := 'info';
      entity_id := null;
      params := jsonb_build_object('count', v_n, 'day', v_month);
      return next;
    end if;
  end if;

  -- 3 kundan beri tasdiqlanmagan takrorlanadigan yozuvlar
  select count(*) into v_n from public.money_drafts d where d.status = 'pending' and d.day <= v_today - 3;
  if v_n > 0 then
    key := 'money_pending';
    kind := 'money_pending';
    severity := 'info';
    entity_id := null;
    params := jsonb_build_object('count', v_n);
    return next;
  end if;
end;
$$;

-- Claude'ning kunlik xulosasi uchun: smenalar va ish joylari (ismsiz, faqat sonlar)
create or replace function private.ai_team_snapshot()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'shifts_today', (
      select jsonb_build_object(
        'total', count(*) filter (where x.value ->> 'state' <> 'cancelled'),
        'on_duty', count(*) filter (where x.value ->> 'state' = 'now'),
        'finished', count(*) filter (where x.value ->> 'state' = 'done'),
        'late', count(*) filter (where x.value ->> 'late_minutes' is not null),
        'absent', count(*) filter (where x.value ->> 'state' = 'absent')
      )
      from jsonb_array_elements(private.shift_rows(private.tashkent_date(now()), private.tashkent_date(now()))) x
    ),
    'workplace_minutes_today', coalesce((
      select jsonb_agg(jsonb_build_object('workplace', w.post, 'activity', w.activity, 'minutes', w.minutes))
      from (
        select l.post, l.activity, round(sum(extract(epoch from l.ended_at - l.started_at)) / 60) as minutes
        from public.work_logs l
        where l.source = 'camera' and l.started_at >= private.tashkent_day_start(private.tashkent_date(now()))
        group by l.post, l.activity
      ) w
    ), '[]'::jsonb)
  )
$$;

-- Avtomoyka yoki do'kondagi terminal yoqilg'i savdosi bilan solishtirilmaydi
create or replace view private.fuel_terminal_transactions as
  select t.* from public.terminal_transactions t
  where not exists (
    select 1 from public.terminal_sources s where s.id = t.source_id and s.income_category_id is not null
  );
revoke all on private.fuel_terminal_transactions from public, anon, authenticated;

-- Avvalgi funksiyalarga qo'shimchalar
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
  '  for r in select * from private.ai_team_checks() loop'
    || ' v_keys := v_keys || r.key;'
    || ' if private.ai_upsert(r.key, r.kind, r.severity, r.entity_id, r.params) then v_new := v_new + 1; end if;'
    || ' end loop;' || chr(10)
    || '  -- Endi topilmagan muammolar hal bo''lgan'
);
select private.patch_function(
  'private.ai_snapshot_one(text, date)',
  '''tanks'', private.ai_tank_snapshot(),',
  '''tanks'', private.ai_tank_snapshot(), ''team'', private.ai_team_snapshot(),'
);
-- Claude'ga xodim ismi yuborilmaydi
select private.patch_function(
  'private.ai_snapshot_one(text, date)', '''params'', a.params, ''since''', '''params'', a.params - ''employee'', ''since'''
);
select private.patch_function(
  'public.ai_pending(text)', '''params'', a.params, ''since''', '''params'', a.params - ''employee'', ''since'''
);
select private.patch_function(
  'public.ai_ask_context(text)', '''params'', a.params, ''since''', '''params'', a.params - ''employee'', ''since'''
);
select private.patch_function(
  'public.terminal_reconcile(date, date)',
  'from public.terminal_transactions t', 'from private.fuel_terminal_transactions t'
);
select private.patch_function(
  'private.terminal_reconcile_all(date, date)',
  'from public.terminal_transactions t', 'from private.fuel_terminal_transactions t'
);
-- Foyda: sotilgan yoqilg'ining tannarxi allaqachon ayiriladi, "Yoqilg'i xaridi" xarajati ikkinchi marta ayirilmasin
select private.patch_function(
  'private.day_profit(date)',
  'v_expense := coalesce((v_day ->> ''expense_total'')::numeric, 0);',
  'v_expense := coalesce((v_day ->> ''expense_total'')::numeric, 0) - coalesce((select sum(x.amount)'
    || ' from public.expenses x join public.finance_categories c on c.id = x.category_id and c.code = ''fuel_purchase'''
    || ' where x.spent_at >= private.tashkent_day_start(p_day) and x.spent_at < private.tashkent_day_start(p_day + 1)), 0);'
);

drop function private.patch_function(text, text, text);

-- ────────────────────────────────────────────────────────────────────────────
-- 14. Funksiyalarga ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.owns_shift(uuid) from public, anon;
grant execute on function private.owns_shift(uuid) to authenticated, service_role;

revoke all on function private.audit_employee_private() from public, anon, authenticated;
revoke all on function private.guard_team_branch() from public, anon, authenticated;
revoke all on function private.default_post(text) from public, anon, authenticated;
revoke all on function private.guard_shift() from public, anon, authenticated;
revoke all on function private.fill_money_shift() from public, anon, authenticated;
revoke all on function private.guard_income_source() from public, anon, authenticated;
revoke all on function private.guard_expense_source() from public, anon, authenticated;
revoke all on function private.terminal_to_income() from public, anon, authenticated;
revoke all on function private.guard_terminal_category() from public, anon, authenticated;
revoke all on function private.branch_seed_shifts() from public, anon, authenticated;
revoke all on function private.pay_month(uuid, date) from public, anon, authenticated;
revoke all on function private.shift_rows(date, date) from public, anon, authenticated;
revoke all on function private.on_duty(text, timestamptz) from public, anon, authenticated;
revoke all on function private.ai_take(text, integer) from public, anon, authenticated;
revoke all on function private.rule_is_due(text, smallint, smallint, date) from public, anon, authenticated;
revoke all on function private.rule_record(data.money_rules, date, numeric, public.payment_method, uuid)
  from public, anon, authenticated;
revoke all on function private.guard_money_rule() from public, anon, authenticated;
revoke all on function private.money_rules_run() from public, anon, authenticated;
revoke all on function private.cash_state(jsonb) from public, anon, authenticated;
revoke all on function private.day_checks(date, jsonb) from public, anon, authenticated;
revoke all on function private.ai_team_checks() from public, anon, authenticated;
revoke all on function private.ai_team_snapshot() from public, anon, authenticated;

do $grants$
declare
  f text;
begin
  foreach f in array array[
    'public.employee_save(uuid, jsonb, jsonb, text, jsonb)',
    'public.payroll_month(date)',
    'public.payroll_pay(uuid, date, numeric, text, text)',
    'public.shift_plan(jsonb)',
    'public.shift_start(uuid, text)',
    'public.shift_finish(uuid, text)',
    'public.work_note_add(uuid, text, text)',
    'public.shift_board(date, date)',
    'public.shift_ai_context(uuid)',
    'public.shift_ai_save(uuid, jsonb, text)',
    'public.service_sell(uuid, numeric, text, text)',
    'public.money_draft_resolve(uuid, boolean, numeric, text)',
    'public.money_panel()',
    'public.receipt_ai_context(text)',
    'public.day_report(date)',
    'public.close_day(date, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  -- Kameralar tizimga kirmasdan, o'z kaliti bilan chaqiradi
  foreach f in array array['public.camera_image_plan(text)', 'public.camera_work_save(text, jsonb)'] loop
    execute format('revoke all on function %s from public', f);
    execute format('grant execute on function %s to anon, authenticated, service_role', f);
  end loop;
end
$grants$;

-- ════════════════════════════════════════════════════════════════════════════
-- B. L bosqich: har rolning ish tartibi, vazifalar, nasiya,
--   (manba: supabase/migrations/20261220120000_ish_tartibi.sql)
-- ════════════════════════════════════════════════════════════════════════════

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

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
