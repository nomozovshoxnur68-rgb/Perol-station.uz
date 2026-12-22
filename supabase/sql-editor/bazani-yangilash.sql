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
--     20270105120000_kunlik_qoshish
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
  if to_regprocedure('public.terminal_flow(date, date)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20270104120000_har_tolov.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.daily_entry_context(uuid, uuid, date, timestamptz, uuid)') is not null then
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
-- A. AA bosqich: KUNLIK SOTUV — ISTALGAN PAYTDA QO'SHISH VA ESKI SANALAR
--   (manba: supabase/migrations/20270105120000_kunlik_qoshish.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- Migratsiya o'zi yozadigan qatorlar muhrda "system" bo'lib ko'rinsin
select set_config('app.via', 'system', true);

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Jadval: kuniga bir necha yozuv
-- ────────────────────────────────────────────────────────────────────────────

drop index if exists data.daily_sales_pump_day_key;
drop index if exists data.daily_sales_fuel_day_key;
create index if not exists daily_sales_pump_at_idx
  on data.daily_sales (pump_id, sold_at) where pump_id is not null;
create index if not exists daily_sales_fuel_day_idx
  on data.daily_sales (branch_id, fuel_category_id, day);

-- Bo'sh — boshlang'ich ko'rsatkich zanjirdan olingan (muhr eski qatorlarda o'zgarmasin)
alter table data.daily_sales add column if not exists prev_manual boolean;
comment on column data.daily_sales.prev_manual is
  'true — boshlang''ich ko''rsatkichni rahbar qo''lda yozgan (eski sana, daftardan)';
comment on table data.daily_sales is
  'Kunlik sotuv: kolonka (yoki kolonkasiz yoqilg''i) bo''yicha yozuvlar — kuniga bir necha, har biri saqlanganda qulflanadi';

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Hisoblagich zanjiri: berilgan paytdan oldingi va keyingi ko'rsatkich
-- ────────────────────────────────────────────────────────────────────────────

-- Oldingi nuqta: kunlik yozuvning yakuniysi yoki mashina sotuvining oxirgi ko'rsatkichi.
-- p_row — tuzatilayotgan kunlik yozuv (o'zi va uning sotuv yozuvi hisobga olinmaydi)
create or replace function private.meter_point_before(p_pump uuid, p_at timestamptz, p_row uuid)
returns table (reading numeric, at timestamptz, kind text, ref uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select x.reading, x.at, x.kind, x.ref
  from (
    select d.curr_reading as reading, d.sold_at as at, 'daily'::text as kind, d.id as ref,
      d.created_at as made
    from data.daily_sales d
    where d.pump_id = p_pump and d.mode = 'meter' and d.sold_at < p_at
      and d.id is distinct from p_row
    union all
    select t.meter_end, t.sold_at, 'sale', t.id, t.created_at
    from data.fuel_transactions t
    where t.pump_id = p_pump and t.meter_end is not null and t.voided_at is null and t.sold_at < p_at
      and not exists (select 1 from data.daily_sales d where d.transaction_id = t.id)
  ) x
  order by x.at desc, x.made desc
  limit 1
$$;

-- Keyingi nuqta: shu paytdan keyingi eng birinchi yozuvning boshlang'ich ko'rsatkichi
create or replace function private.meter_point_after(p_pump uuid, p_at timestamptz, p_row uuid)
returns table (reading numeric, at timestamptz, kind text, ref uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select x.reading, x.at, x.kind, x.ref
  from (
    select d.prev_reading as reading, d.sold_at as at, 'daily'::text as kind, d.id as ref,
      d.created_at as made
    from data.daily_sales d
    where d.pump_id = p_pump and d.mode = 'meter' and d.sold_at > p_at
      and d.id is distinct from p_row
    union all
    select coalesce(t.meter_start, t.meter_end), t.sold_at, 'sale', t.id, t.created_at
    from data.fuel_transactions t
    where t.pump_id = p_pump and t.meter_end is not null and t.voided_at is null and t.sold_at > p_at
      and not exists (select 1 from data.daily_sales d where d.transaction_id = t.id)
  ) x
  order by x.at, x.made
  limit 1
$$;

-- Oxirgi ko'rsatkich (avvalgidek), endi 0 litrli kunlik yozuvlar ham hisobga olinadi
create or replace function private.daily_prev_meter(p_pump uuid, p_before timestamptz, p_exclude uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select x.reading from (
        select t.meter_end as reading, t.sold_at as at, t.created_at as made
        from data.fuel_transactions t
        where t.pump_id = p_pump and t.meter_end is not null and t.voided_at is null
          and t.sold_at < p_before and t.id is distinct from p_exclude
        union all
        select d.curr_reading, d.sold_at, d.created_at
        from data.daily_sales d
        where d.pump_id = p_pump and d.mode = 'meter' and d.sold_at < p_before
          and (p_exclude is null or d.transaction_id is distinct from p_exclude)
      ) x
      order by x.at desc, x.made desc
      limit 1
    ),
    (select p.initial_meter from data.pumps p where p.id = p_pump),
    0
  )
$$;

-- Oldingi ko'rsatkich olingan vaqt: kunlik yozuvlar kun ichida ham (avval — faqat oldingi kunlar)
create or replace function private.daily_prev_at(p_pump uuid, p_day date, p_before timestamptz, p_exclude uuid)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select max(x.at) from (
    select t.sold_at as at from data.fuel_transactions t
    where t.pump_id = p_pump and t.meter_end is not null and t.voided_at is null
      and t.sold_at < p_before and t.id is distinct from p_exclude
    union all
    -- 0 litr bilan yopilgan yozuvda sotuv yozuvi yo'q, lekin ko'rsatkich olingan
    select d.sold_at from data.daily_sales d
    where d.pump_id = p_pump and d.sold_at < p_before
      and (p_exclude is null or d.transaction_id is distinct from p_exclude)
  ) x
$$;

-- Shu paytdan KEYIN ko'rsatkich bormi
create or replace function private.daily_has_later(p_pump uuid, p_day date, p_after timestamptz, p_exclude uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from data.daily_sales d
    where d.pump_id = p_pump and d.sold_at > p_after
      and (p_exclude is null or d.transaction_id is distinct from p_exclude)
  ) or exists (
    select 1 from data.fuel_transactions t
    where t.pump_id = p_pump and t.meter_end is not null and t.voided_at is null
      and t.sold_at > p_after and t.id is distinct from p_exclude
  )
$$;

-- Oraliqdagi narx o'zgarishlari va ularda yozilgan ko'rsatkichlar (qo'shish oynasi uchun).
-- p_saved — shu kunning oxirgi saqlangan yozuvi: undan keyingi o'zgarish "later" (ertangi hisob uchun)
drop function if exists private.daily_span_prices(uuid, uuid, boolean, timestamptz, timestamptz);
create or replace function private.daily_span_prices(
  p_fuel uuid, p_pump uuid, p_meter boolean, p_from timestamptz, p_to timestamptz,
  p_saved timestamptz default null
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'prev_at', p_from,
    'until', p_to,
    'base_price', max(x.price) filter (where x.change_id is null),
    'changes', coalesce(jsonb_agg(jsonb_build_object(
      'id', x.change_id, 'starts_at', x.starts_at, 'old_price', x.old_price, 'price', x.price,
      'later', p_saved is not null and x.starts_at > p_saved,
      'device', case when p_meter then private.pump_meter_near(p_pump, x.starts_at) end,
      'mark', case when m.id is not null then jsonb_build_object(
        'mode', m.mode, 'value', m.value, 'source', m.source,
        'mine', coalesce(m.created_by = auth.uid(), false),
        'by_name', (select nullif(p.full_name, '') from public.profiles p where p.id = m.created_by),
        'at', m.updated_at) end
    ) order by x.starts_at) filter (where x.change_id is not null), '[]'::jsonb)
  )
  from private.fuel_price_steps(p_fuel, p_from, p_to) x
  left join data.fuel_price_marks m
    on m.change_id = x.change_id and m.pump_id is not distinct from p_pump
$$;

-- Narx o'zgargan paytdagi ko'rsatkich: o'sha paytni o'z ichiga olgan yozuv qulflangan bo'lsa —
-- hisob yopilgan. Endi kunda bir necha yozuv va eski sanalar bor: faqat O'SHA paytni qamragan
-- yozuv tekshiriladi (keyinroq qulflangan boshqa kunlar xalaqit bermaydi)
create or replace function private.price_mark_check(p_change uuid, p_pump uuid, p_mode text, p_value numeric)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_change data.fuel_price_changes%rowtype;
  v_pump data.pumps%rowtype;
  v_from timestamptz;
begin
  select * into v_change from data.fuel_price_changes h
  where h.id = p_change and h.branch_id = private.current_branch() and h.cancelled_at is null;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  if p_mode is null or p_mode not in ('meter', 'quantity', 'amount') then
    raise exception 'QUANTITY_OR_AMOUNT' using errcode = '22023';
  end if;
  if p_pump is null then
    if exists (
      select 1 from data.pumps p
      where p.fuel_category_id = v_change.fuel_category_id and p.is_active
    ) then
      raise exception 'PUMP_REQUIRED' using errcode = '22023';
    end if;
  else
    select * into v_pump from data.pumps p where p.id = p_pump and p.branch_id = v_change.branch_id;
    if not found then
      raise exception 'PUMP_NOT_FOUND' using errcode = '22023';
    end if;
    if v_pump.fuel_category_id <> v_change.fuel_category_id then
      raise exception 'PUMP_FUEL_MISMATCH' using errcode = '22023';
    end if;
  end if;
  if p_mode = 'meter' and not coalesce(v_pump.has_meter, false) then
    raise exception 'QUANTITY_OR_AMOUNT' using errcode = '22023';
  end if;
  if p_mode <> 'meter' and coalesce(v_pump.has_meter, false) then
    raise exception 'METER_REQUIRED' using errcode = '22023';
  end if;
  if exists (
    select 1 from data.daily_sales d
    where d.fuel_category_id = v_change.fuel_category_id and d.pump_id is not distinct from p_pump
      and d.is_locked and d.sold_at >= v_change.starts_at
      and coalesce((d.parts -> 0 ->> 'from_at')::timestamptz, private.tashkent_day_start(d.day))
        <= v_change.starts_at
  ) then
    raise exception 'DAY_LOCKED' using errcode = '42501';
  end if;
  if p_mode = 'meter' then
    v_from := private.daily_prev_at(
      p_pump, private.tashkent_date(v_change.starts_at), v_change.starts_at, null);
    if p_value < private.daily_prev_meter(p_pump, v_change.starts_at, null)
      or exists (
        select 1 from data.fuel_transactions t
        where t.pump_id = p_pump and t.voided_at is null and t.meter_end is not null
          and t.sold_at > v_change.starts_at and t.meter_end < p_value
      )
      or exists (
        select 1 from data.fuel_price_marks m
        join data.fuel_price_changes h on h.id = m.change_id
        where m.pump_id = p_pump and m.mode = 'meter' and h.cancelled_at is null and h.id <> p_change
          and ((h.starts_at > v_change.starts_at and m.value < p_value)
            or (h.starts_at < v_change.starts_at
              and h.starts_at > coalesce(v_from, '-infinity'::timestamptz) and m.value > p_value))
      )
    then
      raise exception 'MARK_RANGE' using errcode = '22023';
    end if;
  end if;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Saqlash: yangi yozuv (p_add), ochilgan yozuvni tuzatish (p_id) yoki eski usul
-- ────────────────────────────────────────────────────────────────────────────

drop function if exists public.daily_sale_save(uuid, uuid, numeric, text, date, numeric, text, jsonb, boolean);

-- Kunlik yozuvni saqlaydi va darhol qulflaydi. Qaytaradi: saqlangan qator.
--   p_pump_id    — kolonka (bo'sh — kolonkasi yo'q yoqilg'i);
--   p_value      — hisoblagichli kolonkada yakuniy ko'rsatkich, aks holda litr yoki so'm;
--   p_mode       — 'quantity' yoki 'amount' (hisoblagichli kolonkada — bo'sh yoki 'meter');
--   p_day        — kun (bo'sh — bugun; o'tgan kun — faqat Administrator / Rahbar);
--   p_unit_price — boshqa narx, hammasi shu narxda (faqat Administrator / Rahbar);
--   p_marks      — narx o'zgargan paytdagi ko'rsatkichlar;
--   p_until_now  — ochilgan bugungi yozuv: ko'rsatkich hozirgi (vaqti ham hozirgi);
--   p_id         — ochilgan yozuvni tuzatish;
--   p_at         — yozuv vaqti, shu kun ichida (faqat Administrator / Rahbar);
--   p_prev       — boshlang'ich ko'rsatkich, daftardan (faqat Administrator / Rahbar);
--   p_add        — har doim YANGI yozuv qo'shiladi. Berilmasa (eski sayt) — shu kunning oxirgi
--                  yozuvi qayta kiritiladi: qulflangan bo'lsa — DAY_LOCKED.
create or replace function public.daily_sale_save(
  p_fuel_category_id uuid,
  p_pump_id uuid default null,
  p_value numeric default null,
  p_mode text default null,
  p_day date default null,
  p_unit_price numeric default null,
  p_note text default null,
  p_marks jsonb default null,
  p_until_now boolean default false,
  p_id uuid default null,
  p_at timestamptz default null,
  p_prev numeric default null,
  p_add boolean default false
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
  v_exists boolean := false;
  v_mode text;
  v_price numeric;
  v_prev numeric;
  v_curr numeric;
  v_qty numeric := 0;
  v_amount numeric := 0;
  v_at timestamptz;
  v_from timestamptz;
  v_tx uuid;
  v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 300);
  -- Hisoblagich zanjiri: shu yozuvdan oldingi va keyingi ko'rsatkich
  v_before_reading numeric;
  v_before_at timestamptz;
  v_after_reading numeric;
  v_prev_manual boolean := false;
  -- Narx bo'yicha qismlar
  v_fixed numeric;
  v_manual boolean := false;
  v_mark data.fuel_price_marks%rowtype;
  v_given jsonb;
  v_prices numeric[] := '{}';
  v_ats timestamptz[] := '{}';
  v_changes uuid[] := '{}';
  v_vals numeric[] := '{}';
  v_modes text[] := '{}';
  v_sources text[] := '{}';
  v_parts jsonb := '[]'::jsonb;
  v_n integer;
  v_start numeric;
  v_part_qty numeric;
  v_part_amount numeric;
  s record;
begin
  if not private.is_active_user() or not private.can('kassa', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_branch is null then
    raise exception 'BRANCH_MISSING' using errcode = '42501';
  end if;
  -- Narx, vaqt va boshlang'ich ko'rsatkichni qo'lda faqat Administrator / Rahbar yozadi
  if (p_unit_price is not null or p_at is not null or p_prev is not null) and not v_manager then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_mode is not null and p_mode not in ('meter', 'quantity', 'amount') then
    raise exception 'QUANTITY_OR_AMOUNT' using errcode = '22023';
  end if;

  -- Ochilgan yozuvni tuzatish: kun — yozuvning o'zidagi
  if p_id is not null then
    select * into v_row from data.daily_sales d
    where d.id = p_id and d.branch_id = v_branch
    for update;
    if not found or v_row.fuel_category_id <> p_fuel_category_id
      or v_row.pump_id is distinct from p_pump_id
    then
      raise exception 'NOT_FOUND' using errcode = '22023';
    end if;
    v_exists := true;
    v_day := v_row.day;
  end if;

  if v_day > v_today then
    raise exception 'FUTURE_DAY' using errcode = '22023';
  end if;
  if v_day < v_today and not v_manager then
    raise exception 'ONLY_TODAY' using errcode = '42501';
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

  -- Qator band qilinadi: saqlash paytida narx o'zgarib qolmasin (fuel_price_set ham shunday) va
  -- kolonkasiz yoqilg'ini bir vaqtda ikki kishi kiritsa — navbat bilan
  select c.price_per_unit, c.is_active into v_price_now, v_active
  from data.fuel_categories c
  where c.id = p_fuel_category_id and c.branch_id = v_branch
  for update;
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
  end if;

  -- Eski usul (p_id ham, p_add ham yo'q): shu kunning oxirgi yozuvi qayta kiritiladi
  if not v_exists and not coalesce(p_add, false) then
    select * into v_row
    from data.daily_sales d
    where d.branch_id = v_branch and d.day = v_day
      and case when p_pump_id is null
        then d.pump_id is null and d.fuel_category_id = p_fuel_category_id
        else d.pump_id = p_pump_id end
    order by d.sold_at desc, d.created_at desc
    limit 1
    for update;
    v_exists := found;
  end if;

  if v_exists then
    -- Qulflangan: o'zgartirib bo'lmaydi
    if v_row.is_locked then
      raise exception 'DAY_LOCKED' using errcode = '42501';
    end if;
    -- Ochilgan yozuvni faqat o'sha smena xodimi (yoki rahbar) qayta kiritadi
    if not v_manager and (v_row.shift_id is null or v_row.shift_id is distinct from v_shift_id) then
      raise exception 'OTHER_SHIFT' using errcode = '42501';
    end if;
    if v_row.mode = 'meter' then
      v_mode := 'meter';
    end if;
    -- Odatda raqam tuzatiladi — vaqti o'sha-o'sha; hozirgi ko'rsatkich bo'lsa — vaqti ham hozirgi
    v_at := case
      when p_at is not null then p_at
      when coalesce(p_until_now, false) and v_day = v_today then now()
      else v_row.sold_at
    end;
  else
    v_at := case
      when p_at is not null then p_at
      when v_day = v_today then now()
      else private.tashkent_day_start(v_day + 1) - interval '1 minute'
    end;
    if p_unit_price is null and coalesce(v_price_now, 0) <= 0 then
      raise exception 'NO_PRICE' using errcode = '22023';
    end if;
  end if;

  -- Vaqt shu kun ichida, kelajakda emas; bitta kolonkada bir paytda ikkita yozuv bo'lmaydi
  if private.tashkent_date(v_at) <> v_day then
    raise exception 'ENTRY_TIME_DAY' using errcode = '22023';
  end if;
  if v_at > now() + interval '1 minute' then
    raise exception 'TIME_IN_FUTURE' using errcode = '22023';
  end if;
  if exists (
    select 1 from data.daily_sales d
    where d.branch_id = v_branch and d.fuel_category_id = p_fuel_category_id
      and d.pump_id is not distinct from p_pump_id and d.sold_at = v_at
      and d.id is distinct from v_row.id
  ) then
    raise exception 'ENTRY_TIME_TAKEN' using errcode = '22023';
  end if;

  if v_mode = 'meter' then
    select b.reading, b.at into v_before_reading, v_before_at
    from private.meter_point_before(p_pump_id, v_at, v_row.id) b;
    select a.reading into v_after_reading
    from private.meter_point_after(p_pump_id, v_at, v_row.id) a;
    if p_prev is not null then
      v_prev := round(p_prev, 3);
      if v_prev < 0 or v_prev > 99999999999 then
        raise exception 'METER_REQUIRED' using errcode = '22023';
      end if;
      v_prev_manual := v_before_reading is null or v_prev <> v_before_reading;
    elsif v_exists and coalesce(v_row.prev_manual, false) then
      v_prev := v_row.prev_reading;
      v_prev_manual := true;
    else
      v_prev := coalesce(v_before_reading,
        (select p.initial_meter from data.pumps p where p.id = p_pump_id), 0);
    end if;
    -- Oldingi yozuv bilan ustma-ust tushmaydi (bo'shliq bo'lishi mumkin — qo'lda yozilganda)
    if v_before_reading is not null and v_prev < v_before_reading then
      raise exception 'METER_OVERLAP_PREV' using errcode = '22023', detail = v_before_reading::text;
    end if;
    -- Hisob oldingi ko'rsatkich olingan paytdan; qo'lda yozilgan boshlang'ich — shu kun boshidan
    v_from := case
      when v_prev_manual then greatest(
        coalesce(v_before_at, '-infinity'::timestamptz), private.tashkent_day_start(v_day))
      else v_before_at
    end;
  else
    -- Hisoblagichsiz: shu kundagi oldingi yozuvdan keyin (birinchisi — kun boshidan)
    select max(d.sold_at) into v_from
    from data.daily_sales d
    where d.branch_id = v_branch and d.day = v_day and d.fuel_category_id = p_fuel_category_id
      and d.pump_id is not distinct from p_pump_id and d.sold_at < v_at
      and d.id is distinct from v_row.id;
  end if;
  v_from := least(coalesce(v_from, private.tashkent_day_start(v_day)), v_at);

  -- Bitta narx: rahbar yozgan narx yoki narx tarixidan oldin saqlangan eski yozuv
  if p_unit_price is not null then
    v_fixed := round(p_unit_price, 2);
    v_manual := true;
  elsif v_exists and v_row.manual_price then
    v_fixed := v_row.unit_price;
    v_manual := true;
  elsif v_exists and v_row.parts is null and not exists (
    select 1 from private.fuel_price_steps(p_fuel_category_id, v_from, v_at) x
    where x.change_id is not null
  ) then
    v_fixed := v_row.unit_price;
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
    -- Keyingi yozuv shu ko'rsatkichdan boshlangan: yakuniy undan oshmaydi
    if v_after_reading is not null and v_curr > v_after_reading then
      raise exception 'METER_OVERLAP_NEXT' using errcode = '22023', detail = v_after_reading::text;
    end if;
  elsif v_mode = 'amount' then
    if p_value is null or p_value < 0 or p_value > 100000000000 then
      raise exception 'AMOUNT_REQUIRED' using errcode = '22023';
    end if;
  elsif p_value is null or p_value < 0 or p_value > 1000000000 then
    raise exception 'QUANTITY_REQUIRED' using errcode = '22023';
  end if;

  -- Narxlar va ularning chegaralari: har o'zgarishda — o'sha paytdagi ko'rsatkich
  if v_fixed is not null then
    v_prices := array[v_fixed];
    v_ats := array[v_from];
    v_changes := array[null::uuid];
  else
    for s in
      select x.change_id, x.starts_at, x.price
      from private.fuel_price_steps(p_fuel_category_id, v_from, v_at) x
      order by x.starts_at, x.change_id nulls first
    loop
      v_prices := array_append(v_prices, s.price);
      v_ats := array_append(v_ats, s.starts_at);
      v_changes := array_append(v_changes, s.change_id);
      if s.change_id is null then
        continue;
      end if;
      v_given := null;
      select x.value into v_given
      from jsonb_array_elements(
        case when jsonb_typeof(p_marks) = 'array' then p_marks else '[]'::jsonb end) x
      where x.value ->> 'change_id' = s.change_id::text
      limit 1;
      if v_given ->> 'value' is not null then
        perform private.price_mark_put(s.change_id, p_pump_id,
          case when v_mode = 'meter' then 'meter'
            when v_given ->> 'mode' in ('quantity', 'amount') then v_given ->> 'mode'
            else v_mode end,
          (v_given ->> 'value')::numeric, v_given ->> 'source', v_manager);
      end if;
      select * into v_mark from data.fuel_price_marks m
      where m.change_id = s.change_id and m.pump_id is not distinct from p_pump_id;
      if not found or (v_mark.mode = 'meter') <> (v_mode = 'meter') then
        -- Kolonka ishlamagan (0 sotildi): o'sha paytda ham ko'rsatkich shu edi — so'ralmaydi
        if v_mode = 'meter' and v_curr = v_prev then
          v_vals := array_append(v_vals, v_prev);
          v_modes := array_append(v_modes, 'meter'::text);
          v_sources := array_append(v_sources, null::text);
          continue;
        end if;
        raise exception 'PRICE_MARK_REQUIRED' using errcode = '22023', detail = s.change_id::text;
      end if;
      v_vals := array_append(v_vals, v_mark.value);
      v_modes := array_append(v_modes, v_mark.mode);
      v_sources := array_append(v_sources, v_mark.source);
    end loop;
  end if;
  v_vals := array_append(v_vals, case v_mode
    when 'meter' then v_curr when 'amount' then round(p_value, 2) else round(p_value, 3) end);
  v_modes := array_append(v_modes, v_mode);
  v_sources := array_append(v_sources, null::text);

  v_n := array_length(v_prices, 1);
  v_start := v_prev;
  for i in 1 .. v_n loop
    v_price := v_prices[i];
    if v_price is null or v_price <= 0 then
      raise exception 'NO_PRICE' using errcode = '22023';
    end if;
    if v_modes[i] = 'meter' then
      if v_vals[i] < v_start then
        raise exception 'MARK_RANGE' using errcode = '22023', detail = v_start::text;
      end if;
      v_part_qty := v_vals[i] - v_start;
      v_part_amount := round(v_part_qty * v_price, 2);
    elsif v_modes[i] = 'amount' then
      v_part_amount := round(v_vals[i], 2);
      v_part_qty := round(v_part_amount / v_price, 3);
    else
      v_part_qty := v_vals[i];
      v_part_amount := round(v_part_qty * v_price, 2);
    end if;
    v_parts := v_parts || jsonb_build_object(
      'change_id', v_changes[i], 'price', v_price, 'from_at', v_ats[i],
      'to_at', case when i < v_n then v_ats[i + 1] else v_at end,
      'mode', v_modes[i],
      'from', case when v_modes[i] = 'meter' then v_start end,
      'to', case when v_modes[i] = 'meter' then v_vals[i] end,
      'quantity', v_part_qty, 'amount', v_part_amount,
      -- Qism oxiridagi ko'rsatkich qayerdan olingan (oxirgi qismda — bo'sh)
      'source', v_sources[i]);
    v_qty := v_qty + v_part_qty;
    v_amount := v_amount + v_part_amount;
    if v_modes[i] = 'meter' then
      v_start := v_vals[i];
    end if;
  end loop;
  -- Bir nechta narx bo'lsa, qatordagi narx — o'rtacha (summa aniq, qismlardan yig'iladi)
  if v_n > 1 and v_qty > 0 then
    v_price := greatest(round(v_amount / v_qty, 2), 0.01);
  end if;
  if v_mode <> 'meter' then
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
          sold_at = v_at,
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
        parts = v_parts,
        manual_price = nullif(v_manual, false),
        prev_manual = nullif(v_prev_manual, false),
        sold_at = v_at,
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
      unit_price, amount, parts, manual_price, prev_manual, sold_at, transaction_id, shift_id, employee_id,
      note,
      is_locked, locked_at, locked_by, created_by
    )
    values (
      v_branch, v_day, p_fuel_category_id, p_pump_id, v_mode, v_prev, v_curr, v_qty,
      v_price, v_amount, v_parts, nullif(v_manual, false), nullif(v_prev_manual, false), v_at, v_tx,
      v_shift_id, v_employee, v_note,
      true, now(), auth.uid(), auth.uid()
    )
    returning * into v_row;
  end if;

  return private.daily_sale_json(v_row, true);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Qulfni ochish va noto'g'ri yozuvni o'chirish (Administrator / Rahbar, sabab bilan)
-- ────────────────────────────────────────────────────────────────────────────

-- Ochish: keyingi yozuv bor bo'lsa ham mumkin — qayta saqlashda qo'shni yozuvlar bilan
-- ustma-ust tushmasligi tekshiriladi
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
  update data.daily_sales
  set is_locked = false,
      unlocked_at = now(),
      unlocked_by = auth.uid(),
      unlock_reason = left(v_reason, 300),
      unlock_count = unlock_count + 1
  where id = p_id;
end;
$$;

-- O'chirish: qator ketadi (audit jurnali va muhrda izi qoladi), sotuv yozuvi bekor qilinadi
create or replace function public.daily_sale_remove(p_id uuid, p_reason text)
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
  -- Sabab o'chirilgan qatorning audit yozuvida qoladi
  update data.daily_sales
  set unlock_reason = left('O''chirildi: ' || v_reason, 300)
  where id = p_id;
  delete from data.daily_sales where id = p_id;
  if v_row.transaction_id is not null then
    update data.fuel_transactions
    set edit_reason = left(v_reason, 300)
    where id = v_row.transaction_id and voided_at is null;
    perform set_config('app.void_reason', v_reason, true);
    delete from data.fuel_transactions where id = v_row.transaction_id;
    perform set_config('app.void_reason', '', true);
  end if;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Sahifa uchun: kunlik qatorlar (har kolonkada — shu kunning hamma yozuvlari)
-- ────────────────────────────────────────────────────────────────────────────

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
    'prev_manual', coalesce(p_row.prev_manual, false),
    'quantity', case when p_full then p_row.quantity end,
    'unit_price', p_row.unit_price,
    'amount', case when p_full then p_row.amount end,
    'parts', case when p_full then coalesce(p_row.parts, '[]'::jsonb) else '[]'::jsonb end,
    'manual_price', coalesce(p_row.manual_price, false),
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
    select
      case
        when p_day = private.tashkent_date(now()) then now()
        else private.tashkent_day_start(p_day + 1) - interval '1 minute'
      end as at,
      private.tashkent_day_start(p_day) as day_start
  ),
  lines as (
    select
      p.fuel_category_id, p.id as pump_id, p.name as pump_name, p.has_meter, p.sort_order,
      p.is_active, p.initial_meter
    from data.pumps p
    where p.branch_id = private.current_branch()
      and (p.is_active or exists (
        select 1 from data.daily_sales r where r.pump_id = p.id and r.day = p_day
      ))
    union all
    select c.id, null::uuid, null::text, false, -1, c.is_active, null::numeric
    from data.fuel_categories c
    where c.branch_id = private.current_branch()
      and (
        exists (
          select 1 from data.daily_sales r
          where r.branch_id = c.branch_id and r.day = p_day and r.pump_id is null
            and r.fuel_category_id = c.id
        )
        or (c.is_active and not exists (
          select 1 from data.pumps p where p.fuel_category_id = c.id and p.is_active
        ))
      )
  ),
  calc as (
    select
      l.*,
      b.reading as before_reading, b.at as before_at,
      a.reading as after_reading, a.at as after_at,
      (
        select max(r.sold_at) from data.daily_sales r
        where r.branch_id = private.current_branch() and r.day = p_day
          and case when l.pump_id is null
            then r.pump_id is null and r.fuel_category_id = l.fuel_category_id
            else r.pump_id = l.pump_id end
          and r.sold_at < s.at
      ) as last_at
    from lines l
    cross join span s
    left join lateral private.meter_point_before(l.pump_id, s.at, null) b on l.has_meter
    left join lateral private.meter_point_after(l.pump_id, s.at, null) a on l.has_meter
  )
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'key', coalesce(l.pump_id, l.fuel_category_id),
      'fuel_category_id', l.fuel_category_id,
      'pump_id', l.pump_id,
      'pump_name', l.pump_name,
      'has_meter', l.has_meter,
      'is_active', l.is_active,
      'initial_meter', l.initial_meter,
      -- Yangi yozuv uchun boshlang'ich: shu paytgacha (o'tgan kunda — kun oxirigacha) oxirgi ko'rsatkich
      'prev_reading', case when l.has_meter then coalesce(l.before_reading, l.initial_meter, 0) end,
      'prev_at', l.before_at,
      -- Keyinroq yozuv bor (eski kun): yangi yozuvning yakuniysi undan oshmaydi
      'next_reading', l.after_reading,
      'next_at', l.after_at,
      'has_later', l.after_at is not null,
      -- Oxirgi ko'rsatkichdan beri narx qachon va qanchaga o'zgargan
      'prices', private.daily_span_prices(
        l.fuel_category_id, l.pump_id, l.has_meter,
        least(coalesce(case when l.has_meter then l.before_at else l.last_at end, s.day_start), s.at),
        s.at, l.last_at),
      'rows', coalesce((
        select jsonb_agg(private.daily_sale_json(
            r,
            m.see_all or r.created_by = auth.uid()
              or (r.shift_id is not null and r.shift_id = m.shift_id))
          order by r.sold_at, r.created_at)
        from data.daily_sales r
        where r.branch_id = private.current_branch() and r.day = p_day
          and case when l.pump_id is null
            then r.pump_id is null and r.fuel_category_id = l.fuel_category_id
            else r.pump_id = l.pump_id end
      ), '[]'::jsonb),
      -- Eski sayt uchun: shu kunning oxirgi yozuvi
      'row', (
        select private.daily_sale_json(
            r,
            m.see_all or r.created_by = auth.uid()
              or (r.shift_id is not null and r.shift_id = m.shift_id))
        from data.daily_sales r
        where r.branch_id = private.current_branch() and r.day = p_day
          and case when l.pump_id is null
            then r.pump_id is null and r.fuel_category_id = l.fuel_category_id
            else r.pump_id = l.pump_id end
        order by r.sold_at desc, r.created_at desc
        limit 1
      )
    )
    order by c.sort_order, c.name_uz, l.sort_order, l.pump_name nulls first
  ), '[]'::jsonb)
  from calc l
  join data.fuel_categories c on c.id = l.fuel_category_id
  cross join span s
  cross join me m
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Qo'shish oynasi: tanlangan kun va paytdagi holat
-- ────────────────────────────────────────────────────────────────────────────

-- p_at  — yozuv vaqti (faqat rahbar tanlaydi; bo'sh — bugun hozir, o'tgan kunda kun oxiri);
-- p_id  — tuzatilayotgan (ochilgan) yozuv
create or replace function public.daily_entry_context(
  p_fuel uuid,
  p_pump uuid default null,
  p_day date default null,
  p_at timestamptz default null,
  p_id uuid default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_day date := coalesce(p_day, private.tashkent_date(now()));
  v_branch uuid := private.current_branch();
  v_manager boolean := private.kassa_manager();
  v_pump data.pumps%rowtype;
  v_row data.daily_sales%rowtype;
  v_meter boolean := false;
  v_at timestamptz;
  v_from timestamptz;
  v_before_reading numeric;
  v_before_at timestamptz;
  v_before_kind text;
  v_after_reading numeric;
  v_after_at timestamptz;
  v_after_kind text;
  v_start timestamptz;
begin
  if not private.is_active_user() or not private.can('kassa', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_branch is null then
    raise exception 'BRANCH_MISSING' using errcode = '42501';
  end if;
  if p_id is not null then
    select * into v_row from data.daily_sales d where d.id = p_id and d.branch_id = v_branch;
    if not found then
      raise exception 'NOT_FOUND' using errcode = '22023';
    end if;
    v_day := v_row.day;
  end if;
  if v_day > v_today then
    raise exception 'FUTURE_DAY' using errcode = '22023';
  end if;
  if v_day < v_today and not v_manager and not private.can('kassa', 'all') then
    raise exception 'ONLY_TODAY' using errcode = '42501';
  end if;
  if not exists (
    select 1 from data.fuel_categories c where c.id = p_fuel and c.branch_id = v_branch
  ) then
    raise exception 'FUEL_NOT_FOUND' using errcode = '22023';
  end if;
  if p_pump is not null then
    select * into v_pump from data.pumps p where p.id = p_pump and p.branch_id = v_branch;
    if not found or v_pump.fuel_category_id <> p_fuel then
      raise exception 'PUMP_NOT_FOUND' using errcode = '22023';
    end if;
    v_meter := v_pump.has_meter;
  end if;

  v_start := private.tashkent_day_start(v_day);
  v_at := case
    when p_at is not null and v_manager then p_at
    when v_row.id is not null then v_row.sold_at
    when v_day = v_today then now()
    else private.tashkent_day_start(v_day + 1) - interval '1 minute'
  end;

  if v_meter then
    select b.reading, b.at, b.kind into v_before_reading, v_before_at, v_before_kind
    from private.meter_point_before(p_pump, v_at, v_row.id) b;
    select a.reading, a.at, a.kind into v_after_reading, v_after_at, v_after_kind
    from private.meter_point_after(p_pump, v_at, v_row.id) a;
    v_from := v_before_at;
  else
    select max(d.sold_at) into v_from
    from data.daily_sales d
    where d.branch_id = v_branch and d.day = v_day and d.fuel_category_id = p_fuel
      and d.pump_id is not distinct from p_pump and d.sold_at < v_at
      and d.id is distinct from v_row.id;
  end if;
  v_from := least(coalesce(v_from, v_start), v_at);

  return jsonb_build_object(
    'day', v_day,
    'at', v_at,
    'today', v_day = v_today,
    'day_start', v_start,
    'has_meter', v_meter,
    'initial_meter', v_pump.initial_meter,
    'prev', case when v_meter then jsonb_build_object(
      'reading', coalesce(v_before_reading, v_pump.initial_meter, 0),
      'at', v_before_at,
      'kind', coalesce(v_before_kind, case when v_pump.initial_meter is not null then 'initial' else 'none' end)
    ) end,
    'next', case when v_meter and v_after_at is not null then jsonb_build_object(
      'reading', v_after_reading, 'at', v_after_at, 'kind', v_after_kind) end,
    'prices', private.daily_span_prices(p_fuel, p_pump, v_meter, v_from, v_at),
    -- Shu paytda yozuv bor (bir paytda ikkitasi bo'lmaydi)
    'taken', exists (
      select 1 from data.daily_sales d
      where d.branch_id = v_branch and d.fuel_category_id = p_fuel
        and d.pump_id is not distinct from p_pump and d.sold_at = v_at
        and d.id is distinct from v_row.id
    ),
    -- "Sotuvlar" bo'limida shu kunga shu yoqilg'idan yozilgan sotuv (ikki marta yozilmasin)
    'other_sales', (
      select jsonb_build_object(
        'count', count(*),
        'quantity', coalesce(sum(t.quantity), 0),
        'amount', coalesce(sum(t.amount), 0))
      from data.fuel_transactions t
      where t.branch_id = v_branch and t.fuel_category_id = p_fuel and t.voided_at is null
        and t.sold_at >= v_start and t.sold_at < private.tashkent_day_start(v_day + 1)
        and not exists (select 1 from data.daily_sales d where d.transaction_id = t.id)
    )
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Eski sana: qabul, rezervuar o'lchovi va inventarizatsiya — faqat Administrator / Rahbar
-- ────────────────────────────────────────────────────────────────────────────

-- Trigger argumenti — vaqt ustunining nomi. Qurilma, cron va server funksiyalari (current_user
-- authenticated emas) cheklanmaydi; o'tgan kunga yozuvni faqat rahbar qo'shadi yoki ko'chiradi.
create or replace function private.guard_past_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_new timestamptz := (to_jsonb(new) ->> tg_argv[0])::timestamptz;
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'UPDATE' and v_new is not distinct from (to_jsonb(old) ->> tg_argv[0])::timestamptz then
    return new;
  end if;
  if v_new is null
    or private.tashkent_date(v_new) >= private.tashkent_date(now())
    or private.kassa_manager()
    -- Sensor topgan qabul o'z vaqti bilan yoziladi — dalil bor
    or (tg_table_name = 'fuel_deliveries' and (to_jsonb(new) ->> 'refill_id') is not null)
  then
    return new;
  end if;
  raise exception 'ONLY_TODAY' using errcode = '42501';
end;
$$;

drop trigger if exists fuel_deliveries_past_guard on data.fuel_deliveries;
create trigger fuel_deliveries_past_guard before insert or update of delivered_at on data.fuel_deliveries
  for each row execute function private.guard_past_entry('delivered_at');
drop trigger if exists tank_readings_past_guard on data.tank_readings;
create trigger tank_readings_past_guard before insert or update of recorded_at on data.tank_readings
  for each row execute function private.guard_past_entry('recorded_at');
drop trigger if exists fuel_stock_counts_past_guard on data.fuel_stock_counts;
create trigger fuel_stock_counts_past_guard before insert or update of counted_at on data.fuel_stock_counts
  for each row execute function private.guard_past_entry('counted_at');

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Rezervuarda istalgan paytda qancha bo'lgan (tank_live bilan bir xil hisob, o'sha paytgacha)
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.tank_volume_at(p_tank_id uuid, p_at timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tank data.fuel_tanks%rowtype;
  v_at timestamptz := least(coalesce(p_at, now()), now());
  v_total numeric;
  v_share numeric;
  v_base numeric;
  v_base_at timestamptz;
  v_kind text;
  v_came numeric := 0;
  v_sold numeric := 0;
  v_raw numeric;
begin
  if not private.is_active_user() or not (private.can('fuel', 'view') or private.can('kassa', 'view')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_tank from data.fuel_tanks t
  where t.id = p_tank_id and t.branch_id = private.current_branch();
  if not found then
    raise exception 'TANK_NOT_FOUND' using errcode = '22023';
  end if;
  if v_tank.shape = 'cascade' then
    return null;
  end if;
  select sum(t.capacity) into v_total
  from data.fuel_tanks t
  where t.branch_id = v_tank.branch_id and t.fuel_category_id = v_tank.fuel_category_id
    and t.is_active and t.shape <> 'cascade';
  v_share := coalesce(v_tank.capacity / nullif(v_total, 0), 1);

  -- Shu paytdan OLDINGI oxirgi o'lchov
  select r.volume, r.recorded_at into v_base, v_base_at
  from data.tank_readings r
  where r.tank_id = p_tank_id and r.volume is not null and r.voided_at is null and r.recorded_at < v_at
  order by r.recorded_at desc, r.created_at desc
  limit 1;

  if v_base is not null then
    v_kind := 'reading';
    select coalesce(sum(d.quantity * case
        when d.tank_id = p_tank_id then 1
        when d.tank_id is null then v_share
        else 0 end), 0)
      into v_came
    from data.fuel_deliveries d
    where d.branch_id = v_tank.branch_id and d.voided_at is null
      and d.fuel_category_id = v_tank.fuel_category_id
      and d.delivered_at > v_base_at and d.delivered_at < v_at;
    select coalesce(sum(x.quantity * case
        when lt.id = p_tank_id then 1
        when lt.id is not null then 0
        else v_share end), 0)
      into v_sold
    from data.fuel_transactions x
    left join data.pumps p on p.id = x.pump_id
    left join data.fuel_tanks lt on lt.id = p.tank_id and lt.is_active
      and lt.fuel_category_id = x.fuel_category_id and lt.shape <> 'cascade'
    where x.branch_id = v_tank.branch_id and x.voided_at is null
      and x.fuel_category_id = v_tank.fuel_category_id
      and x.sold_at > v_base_at and x.sold_at < v_at;
    v_raw := v_base + v_came - v_sold;
  else
    if not exists (
      select 1 from data.fuel_deliveries d
      where d.branch_id = v_tank.branch_id and d.voided_at is null
        and d.fuel_category_id = v_tank.fuel_category_id and d.delivered_at < v_at
    ) and not exists (
      select 1 from data.fuel_stock_counts s
      where s.branch_id = v_tank.branch_id and s.voided_at is null
        and s.fuel_category_id = v_tank.fuel_category_id and s.counted_at < v_at
    ) then
      return jsonb_build_object('at', v_at, 'base', 'none', 'volume', null, 'percent', null);
    end if;
    v_kind := 'book';
    v_raw := private.fuel_book_stock(v_tank.fuel_category_id, v_at) * v_share;
  end if;

  return jsonb_build_object(
    'at', v_at,
    'base', v_kind,
    'base_volume', round(v_base, 3),
    'base_at', v_base_at,
    'came', round(v_came, 3),
    'sold', round(v_sold, 3),
    'volume', round(greatest(v_raw, 0), 3),
    'percent', round(greatest(v_raw, 0) / v_tank.capacity * 100, 1)
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 9. Ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.meter_point_before(uuid, timestamptz, uuid) from public, anon, authenticated;
revoke all on function private.meter_point_after(uuid, timestamptz, uuid) from public, anon, authenticated;
revoke all on function private.daily_span_prices(uuid, uuid, boolean, timestamptz, timestamptz, timestamptz)
  from public, anon, authenticated;
revoke all on function private.guard_past_entry() from public, anon, authenticated;

revoke all on function
  public.daily_sale_save(uuid, uuid, numeric, text, date, numeric, text, jsonb, boolean, uuid, timestamptz, numeric, boolean)
  from public, anon;
revoke all on function public.daily_sale_remove(uuid, text) from public, anon;
revoke all on function public.daily_entry_context(uuid, uuid, date, timestamptz, uuid) from public, anon;
revoke all on function public.tank_volume_at(uuid, timestamptz) from public, anon;
grant execute on function
  public.daily_sale_save(uuid, uuid, numeric, text, date, numeric, text, jsonb, boolean, uuid, timestamptz, numeric, boolean),
  public.daily_sale_remove(uuid, text),
  public.daily_entry_context(uuid, uuid, date, timestamptz, uuid),
  public.tank_volume_at(uuid, timestamptz)
  to authenticated, service_role;

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
