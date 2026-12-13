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
--     20261227120000_kassa_xarajat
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
  if (select 1 from pg_proc where oid = to_regprocedure('private.ai_snapshot_one(text, date)') and prosrc like '%= q.plate%') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261226120000_moslik.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.expense_receipt(uuid)') is not null then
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
-- A. S bosqich: kassir paneli va xarajatlar
--   (manba: supabase/migrations/20261227120000_kassa_xarajat.sql)
-- ════════════════════════════════════════════════════════════════════════════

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
-- 1. Kunlik savdo: miqdor YOKI summa
-- ────────────────────────────────────────────────────────────────────────────

-- Yangi parametr qo'shilgani uchun eski ko'rinishi o'chiriladi (API ikkalasidan birini
-- tanlay olmay qolmasin)
drop function if exists public.record_daily_sale(uuid, numeric, uuid, numeric, date, numeric, text);

create or replace function public.record_daily_sale(
  p_fuel_category_id uuid,
  p_quantity numeric default null,
  p_pump_id uuid default null,
  p_meter_end numeric default null,
  p_day date default null,
  p_unit_price numeric default null,
  p_note text default null,
  -- Summa (so'm): berilsa miqdor = summa ÷ narx, summa aynan shu qoladi
  p_amount numeric default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_day date := coalesce(p_day, private.tashkent_date(now()));
  v_manager boolean := private.can('kassa', 'edit');
  v_at timestamptz;
  v_price numeric;
  v_active boolean;
  v_pump public.pumps%rowtype;
  v_start numeric;
  v_end numeric;
  v_last_at timestamptz;
  v_qty numeric;
  v_amount numeric;
  v_id uuid;
begin
  if not private.can('kassa', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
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
  if p_amount is not null and (p_quantity is not null or p_meter_end is not null) then
    raise exception 'QUANTITY_OR_AMOUNT' using errcode = '22023';
  end if;
  v_at := case
    when v_day = v_today then now()
    else private.tashkent_day_start(v_day + 1) - interval '1 minute'
  end;

  select c.price_per_unit, c.is_active into v_price, v_active
  from public.fuel_categories c
  where c.id = p_fuel_category_id;
  if not found then
    raise exception 'FUEL_NOT_FOUND' using errcode = '22023';
  end if;
  if not v_active then
    raise exception 'FUEL_INACTIVE' using errcode = '22023';
  end if;
  v_price := round(coalesce(p_unit_price, v_price), 2);
  if v_price is null or v_price <= 0 then
    raise exception 'NO_PRICE' using errcode = '22023';
  end if;

  if p_pump_id is not null then
    -- Bir vaqtda ikki kishi bitta kolonkani kiritsa, navbat bilan ishlanadi
    select * into v_pump from public.pumps p where p.id = p_pump_id for update;
    if not found or not v_pump.is_active then
      raise exception 'PUMP_NOT_FOUND' using errcode = '22023';
    end if;
    if v_pump.fuel_category_id <> p_fuel_category_id then
      raise exception 'PUMP_FUEL_MISMATCH' using errcode = '22023';
    end if;
  end if;

  if p_pump_id is not null and v_pump.has_meter then
    if p_amount is not null then
      raise exception 'QUANTITY_OR_AMOUNT' using errcode = '22023';
    end if;
    if p_meter_end is null then
      raise exception 'METER_REQUIRED' using errcode = '22023';
    end if;
    select t.meter_end, t.sold_at into v_start, v_last_at
    from public.fuel_transactions t
    where t.pump_id = p_pump_id and t.meter_end is not null
    order by t.sold_at desc, t.created_at desc
    limit 1;
    -- Hisoblagich faqat oldinga yuradi: undan keyingi ko'rsatkich bor bo'lsa, eski kunga
    -- ko'rsatkich qo'shib bo'lmaydi (miqdor bilan kiriting)
    if v_last_at is not null and v_last_at >= v_at then
      raise exception 'METER_ORDER' using errcode = '22023';
    end if;
    v_start := coalesce(v_start, v_pump.initial_meter);
    v_end := round(p_meter_end, 3);
    if v_end <= v_start then
      raise exception 'METER_NOT_INCREASED' using errcode = '22023', detail = v_start::text;
    end if;
    v_qty := v_end - v_start;
    v_amount := round(v_qty * v_price, 2);
  elsif p_amount is not null then
    v_amount := round(p_amount, 2);
    if v_amount <= 0 or v_amount > 100000000000 then
      raise exception 'AMOUNT_REQUIRED' using errcode = '22023';
    end if;
    v_qty := round(v_amount / v_price, 3);
    v_start := null;
    v_end := null;
    if v_qty <= 0 then
      raise exception 'QUANTITY_REQUIRED' using errcode = '22023';
    end if;
  else
    v_qty := round(p_quantity, 3);
    v_start := null;
    v_end := null;
    if v_qty is null or v_qty <= 0 then
      raise exception 'QUANTITY_REQUIRED' using errcode = '22023';
    end if;
    v_amount := round(v_qty * v_price, 2);
  end if;

  insert into public.fuel_transactions (
    fuel_category_id, quantity, unit_price, amount, payment_method, sold_at,
    pump_id, meter_start, meter_end, notes, created_by
  )
  values (
    p_fuel_category_id, v_qty, v_price, v_amount, 'mixed', v_at,
    p_pump_id, v_start, v_end, nullif(btrim(p_note), ''), auth.uid()
  )
  returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.record_daily_sale(uuid, numeric, uuid, numeric, date, numeric, text, numeric)
  from public, anon;
grant execute on function public.record_daily_sale(uuid, numeric, uuid, numeric, date, numeric, text, numeric)
  to authenticated, service_role;

-- Kassa yozuvlarida qachon kiritilgani ham (sold_at — qaysi kunning savdosi)
select private.patch_function('public.kassa_day(date)',
  '''sold_at'', e.sold_at,', '''sold_at'', e.sold_at, ''created_at'', e.created_at,');

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Xarajat: pul kimga berildi
-- ────────────────────────────────────────────────────────────────────────────

alter table data.expenses add column if not exists recipient text;
alter table data.expenses drop constraint if exists expenses_recipient_check;
alter table data.expenses add constraint expenses_recipient_check check (
  recipient is null or char_length(recipient) between 1 and 120
);
comment on column data.expenses.recipient is 'Pul kimga berildi: odam yoki tashkilot (karta raqamining oxiri ham bo''lishi mumkin)';

-- Yangi ustun ko'rinishga ham chiqadi (ustunlar oxiriga qo'shiladi). Shart 20261221120000_nazorat.sql
-- dagi bilan bir xil: bekor qilingan xarajatlar ko'rinmaydi (hisobga kirmaydi)
create or replace view public.expenses with (security_invoker = true) as
  select * from data.expenses
  where branch_id = (select private.current_branch()) and voided_at is null
  with local check option;
alter view public.expenses alter column branch_id set default private.current_branch();

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Xarajatning chek / o'tkazma rasmi
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists data.expense_receipts (
  expense_id uuid primary key references data.expenses (id) on delete cascade,
  branch_id uuid not null default private.current_branch() references public.branches (id) on delete cascade,
  -- Brauzerda kichraytirilgan JPEG (data URL, ~100–250 KB)
  image text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint expense_receipts_image_check check (
    char_length(image) <= 400000
    and image ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$'
  )
);
comment on table data.expense_receipts is 'Xarajat cheki yoki kartaga o''tkazma rasmi (faqat funksiyalar orqali)';
alter table data.expense_receipts enable row level security;
revoke all on data.expense_receipts from public, anon, authenticated;
drop policy if exists expense_receipts_only_branch on data.expense_receipts;
create policy expense_receipts_only_branch on data.expense_receipts as restrictive for all to authenticated
  using (branch_id = (select private.current_branch()))
  with check (branch_id = (select private.current_branch()));
insert into private.branch_tables (name, on_branch_delete) values ('expense_receipts', 'cascade')
  on conflict (name) do nothing;

-- Rasmni saqlash yoki o'chirish (p_image bo'sh — o'chiriladi). Xarajatni yozgan odam yoki
-- tahrirlash huquqi borlar.
create or replace function public.expense_receipt_save(p_expense_id uuid, p_image text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_branch uuid := private.current_branch();
  v_owner uuid;
begin
  if not private.is_active_user() or not private.can('finance', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select e.created_by into v_owner
  from data.expenses e
  where e.id = p_expense_id and e.branch_id = v_branch;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_owner is distinct from auth.uid() and not private.can('finance', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if p_image is null or p_image = '' then
    delete from data.expense_receipts r where r.expense_id = p_expense_id;
    return;
  end if;
  if char_length(p_image) > 400000
    or p_image !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$' then
    raise exception 'IMAGE_INVALID' using errcode = '22023';
  end if;
  insert into data.expense_receipts (expense_id, branch_id, image, created_by)
  values (p_expense_id, v_branch, p_image, auth.uid())
  on conflict (expense_id) do update
    set image = excluded.image, created_by = excluded.created_by, created_at = now();
end;
$$;

-- Bitta xarajatning rasmi (ko'rish huquqi xarajatniki bilan bir xil); yo'q bo'lsa — null
create or replace function public.expense_receipt(p_expense_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_image text;
begin
  if not private.is_active_user() or not private.can('finance', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select r.image into v_image
  from data.expense_receipts r
  join data.expenses e on e.id = r.expense_id
  where r.expense_id = p_expense_id
    and e.branch_id = private.current_branch()
    and (private.can('finance', 'all') or e.created_by = auth.uid());
  return v_image;
end;
$$;

-- Ro'yxatdagi qaysi xarajatlarning rasmi bor (ro'yxat ochilganda belgi chiqishi uchun).
-- Bitta massiv qaytaradi: PostgREST uni o'zgartirmasdan JSON ro'yxat qilib beradi
create or replace function public.expense_receipt_ids(p_ids uuid[])
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_active_user() or not private.can('finance', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_ids), 0) > 5000 then
    raise exception 'TOO_MANY' using errcode = '22023';
  end if;
  return coalesce((
    select array_agg(r.expense_id)
    from data.expense_receipts r
    join data.expenses e on e.id = r.expense_id
    where r.expense_id = any (p_ids)
      and e.branch_id = private.current_branch()
      and (private.can('finance', 'all') or e.created_by = auth.uid())
  ), '{}');
end;
$$;

revoke all on function public.expense_receipt_save(uuid, text) from public, anon;
revoke all on function public.expense_receipt(uuid) from public, anon;
revoke all on function public.expense_receipt_ids(uuid[]) from public, anon;
grant execute on function public.expense_receipt_save(uuid, text) to authenticated, service_role;
grant execute on function public.expense_receipt(uuid) to authenticated, service_role;
grant execute on function public.expense_receipt_ids(uuid[]) to authenticated, service_role;

drop function private.patch_function(text, text, text);

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
