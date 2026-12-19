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
--     20261230120000_narx_tarixi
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
  if to_regprocedure('public.naqd_pul(date)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261229120000_naqd_pul.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.fuel_price_history(integer)') is not null then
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
-- A. V bosqich: NARX TARIXI (narx kun o'rtasida o'zgarsa ham to'g'ri hisob)
--   (manba: supabase/migrations/20261230120000_narx_tarixi.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- Migratsiya o'zi yozadigan qatorlar muhrda "system" bo'lib ko'rinsin
select set_config('app.via', 'system', true);

-- Vaqtinchalik yordamchi: mavjud funksiyaning bir qatorini almashtiradi (oxirida o'chiriladi)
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

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Jadvallar
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists data.fuel_price_changes (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  fuel_category_id uuid not null references data.fuel_categories (id) on delete cascade,
  -- Bo'sh — yoqilg'i turining birinchi narxi
  old_price numeric(14, 2) check (old_price is null or old_price >= 0),
  price numeric(14, 2) not null check (price >= 0),
  -- Yangi narx qachondan amal qiladi (sana va soat)
  starts_at timestamptz not null default now(),
  note text check (note is null or char_length(note) <= 300),
  created_by uuid references public.profiles (id) on delete set null,
  -- Qachon kiritilgan (starts_at oldinroq bo'lsa — keyin kiritilgan)
  created_at timestamptz not null default now(),
  -- Xato kiritilgan o'zgarish bekor qilinadi, izi qoladi
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles (id) on delete set null,
  cancel_reason text check (cancel_reason is null or char_length(cancel_reason) between 3 and 300)
);
comment on table data.fuel_price_changes is
  'Yoqilg''i narxi tarixi: eski va yangi narx, qaysi sana va soatdan, kim o''zgartirgan';

create unique index if not exists fuel_price_changes_at_key
  on data.fuel_price_changes (fuel_category_id, starts_at) where cancelled_at is null;
create index if not exists fuel_price_changes_branch_idx
  on data.fuel_price_changes (branch_id, starts_at desc);

-- Narx o'zgargan paytdagi kolonka holati
create table if not exists data.fuel_price_marks (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  change_id uuid not null references data.fuel_price_changes (id) on delete cascade,
  -- Bo'sh — kolonkasi yo'q yoqilg'i
  pump_id uuid references data.pumps (id) on delete cascade,
  -- meter — o'sha paytdagi ko'rsatkich; quantity / amount — shu paytgacha eski narxda sotilgani
  mode text not null check (mode in ('meter', 'quantity', 'amount')),
  value numeric(16, 3) not null check (value >= 0),
  -- manual — odam ko'rib yozgan; device — kolonka qurilmasi; estimate — vaqt bo'yicha taxmin
  source text not null default 'manual' check (source in ('manual', 'device', 'estimate')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table data.fuel_price_marks is
  'Narx o''zgargan paytdagi kolonka ko''rsatkichi (kunlik sotuv shu nuqtada ikki narxga bo''linadi)';
create unique index if not exists fuel_price_marks_pump_key
  on data.fuel_price_marks (change_id, pump_id) where pump_id is not null;
create unique index if not exists fuel_price_marks_fuel_key
  on data.fuel_price_marks (change_id) where pump_id is null;
create index if not exists fuel_price_marks_pump_idx
  on data.fuel_price_marks (pump_id) where pump_id is not null;
create index if not exists fuel_price_marks_branch_idx on data.fuel_price_marks (branch_id);

-- Faqat funksiyalar orqali o'qiladi va yoziladi (API'dan to'g'ridan-to'g'ri — yo'q)
alter table data.fuel_price_changes enable row level security;
alter table data.fuel_price_marks enable row level security;
revoke all on data.fuel_price_changes from public, anon, authenticated;
revoke all on data.fuel_price_marks from public, anon, authenticated;
drop policy if exists fuel_price_changes_only_branch on data.fuel_price_changes;
create policy fuel_price_changes_only_branch on data.fuel_price_changes
  as restrictive for all to authenticated
  using (branch_id = (select private.current_branch()))
  with check (branch_id = (select private.current_branch()));
drop policy if exists fuel_price_marks_only_branch on data.fuel_price_marks;
create policy fuel_price_marks_only_branch on data.fuel_price_marks
  as restrictive for all to authenticated
  using (branch_id = (select private.current_branch()))
  with check (branch_id = (select private.current_branch()));
insert into private.branch_tables (name, on_branch_delete) values
  ('fuel_price_changes', 'cascade'), ('fuel_price_marks', 'cascade')
on conflict (name) do nothing;

create or replace trigger fuel_price_marks_set_updated_at before update on data.fuel_price_marks
  for each row execute function private.set_updated_at();
-- Yangi narx audit jurnaliga "Yoqilg'i turlari" o'zgarishi bo'lib yoziladi (ikki marta yozilmasin);
-- bu yerda — faqat bekor qilish
create or replace trigger fuel_price_changes_audit after update or delete on data.fuel_price_changes
  for each row execute function private.write_audit_log();
create or replace trigger fuel_price_marks_audit after insert or update or delete on data.fuel_price_marks
  for each row execute function private.write_audit_log();

-- Muhr: narx tarixi ham zanjirga kiradi — bazada qo'lda o'zgartirilsa ko'rinadi
create or replace function private.ledger_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select private.void_tables()
    || array['credit_entries', 'pay_items', 'fuel_categories', 'banks', 'daily_sales', 'cash_counts',
      'fuel_price_changes', 'fuel_price_marks']::text[]
$$;
drop trigger if exists zz_fuel_price_changes_ledger on data.fuel_price_changes;
create trigger zz_fuel_price_changes_ledger after insert or update or delete on data.fuel_price_changes
  for each row execute function private.ledger_trigger();
drop trigger if exists zz_fuel_price_marks_ledger on data.fuel_price_marks;
create trigger zz_fuel_price_marks_ledger after insert or update or delete on data.fuel_price_marks
  for each row execute function private.ledger_trigger();

-- Kunlik yozuv: narx bo'yicha qismlar. Ustunlar bo'sh (null) bo'lishi SHART — muhr (row_seal)
-- bo'sh qiymatlarni hisobga olmaydi, shuning uchun eski qatorlarning muhri buzilmaydi.
alter table data.daily_sales add column if not exists parts jsonb;
alter table data.daily_sales add column if not exists manual_price boolean;
alter table data.daily_sales drop constraint if exists daily_sales_parts_check;
alter table data.daily_sales add constraint daily_sales_parts_check
  check (parts is null or jsonb_typeof(parts) = 'array');
comment on column data.daily_sales.parts is
  'Narx bo''yicha qismlar: [{price, from_at, to_at, from, to, quantity, amount, source}]';
comment on column data.daily_sales.manual_price is
  'true — narxni rahbar qo''lda yozgan (hammasi bitta narxda)';
comment on column data.daily_sales.unit_price is
  '1 birlik narxi; kun ichida narx o''zgargan bo''lsa — o''rtacha narx (summa ÷ miqdor)';

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Narx o'zgarsa — o'zi yoziladi
-- ────────────────────────────────────────────────────────────────────────────

create or replace function private.fuel_price_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old numeric := case when tg_op = 'UPDATE' then old.price_per_unit end;
begin
  if tg_op = 'UPDATE' and new.price_per_unit is not distinct from old.price_per_unit then
    return null;
  end if;
  -- Bekor qilishda (fuel_price_cancel) eski narx qaytadi — yangi o'zgarish emas
  if coalesce(current_setting('app.price_skip', true), '') = 'on' then
    return null;
  end if;
  insert into data.fuel_price_changes (
    branch_id, fuel_category_id, old_price, price, starts_at, note, created_by
  )
  values (
    new.branch_id, new.id, v_old, new.price_per_unit,
    coalesce(nullif(current_setting('app.price_at', true), '')::timestamptz, now()),
    nullif(current_setting('app.price_note', true), ''),
    auth.uid()
  )
  on conflict (fuel_category_id, starts_at) where cancelled_at is null
    do update set price = excluded.price;
  return null;
end;
$$;
drop trigger if exists fuel_categories_price_log on data.fuel_categories;
create trigger fuel_categories_price_log after insert or update of price_per_unit on data.fuel_categories
  for each row execute function private.fuel_price_log();

-- Avvalgi narxlar: audit jurnalidan tiklanadi (faqat tarixi hali yo'q yoqilg'ilarga, bir marta)
do $backfill$
declare
  f record;
  a record;
  v_last numeric;
begin
  for f in
    select c.id, c.branch_id, c.price_per_unit, c.created_at from data.fuel_categories c
    where not exists (select 1 from data.fuel_price_changes h where h.fuel_category_id = c.id)
    order by c.created_at, c.id
  loop
    v_last := null;
    for a in
      select l.occurred_at, l.actor_id,
        (l.old_data ->> 'price_per_unit')::numeric as old_price,
        (l.new_data ->> 'price_per_unit')::numeric as price
      from public.audit_logs l
      where l.table_name = 'fuel_categories' and l.record_id = f.id::text
        and l.action in ('insert', 'update') and l.new_data ->> 'price_per_unit' is not null
        and (l.old_data ->> 'price_per_unit')::numeric
          is distinct from (l.new_data ->> 'price_per_unit')::numeric
      order by l.occurred_at, l.id
    loop
      insert into data.fuel_price_changes
        (branch_id, fuel_category_id, old_price, price, starts_at, created_by, created_at)
      values (
        f.branch_id, f.id, a.old_price, a.price, a.occurred_at,
        (select p.id from public.profiles p where p.id = a.actor_id), a.occurred_at
      )
      on conflict (fuel_category_id, starts_at) where cancelled_at is null
        do update set price = excluded.price;
      v_last := a.price;
    end loop;
    -- Jurnalda yo'q (yoki oxirgisi boshqacha) — hozirgi narx alohida yozuv bo'ladi
    if v_last is distinct from f.price_per_unit then
      insert into data.fuel_price_changes
        (branch_id, fuel_category_id, old_price, price, starts_at)
      values (
        f.branch_id, f.id, v_last, f.price_per_unit,
        case when v_last is null then f.created_at else now() end
      )
      on conflict (fuel_category_id, starts_at) where cancelled_at is null
        do update set price = excluded.price;
    end if;
  end loop;
end
$backfill$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Yordamchilar: o'sha paytdagi narx va narx bo'yicha qismlar
-- ────────────────────────────────────────────────────────────────────────────

-- Berilgan paytda amal qilgan narx. Tarixdan oldingi vaqt uchun — birinchi ma'lum narx.
create or replace function private.fuel_price_at(p_fuel uuid, p_at timestamptz)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (
      select h.price from data.fuel_price_changes h
      where h.fuel_category_id = p_fuel and h.cancelled_at is null and h.starts_at <= p_at and h.price > 0
      order by h.starts_at desc limit 1
    ),
    (
      select coalesce(nullif(h.old_price, 0), h.price) from data.fuel_price_changes h
      where h.fuel_category_id = p_fuel and h.cancelled_at is null and h.price > 0
      order by h.starts_at limit 1
    ),
    (select c.price_per_unit from data.fuel_categories c where c.id = p_fuel)
  )
$$;

-- (p_from, p_to] oralig'idagi narxlar: birinchi qator — boshlanishdagi narx (change_id bo'sh),
-- keyingilari — har bir o'zgarish. Narxi amalda o'zgarmagan qadamlar tashlab yuboriladi.
create or replace function private.fuel_price_steps(p_fuel uuid, p_from timestamptz, p_to timestamptz)
returns table (change_id uuid, starts_at timestamptz, old_price numeric, price numeric)
language sql
stable
security definer
set search_path = ''
as $$
  with raw as (
    select null::uuid as id, p_from as at, private.fuel_price_at(p_fuel, p_from) as price
    union all
    select h.id, h.starts_at, h.price from data.fuel_price_changes h
    where h.fuel_category_id = p_fuel and h.cancelled_at is null and h.price > 0
      and h.starts_at > p_from and h.starts_at <= p_to
  ),
  marked as (
    select r.id, r.at, r.price, lag(r.price) over (order by r.at, r.id nulls first) as was from raw r
  )
  select m.id, m.at, m.was, m.price from marked m
  where m.id is null or m.price is distinct from m.was
  order by m.at, m.id nulls first
$$;

-- Kolonkaning oldingi ko'rsatkichi QACHON olingan (daily_prev_meter bilan bir xil yozuv);
-- hali kiritilmagan bo'lsa — null
create or replace function private.daily_prev_at(
  p_pump uuid, p_day date, p_before timestamptz, p_exclude uuid
)
returns timestamptz
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(
    (
      select max(t.sold_at) from data.fuel_transactions t
      where t.pump_id = p_pump and t.meter_end is not null and t.voided_at is null
        and t.sold_at < p_before and t.id is distinct from p_exclude
    ),
    -- 0 litr bilan yopilgan kunda sotuv yozuvi yo'q, lekin ko'rsatkich olingan
    (select max(d.sold_at) from data.daily_sales d where d.pump_id = p_pump and d.day < p_day)
  )
$$;

-- Kolonka qurilmasining shu paytdagi ko'rsatkichi (oldingi va keyingi 15 daqiqadagi eng yaqini)
create or replace function private.pump_meter_near(p_pump uuid, p_at timestamptz)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select r.meter_total from data.pump_readings r
  where r.pump_id = p_pump and r.source = 'device' and r.meter_total is not null
    and r.recorded_at between p_at - interval '15 minutes' and p_at + interval '15 minutes'
  order by abs(extract(epoch from r.recorded_at - p_at)) limit 1
$$;

-- Narx o'zgargan paytdagi ko'rsatkichni yozadi (bo'lsa — yangilaydi). Boshqa odam yozganini
-- faqat rahbar o'zgartiradi.
create or replace function private.price_mark_put(
  p_change uuid, p_pump uuid, p_mode text, p_value numeric, p_source text, p_manager boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_change data.fuel_price_changes%rowtype;
  v_mark data.fuel_price_marks%rowtype;
  v_value numeric := round(p_value, case when p_mode = 'amount' then 2 else 3 end);
  v_source text := case when p_source in ('manual', 'device', 'estimate') then p_source else 'manual' end;
begin
  if v_value is null or v_value < 0 or v_value > 99999999999 then
    raise exception 'MARK_RANGE' using errcode = '22023';
  end if;
  select * into v_change from data.fuel_price_changes h
  where h.id = p_change and h.branch_id = private.current_branch() and h.cancelled_at is null
  for share;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  select * into v_mark from data.fuel_price_marks m
  where m.change_id = p_change and m.pump_id is not distinct from p_pump
  for update;
  if found then
    if v_mark.value = v_value and v_mark.mode = p_mode then
      return;
    end if;
    if not p_manager and v_mark.created_by is distinct from auth.uid() then
      raise exception 'MARK_LOCKED' using errcode = '42501';
    end if;
    update data.fuel_price_marks
    set mode = p_mode, value = v_value, source = v_source, created_by = auth.uid()
    where id = v_mark.id;
  else
    insert into data.fuel_price_marks (branch_id, change_id, pump_id, mode, value, source, created_by)
    values (v_change.branch_id, p_change, p_pump, p_mode, v_value, v_source, auth.uid());
  end if;
end;
$$;

-- Ko'rsatkichni alohida yozishdagi tekshiruvlar: kolonka shu yoqilg'inikimi, ko'rsatkich oldingi
-- va keyingi ko'rsatkichlar orasidami, kunlik yozuv hali qulflanmaganmi
create or replace function private.price_mark_check(
  p_change uuid, p_pump uuid, p_mode text, p_value numeric
)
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
  -- Shu paytni o'z ichiga olgan kunlik yozuv qulflangan — hisob yopilgan
  if exists (
    select 1 from data.daily_sales d
    where d.fuel_category_id = v_change.fuel_category_id and d.pump_id is not distinct from p_pump
      and d.is_locked and d.sold_at >= v_change.starts_at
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
-- 4. Narxni o'zgartirish, bekor qilish, ko'rsatkichni yozish, tarix
-- ────────────────────────────────────────────────────────────────────────────

-- Yangi narx. p_at — qaysi sana va soatdan (bo'sh — hozir; oldinroq bo'lishi mumkin, kelajakda —
-- yo'q). p_marks — shu paytdagi ko'rsatkichlar: [{pump_id, mode, value, source}] (ixtiyoriy).
create or replace function public.fuel_price_set(
  p_fuel uuid,
  p_price numeric,
  p_at timestamptz default null,
  p_note text default null,
  p_marks jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fuel data.fuel_categories%rowtype;
  v_price numeric := round(p_price, 2);
  v_at timestamptz := coalesce(p_at, now());
  v_id uuid;
  v_later integer;
  v_item record;
begin
  if not private.is_active_user() or not private.can('fuel', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select * into v_fuel from data.fuel_categories c
  where c.id = p_fuel and c.branch_id = private.current_branch()
  for update;
  if not found then
    raise exception 'FUEL_NOT_FOUND' using errcode = '22023';
  end if;
  if v_price is null or v_price <= 0 or v_price > 100000000 then
    raise exception 'NO_PRICE' using errcode = '22023';
  end if;
  if v_price = v_fuel.price_per_unit then
    raise exception 'PRICE_SAME' using errcode = '22023';
  end if;
  -- Telefon yoki kompyuter soati biroz oldinda bo'lishi mumkin
  if v_at > now() + interval '2 minutes' then
    raise exception 'TIME_IN_FUTURE' using errcode = '22023';
  end if;
  v_at := least(v_at, now());
  if v_at < now() - interval '31 days' then
    raise exception 'PRICE_TOO_OLD' using errcode = '22023';
  end if;
  -- Narxlar faqat ketma-ket yoziladi: bu vaqtdan keyin boshqa o'zgarish bo'lmasin
  if exists (
    select 1 from data.fuel_price_changes h
    where h.fuel_category_id = p_fuel and h.cancelled_at is null and h.starts_at >= v_at
  ) then
    raise exception 'PRICE_ORDER' using errcode = '22023';
  end if;
  -- Qulflangan kunlik yozuv eski narxda hisoblangan — uning ichiga yangi narx qo'shilmaydi
  if exists (
    select 1 from data.daily_sales d
    where d.fuel_category_id = p_fuel and d.is_locked and d.sold_at > v_at
  ) then
    raise exception 'PRICE_AFTER_LOCK' using errcode = '22023';
  end if;

  perform set_config('app.price_at', v_at::text, true);
  perform set_config('app.price_note', left(btrim(coalesce(p_note, '')), 300), true);
  update data.fuel_categories set price_per_unit = v_price where id = p_fuel;
  perform set_config('app.price_at', '', true);
  perform set_config('app.price_note', '', true);

  select h.id into v_id from data.fuel_price_changes h
  where h.fuel_category_id = p_fuel and h.cancelled_at is null
  order by h.starts_at desc limit 1;

  if p_marks is not null and jsonb_typeof(p_marks) = 'array' then
    for v_item in
      select (x.value ->> 'pump_id')::uuid as pump_id, x.value ->> 'mode' as mode,
        (x.value ->> 'value')::numeric as value, x.value ->> 'source' as source
      from jsonb_array_elements(p_marks) x
    loop
      perform private.price_mark_check(v_id, v_item.pump_id, v_item.mode, v_item.value);
      perform private.price_mark_put(v_id, v_item.pump_id, v_item.mode, v_item.value, v_item.source, true);
    end loop;
  end if;

  -- Shu vaqtdan keyin eski narxda yozilgan (kunlik bo'lmagan) sotuvlar — ular o'zgarmaydi
  select count(*) into v_later from data.fuel_transactions t
  where t.fuel_category_id = p_fuel and t.voided_at is null and t.sold_at > v_at
    and t.unit_price <> v_price
    and not exists (select 1 from data.daily_sales d where d.transaction_id = t.id);

  return jsonb_build_object('id', v_id, 'fuel_category_id', p_fuel, 'old_price', v_fuel.price_per_unit,
    'price', v_price, 'starts_at', v_at, 'later_sales', v_later);
end;
$$;

-- Xato kiritilgan oxirgi narxni bekor qilish: oldingi narx qaytadi. Shu vaqtdan keyin savdo
-- yozilgan bo'lsa — bekor qilinmaydi (to'g'ri narx yangi o'zgarish bo'lib kiritiladi).
create or replace function public.fuel_price_cancel(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row data.fuel_price_changes%rowtype;
  v_fuel uuid;
begin
  if not private.is_active_user() or not private.can('fuel', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  -- Avval yoqilg'i qatori band qilinadi (fuel_price_set va daily_sale_save bilan bir xil tartib)
  select h.fuel_category_id into v_fuel from data.fuel_price_changes h
  where h.id = p_id and h.branch_id = private.current_branch();
  perform 1 from data.fuel_categories c where c.id = v_fuel for update;
  select * into v_row from data.fuel_price_changes h
  where h.id = p_id and h.branch_id = private.current_branch() and h.cancelled_at is null
  for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  if coalesce(v_row.old_price, 0) <= 0 or exists (
    select 1 from data.fuel_price_changes h
    where h.fuel_category_id = v_fuel and h.cancelled_at is null and h.starts_at > v_row.starts_at
  ) then
    raise exception 'PRICE_ORDER' using errcode = '22023';
  end if;
  if exists (
    select 1 from data.daily_sales d
    where d.fuel_category_id = v_fuel and d.sold_at >= v_row.starts_at
  ) or exists (
    select 1 from data.fuel_transactions t
    where t.fuel_category_id = v_fuel and t.voided_at is null and t.sold_at >= v_row.starts_at
  ) or exists (
    select 1 from data.credit_entries e
    where e.fuel_category_id = v_fuel and e.type = 'sale' and e.cancelled_at is null
      and e.happened_at >= v_row.starts_at
  ) then
    raise exception 'PRICE_USED' using errcode = '22023';
  end if;
  update data.fuel_price_changes
  set cancelled_at = now(), cancelled_by = auth.uid(), cancel_reason = left(btrim(p_reason), 300)
  where id = p_id;
  perform set_config('app.price_skip', 'on', true);
  update data.fuel_categories set price_per_unit = v_row.old_price where id = v_fuel;
  perform set_config('app.price_skip', '', true);
end;
$$;

-- Narx o'zgargan paytdagi ko'rsatkichni darhol yozib qo'yish (smenadagi kassir yoki rahbar) —
-- kun oxirida kunlik sotuv shu raqam bilan o'zi bo'linadi
create or replace function public.fuel_price_mark_save(
  p_change uuid,
  p_pump uuid,
  p_value numeric,
  p_mode text default 'meter',
  p_source text default 'manual'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_manager boolean := private.kassa_manager() or private.can('fuel', 'edit');
begin
  if not private.is_active_user() or not (v_manager or private.can('kassa', 'create')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not v_manager and not exists (select 1 from private.kassa_shift()) then
    raise exception 'NOT_ON_SHIFT' using errcode = '42501';
  end if;
  if p_value is null then
    raise exception 'MARK_RANGE' using errcode = '22023';
  end if;
  perform private.price_mark_check(p_change, p_pump, p_mode, p_value);
  perform private.price_mark_put(p_change, p_pump, p_mode, p_value, p_source, v_manager);
end;
$$;

-- Narxlar tarixi (eng yangisi birinchi) va narx oynasi uchun kolonkalarning oxirgi ko'rsatkichi.
-- Hamma xodim ko'radi; kim o'zgartirgani — yoqilg'i yoki kassa bo'limini ko'radiganlarga.
create or replace function public.fuel_price_history(p_limit integer default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_branch uuid := private.current_branch();
  v_names boolean := private.can('fuel', 'view') or private.can('kassa', 'view');
begin
  if not private.is_active_user() or private.user_role() is null then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'can_edit', private.can('fuel', 'edit'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', h.id, 'fuel_category_id', h.fuel_category_id, 'old_price', h.old_price, 'price', h.price,
        'starts_at', h.starts_at, 'created_at', h.created_at,
        'note', case when v_names then h.note end,
        'by_name', case when v_names then (
          select nullif(p.full_name, '') from public.profiles p where p.id = h.created_by) end,
        'cancelled_at', h.cancelled_at,
        'cancel_reason', case when v_names then h.cancel_reason end,
        'is_last', h.cancelled_at is null and not exists (
          select 1 from data.fuel_price_changes n
          where n.fuel_category_id = h.fuel_category_id and n.cancelled_at is null
            and n.starts_at > h.starts_at)
      ) order by h.starts_at desc, h.created_at desc)
      from (
        select x.* from data.fuel_price_changes x where x.branch_id = v_branch
        order by x.starts_at desc, x.created_at desc
        limit least(greatest(coalesce(p_limit, 100), 1), 500)
      ) h
    ), '[]'::jsonb),
    'pumps', case when v_names then coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'fuel_category_id', p.fuel_category_id, 'has_meter', p.has_meter,
        'last_meter', case when p.has_meter then private.daily_prev_meter(p.id, now(), null) end,
        'device_meter', (
          select r.meter_total from data.pump_readings r
          where r.pump_id = p.id and r.source = 'device' and r.meter_total is not null
            and r.recorded_at > now() - interval '15 minutes'
          order by r.recorded_at desc limit 1)
      ) order by p.sort_order, p.name)
      from data.pumps p where p.branch_id = v_branch and p.is_active
    ), '[]'::jsonb) else '[]'::jsonb end
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Kunlik sotuv: saqlash (narx bo'yicha qismlar bilan)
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

-- Yangi parametrlar qo'shilgani uchun eski ko'rinishi o'chiriladi (API ikkalasidan birini
-- tanlay olmay qolmasin). Eski sayt 7 ta parametr bilan chaqirsa ham ishlaydi.
drop function if exists public.daily_sale_save(uuid, uuid, numeric, text, date, numeric, text);

-- Kunlik yozuvni saqlaydi va darhol qulflaydi. Qaytaradi: saqlangan qator.
--   p_pump_id   — kolonka (bo'sh — kolonkasi yo'q yoqilg'i);
--   p_value     — hisoblagichli kolonkada hozirgi ko'rsatkich, aks holda litr yoki so'm
--                 (narx o'zgargan bo'lsa — oxirgi o'zgarishdan keyin sotilgani);
--   p_mode      — 'quantity' yoki 'amount' (hisoblagichli kolonkada — bo'sh yoki 'meter');
--   p_day       — kun (bo'sh — bugun; o'tgan kun — faqat Administrator / Rahbar);
--   p_unit_price — boshqa narx, hammasi shu narxda (faqat Administrator / Rahbar);
--   p_marks     — narx o'zgargan paytdagi ko'rsatkichlar: [{change_id, value, mode, source}];
--   p_until_now — qayta kiritishda: ko'rsatkich hozirgi (saqlangandan keyingi sotuv ham kiradi).
create or replace function public.daily_sale_save(
  p_fuel_category_id uuid,
  p_pump_id uuid default null,
  p_value numeric default null,
  p_mode text default null,
  p_day date default null,
  p_unit_price numeric default null,
  p_note text default null,
  p_marks jsonb default null,
  p_until_now boolean default false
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
  v_qty numeric := 0;
  v_amount numeric := 0;
  v_at timestamptz;
  v_from timestamptz;
  v_tx uuid;
  v_note text := left(nullif(btrim(coalesce(p_note, '')), ''), 300);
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
    v_prev := v_row.prev_reading;
    v_from := private.daily_prev_at(v_row.pump_id, v_day, v_row.sold_at, v_row.transaction_id);
    -- Odatda raqam tuzatiladi — vaqti o'sha-o'sha; hozirgi ko'rsatkich bo'lsa — vaqti ham hozirgi
    v_at := case when coalesce(p_until_now, false) and v_day = v_today then now() else v_row.sold_at end;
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
      v_from := private.daily_prev_at(p_pump_id, v_day, v_at, null);
    end if;
    if p_unit_price is null and coalesce(v_price_now, 0) <= 0 then
      raise exception 'NO_PRICE' using errcode = '22023';
    end if;
  end if;
  -- Hisoblagichda — oldingi ko'rsatkich olingan paytdan beri; aks holda — shu kunning o'zi
  if v_mode <> 'meter' or v_from is null then
    v_from := least(private.tashkent_day_start(v_day), v_at);
  end if;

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
      unit_price, amount, parts, manual_price, sold_at, transaction_id, shift_id, employee_id, note,
      is_locked, locked_at, locked_by, created_by
    )
    values (
      v_branch, v_day, p_fuel_category_id, p_pump_id, v_mode, v_prev, v_curr, v_qty,
      v_price, v_amount, v_parts, nullif(v_manual, false), v_at, v_tx, v_shift_id, v_employee, v_note,
      true, now(), auth.uid(), auth.uid()
    )
    returning * into v_row;
  end if;

  return private.daily_sale_json(v_row, true);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Sahifa uchun: har qatorda narx o'zgarishlari
-- ────────────────────────────────────────────────────────────────────────────

-- Qatorni kiritishda kerak bo'ladigan narx o'zgarishlari.
-- later — yozuv saqlangandan KEYIN o'zgargan: qulflangan yozuvda ko'rsatkich ertangi hisob uchun
-- yozib qo'yiladi; qulfi ochilganda — "hozirgi ko'rsatkich" tanlansa shu yozuvga kiradi.
create or replace function private.daily_line_prices(
  p_fuel uuid, p_pump uuid, p_meter boolean, p_day date, p_at timestamptz, p_row data.daily_sales
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today boolean := p_day = private.tashkent_date(now());
  v_end timestamptz := coalesce(p_row.sold_at, p_at);
  v_from timestamptz;
  v_to timestamptz := v_end;
begin
  if p_row.id is not null and v_today then
    v_to := now();
  end if;
  if p_row.id is not null and p_row.is_locked then
    if not v_today or not p_meter then
      return null;
    end if;
    v_from := p_row.sold_at;
  else
    if p_meter then
      v_from := private.daily_prev_at(p_pump, p_day, v_end, p_row.transaction_id);
    end if;
    v_from := coalesce(v_from, least(private.tashkent_day_start(p_day), v_end));
  end if;
  return (
    select jsonb_build_object(
      'prev_at', v_from,
      'until', v_end,
      'base_price', max(x.price) filter (where x.change_id is null),
      'changes', coalesce(jsonb_agg(jsonb_build_object(
        'id', x.change_id, 'starts_at', x.starts_at, 'old_price', x.old_price, 'price', x.price,
        'later', p_row.id is not null and x.starts_at > p_row.sold_at,
        'device', case when p_meter then private.pump_meter_near(p_pump, x.starts_at) end,
        'mark', case when m.id is not null then jsonb_build_object(
          'mode', m.mode, 'value', m.value, 'source', m.source,
          'mine', coalesce(m.created_by = auth.uid(), false),
          'by_name', (select nullif(p.full_name, '') from public.profiles p where p.id = m.created_by),
          'at', m.updated_at) end
      ) order by x.starts_at) filter (where x.change_id is not null), '[]'::jsonb)
    )
    from private.fuel_price_steps(p_fuel, v_from, v_to) x
    left join data.fuel_price_marks m
      on m.change_id = x.change_id and m.pump_id is not distinct from p_pump
  );
end;
$$;

-- Kiritish qatorlari: har faol kolonka (va shu kuni yozuvi bor kolonka), kolonkasi yo'q har faol
-- yoqilg'i. Har birida — oldingi ko'rsatkich, narx o'zgarishlari va (bo'lsa) shu kunning yozuvi.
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
      -- Oldingi ko'rsatkichdan beri narx qachon va qanchaga o'zgargan
      'prices', private.daily_line_prices(
        l.fuel_category_id, l.pump_id, l.has_meter, p_day, s.at, l.rec),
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

-- Shu kundagi narx o'zgarishlari (hamma yoqilg'i) — sahifada "14:30 da 4 000 → 4 300"
create or replace function private.day_price_changes(p_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', h.id, 'fuel_category_id', h.fuel_category_id, 'old_price', h.old_price, 'price', h.price,
    'starts_at', h.starts_at,
    'by_name', (select nullif(p.full_name, '') from public.profiles p where p.id = h.created_by)
  ) order by h.starts_at), '[]'::jsonb)
  from data.fuel_price_changes h
  where h.branch_id = private.current_branch() and h.cancelled_at is null and h.old_price > 0
    and h.starts_at >= private.tashkent_day_start(p_day)
    and h.starts_at < private.tashkent_day_start(p_day + 1)
$$;

-- kunlik_sotuv javobiga: shu kungi narx o'zgarishlari va narxni o'zgartira oladimi
select private.patch_function(
  'public.kunlik_sotuv(date)',
  '''lines'', private.daily_lines(v_day),',
  '''lines'', private.daily_lines(v_day),' || chr(10)
    || '    ''price_changes'', private.day_price_changes(v_day),' || chr(10)
    || '    ''can_price'', private.can(''fuel'', ''edit''),'
);

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Boshqa savdo yo'llari ham o'sha paytdagi narx bilan
-- ────────────────────────────────────────────────────────────────────────────

-- Mashina bo'yicha sotuv: o'tgan vaqtga (yoki internetsiz) kiritilgani — o'sha paytdagi narxda
select private.patch_function(
  'public.save_vehicle_sale(uuid, timestamptz, text, public.vehicle_type, uuid, numeric, numeric, public.payment_method, text)',
  'select c.price_per_unit, c.is_active into v_price, v_active',
  'select coalesce(private.fuel_price_at(c.id, p_recorded_at), c.price_per_unit), c.is_active into v_price, v_active'
);

-- Kolonka savdosi: qurilma ko'rsatgan hajm soatiga bir marta (va yarim tundan oldin) savdoga
-- yoziladi. Kassir qo'lda yozgan bo'lsa, faqat undan keyingi qismi qo'shiladi. Narx o'zgargan
-- bo'lsa — har bir narxga alohida yozuv.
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
  v_from timestamptz;
  v_meter numeric;
  v_end numeric;
  v_next numeric;
  v_qty numeric;
  p record;
  s record;
begin
  select m.since into v_since from public.work_modes m where m.area = 'pump_sales' and m.mode = 'auto';
  if not found then
    return 0;
  end if;
  for p in
    select x.* from public.pumps x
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
    v_meter := null;
    v_next := null;
    if p.has_meter then
      select t.meter_end into v_meter from public.fuel_transactions t
      where t.pump_id = p.id and t.meter_end is not null order by t.sold_at desc, t.created_at desc limit 1;
      v_meter := coalesce(v_meter, p.initial_meter);
      select round(r.meter_total, 3) into v_end from public.pump_readings r
      where r.pump_id = p.id and r.source = 'device' and r.meter_total is not null and r.recorded_at >= v_since
      order by r.recorded_at desc limit 1;
      if v_end is null or v_end <= v_meter then
        continue;
      end if;
    end if;
    v_from := greatest(v_since, coalesce(v_last_at, v_since));
    -- Har qadam: shu narx qachongacha amal qildi (oxirgisi — hozirgacha)
    for s in
      select x.price, x.starts_at,
        lead(x.starts_at) over (order by x.starts_at, x.change_id nulls first) as ends_at,
        lead(x.change_id) over (order by x.starts_at, x.change_id nulls first) as next_change
      from private.fuel_price_steps(p.fuel_category_id, v_from, now()) x
      order by x.starts_at, x.change_id nulls first
    loop
      if p.has_meter then
        -- O'zgargan paytdagi ko'rsatkich: yozib qo'yilgani yoki qurilmaning undan oldingi oxirgisi
        v_next := case when s.ends_at is null then v_end else coalesce(
          (select mk.value from data.fuel_price_marks mk
            where mk.change_id = s.next_change and mk.pump_id = p.id),
          (select round(r.meter_total, 3) from public.pump_readings r
            where r.pump_id = p.id and r.source = 'device' and r.meter_total is not null
              and r.recorded_at >= v_since and r.recorded_at <= s.ends_at
            order by r.recorded_at desc limit 1),
          v_meter) end;
        v_next := least(greatest(v_next, v_meter), v_end);
        v_qty := v_next - v_meter;
      else
        select round(sum(r.volume), 3) into v_qty from public.pump_readings r
        where r.pump_id = p.id and r.source = 'device' and r.volume > 0
          and r.recorded_at > s.starts_at and r.recorded_at <= coalesce(s.ends_at, now());
      end if;
      if v_qty is null or v_qty <= 0 then
        continue;
      end if;
      insert into public.fuel_transactions (
        fuel_category_id, quantity, unit_price, amount, payment_method, sold_at, pump_id,
        meter_start, meter_end, source
      )
      values (
        p.fuel_category_id, v_qty, s.price, round(v_qty * s.price, 2), 'mixed',
        coalesce(s.ends_at - interval '1 second', now()), p.id,
        case when p.has_meter then v_meter end, case when p.has_meter then v_next end, 'device'
      );
      v_meter := v_next;
      v_count := v_count + 1;
    end loop;
  end loop;
  return v_count;
end;
$$;

drop function private.patch_function(text, text, text);

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.fuel_price_log() from public, anon, authenticated;
revoke all on function private.price_mark_put(uuid, uuid, text, numeric, text, boolean)
  from public, anon, authenticated;
revoke all on function private.price_mark_check(uuid, uuid, text, numeric) from public, anon, authenticated;
revoke all on function private.fuel_price_steps(uuid, timestamptz, timestamptz)
  from public, anon, authenticated;
revoke all on function private.daily_prev_at(uuid, date, timestamptz, uuid) from public, anon, authenticated;
revoke all on function private.pump_meter_near(uuid, timestamptz) from public, anon, authenticated;
revoke all on function private.daily_line_prices(uuid, uuid, boolean, date, timestamptz, data.daily_sales)
  from public, anon, authenticated;
revoke all on function private.fuel_price_at(uuid, timestamptz) from public, anon;
revoke all on function private.day_price_changes(date) from public, anon;
-- Ularni odamning o'z nomidan ishlaydigan funksiyalar (save_vehicle_sale, kunlik_sotuv) chaqiradi
grant execute on function private.fuel_price_at(uuid, timestamptz), private.day_price_changes(date)
  to authenticated, service_role;

revoke all on function public.daily_sale_save(uuid, uuid, numeric, text, date, numeric, text, jsonb, boolean)
  from public, anon;
revoke all on function public.fuel_price_set(uuid, numeric, timestamptz, text, jsonb) from public, anon;
revoke all on function public.fuel_price_cancel(uuid, text) from public, anon;
revoke all on function public.fuel_price_mark_save(uuid, uuid, numeric, text, text) from public, anon;
revoke all on function public.fuel_price_history(integer) from public, anon;
grant execute on function
  public.daily_sale_save(uuid, uuid, numeric, text, date, numeric, text, jsonb, boolean),
  public.fuel_price_set(uuid, numeric, timestamptz, text, jsonb), public.fuel_price_cancel(uuid, text),
  public.fuel_price_mark_save(uuid, uuid, numeric, text, text), public.fuel_price_history(integer)
  to authenticated, service_role;

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
