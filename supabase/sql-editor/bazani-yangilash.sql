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
--     20261212110000_payment_mixed
--     20261212120000_kassa_terminal
--
-- Qayta ishga tushirsa ham zarar qilmaydi: bor narsa qaytadan yaratilmaydi, faqat
--   yangilanadi.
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
  if to_regclass('public.security_settings') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261211120000_security.sql ni Run qiling, keyin shu faylni';
  end if;
end
$guard$;

-- ────────────────────────────────────────────────────────────────────────────
-- 1-qadam: rollar ro'yxatiga yangi qiymatlar — darhol saqlanadi
--   ("there is no transaction in progress" degan ogohlantirish chiqsa — bu normal).
--   PostgreSQL enum'ga qo'shilgan qiymatni o'sha tranzaksiyaning o'zida ishlatishga
--   ruxsat bermaydi, shuning uchun bu qadam alohida.
-- ────────────────────────────────────────────────────────────────────────────

-- (manba: supabase/migrations/20261212110000_payment_mixed.sql)
alter type public.payment_method add value if not exists 'mixed';
commit;

-- ────────────────────────────────────────────────────────────────────────────
-- 2-qadam: qolgan hammasi bitta tranzaksiyada: biror joyda xato bo'lsa,
--   hech narsa yarim qolmaydi (hammasi bekor bo'ladi)
-- ────────────────────────────────────────────────────────────────────────────

begin;

-- ════════════════════════════════════════════════════════════════════════════
-- A. Kassa, Terminal va Rahbar panellari (kunlik sotuv, terminal, partiyalar)
--   (manba: supabase/migrations/20261212120000_kassa_terminal.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Yangi bo'limlar va ularning qat'iy chegarasi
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
    'employees', 'shifts', 'reports', 'excel', 'cameras', 'audit',
    'kassa', 'terminal', 'rahbar'
  ]::text[]
$$;

-- Bo'limga kira oladigan rollar (admin doim kiradi). null — cheklov yo'q (rol jadvali hal qiladi).
create or replace function private.panel_roles(p_module text)
returns public.app_role[]
language sql
immutable
set search_path = ''
as $$
  select case p_module
    when 'kassa' then array['owner', 'cashier']::public.app_role[]
    when 'terminal' then array['owner', 'cashier']::public.app_role[]
    when 'rahbar' then array['owner']::public.app_role[]
  end
$$;

-- Boshlang'ich ruxsatlar (V — ko'rish, C — qo'shish, E — o'zgartirish, D — o'chirish).
-- Kassir kiritadi, lekin o'zgartira olmaydi; ega hammasini ko'radi va tuzatadi.
insert into public.role_permissions (role, module, can_view, can_create, can_edit, can_delete)
select r.role::public.app_role, r.module,
  position('V' in r.flags) > 0,
  position('C' in r.flags) > 0,
  position('E' in r.flags) > 0,
  position('D' in r.flags) > 0
from (values
  ('owner', 'kassa', 'VCED'), ('owner', 'terminal', 'VCED'), ('owner', 'rahbar', 'V'),
  ('cashier', 'kassa', 'VC'), ('cashier', 'terminal', 'VC'), ('cashier', 'rahbar', ''),
  ('manager', 'kassa', ''), ('manager', 'terminal', ''), ('manager', 'rahbar', ''),
  ('operator', 'kassa', ''), ('operator', 'terminal', ''), ('operator', 'rahbar', ''),
  ('accountant', 'kassa', ''), ('accountant', 'terminal', ''), ('accountant', 'rahbar', '')
) as r (role, module, flags)
on conflict (role, module) do nothing;

-- Boshqa rolga Kassa/Terminal/Rahbar ruxsatini berib bo'lmaydi
alter table public.role_permissions drop constraint if exists role_permissions_panel_roles;
alter table public.role_permissions add constraint role_permissions_panel_roles check (
  private.panel_roles(module) is null
  or role = any (private.panel_roles(module))
  or not (can_view or can_create or can_edit or can_delete)
);

-- "Mumkinmi?" — endi panel chegarasi bilan: ruxsat ro'yxatidan tashqari rol uchun,
-- alohida istisno berilgan bo'lsa ham, Kassa/Terminal/Rahbar yopiq.
create or replace function private.can(p_module text, p_action text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  with me as (
    select auth.uid() as id, private.user_role() as role
  )
  select coalesce(
    (select true from me where me.role = 'admin'),
    (
      select false from me
      where private.panel_roles(p_module) is not null
        and (me.role is null or not (me.role = any (private.panel_roles(p_module))))
    ),
    (
      select case p_action
        when 'view' then up.can_view
        when 'create' then up.can_create
        when 'edit' then up.can_edit
        when 'delete' then up.can_delete
      end
      from public.user_permissions up join me on up.user_id = me.id
      where me.role is not null and up.module = p_module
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

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Kolonkalar
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.pumps (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(btrim(name)) between 1 and 40),
  fuel_category_id uuid not null references public.fuel_categories (id) on delete restrict,
  -- Hisoblagichi bor: kassir faqat oxirgi ko'rsatkichni kiritadi
  has_meter boolean not null default true,
  -- Tizimga qo'shilgan paytdagi hisoblagich ko'rsatkichi (birinchi kiritish shundan hisoblanadi)
  initial_meter numeric(14, 3) not null default 0 check (initial_meter >= 0),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.pumps is 'Kolonkalar (yoqilg''i quyish joylari) va ularning hisoblagichlari';

create index if not exists pumps_fuel_idx on public.pumps (fuel_category_id, sort_order);

alter table public.pumps enable row level security;

drop policy if exists "pumps_select" on public.pumps;
create policy "pumps_select" on public.pumps for select to authenticated
  using ((select private.can('kassa', 'view')) or (select private.can('fuel', 'view')));
drop policy if exists "pumps_insert" on public.pumps;
create policy "pumps_insert" on public.pumps for insert to authenticated
  with check ((select private.can('kassa', 'edit')));
drop policy if exists "pumps_update" on public.pumps;
create policy "pumps_update" on public.pumps for update to authenticated
  using ((select private.can('kassa', 'edit')))
  with check ((select private.can('kassa', 'edit')));
drop policy if exists "pumps_delete" on public.pumps;
create policy "pumps_delete" on public.pumps for delete to authenticated
  using ((select private.can('kassa', 'delete')));

create or replace trigger pumps_set_updated_at before update on public.pumps
  for each row execute function private.set_updated_at();
create or replace trigger pumps_set_creator before insert or update on public.pumps
  for each row execute function private.set_creator();
create or replace trigger pumps_audit after insert or update or delete on public.pumps
  for each row execute function private.write_audit_log();

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Kunlik sotuv (fuel_transactions, to'lov turi "mixed")
-- ────────────────────────────────────────────────────────────────────────────

alter table public.fuel_transactions
  add column if not exists pump_id uuid references public.pumps (id) on delete restrict,
  add column if not exists meter_start numeric(14, 3),
  add column if not exists meter_end numeric(14, 3),
  -- Ega/admin tuzatganda yoki o'chirganda yozilgan sabab (audit jurnalida qoladi)
  add column if not exists edit_reason text;

alter table public.fuel_transactions drop constraint if exists fuel_transactions_meter_pair;
alter table public.fuel_transactions add constraint fuel_transactions_meter_pair check (
  (meter_start is null and meter_end is null)
  or (pump_id is not null and meter_start >= 0 and meter_end > meter_start)
);
alter table public.fuel_transactions drop constraint if exists fuel_transactions_edit_reason_len;
alter table public.fuel_transactions add constraint fuel_transactions_edit_reason_len check (
  edit_reason is null or char_length(edit_reason) <= 300
);

create index if not exists fuel_transactions_pump_idx
  on public.fuel_transactions (pump_id, sold_at desc) where pump_id is not null;

-- Kunlik sotuvni (mixed) faqat quyidagi funksiyalar yozadi va tuzatadi:
-- jadvalga to'g'ridan-to'g'ri yozib ham, o'zgartirib ham bo'lmaydi.
drop policy if exists "fuel_transactions_select" on public.fuel_transactions;
drop policy if exists "fuel_transactions_insert" on public.fuel_transactions;
drop policy if exists "fuel_transactions_update" on public.fuel_transactions;
drop policy if exists "fuel_transactions_delete" on public.fuel_transactions;
create policy "fuel_transactions_select" on public.fuel_transactions for select to authenticated
  using ((select private.can('vehicles', 'view')) or (select private.can('kassa', 'view')));
create policy "fuel_transactions_insert" on public.fuel_transactions for insert to authenticated
  with check ((select private.can('vehicles', 'create')) and payment_method <> 'mixed');
create policy "fuel_transactions_update" on public.fuel_transactions for update to authenticated
  using ((select private.can('vehicles', 'edit')) and payment_method <> 'mixed')
  with check ((select private.can('vehicles', 'edit')) and payment_method <> 'mixed');
create policy "fuel_transactions_delete" on public.fuel_transactions for delete to authenticated
  using ((select private.can('vehicles', 'delete')) and payment_method <> 'mixed');

-- Kunlik sotuvni kiritish.
--   Hisoblagichli kolonka: p_pump_id + p_meter_end → miqdor = yangi ko'rsatkich − oldingisi.
--   Aks holda: p_quantity (kolonka ixtiyoriy).
--   Narx — yoqilg'i turining joriy narxi; boshqa narx va o'tgan kun faqat ega/admin uchun.
--   Bugun kiritilsa vaqt = hozir; o'tgan kun uchun — o'sha kunning 23:59 i.
create or replace function public.record_daily_sale(
  p_fuel_category_id uuid,
  p_quantity numeric default null,
  p_pump_id uuid default null,
  p_meter_end numeric default null,
  p_day date default null,
  p_unit_price numeric default null,
  p_note text default null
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
  else
    v_qty := round(p_quantity, 3);
    v_start := null;
    v_end := null;
    if v_qty is null or v_qty <= 0 then
      raise exception 'QUANTITY_REQUIRED' using errcode = '22023';
    end if;
  end if;

  insert into public.fuel_transactions (
    fuel_category_id, quantity, unit_price, amount, payment_method, sold_at,
    pump_id, meter_start, meter_end, notes, created_by
  )
  values (
    p_fuel_category_id, v_qty, v_price, round(v_qty * v_price, 2), 'mixed', v_at,
    p_pump_id, v_start, v_end, nullif(btrim(p_note), ''), auth.uid()
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- Ega/admin kunlik sotuvni tuzatadi (sabab majburiy).
--   Hisoblagichli yozuvda — yangi oxirgi ko'rsatkich (faqat kolonkaning eng oxirgi yozuvi);
--   oddiy yozuvda — miqdor. Narx ham o'zgartirilishi mumkin.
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

-- Ega/admin kunlik sotuvni o'chiradi (sabab majburiy: avval yoziladi, keyin o'chiriladi —
-- audit jurnalidagi o'chirilgan yozuvda sabab ko'rinadi)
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
  update public.fuel_transactions
  set edit_reason = left(btrim(p_reason), 300)
  where id = p_id and payment_method = 'mixed';
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  delete from public.fuel_transactions where id = p_id;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Terminal: to'lovlar, Z-hisobot, bankdan tushgan pul
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.terminal_payments (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('uzcard', 'humo', 'click', 'payme', 'other')),
  amount numeric(16, 2) not null check (amount > 0),
  -- Qaytarilgan to'lov (mijozga pul qaytarildi)
  is_refund boolean not null default false,
  -- To'lov vaqti: kassir uchun har doim "hozir" (server qo'yadi)
  paid_at timestamptz not null default now(),
  receipt_no text check (receipt_no is null or char_length(receipt_no) <= 40),
  note text check (note is null or char_length(note) <= 300),
  edit_reason text check (edit_reason is null or char_length(edit_reason) <= 300),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.terminal_payments is 'Terminal (karta) va QR orqali kelgan har bir to''lov';

create index if not exists terminal_payments_paid_at_idx on public.terminal_payments (paid_at desc);
create index if not exists terminal_payments_kind_idx on public.terminal_payments (kind, paid_at desc);

create table if not exists public.terminal_zreports (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  kind text not null check (kind in ('uzcard', 'humo', 'click', 'payme', 'other')),
  -- Terminal chiqargan Z-hisobotdagi jami summa va to'lovlar soni
  z_total numeric(16, 2) not null check (z_total >= 0),
  z_count integer check (z_count is null or z_count >= 0),
  note text check (note is null or char_length(note) <= 300),
  edit_reason text check (edit_reason is null or char_length(edit_reason) <= 300),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (day, kind)
);
comment on table public.terminal_zreports is 'Kun oxiridagi terminal Z-hisobotlari';

create table if not exists public.terminal_bank_arrivals (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('uzcard', 'humo', 'click', 'payme', 'other')),
  -- Qaysi kunning savdosi uchun
  sales_day date not null,
  -- Bankdan hisob raqamga tushgan kun
  arrived_on date not null,
  amount numeric(16, 2) not null check (amount >= 0),
  note text check (note is null or char_length(note) <= 300),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (arrived_on >= sales_day)
);
comment on table public.terminal_bank_arrivals is 'Terminal pulining bankdan tushishi (komissiyani hisoblash uchun)';

create index if not exists terminal_bank_arrivals_day_idx
  on public.terminal_bank_arrivals (sales_day desc, kind);

-- Kassir kiritgan yozuv himoyasi:
--   qo'shishda — terminal to'lovi vaqti kassir uchun har doim "hozir";
--     Z-hisobot faqat bugun yoki kecha uchun (ega/admin — istalgan o'tgan kun);
--   o'zgartirishda — har safar yangi sabab yozilishi shart (audit jurnalida qoladi).
create or replace function private.guard_cashier_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.edit_reason := null;
    if tg_table_name = 'terminal_payments' then
      if new.paid_at is null or not private.can('terminal', 'edit') then
        new.paid_at := now();
      elsif new.paid_at > now() + interval '5 minutes' then
        raise exception 'TIME_IN_FUTURE' using errcode = '22023';
      end if;
    elsif tg_table_name = 'terminal_zreports' then
      if new.day > private.tashkent_date(now()) then
        raise exception 'FUTURE_DAY' using errcode = '22023';
      end if;
      if new.day < private.tashkent_date(now()) - 1 and not private.can('terminal', 'edit') then
        raise exception 'ONLY_TODAY' using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  if new.edit_reason is null
     or char_length(btrim(new.edit_reason)) < 3
     or new.edit_reason is not distinct from old.edit_reason then
    raise exception 'EDIT_REASON_REQUIRED' using errcode = '22023';
  end if;
  if tg_table_name = 'terminal_payments' and new.paid_at > now() + interval '5 minutes' then
    raise exception 'TIME_IN_FUTURE' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- Terminal to'lovini o'chirish — faqat ega/admin, sabab bilan (jadvalga to'g'ridan-to'g'ri
-- o'chirish ruxsati yo'q)
create or replace function public.delete_terminal_payment(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can('terminal', 'delete') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  update public.terminal_payments
  set edit_reason = left(btrim(p_reason), 300)
  where id = p_id;
  if not found then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  delete from public.terminal_payments where id = p_id;
end;
$$;

alter table public.terminal_payments enable row level security;
alter table public.terminal_zreports enable row level security;
alter table public.terminal_bank_arrivals enable row level security;

drop policy if exists "terminal_payments_select" on public.terminal_payments;
create policy "terminal_payments_select" on public.terminal_payments for select to authenticated
  using ((select private.can('terminal', 'view')));
drop policy if exists "terminal_payments_insert" on public.terminal_payments;
create policy "terminal_payments_insert" on public.terminal_payments for insert to authenticated
  with check ((select private.can('terminal', 'create')));
drop policy if exists "terminal_payments_update" on public.terminal_payments;
create policy "terminal_payments_update" on public.terminal_payments for update to authenticated
  using ((select private.can('terminal', 'edit')))
  with check ((select private.can('terminal', 'edit')));

drop policy if exists "terminal_zreports_select" on public.terminal_zreports;
create policy "terminal_zreports_select" on public.terminal_zreports for select to authenticated
  using ((select private.can('terminal', 'view')));
drop policy if exists "terminal_zreports_insert" on public.terminal_zreports;
create policy "terminal_zreports_insert" on public.terminal_zreports for insert to authenticated
  with check ((select private.can('terminal', 'create')));
drop policy if exists "terminal_zreports_update" on public.terminal_zreports;
create policy "terminal_zreports_update" on public.terminal_zreports for update to authenticated
  using ((select private.can('terminal', 'edit')))
  with check ((select private.can('terminal', 'edit')));
drop policy if exists "terminal_zreports_delete" on public.terminal_zreports;
create policy "terminal_zreports_delete" on public.terminal_zreports for delete to authenticated
  using ((select private.can('terminal', 'delete')));

-- Bank tushumlari — ega/admin ishi (kassir faqat ko'radi)
drop policy if exists "terminal_bank_arrivals_select" on public.terminal_bank_arrivals;
create policy "terminal_bank_arrivals_select" on public.terminal_bank_arrivals for select to authenticated
  using ((select private.can('terminal', 'view')));
drop policy if exists "terminal_bank_arrivals_insert" on public.terminal_bank_arrivals;
create policy "terminal_bank_arrivals_insert" on public.terminal_bank_arrivals for insert to authenticated
  with check ((select private.can('terminal', 'edit')));
drop policy if exists "terminal_bank_arrivals_update" on public.terminal_bank_arrivals;
create policy "terminal_bank_arrivals_update" on public.terminal_bank_arrivals for update to authenticated
  using ((select private.can('terminal', 'edit')))
  with check ((select private.can('terminal', 'edit')));
drop policy if exists "terminal_bank_arrivals_delete" on public.terminal_bank_arrivals;
create policy "terminal_bank_arrivals_delete" on public.terminal_bank_arrivals for delete to authenticated
  using ((select private.can('terminal', 'delete')));

create or replace trigger terminal_payments_guard before insert or update on public.terminal_payments
  for each row execute function private.guard_cashier_entry();
create or replace trigger terminal_zreports_guard before insert or update on public.terminal_zreports
  for each row execute function private.guard_cashier_entry();

do $$
declare
  t text;
begin
  foreach t in array array['terminal_payments', 'terminal_zreports', 'terminal_bank_arrivals']
  loop
    execute format(
      'create or replace trigger %I before update on public.%I for each row execute function private.set_updated_at()',
      t || '_set_updated_at', t
    );
    execute format(
      'create or replace trigger %I before insert or update on public.%I for each row execute function private.set_creator()',
      t || '_set_creator', t
    );
    execute format(
      'create or replace trigger %I after insert or update or delete on public.%I for each row execute function private.write_audit_log()',
      t || '_audit', t
    );
  end loop;
end;
$$;

-- Kunlar bo'yicha terminal jami (faqat summalar). Sotuvni ko'ra oladigan har kim uchun:
-- kunlik sotuvning qancha qismi terminal orqali kelganini ko'rsatish uchun kerak.
-- auth.uid() bo'sh — server o'zi (kunni yopish vazifasi) chaqirgan.
create or replace function private.terminal_totals(p_from timestamptz, p_to timestamptz)
returns table (day date, paid numeric, refunded numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select
    private.tashkent_date(tp.paid_at) as day,
    coalesce(sum(tp.amount) filter (where not tp.is_refund), 0) as paid,
    coalesce(sum(tp.amount) filter (where tp.is_refund), 0) as refunded
  from public.terminal_payments tp
  where tp.paid_at >= p_from and tp.paid_at < p_to
    and (select
      auth.uid() is null
      or private.can('terminal', 'view')
      or private.can('vehicles', 'view')
      or private.can('kassa', 'view'))
  group by 1
$$;

-- Terminal: kun va turi bo'yicha to'lovlar, qaytarishlar, Z-hisobot farqi, bank tushumi
-- va komissiya. Chaqirgan odamning ruxsatlari (RLS) doirasida. Oraliq ko'pi bilan 400 kun.
create or replace function public.terminal_days(p_from date, p_to date)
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
  pay as (
    select
      private.tashkent_date(tp.paid_at) as day,
      tp.kind,
      count(*) filter (where not tp.is_refund) as n,
      coalesce(sum(tp.amount) filter (where not tp.is_refund), 0) as paid,
      count(*) filter (where tp.is_refund) as n_refund,
      coalesce(sum(tp.amount) filter (where tp.is_refund), 0) as refunded
    from public.terminal_payments tp, bounds b
    where tp.paid_at >= private.tashkent_day_start(b.d_from)
      and tp.paid_at < private.tashkent_day_start(b.d_to + 1)
    group by 1, 2
  ),
  z as (
    select z.day, z.kind, z.z_total, z.z_count
    from public.terminal_zreports z, bounds b
    where z.day between b.d_from and b.d_to
  ),
  bank as (
    select a.sales_day as day, a.kind, sum(a.amount) as arrived, max(a.arrived_on) as arrived_on
    from public.terminal_bank_arrivals a, bounds b
    where a.sales_day between b.d_from and b.d_to
    group by 1, 2
  ),
  keys as (
    select day, kind from pay
    union
    select day, kind from z
    union
    select day, kind from bank
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'day', k.day,
        'kind', k.kind,
        'count', coalesce(p.n, 0),
        'paid', coalesce(p.paid, 0),
        'refund_count', coalesce(p.n_refund, 0),
        'refunded', coalesce(p.refunded, 0),
        'net', coalesce(p.paid, 0) - coalesce(p.refunded, 0),
        'z_total', z.z_total,
        'z_count', z.z_count,
        'z_diff', case when z.z_total is null then null
                       else z.z_total - (coalesce(p.paid, 0) - coalesce(p.refunded, 0)) end,
        'arrived', bk.arrived,
        'arrived_on', bk.arrived_on,
        'commission', case when bk.arrived is null then null
                           else (coalesce(p.paid, 0) - coalesce(p.refunded, 0)) - bk.arrived end
      )
      order by k.day desc, k.kind
    ),
    '[]'::jsonb
  )
  from keys k
  left join pay p on p.day = k.day and p.kind = k.kind
  left join z on z.day = k.day and z.kind = k.kind
  left join bank bk on bk.day = k.day and bk.kind = k.kind
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Kassa: bitta kunning to'liq hisobi (panel uchun)
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.kassa_day(p_day date default null)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with
  span as (
    select
      d.day,
      private.tashkent_day_start(d.day) as t_from,
      private.tashkent_day_start(d.day + 1) as t_to
    from (select coalesce(p_day, private.tashkent_date(now())) as day) d
  ),
  entries as (
    select t.*
    from public.fuel_transactions t, span s
    where t.sold_at >= s.t_from and t.sold_at < s.t_to and t.payment_method = 'mixed'
  ),
  other_sales as (
    select
      coalesce(sum(t.amount) filter (where t.payment_method = 'cash'), 0) as cash,
      coalesce(sum(t.amount) filter (where t.payment_method = 'card'), 0) as card,
      coalesce(sum(t.amount) filter (where t.payment_method = 'transfer'), 0) as transfer
    from public.fuel_transactions t, span s
    where t.sold_at >= s.t_from and t.sold_at < s.t_to and t.payment_method <> 'mixed'
  ),
  term as (
    select
      tp.kind,
      count(*) filter (where not tp.is_refund) as n,
      coalesce(sum(tp.amount) filter (where not tp.is_refund), 0) as paid,
      coalesce(sum(tp.amount) filter (where tp.is_refund), 0) as refunded
    from public.terminal_payments tp, span s
    where tp.paid_at >= s.t_from and tp.paid_at < s.t_to
    group by tp.kind
  ),
  totals as (
    select
      coalesce((select sum(e.amount) from entries e), 0) as sales,
      coalesce((select sum(tm.paid) - sum(tm.refunded) from term tm), 0) as terminal_net
  )
  select jsonb_build_object(
    'day', s.day,
    'today', private.tashkent_date(now()),
    'sales_total', tt.sales,
    'terminal_net', tt.terminal_net,
    'cash_expected', tt.sales - tt.terminal_net,
    'other_sales', (select to_jsonb(o) from other_sales o),
    'fuels', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'name_uz', c.name_uz,
          'name_ru', c.name_ru,
          'kind', c.kind,
          'unit', c.unit,
          'color_slot', c.color_slot,
          'price_per_unit', c.price_per_unit,
          'is_active', c.is_active,
          'quantity', coalesce((select sum(e.quantity) from entries e where e.fuel_category_id = c.id), 0),
          'amount', coalesce((select sum(e.amount) from entries e where e.fuel_category_id = c.id), 0),
          'entries', (select count(*) from entries e where e.fuel_category_id = c.id)
        )
        order by c.sort_order, c.name_uz
      )
      from public.fuel_categories c
      where c.is_active or exists (select 1 from entries e where e.fuel_category_id = c.id)
    ), '[]'::jsonb),
    'pumps', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'name', p.name,
          'fuel_category_id', p.fuel_category_id,
          'has_meter', p.has_meter,
          'is_active', p.is_active,
          'last_meter', coalesce((
            select t.meter_end from public.fuel_transactions t
            where t.pump_id = p.id and t.meter_end is not null
            order by t.sold_at desc, t.created_at desc
            limit 1
          ), p.initial_meter)
        )
        order by p.sort_order, p.name
      )
      from public.pumps p
    ), '[]'::jsonb),
    'entries', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', e.id,
          'fuel_category_id', e.fuel_category_id,
          'pump_id', e.pump_id,
          'pump_name', p.name,
          'quantity', e.quantity,
          'unit_price', e.unit_price,
          'amount', e.amount,
          'meter_start', e.meter_start,
          'meter_end', e.meter_end,
          'sold_at', e.sold_at,
          'notes', e.notes,
          'edit_reason', e.edit_reason,
          'created_by_name', nullif(pr.full_name, '')
        )
        order by e.sold_at desc, e.created_at desc
      )
      from entries e
      left join public.pumps p on p.id = e.pump_id
      left join public.profiles pr on pr.id = e.created_by
    ), '[]'::jsonb),
    'terminal', coalesce((
      select jsonb_agg(
        jsonb_build_object('kind', tm.kind, 'count', tm.n, 'paid', tm.paid, 'refunded', tm.refunded)
        order by tm.kind
      )
      from term tm
    ), '[]'::jsonb),
    'zreports', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', z.id, 'kind', z.kind, 'z_total', z.z_total, 'z_count', z.z_count)
        order by z.kind
      )
      from public.terminal_zreports z
      where z.day = s.day
    ), '[]'::jsonb)
  )
  from span s, totals tt
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Yoqilg'i partiyalari (FIFO)
-- ────────────────────────────────────────────────────────────────────────────

-- Partiya bo'yicha sotuv narxi (kirim paytida rejalashtirilgan)
alter table public.fuel_deliveries
  add column if not exists sale_price numeric(14, 2);
alter table public.fuel_deliveries drop constraint if exists fuel_deliveries_sale_price_check;
alter table public.fuel_deliveries add constraint fuel_deliveries_sale_price_check check (
  sale_price is null or sale_price >= 0
);

-- Har bir kirim — alohida partiya. Sotuvlar partiyalarga kelish tartibida (birinchi kelgan —
-- birinchi sotiladi) taqsimlanadi: har bir partiyaning sotilgan miqdori, qoldig'i, tushumi,
-- tannarxi, foydasi va qachon tugagani. Chaqirgan odamning ruxsatlari doirasida.
create or replace function public.fuel_batches(p_fuel_category_id uuid default null)
returns table (
  id uuid,
  fuel_category_id uuid,
  delivered_at timestamptz,
  quantity numeric,
  unit_cost numeric,
  total_cost numeric,
  sale_price numeric,
  supplier text,
  document_number text,
  sold_quantity numeric,
  remaining numeric,
  revenue numeric,
  cost_of_sold numeric,
  profit numeric,
  first_sale_at timestamptz,
  finished_at timestamptz
)
language sql
stable
set search_path = ''
as $$
  with
  dl as (
    select
      d.id, d.fuel_category_id, d.delivered_at, d.created_at, d.quantity, d.sale_price,
      d.supplier, d.document_number,
      coalesce(d.unit_cost, round(d.total_cost / d.quantity, 2)) as unit_cost,
      coalesce(d.total_cost, round(d.unit_cost * d.quantity, 2)) as total_cost,
      sum(d.quantity) over (
        partition by d.fuel_category_id
        order by d.delivered_at, d.created_at, d.id
        rows unbounded preceding
      ) as c_to
    from public.fuel_deliveries d
    where p_fuel_category_id is null or d.fuel_category_id = p_fuel_category_id
  ),
  sl as (
    select
      t.fuel_category_id, t.sold_at, t.quantity, t.amount,
      sum(t.quantity) over (
        partition by t.fuel_category_id
        order by t.sold_at, t.created_at, t.id
        rows unbounded preceding
      ) as c_to
    from public.fuel_transactions t
    where p_fuel_category_id is null or t.fuel_category_id = p_fuel_category_id
  ),
  -- Sotuv va partiya oraliqlarining kesishmasi (jamlangan miqdor o'qida)
  ov as (
    select
      dl.id,
      least(dl.c_to, sl.c_to) - greatest(dl.c_to - dl.quantity, sl.c_to - sl.quantity) as q,
      sl.amount / sl.quantity as price,
      sl.sold_at,
      sl.c_to >= dl.c_to as closes
    from dl
    join sl on sl.fuel_category_id = dl.fuel_category_id
      and sl.c_to - sl.quantity < dl.c_to
      and sl.c_to > dl.c_to - dl.quantity
  ),
  agg as (
    select
      ov.id,
      sum(ov.q) as sold,
      sum(ov.q * ov.price) as revenue,
      min(ov.sold_at) as first_sale_at,
      min(ov.sold_at) filter (where ov.closes) as finished_at
    from ov
    group by ov.id
  )
  select
    dl.id,
    dl.fuel_category_id,
    dl.delivered_at,
    dl.quantity,
    dl.unit_cost,
    dl.total_cost,
    dl.sale_price,
    dl.supplier,
    dl.document_number,
    coalesce(a.sold, 0),
    dl.quantity - coalesce(a.sold, 0),
    round(coalesce(a.revenue, 0), 2),
    round(coalesce(a.sold, 0) * dl.unit_cost, 2),
    round(coalesce(a.revenue, 0) - coalesce(a.sold, 0) * dl.unit_cost, 2),
    a.first_sale_at,
    -- Kirim sanasidan oldin tugamaydi (kirimdan oldingi sotuvlar qayd etilmagan eski qoldiqdan)
    case when a.finished_at is not null then greatest(a.finished_at, dl.delivered_at) end
  from dl
  left join agg a on a.id = dl.id
  order by dl.delivered_at desc, dl.created_at desc
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Kunlik hisob: kunlik sotuvning naqd va terminal ulushi
-- ────────────────────────────────────────────────────────────────────────────

-- Avvalgi finance_days bilan bir xil, qo'shimcha:
--   fuel_mixed      — kunlik (jami) sotuv summasi;
--   terminal_in / terminal_refund — terminal orqali kelgan va qaytarilgan pul;
--   fuel_cash  = naqd sotuv + kunlik sotuv − terminal sof summasi;
--   fuel_card  = karta sotuv + terminal sof summasi;
--   fuels      — yoqilg'i turlari bo'yicha miqdor va summa.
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
      sum(t.amount) filter (where t.payment_method = 'transfer') as transfer,
      sum(t.amount) filter (where t.payment_method = 'mixed') as mixed
    from public.fuel_transactions t, span s
    where t.sold_at >= s.t_from and t.sold_at < s.t_to
    group by 1
  ),
  fuels as (
    select
      x.day,
      jsonb_agg(
        jsonb_build_object('fuel_category_id', x.fuel_category_id, 'quantity', x.quantity, 'amount', x.amount)
        order by x.amount desc
      ) as list
    from (
      select
        private.tashkent_date(t.sold_at) as day,
        t.fuel_category_id,
        sum(t.quantity) as quantity,
        sum(t.amount) as amount
      from public.fuel_transactions t, span s
      where t.sold_at >= s.t_from and t.sold_at < s.t_to
      group by 1, 2
    ) x
    group by x.day
  ),
  term as (
    select tt.day, tt.paid, tt.refunded
    from span s, private.terminal_totals(s.t_from, s.t_to) tt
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
        'fuel_cash', coalesce(sa.cash, 0) + coalesce(sa.mixed, 0)
          - (coalesce(tm.paid, 0) - coalesce(tm.refunded, 0)),
        'fuel_card', coalesce(sa.card, 0) + (coalesce(tm.paid, 0) - coalesce(tm.refunded, 0)),
        'fuel_transfer', coalesce(sa.transfer, 0),
        'fuel_mixed', coalesce(sa.mixed, 0),
        'terminal_in', coalesce(tm.paid, 0),
        'terminal_refund', coalesce(tm.refunded, 0),
        'fuels', coalesce(f.list, '[]'::jsonb),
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
  left join fuels f on f.day = d.day
  left join term tm on tm.day = d.day
  left join inc i on i.day = d.day
  left join exp e on e.day = d.day
  left join till c on c.day = d.day
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Bosh sahifa: bugungi naqd va terminal (avvalgi bilan bir xil, faqat "cash" qismi)
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.dashboard_summary()
returns jsonb
language sql
stable
set search_path = ''
as $$
  with
  bounds as (
    select
      private.tashkent_date(now()) as today,
      private.tashkent_day_start(
        (date_trunc('month', private.tashkent_date(now())::timestamp) - interval '11 months')::date
      ) as since
  ),
  revenue as (
    select private.tashkent_date(t.sold_at) as day, t.amount, t.payment_method
    from public.fuel_transactions t, bounds b
    where t.sold_at >= b.since
    union all
    select private.tashkent_date(i.received_at), i.amount, i.payment_method
    from public.income i, bounds b
    where i.received_at >= b.since
  ),
  terminal_today as (
    select coalesce(sum(tt.paid - tt.refunded), 0) as net
    from bounds b,
      private.terminal_totals(private.tashkent_day_start(b.today), private.tashkent_day_start(b.today + 1)) tt
  ),
  spent as (
    select private.tashkent_date(x.spent_at) as day, x.amount
    from public.expenses x, bounds b
    where x.spent_at >= private.tashkent_day_start(b.today - 7)
  ),
  arrivals as (
    select private.tashkent_date(v.recorded_at) as day
    from public.vehicles v, bounds b
    where v.recorded_at >= private.tashkent_day_start(b.today - 7)
  ),
  daily as (
    select
      (b.today - g)::date as day,
      coalesce((select sum(r.amount) from revenue r where r.day = b.today - g), 0) as revenue,
      coalesce((select sum(s.amount) from spent s where s.day = b.today - g), 0) as expenses,
      (select count(*) from arrivals a where a.day = b.today - g) as vehicles
    from bounds b, generate_series(0, 6) as g
  ),
  weekly as (
    select w.start, coalesce((
      select sum(r.amount) from revenue r where r.day >= w.start and r.day < w.start + 7
    ), 0) as revenue
    from (
      select (date_trunc('week', b.today::timestamp) - g * interval '1 week')::date as start
      from bounds b, generate_series(0, 7) as g
    ) w
  ),
  monthly as (
    select m.start, coalesce((
      select sum(r.amount) from revenue r
      where r.day >= m.start and r.day < (m.start + interval '1 month')::date
    ), 0) as revenue
    from (
      select (date_trunc('month', b.today::timestamp) - g * interval '1 month')::date as start
      from bounds b, generate_series(0, 11) as g
    ) m
  ),
  operations as (
    (
      select t.id, 'fuel_sale' as kind, t.amount, t.sold_at as occurred_at,
             c.name_uz, c.name_ru, null::text as description,
             null::numeric as quantity, c.unit::text as unit
      from public.fuel_transactions t
      join public.fuel_categories c on c.id = t.fuel_category_id
      order by t.sold_at desc
      limit 8
    )
    union all
    (
      select d.id, 'fuel_delivery', coalesce(d.total_cost, 0), d.delivered_at,
             c.name_uz, c.name_ru, null, d.quantity, c.unit::text
      from public.fuel_deliveries d
      join public.fuel_categories c on c.id = d.fuel_category_id
      order by d.delivered_at desc
      limit 8
    )
    union all
    (
      select i.id, 'income', i.amount, i.received_at, fc.name_uz, fc.name_ru, i.description,
             null, null
      from public.income i
      join public.finance_categories fc on fc.id = i.category_id
      order by i.received_at desc
      limit 8
    )
    union all
    (
      select x.id, case when fc.code = 'salary' then 'salary' else 'expense' end, x.amount,
             x.spent_at, fc.name_uz, fc.name_ru, x.description, null, null
      from public.expenses x
      join public.finance_categories fc on fc.id = x.category_id
      order by x.spent_at desc
      limit 8
    )
  )
  select jsonb_build_object(
    'today', b.today,
    'daily', (
      select jsonb_agg(
        jsonb_build_object('day', d.day, 'revenue', d.revenue, 'expenses', d.expenses, 'vehicles', d.vehicles)
        order by d.day
      )
      from daily d
    ),
    'weekly', (
      select jsonb_agg(jsonb_build_object('start', w.start, 'revenue', w.revenue) order by w.start)
      from weekly w
    ),
    'monthly', (
      select jsonb_agg(jsonb_build_object('start', m.start, 'revenue', m.revenue) order by m.start)
      from monthly m
    ),
    'fuel', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'name_uz', c.name_uz,
          'name_ru', c.name_ru,
          'kind', c.kind,
          'unit', c.unit,
          'color_slot', c.color_slot,
          'capacity', c.tank_capacity,
          'stock', private.fuel_book_stock(c.id, 'infinity'::timestamptz),
          'sold_today', coalesce((
            select sum(t.quantity) from public.fuel_transactions t
            where t.fuel_category_id = c.id and t.sold_at >= private.tashkent_day_start(b.today)
          ), 0)
        )
        order by c.sort_order, c.name_uz
      )
      from public.fuel_categories c
      where c.is_active
    ), '[]'::jsonb),
    'cash', jsonb_build_object(
      'cash', coalesce((select sum(r.amount) from revenue r where r.day = b.today and r.payment_method in ('cash', 'mixed')), 0)
        - (select tt.net from terminal_today tt),
      'card', coalesce((select sum(r.amount) from revenue r where r.day = b.today and r.payment_method = 'card'), 0)
        + (select tt.net from terminal_today tt),
      'transfer', coalesce((select sum(r.amount) from revenue r where r.day = b.today and r.payment_method = 'transfer'), 0)
    ),
    'recent', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', o.id,
          'kind', o.kind,
          'amount', o.amount,
          'occurred_at', o.occurred_at,
          'name_uz', o.name_uz,
          'name_ru', o.name_ru,
          'description', o.description,
          'quantity', o.quantity,
          'unit', o.unit
        )
        order by o.occurred_at desc
      )
      from (select * from operations order by occurred_at desc limit 8) o
    ), '[]'::jsonb),
    'shift', (
      select jsonb_build_object('id', s.id, 'employee_name', e.full_name, 'opened_at', s.opened_at)
      from public.shifts s
      join public.employees e on e.id = s.employee_id
      where s.status = 'open'
      order by s.opened_at desc
      limit 1
    )
  )
  from bounds b
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 9. API ruxsatlari (yangi jadval va funksiyalar avtomatik ochilmaydi)
-- ────────────────────────────────────────────────────────────────────────────

grant select, insert, update, delete on public.pumps, public.terminal_zreports,
  public.terminal_bank_arrivals to authenticated;
-- Terminal to'lovini o'chirish faqat delete_terminal_payment() orqali (sabab bilan)
grant select, insert, update on public.terminal_payments to authenticated;
revoke delete on public.terminal_payments from authenticated;
grant select, insert, update, delete on public.pumps, public.terminal_payments,
  public.terminal_zreports, public.terminal_bank_arrivals to service_role;
revoke truncate, references, trigger on public.pumps, public.terminal_payments,
  public.terminal_zreports, public.terminal_bank_arrivals from authenticated;
revoke all on public.pumps, public.terminal_payments, public.terminal_zreports,
  public.terminal_bank_arrivals from anon;

revoke all on function private.panel_roles(text) from public, anon;
revoke all on function private.guard_cashier_entry() from public, anon;
revoke all on function private.terminal_totals(timestamptz, timestamptz) from public, anon;
revoke all on function public.record_daily_sale(uuid, numeric, uuid, numeric, date, numeric, text)
  from public, anon;
revoke all on function public.correct_daily_sale(uuid, text, numeric, numeric, numeric) from public, anon;
revoke all on function public.delete_daily_sale(uuid, text) from public, anon;
revoke all on function public.delete_terminal_payment(uuid, text) from public, anon;
revoke all on function public.terminal_days(date, date) from public, anon;
revoke all on function public.kassa_day(date) from public, anon;
revoke all on function public.fuel_batches(uuid) from public, anon;

grant execute on function private.panel_roles(text) to authenticated, service_role;
grant execute on function private.guard_cashier_entry() to authenticated, service_role;
grant execute on function private.terminal_totals(timestamptz, timestamptz) to authenticated, service_role;
grant execute on function public.record_daily_sale(uuid, numeric, uuid, numeric, date, numeric, text)
  to authenticated, service_role;
grant execute on function public.correct_daily_sale(uuid, text, numeric, numeric, numeric)
  to authenticated, service_role;
grant execute on function public.delete_daily_sale(uuid, text) to authenticated, service_role;
grant execute on function public.delete_terminal_payment(uuid, text) to authenticated, service_role;
grant execute on function public.terminal_days(date, date) to authenticated, service_role;
grant execute on function public.kassa_day(date) to authenticated, service_role;
grant execute on function public.fuel_batches(uuid) to authenticated, service_role;

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
