-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — boshlang'ich ma'lumotlar bazasi tuzilmasi (3-bosqich)
--
-- Nima qiladi:
--   1) Barcha jadvallarni yaratadi (profiles, employees, shifts, vehicles, ...).
--   2) Har bir jadvalga Row Level Security (RLS) qoidalarini qo'yadi:
--      kim nimani ko'ra oladi va o'zgartira oladi — roliga qarab.
--   3) Har bir o'zgarishni audit_logs jadvaliga avtomatik yozadi.
--   4) Ro'yxatdan o'tgan BIRINCHI foydalanuvchini administrator qiladi.
--      Keyingilari "faol emas" holatda yaratiladi — admin ularni o'zi yoqadi.
--
-- Qanday ishga tushiriladi: Supabase → SQL Editor → shu faylni to'liq joylab → Run.
-- Hammasi bitta tranzaksiyada: xato bo'lsa, hech narsa yarim-yorti qolmaydi.
-- ════════════════════════════════════════════════════════════════════════════

begin;

-- "private" sxemasi API orqali ochilmaydi: yordamchi funksiyalar shu yerda turadi
create schema if not exists private;

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Turlar (enum) — ustunlar faqat shu qiymatlardan birini olishi mumkin
-- ────────────────────────────────────────────────────────────────────────────

create type public.app_role as enum ('admin', 'manager', 'cashier', 'operator', 'accountant');
create type public.payment_method as enum ('cash', 'card', 'transfer');
create type public.fuel_kind as enum ('methane', 'propane', 'petrol', 'diesel');
create type public.fuel_unit as enum ('l', 'm3', 'kg');
create type public.shift_status as enum ('scheduled', 'open', 'closed', 'cancelled');
create type public.vehicle_type as enum (
  'car', 'taxi', 'minibus', 'bus', 'truck', 'motorcycle', 'special', 'other'
);
create type public.finance_category_type as enum ('income', 'expense');
-- opening: kassadagi boshlang'ich pul; closing: smena oxirida sanalgan pul;
-- cash_in: kassaga qo'shilgan pul; cash_out: kassadan olingan pul (inkassatsiya va h.k.)
create type public.cash_record_type as enum ('opening', 'closing', 'cash_in', 'cash_out');
create type public.camera_event_type as enum (
  'vehicle_arrival', 'vehicle_departure', 'motion', 'camera_offline', 'camera_online', 'other'
);
-- camera: kamera/ANPR tizimi yozgan; manual: odam qo'lda kiritgan
create type public.camera_event_source as enum ('camera', 'manual');
-- new: ko'rib chiqilmagan; confirmed: haqiqiy yozuvga bog'langan; dismissed: rad etilgan
create type public.camera_event_status as enum ('new', 'confirmed', 'dismissed');
create type public.report_type as enum (
  'daily', 'weekly', 'monthly', 'yearly', 'custom', 'shift_closing', 'fuel_reconciliation'
);
create type public.audit_action as enum ('insert', 'update', 'delete');

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Jadvallar
-- ────────────────────────────────────────────────────────────────────────────

-- Tizim foydalanuvchilari (Supabase Auth'dagi har bir akkauntga bitta profil)
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  full_name text not null default '' check (char_length(full_name) <= 120),
  phone text check (phone is null or char_length(phone) <= 30),
  role public.app_role not null default 'operator',
  -- Faol bo'lmagan foydalanuvchi tizimga kira oladi, lekin hech qanday ma'lumotni ko'rmaydi
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.profiles is 'Tizim foydalanuvchilari: ism, rol, faollik holati';

-- Shoxobcha sozlamalari: har doim faqat bitta qator (id = 1)
create table public.station_settings (
  id smallint primary key default 1 check (id = 1),
  station_name text not null default 'Zapravka'
    check (char_length(btrim(station_name)) between 1 and 120),
  address text check (address is null or char_length(address) <= 300),
  phone text check (phone is null or char_length(phone) <= 30),
  -- STIR (soliq to'lovchining identifikatsiya raqami): 9 ta raqam
  tax_id text check (tax_id is null or tax_id ~ '^[0-9]{9}$'),
  currency_code text not null default 'UZS' check (currency_code ~ '^[A-Z]{3}$'),
  updated_at timestamptz not null default now()
);
comment on table public.station_settings is 'Shoxobcha sozlamalari (bitta qator)';

-- Xodimlar. Har bir xodimning tizimga kirish akkaunti bo'lishi shart emas.
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid unique references public.profiles (id) on delete set null,
  full_name text not null check (char_length(btrim(full_name)) between 1 and 120),
  job_title text check (job_title is null or char_length(job_title) <= 80),
  phone text check (phone is null or char_length(phone) <= 30),
  hired_on date,
  is_active boolean not null default true,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.employees is 'Shoxobcha xodimlari';

-- Smenalar: rejalashtirilgan va haqiqiy ish vaqti
create table public.shifts (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees (id) on delete restrict,
  status public.shift_status not null default 'scheduled',
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  opened_at timestamptz,
  closed_at timestamptz,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shifts_schedule_order check (
    scheduled_start is null or scheduled_end is null or scheduled_end > scheduled_start
  ),
  constraint shifts_times_order check (
    opened_at is null or closed_at is null or closed_at >= opened_at
  ),
  -- Holat va vaqtlar bir-biriga mos bo'lishi shart
  constraint shifts_status_times check (
    (status = 'scheduled' and scheduled_start is not null and opened_at is null and closed_at is null)
    or (status = 'open' and opened_at is not null and closed_at is null)
    or (status = 'closed' and opened_at is not null and closed_at is not null)
    or (status = 'cancelled' and opened_at is null and closed_at is null)
  )
);
comment on table public.shifts is 'Xodimlar smenalari: jadval, ochilish va yopilish vaqti';

-- Bitta xodimda bir vaqtda faqat bitta ochiq smena bo'la oladi
create unique index shifts_one_open_per_employee on public.shifts (employee_id) where status = 'open';

-- Yoqilg'i turlari (metan, propan, benzin, dizel)
create table public.fuel_categories (
  id uuid primary key default gen_random_uuid(),
  kind public.fuel_kind not null,
  name_uz text not null unique check (char_length(btrim(name_uz)) between 1 and 60),
  name_ru text not null check (char_length(btrim(name_ru)) between 1 and 60),
  unit public.fuel_unit not null,
  price_per_unit numeric(14, 2) not null default 0 check (price_per_unit >= 0),
  -- Rezervuar sig'imi; metan kabi quvurdan keladigan yoqilg'ida bo'sh qoladi
  tank_capacity numeric(14, 3) check (tank_capacity is null or tank_capacity > 0),
  color_slot smallint not null default 1 check (color_slot between 1 and 8),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.fuel_categories is 'Yoqilg''i turlari, narxi va rezervuar sig''imi';

-- Kirim va xarajat turkumlari (admin o'zgartira oladi)
create table public.finance_categories (
  id uuid primary key default gen_random_uuid(),
  type public.finance_category_type not null,
  -- Tizim yaratgan turkumlarning doimiy kodi (masalan, "salary")
  code text unique check (code is null or code ~ '^[a-z][a-z0-9_]{1,40}$'),
  name_uz text not null check (char_length(btrim(name_uz)) between 1 and 60),
  name_ru text not null check (char_length(btrim(name_ru)) between 1 and 60),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- (id, type) juftligi: kirim yozuvi faqat kirim turkumiga bog'lanishi uchun kerak
  unique (id, type),
  unique (type, name_uz)
);
comment on table public.finance_categories is 'Kirim va xarajat turkumlari';

-- Mashina kelishi yozuvlari. Yoqilg'i miqdori va to'lov fuel_transactions jadvalida
-- (bitta mashina bir nechta yoqilg'i olishi mumkin: masalan, metan + benzin).
create table public.vehicles (
  id uuid primary key default gen_random_uuid(),
  recorded_at timestamptz not null default now(),
  -- Davlat raqami ixtiyoriy; bo'sh joy va belgilarsiz, katta harflarda saqlanadi
  plate_number text check (plate_number is null or plate_number ~ '^[0-9A-ZА-ЯЁ]{2,15}$'),
  vehicle_type public.vehicle_type not null default 'car',
  employee_id uuid references public.employees (id) on delete restrict,
  shift_id uuid references public.shifts (id) on delete set null,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.vehicles is 'Shoxobchaga kelgan mashinalar yozuvi';

-- Yoqilg'i sotuvlari
create table public.fuel_transactions (
  id uuid primary key default gen_random_uuid(),
  vehicle_id uuid references public.vehicles (id) on delete cascade,
  fuel_category_id uuid not null references public.fuel_categories (id) on delete restrict,
  quantity numeric(14, 3) not null check (quantity > 0),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  -- To'langan summa (chegirma yoki yaxlitlash sababli miqdor × narxdan farq qilishi mumkin)
  amount numeric(16, 2) not null check (amount >= 0),
  payment_method public.payment_method not null default 'cash',
  sold_at timestamptz not null default now(),
  employee_id uuid references public.employees (id) on delete restrict,
  shift_id uuid references public.shifts (id) on delete set null,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.fuel_transactions is 'Yoqilg''i sotuvlari';

-- Yoqilg'i qabul qilish (yetkazib beruvchidan kelgan yoqilg'i)
create table public.fuel_deliveries (
  id uuid primary key default gen_random_uuid(),
  fuel_category_id uuid not null references public.fuel_categories (id) on delete restrict,
  quantity numeric(14, 3) not null check (quantity > 0),
  unit_cost numeric(14, 2) check (unit_cost is null or unit_cost >= 0),
  total_cost numeric(16, 2) check (total_cost is null or total_cost >= 0),
  supplier text check (supplier is null or char_length(supplier) <= 120),
  document_number text check (document_number is null or char_length(document_number) <= 60),
  delivered_at timestamptz not null default now(),
  employee_id uuid references public.employees (id) on delete restrict,
  shift_id uuid references public.shifts (id) on delete set null,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.fuel_deliveries is 'Qabul qilingan yoqilg''i';

-- Boshqa kirimlar (avtomoyka, do'kon, xizmatlar). Yoqilg'i savdosi fuel_transactions'da.
create table public.income (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null,
  category_type public.finance_category_type not null default 'income'
    check (category_type = 'income'),
  amount numeric(16, 2) not null check (amount > 0),
  payment_method public.payment_method not null default 'cash',
  received_at timestamptz not null default now(),
  employee_id uuid references public.employees (id) on delete restrict,
  shift_id uuid references public.shifts (id) on delete set null,
  description text check (description is null or char_length(description) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (category_id, category_type)
    references public.finance_categories (id, type) on delete restrict
);
comment on table public.income is 'Yoqilg''idan tashqari kirimlar';

-- Xarajatlar (ish haqi ham shu yerda: employee_id + period_month bilan)
create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null,
  category_type public.finance_category_type not null default 'expense'
    check (category_type = 'expense'),
  amount numeric(16, 2) not null check (amount > 0),
  payment_method public.payment_method not null default 'cash',
  spent_at timestamptz not null default now(),
  employee_id uuid references public.employees (id) on delete restrict,
  shift_id uuid references public.shifts (id) on delete set null,
  fuel_delivery_id uuid references public.fuel_deliveries (id) on delete set null,
  -- Ish haqi qaysi oy uchun (oyning 1-kuni)
  period_month date check (
    period_month is null or period_month = date_trunc('month', period_month)::date
  ),
  description text check (description is null or char_length(description) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (category_id, category_type)
    references public.finance_categories (id, type) on delete restrict
);
comment on table public.expenses is 'Xarajatlar, jumladan ish haqi';

-- Kassa harakatlari: boshlang'ich qoldiq, sanash, kassaga qo'shish va olish
create table public.cash_records (
  id uuid primary key default gen_random_uuid(),
  record_type public.cash_record_type not null,
  amount numeric(16, 2) not null check (amount >= 0),
  recorded_at timestamptz not null default now(),
  employee_id uuid references public.employees (id) on delete restrict,
  shift_id uuid references public.shifts (id) on delete set null,
  description text check (description is null or char_length(description) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.cash_records is 'Kassa harakatlari va kassa sanog''i';

-- Kamera hodisalari. Kamera aniqlagan mashina — bu hali sotuv EMAS:
-- odam tasdiqlab vehicles yozuviga bog'lagandagina "confirmed" bo'ladi.
create table public.camera_events (
  id uuid primary key default gen_random_uuid(),
  camera_name text not null check (char_length(btrim(camera_name)) between 1 and 80),
  event_type public.camera_event_type not null,
  source public.camera_event_source not null default 'camera',
  status public.camera_event_status not null default 'new',
  occurred_at timestamptz not null default now(),
  detected_plate text check (detected_plate is null or detected_plate ~ '^[0-9A-ZА-ЯЁ]{2,15}$'),
  plate_confidence numeric(5, 2) check (plate_confidence is null or plate_confidence between 0 and 100),
  -- Odam tuzatgan raqam (kamera noto'g'ri o'qigan bo'lsa)
  corrected_plate text check (corrected_plate is null or corrected_plate ~ '^[0-9A-ZА-ЯЁ]{2,15}$'),
  vehicle_id uuid references public.vehicles (id) on delete set null,
  snapshot_path text check (snapshot_path is null or char_length(snapshot_path) <= 500),
  metadata jsonb not null default '{}'::jsonb,
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.camera_events is 'Kamera hodisalari (tasdiqlanmagan) va ularni tekshirish';

-- Saqlangan hisobotlar
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  report_type public.report_type not null,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  period_start date not null,
  period_end date not null,
  filters jsonb not null default '{}'::jsonb,
  summary jsonb not null default '{}'::jsonb,
  shift_id uuid references public.shifts (id) on delete set null,
  file_path text check (file_path is null or char_length(file_path) <= 500),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reports_period_order check (period_end >= period_start)
);
comment on table public.reports is 'Saqlangan hisobotlar';

-- Audit jurnali: kim, qachon, nimani o'zgartirdi. Faqat triggerlar yozadi.
create table public.audit_logs (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default now(),
  actor_id uuid,
  actor_role public.app_role,
  action public.audit_action not null,
  table_name text not null,
  record_id text,
  old_data jsonb,
  new_data jsonb
);
comment on table public.audit_logs is 'Barcha o''zgarishlar jurnali (faqat o''qish uchun)';

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Indekslar — sana bo'yicha qidiruv va bog'lanishlar tez ishlashi uchun
-- ────────────────────────────────────────────────────────────────────────────

create index shifts_employee_idx on public.shifts (employee_id);
create index shifts_opened_at_idx on public.shifts (opened_at desc);
create index shifts_scheduled_start_idx on public.shifts (scheduled_start);

create index vehicles_recorded_at_idx on public.vehicles (recorded_at desc);
create index vehicles_plate_idx on public.vehicles (plate_number);
create index vehicles_employee_idx on public.vehicles (employee_id);
create index vehicles_shift_idx on public.vehicles (shift_id);

create index fuel_transactions_sold_at_idx on public.fuel_transactions (sold_at desc);
create index fuel_transactions_category_idx on public.fuel_transactions (fuel_category_id, sold_at desc);
create index fuel_transactions_vehicle_idx on public.fuel_transactions (vehicle_id);
create index fuel_transactions_employee_idx on public.fuel_transactions (employee_id);
create index fuel_transactions_shift_idx on public.fuel_transactions (shift_id);

create index fuel_deliveries_delivered_at_idx on public.fuel_deliveries (delivered_at desc);
create index fuel_deliveries_category_idx on public.fuel_deliveries (fuel_category_id, delivered_at desc);
create index fuel_deliveries_employee_idx on public.fuel_deliveries (employee_id);
create index fuel_deliveries_shift_idx on public.fuel_deliveries (shift_id);

create index income_received_at_idx on public.income (received_at desc);
create index income_category_idx on public.income (category_id, category_type);
create index income_employee_idx on public.income (employee_id);
create index income_shift_idx on public.income (shift_id);

create index expenses_spent_at_idx on public.expenses (spent_at desc);
create index expenses_category_idx on public.expenses (category_id, category_type);
create index expenses_employee_idx on public.expenses (employee_id);
create index expenses_shift_idx on public.expenses (shift_id);
create index expenses_fuel_delivery_idx on public.expenses (fuel_delivery_id);
create index expenses_created_by_idx on public.expenses (created_by);

create index cash_records_recorded_at_idx on public.cash_records (recorded_at desc);
create index cash_records_employee_idx on public.cash_records (employee_id);
create index cash_records_shift_idx on public.cash_records (shift_id);

create index camera_events_occurred_at_idx on public.camera_events (occurred_at desc);
create index camera_events_status_idx on public.camera_events (status);
create index camera_events_vehicle_idx on public.camera_events (vehicle_id);

create index reports_created_at_idx on public.reports (created_at desc);
create index reports_shift_idx on public.reports (shift_id);
create index reports_created_by_idx on public.reports (created_by);

create index audit_logs_occurred_at_idx on public.audit_logs (occurred_at desc);
create index audit_logs_record_idx on public.audit_logs (table_name, record_id);
create index audit_logs_actor_idx on public.audit_logs (actor_id);

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Yordamchi funksiyalar (RLS qoidalari ichida ishlatiladi)
-- ────────────────────────────────────────────────────────────────────────────

-- Joriy foydalanuvchining roli. Faol bo'lmasa yoki profili yo'q bo'lsa — NULL.
create function private.user_role()
returns public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select p.role from public.profiles p where p.id = auth.uid() and p.is_active
$$;

-- Joriy foydalanuvchi berilgan rollardan biriga egami?
create function private.has_role(variadic allowed public.app_role[])
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(private.user_role() = any (allowed), false)
$$;

-- Joriy foydalanuvchi faolmi (istalgan rolda)?
create function private.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.user_role() is not null
$$;

-- Bu xodim yozuvi joriy foydalanuvchiga tegishlimi?
create function private.owns_employee(target_employee_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.employees e
    where e.id = target_employee_id and e.profile_id = auth.uid()
  )
$$;

-- Davlat raqamini bir xil ko'rinishga keltiradi: "01 a 123 bc" → "01A123BC"
create function private.normalize_plate(value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(
    upper(translate(
      regexp_replace(coalesce(value, ''), '[^0-9A-Za-zА-Яа-яЁё]', '', 'g'),
      'абвгдеёжзийклмнопрстуфхцчшщъыьэюя',
      'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ'
    )),
    ''
  )
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Trigger funksiyalari
-- ────────────────────────────────────────────────────────────────────────────

-- updated_at ustunini har o'zgarishda yangilaydi
create function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- created_by va created_at ni foydalanuvchi soxtalashtira olmaydi
create function private.set_creator()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if current_user in ('authenticated', 'anon') then
      new.created_by := auth.uid();
      new.created_at := now();
    end if;
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

create function private.normalize_vehicle_plate()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.plate_number := private.normalize_plate(new.plate_number);
  return new;
end;
$$;

create function private.normalize_camera_plates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.detected_plate := private.normalize_plate(new.detected_plate);
  new.corrected_plate := private.normalize_plate(new.corrected_plate);
  return new;
end;
$$;

-- Profilni himoyalash:
--  • rol, faollik va emailni faqat admin o'zgartira oladi (email faqat Auth orqali);
--  • oxirgi faol adminni o'chirib yoki rolini tushirib bo'lmaydi.
create function private.guard_profile_update()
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
    if (new.role is distinct from old.role or new.is_active is distinct from old.is_active)
       and not private.has_role('admin') then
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

-- Supabase Auth'da yangi akkaunt yaratilganda profil yaratadi.
-- Birinchi akkaunt — faol administrator; keyingilari — faol emas operator.
create function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  is_first boolean;
begin
  -- Bir vaqtda ikkita "birinchi" foydalanuvchi paydo bo'lmasligi uchun
  lock table public.profiles in share row exclusive mode;
  is_first := not exists (select 1 from public.profiles);

  insert into public.profiles (id, email, full_name, role, is_active)
  values (
    new.id,
    new.email,
    left(coalesce(
      nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
      split_part(coalesce(new.email, ''), '@', 1)
    ), 120),
    case when is_first then 'admin' else 'operator' end::public.app_role,
    is_first
  );
  return new;
end;
$$;

-- Auth'da email o'zgarsa, profildagi nusxasini ham yangilaydi
create function private.handle_user_email_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set email = new.email where id = new.id;
  return new;
end;
$$;

-- Har bir qo'shish/o'zgartirish/o'chirishni audit_logs ga yozadi
create function private.write_audit_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_row jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  new_row jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  -- Hech narsa o'zgarmagan bo'lsa (faqat updated_at), yozmaymiz
  if tg_op = 'UPDATE' and (old_row - 'updated_at') = (new_row - 'updated_at') then
    return null;
  end if;

  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (
    auth.uid(),
    (select p.role from public.profiles p where p.id = auth.uid()),
    lower(tg_op)::public.audit_action,
    tg_table_name,
    coalesce(new_row, old_row) ->> 'id',
    old_row,
    new_row
  );
  return null;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Boshlang'ich sozlamalar (soxta ma'lumot emas — tizim ishlashi uchun kerak)
-- ────────────────────────────────────────────────────────────────────────────

insert into public.station_settings (id) values (1);

insert into public.finance_categories (type, code, name_uz, name_ru, sort_order) values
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
  ('income', 'other_income', 'Boshqa kirimlar', 'Прочие доходы', 100);

-- Bu fayl ishga tushirilishidan OLDIN yaratilgan akkauntlar uchun ham profil
-- (eng birinchisi — faol admin, qolganlari — faol emas)
insert into public.profiles (id, email, full_name, role, is_active)
select
  u.id,
  u.email,
  left(split_part(coalesce(u.email, ''), '@', 1), 120),
  case when u.rn = 1 then 'admin' else 'operator' end::public.app_role,
  u.rn = 1
from (
  select id, email, row_number() over (order by created_at, id) as rn from auth.users
) u
on conflict (id) do nothing;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Triggerlarni ulash
-- ────────────────────────────────────────────────────────────────────────────

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

create trigger on_auth_user_email_changed
  after update of email on auth.users
  for each row when (old.email is distinct from new.email)
  execute function private.handle_user_email_change();

create trigger profiles_guard before update on public.profiles
  for each row execute function private.guard_profile_update();

create trigger vehicles_normalize_plate before insert or update on public.vehicles
  for each row execute function private.normalize_vehicle_plate();

create trigger camera_events_normalize_plates before insert or update on public.camera_events
  for each row execute function private.normalize_camera_plates();

-- updated_at, created_by va audit triggerlari — barcha asosiy jadvallar uchun
do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'station_settings', 'employees', 'shifts', 'fuel_categories',
    'finance_categories', 'vehicles', 'fuel_transactions', 'fuel_deliveries',
    'income', 'expenses', 'cash_records', 'camera_events', 'reports'
  ] loop
    execute format(
      'create trigger %I before update on public.%I for each row execute function private.set_updated_at()',
      t || '_set_updated_at', t
    );
    execute format(
      'create trigger %I after insert or update or delete on public.%I for each row execute function private.write_audit_log()',
      t || '_audit', t
    );
  end loop;

  foreach t in array array[
    'employees', 'shifts', 'fuel_categories', 'finance_categories', 'vehicles',
    'fuel_transactions', 'fuel_deliveries', 'income', 'expenses', 'cash_records',
    'camera_events', 'reports'
  ] loop
    execute format(
      'create trigger %I before insert or update on public.%I for each row execute function private.set_creator()',
      t || '_set_creator', t
    );
  end loop;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Row Level Security — kim nimani ko'radi va o'zgartiradi
--
--   admin       — hammasi, foydalanuvchilar va sozlamalar
--   manager     — barcha ish bo'limlari, o'chirish ham
--   cashier     — mashina, sotuv, kirim, xarajat, kassa
--   operator    — mashina, sotuv, yoqilg'i qabul qilish, kamera
--   accountant  — moliya, hisobotlar
--   faol emas   — hech narsa (faqat o'z profili)
-- ────────────────────────────────────────────────────────────────────────────

alter table public.profiles enable row level security;
alter table public.station_settings enable row level security;
alter table public.employees enable row level security;
alter table public.shifts enable row level security;
alter table public.fuel_categories enable row level security;
alter table public.finance_categories enable row level security;
alter table public.vehicles enable row level security;
alter table public.fuel_transactions enable row level security;
alter table public.fuel_deliveries enable row level security;
alter table public.income enable row level security;
alter table public.expenses enable row level security;
alter table public.cash_records enable row level security;
alter table public.camera_events enable row level security;
alter table public.reports enable row level security;
alter table public.audit_logs enable row level security;

-- profiles
create policy "profiles_select" on public.profiles for select to authenticated
  using ((select private.is_active_user()) or id = (select auth.uid()));
create policy "profiles_update" on public.profiles for update to authenticated
  using (
    (id = (select auth.uid()) and (select private.is_active_user()))
    or (select private.has_role('admin'))
  )
  with check (id = (select auth.uid()) or (select private.has_role('admin')));

-- station_settings
create policy "station_settings_select" on public.station_settings for select to authenticated
  using ((select private.is_active_user()));
create policy "station_settings_update" on public.station_settings for update to authenticated
  using ((select private.has_role('admin')))
  with check ((select private.has_role('admin')));

-- employees
create policy "employees_select" on public.employees for select to authenticated
  using ((select private.is_active_user()));
create policy "employees_insert" on public.employees for insert to authenticated
  with check ((select private.has_role('admin', 'manager')));
create policy "employees_update" on public.employees for update to authenticated
  using ((select private.has_role('admin', 'manager')))
  with check ((select private.has_role('admin', 'manager')));
create policy "employees_delete" on public.employees for delete to authenticated
  using ((select private.has_role('admin')));

-- shifts: admin/menejer — hammasi; xodim — o'z smenasini ochadi va yopadi
create policy "shifts_select" on public.shifts for select to authenticated
  using ((select private.is_active_user()));
create policy "shifts_insert" on public.shifts for insert to authenticated
  with check (
    (select private.has_role('admin', 'manager'))
    or (
      (select private.is_active_user())
      and status = 'open'
      and (select private.owns_employee(employee_id))
    )
  );
create policy "shifts_update" on public.shifts for update to authenticated
  using (
    (select private.has_role('admin', 'manager'))
    or (
      (select private.is_active_user())
      and status = 'open'
      and (select private.owns_employee(employee_id))
    )
  )
  with check (
    (select private.has_role('admin', 'manager'))
    or (
      (select private.is_active_user())
      and status in ('open', 'closed')
      and (select private.owns_employee(employee_id))
    )
  );
create policy "shifts_delete" on public.shifts for delete to authenticated
  using ((select private.has_role('admin')));

-- fuel_categories
create policy "fuel_categories_select" on public.fuel_categories for select to authenticated
  using ((select private.is_active_user()));
create policy "fuel_categories_insert" on public.fuel_categories for insert to authenticated
  with check ((select private.has_role('admin', 'manager')));
create policy "fuel_categories_update" on public.fuel_categories for update to authenticated
  using ((select private.has_role('admin', 'manager')))
  with check ((select private.has_role('admin', 'manager')));
create policy "fuel_categories_delete" on public.fuel_categories for delete to authenticated
  using ((select private.has_role('admin')));

-- finance_categories
create policy "finance_categories_select" on public.finance_categories for select to authenticated
  using ((select private.is_active_user()));
create policy "finance_categories_insert" on public.finance_categories for insert to authenticated
  with check ((select private.has_role('admin', 'manager', 'accountant')));
create policy "finance_categories_update" on public.finance_categories for update to authenticated
  using ((select private.has_role('admin', 'manager', 'accountant')))
  with check ((select private.has_role('admin', 'manager', 'accountant')));
create policy "finance_categories_delete" on public.finance_categories for delete to authenticated
  using ((select private.has_role('admin')));

-- vehicles
create policy "vehicles_select" on public.vehicles for select to authenticated
  using ((select private.is_active_user()));
create policy "vehicles_insert" on public.vehicles for insert to authenticated
  with check ((select private.has_role('admin', 'manager', 'cashier', 'operator')));
create policy "vehicles_update" on public.vehicles for update to authenticated
  using ((select private.has_role('admin', 'manager')))
  with check ((select private.has_role('admin', 'manager')));
create policy "vehicles_delete" on public.vehicles for delete to authenticated
  using ((select private.has_role('admin', 'manager')));

-- fuel_transactions
create policy "fuel_transactions_select" on public.fuel_transactions for select to authenticated
  using ((select private.is_active_user()));
create policy "fuel_transactions_insert" on public.fuel_transactions for insert to authenticated
  with check ((select private.has_role('admin', 'manager', 'cashier', 'operator')));
create policy "fuel_transactions_update" on public.fuel_transactions for update to authenticated
  using ((select private.has_role('admin', 'manager')))
  with check ((select private.has_role('admin', 'manager')));
create policy "fuel_transactions_delete" on public.fuel_transactions for delete to authenticated
  using ((select private.has_role('admin', 'manager')));

-- fuel_deliveries
create policy "fuel_deliveries_select" on public.fuel_deliveries for select to authenticated
  using ((select private.is_active_user()));
create policy "fuel_deliveries_insert" on public.fuel_deliveries for insert to authenticated
  with check ((select private.has_role('admin', 'manager', 'operator')));
create policy "fuel_deliveries_update" on public.fuel_deliveries for update to authenticated
  using ((select private.has_role('admin', 'manager')))
  with check ((select private.has_role('admin', 'manager')));
create policy "fuel_deliveries_delete" on public.fuel_deliveries for delete to authenticated
  using ((select private.has_role('admin', 'manager')));

-- income
create policy "income_select" on public.income for select to authenticated
  using ((select private.has_role('admin', 'manager', 'cashier', 'accountant')));
create policy "income_insert" on public.income for insert to authenticated
  with check ((select private.has_role('admin', 'manager', 'cashier', 'accountant')));
create policy "income_update" on public.income for update to authenticated
  using ((select private.has_role('admin', 'manager', 'accountant')))
  with check ((select private.has_role('admin', 'manager', 'accountant')));
create policy "income_delete" on public.income for delete to authenticated
  using ((select private.has_role('admin', 'manager')));

-- expenses: kassir faqat o'zi kiritgan xarajatlarni ko'radi (ish haqi maxfiy)
create policy "expenses_select" on public.expenses for select to authenticated
  using (
    (select private.has_role('admin', 'manager', 'accountant'))
    or ((select private.has_role('cashier')) and created_by = (select auth.uid()))
  );
create policy "expenses_insert" on public.expenses for insert to authenticated
  with check ((select private.has_role('admin', 'manager', 'cashier', 'accountant')));
create policy "expenses_update" on public.expenses for update to authenticated
  using ((select private.has_role('admin', 'manager', 'accountant')))
  with check ((select private.has_role('admin', 'manager', 'accountant')));
create policy "expenses_delete" on public.expenses for delete to authenticated
  using ((select private.has_role('admin', 'manager')));

-- cash_records
create policy "cash_records_select" on public.cash_records for select to authenticated
  using ((select private.has_role('admin', 'manager', 'cashier', 'accountant')));
create policy "cash_records_insert" on public.cash_records for insert to authenticated
  with check ((select private.has_role('admin', 'manager', 'cashier', 'accountant')));
create policy "cash_records_update" on public.cash_records for update to authenticated
  using ((select private.has_role('admin', 'manager', 'accountant')))
  with check ((select private.has_role('admin', 'manager', 'accountant')));
create policy "cash_records_delete" on public.cash_records for delete to authenticated
  using ((select private.has_role('admin', 'manager')));

-- camera_events
create policy "camera_events_select" on public.camera_events for select to authenticated
  using ((select private.has_role('admin', 'manager', 'operator')));
create policy "camera_events_insert" on public.camera_events for insert to authenticated
  with check ((select private.has_role('admin', 'manager', 'operator')));
create policy "camera_events_update" on public.camera_events for update to authenticated
  using ((select private.has_role('admin', 'manager', 'operator')))
  with check ((select private.has_role('admin', 'manager', 'operator')));
create policy "camera_events_delete" on public.camera_events for delete to authenticated
  using ((select private.has_role('admin')));

-- reports
create policy "reports_select" on public.reports for select to authenticated
  using ((select private.has_role('admin', 'manager', 'accountant')));
create policy "reports_insert" on public.reports for insert to authenticated
  with check ((select private.has_role('admin', 'manager', 'accountant')));
create policy "reports_update" on public.reports for update to authenticated
  using (
    (select private.has_role('admin'))
    or ((select private.has_role('manager', 'accountant')) and created_by = (select auth.uid()))
  )
  with check ((select private.has_role('admin', 'manager', 'accountant')));
create policy "reports_delete" on public.reports for delete to authenticated
  using (
    (select private.has_role('admin'))
    or ((select private.has_role('manager', 'accountant')) and created_by = (select auth.uid()))
  );

-- audit_logs: faqat admin o'qiydi; hech kim qo'lda yoza yoki o'chira olmaydi
create policy "audit_logs_select" on public.audit_logs for select to authenticated
  using ((select private.has_role('admin')));

-- ────────────────────────────────────────────────────────────────────────────
-- 9. Ruxsatlar (RLS ga qo'shimcha himoya qatlami)
-- ────────────────────────────────────────────────────────────────────────────

-- Tizimga kirmagan (anon) foydalanuvchi hech bir jadvalga tega olmaydi
revoke all on all tables in schema public from anon;
-- TRUNCATE ga RLS ta'sir qilmaydi — shuning uchun umuman taqiqlaymiz
revoke truncate, references, trigger on all tables in schema public from authenticated;
revoke insert, update, delete on public.audit_logs from authenticated;
revoke insert, delete on public.profiles, public.station_settings from authenticated;

-- Yordamchi funksiyalar: tizimga kirgan foydalanuvchi va server (service_role) uchun.
-- "private" sxemasi API'da ochiq emas, shuning uchun ularni tashqaridan chaqirib bo'lmaydi.
grant usage on schema private to authenticated, service_role;
revoke all on all functions in schema private from public;
revoke all on all functions in schema private from anon;
grant execute on all functions in schema private to authenticated, service_role;

commit;
