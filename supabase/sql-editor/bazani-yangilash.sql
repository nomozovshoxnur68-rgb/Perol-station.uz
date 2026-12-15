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
--     20261228120000_kunlik_sotuv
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
  if to_regprocedure('public.expense_receipt(uuid)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261227120000_kassa_xarajat.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.kunlik_sotuv(date)') is not null then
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
-- A. T bosqich: KUNLIK SOTUV (avvalgi "Kassir paneli")
--   (manba: supabase/migrations/20261228120000_kunlik_sotuv.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- Migratsiya o'zi yozadigan qatorlar muhrda "system" bo'lib ko'rinsin
select set_config('app.via', 'system', true);

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Jadval: kunlik sotuv (kolonka yoki yoqilg'i × kun)
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists data.daily_sales (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete restrict,
  day date not null,
  fuel_category_id uuid not null references data.fuel_categories (id) on delete restrict,
  -- Bo'sh — kolonkasi yo'q yoqilg'i (kunlik jami miqdor yoki summa)
  pump_id uuid references data.pumps (id) on delete restrict,
  -- meter — hisoblagich ko'rsatkichi; quantity — litr (m³); amount — so'm
  mode text not null check (mode in ('meter', 'quantity', 'amount')),
  prev_reading numeric(16, 3),
  curr_reading numeric(16, 3),
  quantity numeric(14, 3) not null check (quantity >= 0),
  -- Saqlangan paytdagi narx: keyin narx o'zgarsa ham bu kunning hisobi o'zgarmaydi
  unit_price numeric(14, 2) not null check (unit_price > 0),
  amount numeric(16, 2) not null check (amount >= 0),
  -- Sotuv yozuvining vaqti (bugun — saqlangan payt; o'tgan kun — kun oxiri)
  sold_at timestamptz not null,
  -- Shu qatordan yaratilgan sotuv yozuvi (0 litrda — yo'q)
  transaction_id uuid references data.fuel_transactions (id) on delete set null,
  shift_id uuid references data.shifts (id) on delete set null,
  employee_id uuid references data.employees (id) on delete set null,
  note text check (note is null or char_length(note) <= 300),
  is_locked boolean not null default true,
  locked_at timestamptz,
  locked_by uuid references public.profiles (id) on delete set null,
  unlocked_at timestamptz,
  unlocked_by uuid references public.profiles (id) on delete set null,
  unlock_reason text check (unlock_reason is null or char_length(unlock_reason) between 3 and 300),
  unlock_count integer not null default 0 check (unlock_count >= 0),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint daily_sales_readings_check check (
    (mode = 'meter' and pump_id is not null and prev_reading >= 0 and curr_reading >= prev_reading
      and quantity = curr_reading - prev_reading)
    or (mode <> 'meter' and prev_reading is null and curr_reading is null)
  ),
  constraint daily_sales_lock_check check (not is_locked or locked_at is not null)
);
comment on table data.daily_sales is
  'Kunlik sotuv: har kolonka (yoki kolonkasiz yoqilg''i) uchun kuniga bitta, saqlanganda qulflanadigan yozuv';
comment on column data.daily_sales.unit_price is
  'Saqlangan paytdagi 1 birlik narxi — keyin narx o''zgarsa ham bu kunning summasi o''zgarmaydi';

-- Bir kunda bitta kolonkaga bitta yozuv; kolonkasiz yoqilg'iga ham bitta
create unique index if not exists daily_sales_pump_day_key
  on data.daily_sales (branch_id, pump_id, day) where pump_id is not null;
create unique index if not exists daily_sales_fuel_day_key
  on data.daily_sales (branch_id, fuel_category_id, day) where pump_id is null;
create index if not exists daily_sales_day_idx on data.daily_sales (branch_id, day);
create index if not exists daily_sales_transaction_idx
  on data.daily_sales (transaction_id) where transaction_id is not null;
create index if not exists daily_sales_shift_idx on data.daily_sales (shift_id) where shift_id is not null;

-- Faqat funksiyalar orqali o'qiladi va yoziladi (API'dan to'g'ridan-to'g'ri — yo'q)
alter table data.daily_sales enable row level security;
revoke all on data.daily_sales from public, anon, authenticated;
drop policy if exists daily_sales_only_branch on data.daily_sales;
create policy daily_sales_only_branch on data.daily_sales as restrictive for all to authenticated
  using (branch_id = (select private.current_branch()))
  with check (branch_id = (select private.current_branch()));
insert into private.branch_tables (name, on_branch_delete) values ('daily_sales', 'restrict')
  on conflict (name) do nothing;

create or replace trigger daily_sales_set_updated_at before update on data.daily_sales
  for each row execute function private.set_updated_at();
-- Har bir saqlash, qulflash va ochish (sababi bilan) audit jurnaliga yoziladi
create or replace trigger daily_sales_audit after insert or update or delete on data.daily_sales
  for each row execute function private.write_audit_log();

-- Muhr (M bosqich): kunlik qatorlar ham zanjirga kiradi — bazada qo'lda o'zgartirilsa ko'rinadi
create or replace function private.ledger_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select private.void_tables()
    || array['credit_entries', 'pay_items', 'fuel_categories', 'banks', 'daily_sales']::text[]
$$;
drop trigger if exists zz_daily_sales_ledger on data.daily_sales;
create trigger zz_daily_sales_ledger after insert or update or delete on data.daily_sales
  for each row execute function private.ledger_trigger();

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Smena: kim bugun kassada
-- ────────────────────────────────────────────────────────────────────────────

-- Administrator yoki Rahbar (ega): smenasiz kiritadi, qulfni sabab bilan ochadi
create or replace function private.kassa_manager()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_active_user() and private.has_role('admin', 'owner')
$$;

-- Joriy foydalanuvchining hozirgi smenasi:
--   * ochiq smena (oxirgi 24 soatda boshlangan) — jadvalda bo'lgan yoki rahbar ochgan bo'lsa;
--     xodim jadvalsiz o'zi boshlagan smena hisobga olinmaydi (aks holda cheklov ma'nosiz);
--   * jadvaldagi smena — boshlanishiga 60 daqiqa qolgandan tugaguncha.
create or replace function private.kassa_shift()
returns table (
  shift_id uuid,
  employee_id uuid,
  employee_name text,
  status text,
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  opened_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id, e.id, e.full_name, s.status::text, s.scheduled_start, s.scheduled_end, s.opened_at
  from data.shifts s
  join data.employees e on e.id = s.employee_id
  where e.profile_id = auth.uid()
    and e.is_active
    and s.branch_id = private.current_branch()
    and (
      (s.status = 'open' and s.opened_at > now() - interval '24 hours'
        and (s.scheduled_start is not null or s.open_source is distinct from 'self'))
      or (s.status = 'scheduled' and s.scheduled_start <= now() + interval '60 minutes'
        and s.scheduled_end > now())
    )
  order by s.status = 'open' desc, s.scheduled_start nulls last
  limit 1
$$;

-- Jadvaldagi smenasi vaqti kelgan kassir panelni ochganda smena o'zi boshlanadi.
-- Qaytaradi: smena id (smenada bo'lmasa — null)
create or replace function public.kassa_shift_open()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
begin
  if not private.is_active_user() or not private.can('kassa', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v from private.kassa_shift();
  if not found then
    return null;
  end if;
  if v.status = 'scheduled'
    and not exists (select 1 from data.shifts s where s.employee_id = v.employee_id and s.status = 'open')
  then
    -- Kelgan vaqti — hozir (xodim o'zi kelgandek: "self")
    perform set_config('app.shift_rpc', 'on', true);
    update data.shifts
    set status = 'open', opened_at = now(), open_source = 'self', opened_by = auth.uid()
    where id = v.shift_id and status = 'scheduled';
    perform set_config('app.shift_rpc', '', true);
  end if;
  return v.shift_id;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Yordamchilar
-- ────────────────────────────────────────────────────────────────────────────

-- Kolonkaning berilgan vaqtgacha bo'lgan oxirgi ko'rsatkichi (p_exclude — hisobga olinmaydigan
-- sotuv yozuvi, qayta saqlashda o'zi). Hech narsa bo'lmasa — boshlang'ich ko'rsatkich.
create or replace function private.daily_prev_meter(p_pump uuid, p_before timestamptz, p_exclude uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select t.meter_end from data.fuel_transactions t
      where t.pump_id = p_pump and t.meter_end is not null and t.voided_at is null
        and t.sold_at < p_before and t.id is distinct from p_exclude
      order by t.sold_at desc, t.created_at desc
      limit 1
    ),
    (select p.initial_meter from data.pumps p where p.id = p_pump),
    0
  )
$$;

-- Kolonkada shu qatordan KEYIN ko'rsatkich bormi (bo'lsa — zanjir buzilmasin, qayta yozilmaydi)
create or replace function private.daily_has_later(p_pump uuid, p_day date, p_after timestamptz, p_exclude uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from data.daily_sales d
    where d.pump_id = p_pump and d.day > p_day
  ) or exists (
    select 1 from data.fuel_transactions t
    where t.pump_id = p_pump and t.meter_end is not null and t.voided_at is null
      and t.sold_at > p_after and t.id is distinct from p_exclude
  )
$$;

-- Bitta kunlik qator — sayt uchun. p_full = false: miqdor va summa yashiriladi (boshqa xodim
-- yozuvi, "hammasini ko'radi" belgisi yo'q)
create or replace function private.daily_sale_json(p_row data.daily_sales, p_full boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_row.id,
    'day', p_row.day,
    'fuel_category_id', p_row.fuel_category_id,
    'pump_id', p_row.pump_id,
    'mode', p_row.mode,
    'visible', p_full,
    'prev_reading', case when p_full then p_row.prev_reading end,
    'curr_reading', case when p_full then p_row.curr_reading end,
    'quantity', case when p_full then p_row.quantity end,
    'unit_price', p_row.unit_price,
    'amount', case when p_full then p_row.amount end,
    'sold_at', p_row.sold_at,
    'transaction_id', p_row.transaction_id,
    'shift_id', p_row.shift_id,
    'mine', p_row.created_by = auth.uid()
      or (p_row.shift_id is not null and p_row.shift_id = (select k.shift_id from private.kassa_shift() k)),
    'is_locked', p_row.is_locked,
    'locked_at', p_row.locked_at,
    'locked_by_name', (select nullif(p.full_name, '') from public.profiles p where p.id = p_row.locked_by),
    'unlocked_at', p_row.unlocked_at,
    'unlocked_by_name', (select nullif(p.full_name, '') from public.profiles p where p.id = p_row.unlocked_by),
    'unlock_reason', p_row.unlock_reason,
    'unlock_count', p_row.unlock_count,
    'employee_name', (select nullif(e.full_name, '') from data.employees e where e.id = p_row.employee_id),
    'created_by_name', (select nullif(p.full_name, '') from public.profiles p where p.id = p_row.created_by),
    'created_at', p_row.created_at,
    'note', p_row.note
  )
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Saqlash va qulflash
-- ────────────────────────────────────────────────────────────────────────────

-- Kunlik yozuvni saqlaydi va darhol qulflaydi. Qaytaradi: saqlangan qator.
--   p_pump_id   — kolonka (bo'sh — kolonkasi yo'q yoqilg'i);
--   p_value     — hisoblagichli kolonkada hozirgi ko'rsatkich, aks holda litr yoki so'm;
--   p_mode      — 'quantity' yoki 'amount' (hisoblagichli kolonkada — bo'sh yoki 'meter');
--   p_day       — kun (bo'sh — bugun; o'tgan kun — faqat Administrator / Rahbar);
--   p_unit_price — boshqa narx (faqat Administrator / Rahbar).
create or replace function public.daily_sale_save(
  p_fuel_category_id uuid,
  p_pump_id uuid default null,
  p_value numeric default null,
  p_mode text default null,
  p_day date default null,
  p_unit_price numeric default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_day date := coalesce(p_day, private.tashkent_date(now()));
  v_branch uuid := private.current_branch();
  v_manager boolean := private.kassa_manager();
  v_shift record;
  v_shift_id uuid;
  v_employee uuid;
  v_price_now numeric;
  v_active boolean;
  v_pump data.pumps%rowtype;
  v_row data.daily_sales%rowtype;
  v_exists boolean;
  v_mode text;
  v_price numeric;
  v_prev numeric;
  v_curr numeric;
  v_qty numeric;
  v_amount numeric;
  v_at timestamptz;
  v_tx uuid;
  v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 300);
begin
  if not private.is_active_user() or not private.can('kassa', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_branch is null then
    raise exception 'BRANCH_MISSING' using errcode = '42501';
  end if;
  if v_day > v_today then
    raise exception 'FUTURE_DAY' using errcode = '22023';
  end if;
  if v_day < v_today and not v_manager then
    raise exception 'ONLY_TODAY' using errcode = '42501';
  end if;
  if p_unit_price is not null and not v_manager then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_mode is not null and p_mode not in ('meter', 'quantity', 'amount') then
    raise exception 'QUANTITY_OR_AMOUNT' using errcode = '22023';
  end if;

  -- Smena: kassir faqat o'z smenasida (jadvaldagi smenasi vaqti kelgan bo'lsa — boshlanadi).
  -- O'tgan kunga (faqat rahbar) bugungi smena bog'lanmaydi.
  select * into v_shift from private.kassa_shift();
  if found and v_day = v_today then
    v_shift_id := v_shift.shift_id;
    v_employee := v_shift.employee_id;
    if v_shift.status = 'scheduled' then
      perform public.kassa_shift_open();
    end if;
  elsif not v_manager then
    raise exception 'NOT_ON_SHIFT' using errcode = '42501';
  end if;

  select c.price_per_unit, c.is_active into v_price_now, v_active
  from data.fuel_categories c
  where c.id = p_fuel_category_id and c.branch_id = v_branch;
  if not found then
    raise exception 'FUEL_NOT_FOUND' using errcode = '22023';
  end if;
  if not v_active then
    raise exception 'FUEL_INACTIVE' using errcode = '22023';
  end if;

  if p_pump_id is not null then
    -- Bir vaqtda ikki kishi bitta kolonkani kiritsa, navbat bilan ishlanadi
    select * into v_pump from data.pumps p
    where p.id = p_pump_id and p.branch_id = v_branch
    for update;
    if not found or not v_pump.is_active then
      raise exception 'PUMP_NOT_FOUND' using errcode = '22023';
    end if;
    if v_pump.fuel_category_id <> p_fuel_category_id then
      raise exception 'PUMP_FUEL_MISMATCH' using errcode = '22023';
    end if;
    if v_pump.has_meter then
      if p_mode is not null and p_mode <> 'meter' then
        raise exception 'METER_REQUIRED' using errcode = '22023';
      end if;
      v_mode := 'meter';
    else
      if p_mode = 'meter' then
        raise exception 'QUANTITY_OR_AMOUNT' using errcode = '22023';
      end if;
      v_mode := coalesce(p_mode, 'quantity');
    end if;
  else
    -- Kolonkasi bor yoqilg'i faqat kolonka bo'yicha kiritiladi
    if exists (
      select 1 from data.pumps p
      where p.fuel_category_id = p_fuel_category_id and p.is_active and p.branch_id = v_branch
    ) then
      raise exception 'PUMP_REQUIRED' using errcode = '22023';
    end if;
    if p_mode = 'meter' then
      raise exception 'QUANTITY_OR_AMOUNT' using errcode = '22023';
    end if;
    v_mode := coalesce(p_mode, 'quantity');
    -- Bir vaqtda ikki kishi kiritsa — navbat bilan
    perform 1 from data.fuel_categories c where c.id = p_fuel_category_id for update;
  end if;

  select * into v_row
  from data.daily_sales d
  where d.branch_id = v_branch and d.day = v_day
    and case when p_pump_id is null
      then d.pump_id is null and d.fuel_category_id = p_fuel_category_id
      else d.pump_id = p_pump_id end
  for update;
  v_exists := found;

  if v_exists then
    -- Qulflangan: o'zgartirib ham, ikkinchi yozuv qo'shib ham bo'lmaydi
    if v_row.is_locked then
      raise exception 'DAY_LOCKED' using errcode = '42501';
    end if;
    -- Ochilgan yozuvni faqat o'sha smena xodimi (yoki rahbar) qayta kiritadi
    if not v_manager and (v_row.shift_id is null or v_row.shift_id is distinct from v_shift_id) then
      raise exception 'OTHER_SHIFT' using errcode = '42501';
    end if;
    if v_row.mode = 'meter' then
      v_mode := 'meter';
      if private.daily_has_later(v_row.pump_id, v_row.day, v_row.sold_at, v_row.transaction_id) then
        raise exception 'METER_HAS_LATER' using errcode = '22023';
      end if;
    end if;
    v_at := v_row.sold_at;
    v_prev := v_row.prev_reading;
    -- Narx o'sha kuni saqlangani qoladi (rahbar boshqa narx bermasa)
    v_price := round(coalesce(p_unit_price, v_row.unit_price), 2);
  else
    v_at := case
      when v_day = v_today then now()
      else private.tashkent_day_start(v_day + 1) - interval '1 minute'
    end;
    if v_mode = 'meter' then
      -- Hisoblagich faqat oldinga yuradi: keyingi kunning ko'rsatkichi bor bo'lsa, eski kunga
      -- yozib bo'lmaydi
      if private.daily_has_later(p_pump_id, v_day, v_at, null) then
        raise exception 'METER_ORDER' using errcode = '22023';
      end if;
      -- Oldingi ko'rsatkich — avvalgi kunning (oxirgi) hozirgi ko'rsatkichi
      v_prev := private.daily_prev_meter(p_pump_id, v_at, null);
    end if;
    v_price := round(coalesce(p_unit_price, v_price_now), 2);
  end if;
  if v_price is null or v_price <= 0 then
    raise exception 'NO_PRICE' using errcode = '22023';
  end if;

  if v_mode = 'meter' then
    if p_value is null then
      raise exception 'METER_REQUIRED' using errcode = '22023';
    end if;
    v_curr := round(p_value, 3);
    if v_curr < v_prev then
      raise exception 'METER_NOT_INCREASED' using errcode = '22023', detail = v_prev::text;
    end if;
    if v_curr > 99999999999 then
      raise exception 'QUANTITY_REQUIRED' using errcode = '22023';
    end if;
    v_qty := v_curr - v_prev;
    v_amount := round(v_qty * v_price, 2);
  elsif v_mode = 'amount' then
    v_amount := round(p_value, 2);
    if v_amount is null or v_amount < 0 or v_amount > 100000000000 then
      raise exception 'AMOUNT_REQUIRED' using errcode = '22023';
    end if;
    v_qty := round(v_amount / v_price, 3);
    v_prev := null;
    v_curr := null;
  else
    v_qty := round(p_value, 3);
    if v_qty is null or v_qty < 0 or v_qty > 1000000000 then
      raise exception 'QUANTITY_REQUIRED' using errcode = '22023';
    end if;
    v_amount := round(v_qty * v_price, 2);
    v_prev := null;
    v_curr := null;
  end if;

  -- Sotuv yozuvi (hisobotlar, rezervuar va foyda shundan hisoblanadi)
  v_tx := case when v_exists then v_row.transaction_id end;
  if v_tx is not null and not exists (
    select 1 from data.fuel_transactions t where t.id = v_tx and t.voided_at is null
  ) then
    v_tx := null;
  end if;
  if v_qty > 0 then
    if v_tx is null then
      insert into data.fuel_transactions (
        branch_id, fuel_category_id, quantity, unit_price, amount, payment_method, sold_at,
        pump_id, meter_start, meter_end, notes, created_by, shift_id, employee_id
      )
      values (
        v_branch, p_fuel_category_id, v_qty, v_price, v_amount, 'mixed', v_at,
        p_pump_id,
        case when v_mode = 'meter' then v_prev end,
        case when v_mode = 'meter' then v_curr end,
        v_note, auth.uid(), v_shift_id, v_employee
      )
      returning id into v_tx;
    else
      update data.fuel_transactions
      set quantity = v_qty,
          unit_price = v_price,
          amount = v_amount,
          meter_start = case when v_mode = 'meter' then v_prev end,
          meter_end = case when v_mode = 'meter' then v_curr end,
          edit_reason = left(coalesce(v_row.unlock_reason, 'Kunlik sotuv qayta kiritildi'), 300)
      where id = v_tx;
    end if;
  elsif v_tx is not null then
    -- Qayta kiritishda 0 bo'ldi: eski sotuv yozuvi bekor qilinadi (izi qoladi)
    update data.fuel_transactions
    set edit_reason = left(coalesce(v_row.unlock_reason, 'Kunlik sotuv: 0'), 300)
    where id = v_tx;
    perform set_config('app.void_reason', coalesce(v_row.unlock_reason, 'Kunlik sotuv: 0'), true);
    delete from data.fuel_transactions where id = v_tx;
    perform set_config('app.void_reason', '', true);
    v_tx := null;
  end if;

  if v_exists then
    update data.daily_sales
    set mode = v_mode,
        prev_reading = v_prev,
        curr_reading = v_curr,
        quantity = v_qty,
        unit_price = v_price,
        amount = v_amount,
        transaction_id = v_tx,
        note = coalesce(v_note, note),
        is_locked = true,
        locked_at = now(),
        locked_by = auth.uid()
    where id = v_row.id
    returning * into v_row;
  else
    insert into data.daily_sales (
      branch_id, day, fuel_category_id, pump_id, mode, prev_reading, curr_reading, quantity,
      unit_price, amount, sold_at, transaction_id, shift_id, employee_id, note,
      is_locked, locked_at, locked_by, created_by
    )
    values (
      v_branch, v_day, p_fuel_category_id, p_pump_id, v_mode, v_prev, v_curr, v_qty,
      v_price, v_amount, v_at, v_tx, v_shift_id, v_employee, v_note,
      true, now(), auth.uid(), auth.uid()
    )
    returning * into v_row;
  end if;

  return private.daily_sale_json(v_row, true);
end;
$$;

-- Administrator / Rahbar: qulflangan yozuvni SABAB bilan vaqtincha ochadi (jurnalda qoladi)
create or replace function public.daily_sale_unlock(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row data.daily_sales%rowtype;
  v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not private.kassa_manager() or not private.can('kassa', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  select * into v_row from data.daily_sales d
  where d.id = p_id and d.branch_id = private.current_branch()
  for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  if not v_row.is_locked then
    return;
  end if;
  -- Keyingi kunning ko'rsatkichi shu qatordan boshlangan bo'lsa — ochib bo'lmaydi
  if v_row.mode = 'meter'
    and private.daily_has_later(v_row.pump_id, v_row.day, v_row.sold_at, v_row.transaction_id)
  then
    raise exception 'METER_HAS_LATER' using errcode = '22023';
  end if;
  update data.daily_sales
  set is_locked = false,
      unlocked_at = now(),
      unlocked_by = auth.uid(),
      unlock_reason = left(v_reason, 300),
      unlock_count = unlock_count + 1
  where id = p_id;
end;
$$;

-- Administrator / Rahbar: ochilgan yozuvni o'zgartirmasdan yana qulflaydi
create or replace function public.daily_sale_lock(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.kassa_manager() or not private.can('kassa', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  update data.daily_sales
  set is_locked = true, locked_at = now(), locked_by = auth.uid()
  where id = p_id and branch_id = private.current_branch() and not is_locked;
  if not found and not exists (
    select 1 from data.daily_sales d where d.id = p_id and d.branch_id = private.current_branch()
  ) then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Sahifa uchun: bitta kunning hammasi
-- ────────────────────────────────────────────────────────────────────────────

-- Kiritish qatorlari: har faol kolonka (va shu kuni yozuvi bor kolonka), kolonkasi yo'q har faol
-- yoqilg'i. Har birida — oldingi ko'rsatkich, joriy narx va (bo'lsa) shu kunning yozuvi.
create or replace function private.daily_lines(p_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with
  me as (
    select
      private.can('kassa', 'all') or private.kassa_manager() as see_all,
      (select k.shift_id from private.kassa_shift() k) as shift_id
  ),
  span as (
    select case
      when p_day = private.tashkent_date(now()) then now()
      else private.tashkent_day_start(p_day + 1) - interval '1 minute'
    end as at
  ),
  lines as (
    select
      p.fuel_category_id, p.id as pump_id, p.name as pump_name, p.has_meter, p.sort_order,
      p.is_active, r as rec
    from data.pumps p
    left join data.daily_sales r
      on r.branch_id = p.branch_id and r.day = p_day and r.pump_id = p.id
    where p.branch_id = private.current_branch() and (p.is_active or r.id is not null)
    union all
    select c.id, null::uuid, null::text, false, -1, c.is_active, r
    from data.fuel_categories c
    left join data.daily_sales r
      on r.branch_id = c.branch_id and r.day = p_day and r.pump_id is null and r.fuel_category_id = c.id
    where c.branch_id = private.current_branch()
      and (
        r.id is not null
        or (c.is_active and not exists (
          select 1 from data.pumps p where p.fuel_category_id = c.id and p.is_active
        ))
      )
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'key', coalesce(l.pump_id, l.fuel_category_id),
      'fuel_category_id', l.fuel_category_id,
      'pump_id', l.pump_id,
      'pump_name', l.pump_name,
      'has_meter', l.has_meter,
      'is_active', l.is_active,
      -- Yangi yozuv uchun oldingi ko'rsatkich (yozuv bo'lsa — uning o'zidagi)
      'prev_reading', case when l.has_meter then coalesce(
        (l.rec).prev_reading,
        case when (l.rec).id is null then private.daily_prev_meter(l.pump_id, s.at, null) end
      ) end,
      -- Keyingi kunning ko'rsatkichi bor — bu kunga yozib / ochib bo'lmaydi
      'has_later', case when l.has_meter then private.daily_has_later(
        l.pump_id, p_day, coalesce((l.rec).sold_at, s.at), (l.rec).transaction_id) else false end,
      'row', case when (l.rec).id is not null then private.daily_sale_json(
        l.rec,
        m.see_all or (l.rec).created_by = auth.uid()
          or ((l.rec).shift_id is not null and (l.rec).shift_id = m.shift_id)
      ) end
    )
    order by c.sort_order, c.name_uz, l.sort_order, l.pump_name nulls first
  ), '[]'::jsonb)
  from lines l
  join data.fuel_categories c on c.id = l.fuel_category_id
  cross join span s
  cross join me m
$$;

-- Kunlik sotuv sahifasi: kassa_day (sotuv, terminal, nasiya, kassada bo'lishi kerak) + kunlik
-- qatorlar, smena holati, shu kungi xarajatlar va kassadagi naqd.
-- Security invoker: kassa_day va xarajatlar odamning o'z ko'rish huquqi bilan hisoblanadi.
create or replace function public.kunlik_sotuv(p_day date default null)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_day date := coalesce(p_day, private.tashkent_date(now()));
  v_manager boolean := private.kassa_manager();
  v_kassa jsonb;
  v_shift record;
  v_has_shift boolean;
  v_exp_cash numeric;
  v_exp_other numeric;
  v_exp_count integer;
  v_cash numeric;
begin
  if not private.is_active_user() or not private.can('kassa', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_day > v_today then
    raise exception 'FUTURE_DAY' using errcode = '22023';
  end if;
  if v_day < v_today and not v_manager and not private.can('kassa', 'all') then
    raise exception 'ONLY_TODAY' using errcode = '42501';
  end if;

  v_kassa := public.kassa_day(v_day);

  select * into v_shift from private.kassa_shift();
  v_has_shift := found;

  -- Shu kungi xarajatlar (kassadan naqd berilgani kassadagi puldan ayiriladi)
  select
    coalesce(sum(e.amount) filter (where e.payment_method = 'cash'), 0),
    coalesce(sum(e.amount) filter (where e.payment_method <> 'cash'), 0),
    count(*)
  into v_exp_cash, v_exp_other, v_exp_count
  from public.expenses e
  where e.spent_at >= private.tashkent_day_start(v_day)
    and e.spent_at < private.tashkent_day_start(v_day + 1);

  v_cash := case
    when v_kassa ->> 'cash_expected' is null then null
    else (v_kassa ->> 'cash_expected')::numeric - v_exp_cash
  end;

  return v_kassa || jsonb_build_object(
    'lines', private.daily_lines(v_day),
    'manager', v_manager,
    'see_all', v_manager or private.can('kassa', 'all'),
    'can_create', private.can('kassa', 'create'),
    -- Kiritish mumkinmi: Administrator / Rahbar — har doim; kassir — bugun va smenada
    'can_enter', private.can('kassa', 'create') and (v_manager or (v_day = v_today and v_has_shift)),
    'shift', case
      when v_has_shift then jsonb_build_object(
        'state', case when v_shift.status = 'open' then 'open' else 'scheduled' end,
        'id', v_shift.shift_id,
        'employee_name', v_shift.employee_name,
        'scheduled_start', v_shift.scheduled_start,
        'scheduled_end', v_shift.scheduled_end,
        'opened_at', v_shift.opened_at)
      when v_manager then jsonb_build_object('state', 'manager')
      else jsonb_build_object('state', 'none',
        -- Keyingi rejadagi smenasi (bo'lsa) — xabarda ko'rsatiladi
        'next_start', (
          select min(s.scheduled_start) from public.shifts s join public.employees e on e.id = s.employee_id
          where e.profile_id = auth.uid() and s.status = 'scheduled' and s.scheduled_start > now()
        ))
    end,
    'expenses', jsonb_build_object('cash', v_exp_cash, 'other', v_exp_other, 'count', v_exp_count),
    'cash_in_till', v_cash
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Eski yo'llar ham shu qoidalardan o'tadi
-- ────────────────────────────────────────────────────────────────────────────

-- Eski kiritish funksiyasi (eski sahifa yoki to'g'ridan-to'g'ri API chaqiruvi): endi kunlik
-- yozuvga aylanadi — smena, bir kunda bir marta va qulf qoidalari bir xil ishlaydi.
-- Qaytaradi: yaratilgan sotuv yozuvi id (0 litrda — null).
create or replace function public.record_daily_sale(
  p_fuel_category_id uuid,
  p_quantity numeric default null,
  p_pump_id uuid default null,
  p_meter_end numeric default null,
  p_day date default null,
  p_unit_price numeric default null,
  p_note text default null,
  p_amount numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_saved jsonb;
begin
  if p_amount is not null and (p_quantity is not null or p_meter_end is not null) then
    raise exception 'QUANTITY_OR_AMOUNT' using errcode = '22023';
  end if;
  if p_quantity is not null and p_meter_end is not null then
    raise exception 'QUANTITY_OR_AMOUNT' using errcode = '22023';
  end if;
  v_saved := public.daily_sale_save(
    p_fuel_category_id,
    p_pump_id,
    coalesce(p_meter_end, p_amount, p_quantity),
    case
      when p_meter_end is not null then 'meter'
      when p_amount is not null then 'amount'
      when p_quantity is not null then 'quantity'
    end,
    p_day,
    p_unit_price,
    p_note
  );
  return (v_saved ->> 'transaction_id')::uuid;
end;
$$;

-- Kunlik yozuvdan yaratilgan sotuvni to'g'ridan-to'g'ri tuzatib / o'chirib bo'lmaydi —
-- faqat qulfni sabab bilan ochib, qayta kiritish orqali (aks holda kunlik qator va sotuv farq qiladi)
create or replace function public.correct_daily_sale(
  p_id uuid,
  p_reason text,
  p_quantity numeric default null,
  p_meter_end numeric default null,
  p_unit_price numeric default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.fuel_transactions%rowtype;
  v_price numeric;
  v_qty numeric;
  v_end numeric;
begin
  if not private.can('kassa', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;

  select * into v_row
  from public.fuel_transactions t
  where t.id = p_id and t.payment_method = 'mixed'
  for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  if exists (select 1 from data.daily_sales d where d.transaction_id = p_id) then
    raise exception 'USE_UNLOCK' using errcode = '22023';
  end if;

  v_price := round(coalesce(p_unit_price, v_row.unit_price), 2);
  if v_price <= 0 then
    raise exception 'NO_PRICE' using errcode = '22023';
  end if;

  if v_row.meter_start is not null then
    v_end := v_row.meter_end;
    v_qty := v_row.quantity;
    if p_meter_end is not null then
      if exists (
        select 1 from public.fuel_transactions t
        where t.pump_id = v_row.pump_id and t.meter_end is not null and t.id <> v_row.id
          and (t.sold_at, t.created_at) > (v_row.sold_at, v_row.created_at)
      ) or exists (
        select 1 from data.daily_sales d where d.pump_id = v_row.pump_id and d.sold_at > v_row.sold_at
      ) then
        raise exception 'METER_HAS_LATER' using errcode = '22023';
      end if;
      v_end := round(p_meter_end, 3);
      if v_end <= v_row.meter_start then
        raise exception 'METER_NOT_INCREASED' using errcode = '22023', detail = v_row.meter_start::text;
      end if;
      v_qty := v_end - v_row.meter_start;
    end if;
  else
    v_end := null;
    v_qty := round(coalesce(p_quantity, v_row.quantity), 3);
    if v_qty <= 0 then
      raise exception 'QUANTITY_REQUIRED' using errcode = '22023';
    end if;
  end if;

  update public.fuel_transactions
  set quantity = v_qty,
      unit_price = v_price,
      amount = round(v_qty * v_price, 2),
      meter_end = v_end,
      edit_reason = left(btrim(p_reason), 300)
  where id = p_id;
end;
$$;

create or replace function public.delete_daily_sale(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can('kassa', 'delete') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  if exists (select 1 from data.daily_sales d where d.transaction_id = p_id) then
    raise exception 'USE_UNLOCK' using errcode = '22023';
  end if;
  update public.fuel_transactions
  set edit_reason = left(btrim(p_reason), 300)
  where id = p_id and payment_method = 'mixed';
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  perform set_config('app.void_reason', btrim(p_reason), true);
  delete from public.fuel_transactions where id = p_id;
  perform set_config('app.void_reason', '', true);
end;
$$;

-- Kunlik yozuvga bog'langan sotuvni boshqa yo'l bilan (void_record, admin panel) bekor qilib
-- bo'lmaydi — kunlik qator va sotuv har doim bir xil bo'lsin
create or replace function private.daily_sale_tx_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Qulfi ochilgan qatorni daily_sale_save o'zi bekor qilishi mumkin (qayta kiritishda 0 litr)
  if new.voided_at is not null and old.voided_at is null
    and exists (select 1 from data.daily_sales d where d.transaction_id = old.id and d.is_locked)
  then
    raise exception 'USE_UNLOCK' using errcode = '22023';
  end if;
  return new;
end;
$$;
drop trigger if exists fuel_transactions_daily_guard on data.fuel_transactions;
create trigger fuel_transactions_daily_guard before update of voided_at on data.fuel_transactions
  for each row execute function private.daily_sale_tx_guard();

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.kassa_manager() from public, anon;
revoke all on function private.kassa_shift() from public, anon;
revoke all on function private.daily_prev_meter(uuid, timestamptz, uuid) from public, anon;
revoke all on function private.daily_has_later(uuid, date, timestamptz, uuid) from public, anon;
revoke all on function private.daily_sale_json(data.daily_sales, boolean) from public, anon;
revoke all on function private.daily_lines(date) from public, anon;
revoke all on function private.daily_sale_tx_guard() from public, anon, authenticated;
-- kunlik_sotuv (security invoker) ularni odamning o'z nomidan chaqiradi
grant execute on function private.kassa_manager(), private.kassa_shift(),
  private.daily_prev_meter(uuid, timestamptz, uuid), private.daily_has_later(uuid, date, timestamptz, uuid),
  private.daily_sale_json(data.daily_sales, boolean), private.daily_lines(date)
  to authenticated, service_role;

revoke all on function public.kassa_shift_open() from public, anon;
revoke all on function public.daily_sale_save(uuid, uuid, numeric, text, date, numeric, text) from public, anon;
revoke all on function public.daily_sale_unlock(uuid, text) from public, anon;
revoke all on function public.daily_sale_lock(uuid) from public, anon;
revoke all on function public.kunlik_sotuv(date) from public, anon;
revoke all on function public.record_daily_sale(uuid, numeric, uuid, numeric, date, numeric, text, numeric)
  from public, anon;
revoke all on function public.correct_daily_sale(uuid, text, numeric, numeric, numeric) from public, anon;
revoke all on function public.delete_daily_sale(uuid, text) from public, anon;
grant execute on function public.kassa_shift_open(), public.daily_sale_unlock(uuid, text),
  public.daily_sale_save(uuid, uuid, numeric, text, date, numeric, text),
  public.daily_sale_lock(uuid), public.kunlik_sotuv(date),
  public.record_daily_sale(uuid, numeric, uuid, numeric, date, numeric, text, numeric),
  public.correct_daily_sale(uuid, text, numeric, numeric, numeric),
  public.delete_daily_sale(uuid, text)
  to authenticated, service_role;

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
