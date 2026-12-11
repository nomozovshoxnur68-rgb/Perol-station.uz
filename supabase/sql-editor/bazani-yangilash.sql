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
--     20261221120000_nazorat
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
  if to_regclass('public.credit_entries') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261220120000_ish_tartibi.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regclass('public.banks') is not null then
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
-- A. M bosqich: NAZORAT (soxtalashtirishga qarshi)
--   (manba: supabase/migrations/20261221120000_nazorat.sql)
-- ════════════════════════════════════════════════════════════════════════════

select set_config('app.via', 'system', true);

-- Mavjud funksiyaning bir joyini almashtirish (oxirida o'chiriladi)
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
-- 1. Ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

alter table public.role_permissions add column if not exists can_all boolean not null default false;
alter table public.user_permissions add column if not exists can_all boolean;
comment on column public.role_permissions.can_all is
  'Hammasini ko''radi: boshqa xodimlar kiritgan yozuvlar va jami summalar. Yo''q bo''lsa — faqat o''zi kiritganini';

-- "Hammasini ko'radi" ma'noga ega bo'limlar: ularda yozuvni kim kiritgani bor
create or replace function private.record_modules()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['vehicles', 'fuel', 'finance', 'cash', 'kassa', 'terminal', 'credit', 'shifts']::text[]
$$;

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
        when 'admin' then up.can_admin
        when 'all' then up.can_all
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
        when 'admin' then rp.can_admin
        when 'all' then rp.can_all
      end
      from public.role_permissions rp join me on rp.role = me.role
      where rp.module = p_module
    ),
    false
  )
$$;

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
        'delete', private.can(m.module, 'delete'),
        'admin', private.can(m.module, 'admin'),
        'all', private.can(m.module, 'all')
      )
    ),
    '{}'::jsonb
  )
  from unnest(private.permission_modules()) as m (module)
$$;

-- Yangi boshlang'ich qiymatlar. Ko'rish/kiritish/o'zgartirish/o'chirish faqat hozirgi qiymati eski
-- standartga teng qatorlarda o'zgaradi (admin qo'lda o'zgartirganiga tegilmaydi).
-- "Hammasini ko'radi" — yangi ustun, ro'yxatdagi qatorlarga doim qo'yiladi.
alter table public.role_permissions disable trigger role_permissions_set_updated_at;

with plan (role, module, old_flags, flags) as (
  values
    -- Kassir: kassa, sotuv, nasiya, terminal, kassadan xarajat, yoqilg'i qabuli, kassani sanash,
    -- nosozlik — faqat o'zi kiritganini ko'radi. Xodimlar ro'yxati — kerak emas.
    ('cashier', 'employees', 'V', ''),
    -- Buxgalter: pul bo'limlarida hammasini ko'radi (ishi shu); bankdan tushgan pulni yozadi
    ('accountant', 'finance', 'VCE', 'VCEH'), ('accountant', 'cash', 'VCE', 'VCEH'),
    ('accountant', 'terminal', 'V', 'VEH'), ('accountant', 'credit', 'VCE', 'VCEH'),
    ('accountant', 'vehicles', 'V', 'VH'), ('accountant', 'fuel', 'V', 'VH'),
    ('accountant', 'shifts', 'V', 'VH'), ('accountant', 'faults', 'V', ''),
    -- Menejer: ish jarayoni (smena, xodim, yoqilg'i, nosozlik, vazifa) — pul bo'limlarisiz
    ('manager', 'finance', 'VCED', ''), ('manager', 'cash', 'VCED', ''), ('manager', 'credit', 'VCED', ''),
    ('manager', 'payroll', 'VCE', ''), ('manager', 'reports', 'VC', ''), ('manager', 'excel', 'VC', ''),
    ('manager', 'vehicles', 'VCED', ''), ('manager', 'fuel', 'VCED', 'VCEDH'),
    ('manager', 'shifts', 'VCE', 'VCEH')
),
current_flags as (
  select rp.id, p.flags,
    concat(case when rp.can_view then 'V' end, case when rp.can_create then 'C' end,
      case when rp.can_edit then 'E' end, case when rp.can_delete then 'D' end) = p.old_flags as is_default
  from public.role_permissions rp
  join plan p on rp.role = p.role::public.app_role and rp.module = p.module
)
update public.role_permissions rp
set can_view = case when c.is_default then position('V' in c.flags) > 0 else rp.can_view end,
  can_create = case when c.is_default then position('C' in c.flags) > 0 else rp.can_create end,
  can_edit = case when c.is_default then position('E' in c.flags) > 0 else rp.can_edit end,
  can_delete = case when c.is_default then position('D' in c.flags) > 0 else rp.can_delete end,
  can_all = position('H' in c.flags) > 0
from current_flags c
where rp.id = c.id;

-- Ega hamma yozuv bo'limida hammasini ko'radi
update public.role_permissions
set can_all = true
where role = 'owner' and module = any (private.record_modules());

alter table public.role_permissions enable trigger role_permissions_set_updated_at;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Har kim faqat o'z yozuvini ko'radi
-- ────────────────────────────────────────────────────────────────────────────

drop policy if exists fuel_transactions_select on data.fuel_transactions;
create policy fuel_transactions_select on data.fuel_transactions for select to authenticated
  using (
    ((select private.can('vehicles', 'view')) or (select private.can('kassa', 'view')))
    and ((select private.can('vehicles', 'all')) or (select private.can('kassa', 'all'))
      or created_by = (select auth.uid())
      -- Kolonka o'zi yozgan savdo hech kimniki emas — kassada hamma ko'radi
      or (created_by is null and source = 'device'))
  );

drop policy if exists cash_records_select on data.cash_records;
create policy cash_records_select on data.cash_records for select to authenticated
  using ((select private.can('cash', 'view'))
    and ((select private.can('cash', 'all')) or created_by = (select auth.uid())));

drop policy if exists income_select on data.income;
create policy income_select on data.income for select to authenticated
  using ((select private.can('finance', 'view'))
    and ((select private.can('finance', 'all')) or created_by = (select auth.uid())));

drop policy if exists expenses_select on data.expenses;
create policy expenses_select on data.expenses for select to authenticated
  using ((select private.can('finance', 'view'))
    and ((select private.can('finance', 'all')) or created_by = (select auth.uid())));

drop policy if exists terminal_payments_select on data.terminal_payments;
create policy terminal_payments_select on data.terminal_payments for select to authenticated
  using ((select private.can('terminal', 'view'))
    and ((select private.can('terminal', 'all')) or created_by = (select auth.uid())
      -- Terminal qurilmasi o'zi yozgan to'lov hech kimniki emas
      or (created_by is null and transaction_id is not null)));

-- Qurilmadan kelganlar hech kimniki emas — faqat "hammasini ko'radi"ganlar
drop policy if exists terminal_transactions_select on data.terminal_transactions;
create policy terminal_transactions_select on data.terminal_transactions for select to authenticated
  using ((select private.can('terminal', 'view')) and (select private.can('terminal', 'all')));

drop policy if exists terminal_zreports_select on data.terminal_zreports;
create policy terminal_zreports_select on data.terminal_zreports for select to authenticated
  using ((select private.can('terminal', 'view'))
    and ((select private.can('terminal', 'all')) or created_by = (select auth.uid())));

drop policy if exists terminal_bank_arrivals_select on data.terminal_bank_arrivals;
create policy terminal_bank_arrivals_select on data.terminal_bank_arrivals for select to authenticated
  using ((select private.can('terminal', 'view'))
    and ((select private.can('terminal', 'all')) or created_by = (select auth.uid())));

drop policy if exists credit_entries_select on data.credit_entries;
create policy credit_entries_select on data.credit_entries for select to authenticated
  using ((select private.can('credit', 'view'))
    and ((select private.can('credit', 'all')) or created_by = (select auth.uid())));

drop policy if exists fuel_deliveries_select on data.fuel_deliveries;
create policy fuel_deliveries_select on data.fuel_deliveries for select to authenticated
  using ((select private.can('fuel', 'view'))
    and ((select private.can('fuel', 'all')) or created_by = (select auth.uid())));

drop policy if exists vehicles_select on data.vehicles;
create policy vehicles_select on data.vehicles for select to authenticated
  using ((select private.can('vehicles', 'view'))
    and ((select private.can('vehicles', 'all')) or created_by = (select auth.uid())));

drop policy if exists shifts_select on data.shifts;
create policy shifts_select on data.shifts for select to authenticated
  using ((select private.is_active_user())
    and ((select private.can('shifts', 'all')) or created_by = (select auth.uid())
      or private.owns_employee(employee_id)));

-- Kolonka hisoblagichining oxirgi ko'rsatkichi — kim kiritganidan qat'i nazar (ikki kassir
-- navbatma-navbat yozganda ham keyingi yozuv to'g'ri boshlanishi uchun)
create or replace function private.pump_last_meter(p_pump uuid, p_initial numeric)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select t.meter_end from public.fuel_transactions t
    where t.pump_id = p_pump and t.meter_end is not null
    order by t.sold_at desc, t.created_at desc
    limit 1
  ), p_initial)
$$;

-- Hisobdagi yoqilg'i qoldig'i — hamma kiritgan yozuvlardan (kim so'rashidan qat'i nazar)
alter function private.fuel_book_stock(uuid, timestamptz) security definer;

-- "Hammasini ko'radi" belgisi yo'q odamga jami summa bermaydigan funksiyalar uchun
create or replace function private.require_all(p_module text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can(p_module, 'all') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return true;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. O'chirish yo'q — faqat sabab bilan bekor qilish
-- ────────────────────────────────────────────────────────────────────────────

create or replace function private.void_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array[
    'fuel_transactions', 'cash_records', 'income', 'expenses', 'terminal_payments',
    'terminal_transactions', 'terminal_zreports', 'terminal_bank_arrivals', 'fuel_deliveries',
    'fuel_stock_counts', 'tank_readings', 'pump_readings', 'vehicles'
  ]::text[]
$$;

do $void_cols$
declare
  t text;
begin
  foreach t in array private.void_tables() loop
    execute format('alter table data.%I add column if not exists voided_at timestamptz', t);
    execute format('alter table data.%I add column if not exists voided_by uuid '
      'references public.profiles (id) on delete set null', t);
    execute format('alter table data.%I add column if not exists void_reason text '
      'check (void_reason is null or char_length(void_reason) between 3 and 300)', t);
    execute format('create index if not exists %I on data.%I (branch_id, voided_at) '
      'where voided_at is not null', t || '_voided_idx', t);
  end loop;
end
$void_cols$;

-- DELETE o'rniga: yozuv bekor qilinadi (sababi app.void_reason da). Sababsiz o'chirish — xato.
-- Boshqa narsa o'chirilganda (masalan, tarixi bor rezervuar) ergashib o'chmaydi — xato beradi.
create or replace function private.void_instead_of_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(coalesce(current_setting('app.void_reason', true), '')), '');
begin
  -- Butun shoxobcha o'chirilmoqda (bo'sh shoxobcha, admin) — yozuv haqiqatan o'chadi
  if pg_trigger_depth() > 1 and v_reason is null
    and not exists (select 1 from public.branches b where b.id = old.branch_id)
  then
    return old;
  end if;
  if pg_trigger_depth() > 1 and v_reason is null then
    raise exception 'HAS_HISTORY' using errcode = '23503',
      hint = 'Bu narsaning pul yoki o''lchov tarixi bor — o''chirmang, faolsizlantiring';
  end if;
  if v_reason is null or char_length(v_reason) < 3 then
    raise exception 'VOID_REASON_REQUIRED' using errcode = '22023',
      hint = 'Yozuv o''chirilmaydi — sababini yozib bekor qiling';
  end if;
  -- Nasiyaga bog'langan terminal to'lovi — faqat nasiyani bekor qilish orqali
  if tg_table_name = 'terminal_payments' and exists (
    select 1 from data.credit_entries e where e.terminal_payment_id = old.id and e.cancelled_at is null
  ) then
    raise exception 'CREDIT_LINKED' using errcode = '22023';
  end if;
  execute format(
    'update data.%I set voided_at = now(), voided_by = auth.uid(), void_reason = $1 '
    'where id = $2 and voided_at is null', tg_table_name
  ) using left(v_reason, 300), old.id;
  -- Qurilmadan kelgan to'lov bekor bo'lsa — undan yozilgan terminal to'lovi, daromad va xarajat ham
  if tg_table_name = 'terminal_transactions' then
    update data.terminal_payments
    set voided_at = now(), voided_by = auth.uid(), void_reason = left(v_reason, 300)
    where transaction_id = old.id and voided_at is null;
    update data.income
    set voided_at = now(), voided_by = auth.uid(), void_reason = left(v_reason, 300)
    where terminal_transaction_id = old.id and voided_at is null;
    update data.expenses
    set voided_at = now(), voided_by = auth.uid(), void_reason = left(v_reason, 300)
    where terminal_transaction_id = old.id and voided_at is null;
  end if;
  -- Mashina (sotuv) bekor bo'lsa — uning yoqilg'i qatorlari ham
  if tg_table_name = 'vehicles' then
    update data.fuel_transactions
    set voided_at = now(), voided_by = auth.uid(), void_reason = left(v_reason, 300)
    where vehicle_id = old.id and voided_at is null;
  end if;
  perform set_config('app.voided', coalesce(current_setting('app.voided', true), '') || old.id::text || ',', true);
  return null;
end;
$$;

-- Bekor qilish belgisini sayt orqali qo'lda yozib bo'lmaydi — faqat bekor qilish yo'li bilan
create or replace function private.void_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.voided_at := null;
    new.voided_by := null;
    new.void_reason := null;
  elsif (new.voided_at, new.voided_by, new.void_reason) is distinct from (old.voided_at, old.voided_by, old.void_reason) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return new;
end;
$$;

do $void_triggers$
declare
  t text;
begin
  foreach t in array private.void_tables() loop
    execute format('drop trigger if exists %I on data.%I', t || '_void', t);
    execute format('create trigger %I before delete on data.%I '
      'for each row execute function private.void_instead_of_delete()', t || '_void', t);
    execute format('drop trigger if exists %I on data.%I', t || '_void_guard', t);
    execute format('create trigger %I before insert or update on data.%I '
      'for each row execute function private.void_guard()', t || '_void_guard', t);
  end loop;
end
$void_triggers$;

-- Nasiya yozuvlari: o'chirilmaydi, bekor qilish — credit_cancel() orqali
create or replace function private.forbid_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'VOID_REASON_REQUIRED' using errcode = '22023';
end;
$$;
drop trigger if exists credit_entries_no_delete on data.credit_entries;
create trigger credit_entries_no_delete before delete on data.credit_entries
  for each row execute function private.forbid_delete();

-- Terminal to'lovi va kassadagi kunlik sotuv ham shu yo'l bilan bekor qilinadi
drop policy if exists terminal_payments_delete on data.terminal_payments;
create policy terminal_payments_delete on data.terminal_payments for delete to authenticated
  using ((select private.can('terminal', 'delete')));
drop policy if exists fuel_transactions_delete on data.fuel_transactions;
create policy fuel_transactions_delete on data.fuel_transactions for delete to authenticated
  using (
    ((select private.can('vehicles', 'delete')) and payment_method <> 'mixed')
    or ((select private.can('kassa', 'delete')) and payment_method = 'mixed')
  );
grant delete on data.terminal_payments to authenticated;

-- Bekor qilish: o'chirish huquqi (D) borlar. Har jadvalning o'z o'chirish qoidasi (RLS) ishlaydi.
create or replace function public.void_record(p_table text, p_id uuid, p_reason text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_table is null or not (p_table = any (private.void_tables())) then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  perform set_config('app.void_reason', btrim(p_reason), true);
  perform set_config('app.voided', '', true);
  execute format('delete from public.%I where id = $1', p_table) using p_id;
  perform set_config('app.void_reason', '', true);
  if position(p_id::text in coalesce(current_setting('app.voided', true), '')) = 0 then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
end;
$$;
revoke all on function public.void_record(text, uuid, text) from public, anon;
grant execute on function public.void_record(text, uuid, text) to authenticated;

-- Eski "o'chirish" funksiyalari endi bekor qiladi
select private.patch_function('public.delete_daily_sale(uuid, text)',
  '  delete from public.fuel_transactions where id = p_id;',
  '  perform set_config(''app.void_reason'', btrim(p_reason), true);' || chr(10)
    || '  delete from public.fuel_transactions where id = p_id;' || chr(10)
    || '  perform set_config(''app.void_reason'', '''', true);');
select private.patch_function('public.delete_terminal_payment(uuid, text)',
  '  delete from public.terminal_payments where id = p_id;',
  '  perform set_config(''app.void_reason'', btrim(p_reason), true);' || chr(10)
    || '  delete from public.terminal_payments where id = p_id;' || chr(10)
    || '  perform set_config(''app.void_reason'', '''', true);');
select private.patch_function('public.credit_cancel(uuid, text)',
  '    delete from public.terminal_payments where id = v_payment;',
  '    perform set_config(''app.void_reason'', left(''Nasiya bekor: '' || btrim(p_reason), 300), true);' || chr(10)
    || '    delete from public.terminal_payments where id = v_payment;' || chr(10)
    || '    perform set_config(''app.void_reason'', '''', true);');

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Banklar va karta turlari
-- ────────────────────────────────────────────────────────────────────────────

create or replace function private.terminal_kinds()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['uzcard', 'humo', 'visa', 'mastercard', 'unionpay', 'click', 'payme', 'uzum', 'other']::text[]
$$;

-- Komissiya: {"uzcard": 0.4, "humo": 0.5} — foiz, 0..10
create or replace function private.valid_rates(p_rates jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p_rates) = 'object' and not exists (
    select 1 from jsonb_each(p_rates) e
    where not (e.key = any (private.terminal_kinds()))
      or jsonb_typeof(e.value) <> 'number'
      or (e.value #>> '{}')::numeric < 0 or (e.value #>> '{}')::numeric > 10
  )
$$;

create table if not exists data.banks (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 80),
  short_name text check (short_name is null or char_length(btrim(short_name)) between 1 and 12),
  color text not null default 'blue'
    check (color in ('blue', 'green', 'red', 'orange', 'purple', 'teal', 'navy', 'gray')),
  kinds text[] not null default array['uzcard', 'humo']::text[]
    check (cardinality(kinds) > 0 and kinds <@ private.terminal_kinds()),
  rates jsonb not null default '{}'::jsonb check (private.valid_rates(rates)),
  arrival_days integer not null default 1 check (arrival_days between 0 and 10),
  note text check (note is null or char_length(note) <= 300),
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (branch_id, name)
);
comment on table data.banks is 'Terminal banklari: qaysi kartalarni qabul qiladi, komissiya, puli necha kunda tushadi';

insert into private.branch_tables (name, on_branch_delete) values ('banks', 'cascade')
on conflict (name) do nothing;

alter table data.banks enable row level security;
drop policy if exists banks_only_branch on data.banks;
create policy banks_only_branch on data.banks as restrictive for all to authenticated
  using (branch_id = (select private.current_branch()))
  with check (branch_id = (select private.current_branch()));
drop policy if exists banks_select on data.banks;
create policy banks_select on data.banks for select to authenticated
  using ((select private.can('terminal', 'view')) or (select private.can('kassa', 'view'))
    or (select private.can('credit', 'view')));
drop policy if exists banks_insert on data.banks;
create policy banks_insert on data.banks for insert to authenticated
  with check ((select private.can('terminal', 'edit')));
drop policy if exists banks_update on data.banks;
create policy banks_update on data.banks for update to authenticated
  using ((select private.can('terminal', 'edit')))
  with check ((select private.can('terminal', 'edit')));
drop policy if exists banks_delete on data.banks;
create policy banks_delete on data.banks for delete to authenticated
  using ((select private.can('terminal', 'delete')));

revoke all on data.banks from public, anon;
grant select, insert, update, delete on data.banks to authenticated;
grant all on data.banks to service_role;

create or replace trigger banks_set_updated_at before update on data.banks
  for each row execute function private.set_updated_at();
create or replace trigger banks_set_creator before insert or update on data.banks
  for each row execute function private.set_creator();
create or replace trigger banks_audit after insert or update or delete on data.banks
  for each row execute function private.write_audit_log();

-- Karta turlari ro'yxati kengaydi: eski check'lar yangisiga almashadi
do $kinds$
declare
  c record;
begin
  for c in
    select con.conname, rel.relname
    from pg_constraint con
    join pg_class rel on rel.oid = con.conrelid
    join pg_namespace n on n.oid = rel.relnamespace
    where n.nspname = 'data' and con.contype = 'c'
      and rel.relname in ('terminal_payments', 'terminal_zreports', 'terminal_bank_arrivals',
        'terminal_sources', 'terminal_transactions')
      and pg_get_constraintdef(con.oid) like '%''payme''%'
  loop
    execute format('alter table data.%I drop constraint %I', c.relname, c.conname);
  end loop;
end
$kinds$;
alter table data.terminal_payments drop constraint if exists terminal_payments_kind_check;
alter table data.terminal_zreports drop constraint if exists terminal_zreports_kind_check;
alter table data.terminal_bank_arrivals drop constraint if exists terminal_bank_arrivals_kind_check;
alter table data.terminal_transactions drop constraint if exists terminal_transactions_kind_check;
alter table data.terminal_sources drop constraint if exists terminal_sources_default_kind_check;
alter table data.terminal_payments add constraint terminal_payments_kind_check
  check (kind = any (private.terminal_kinds()));
alter table data.terminal_zreports add constraint terminal_zreports_kind_check
  check (kind = any (private.terminal_kinds()));
alter table data.terminal_bank_arrivals add constraint terminal_bank_arrivals_kind_check
  check (kind = any (private.terminal_kinds()));
alter table data.terminal_transactions add constraint terminal_transactions_kind_check
  check (kind = any (private.terminal_kinds()));
alter table data.terminal_sources add constraint terminal_sources_default_kind_check
  check (default_kind = any (private.terminal_kinds()));

select private.patch_function(
  'private.terminal_add(jsonb, integer, text, uuid, text, text)',
  'v_kind not in (''uzcard'', ''humo'', ''click'', ''payme'', ''other'')',
  'not (v_kind = any (private.terminal_kinds()))');
select private.patch_function('public.credit_pay(uuid, numeric, text, text, text)',
  'coalesce(p_kind, '''') not in (''uzcard'', ''humo'', ''click'', ''payme'', ''other'')',
  'not (coalesce(p_kind, '''') = any (private.terminal_kinds()))');

-- Qaysi bank: to'lov, Z-hisobot, bankdan tushgan pul, qurilma (manba) va undan kelgan tranzaksiya
alter table data.terminal_payments add column if not exists bank_id uuid
  references data.banks (id) on delete restrict;
alter table data.terminal_zreports add column if not exists bank_id uuid
  references data.banks (id) on delete restrict;
alter table data.terminal_bank_arrivals add column if not exists bank_id uuid
  references data.banks (id) on delete restrict;
alter table data.terminal_sources add column if not exists bank_id uuid
  references data.banks (id) on delete set null;
alter table data.terminal_transactions add column if not exists bank_id uuid
  references data.banks (id) on delete restrict;
create index if not exists terminal_payments_bank_idx on data.terminal_payments (bank_id);
create index if not exists terminal_transactions_bank_idx on data.terminal_transactions (bank_id);

-- Bir kun, bir bank, bir karta turi — bitta Z-hisobot
alter table data.terminal_zreports drop constraint if exists terminal_zreports_day_kind_key;
drop index if exists data.terminal_zreports_day_kind_key;
create unique index if not exists terminal_zreports_day_bank_kind_key on data.terminal_zreports
  (branch_id, day, coalesce(bank_id, '00000000-0000-0000-0000-000000000000'::uuid), kind)
  where voided_at is null;

-- Bank tanlansa: shu shoxobchaniki, faol va bu karta turini qabul qiladi.
-- Bank yozilmasa: qurilma tranzaksiyasidan yoki manbadan olinadi.
create or replace function private.terminal_bank_fill()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text;
  v_old_kind text;
  v_old_bank uuid;
  v_bank data.banks;
begin
  -- Har jadvalning o'z ustunlari: faqat shu jadvalga tegishli tarmoq bajariladi
  if tg_table_name = 'terminal_transactions' then
    if new.bank_id is null and new.source_id is not null then
      select s.bank_id into new.bank_id from data.terminal_sources s where s.id = new.source_id;
    end if;
  elsif tg_table_name = 'terminal_payments' then
    if new.bank_id is null and new.transaction_id is not null then
      select t.bank_id into new.bank_id from data.terminal_transactions t where t.id = new.transaction_id;
    end if;
  end if;
  if tg_table_name = 'terminal_sources' then
    v_kind := new.default_kind;
    if tg_op = 'UPDATE' then
      v_old_kind := old.default_kind;
    end if;
  else
    v_kind := new.kind;
    if tg_op = 'UPDATE' then
      v_old_kind := old.kind;
    end if;
  end if;
  if tg_op = 'UPDATE' then
    v_old_bank := old.bank_id;
  end if;
  if new.bank_id is not null and (tg_op = 'INSERT' or new.bank_id is distinct from v_old_bank
    or v_kind is distinct from v_old_kind)
  then
    select b.* into v_bank from data.banks b where b.id = new.bank_id;
    if not found or v_bank.branch_id <> new.branch_id then
      raise exception 'NOT_FOUND' using errcode = '22023';
    end if;
    if tg_table_name <> 'terminal_transactions' and not (v_kind = any (v_bank.kinds)) then
      raise exception 'BANK_KIND' using errcode = '22023';
    end if;
  end if;
  return new;
end;
$$;

do $bank_triggers$
declare
  t text;
begin
  foreach t in array array['terminal_payments', 'terminal_zreports', 'terminal_bank_arrivals',
    'terminal_sources', 'terminal_transactions'] loop
    execute format('drop trigger if exists %I on data.%I', t || '_bank', t);
    execute format('create trigger %I before insert or update on data.%I '
      'for each row execute function private.terminal_bank_fill()', t || '_bank', t);
  end loop;
end
$bank_triggers$;

-- Yangi ustunlar ko'rinishlarga ham chiqsin; bekor qilinganlar ko'rinmaydi (hisobga kirmaydi)
do $views$
declare
  t text;
begin
  foreach t in array private.void_tables() loop
    execute format(
      'create or replace view public.%1$I with (security_invoker = true) as '
      'select * from data.%1$I where branch_id = (select private.current_branch()) and voided_at is null '
      'with local check option', t
    );
    execute format('alter view public.%I alter column branch_id set default private.current_branch()', t);
  end loop;
  foreach t in array array['banks', 'terminal_sources'] loop
    execute format(
      'create or replace view public.%1$I with (security_invoker = true) as '
      'select * from data.%1$I where branch_id = (select private.current_branch()) '
      'with local check option', t
    );
    execute format('alter view public.%I alter column branch_id set default private.current_branch()', t);
  end loop;
end
$views$;
revoke all on public.banks from public, anon, authenticated, service_role;
grant select, insert, update, delete on public.banks to authenticated, service_role;
grant delete on public.terminal_payments to authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Muhr: o'zgarishlar zanjiri
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists private.ledger (
  id bigint generated always as identity primary key,
  at timestamptz not null default clock_timestamp(),
  branch_id uuid,
  tbl text not null,
  row_id text not null,
  op text not null check (op in ('init', 'insert', 'update', 'delete')),
  actor uuid,
  -- app — saytdan; device — qurilma kaliti bilan; system — avtomatika va migratsiya;
  -- direct — bazaga to'g'ridan-to'g'ri (SQL oynasi): shubhali
  via text not null check (via in ('app', 'device', 'system', 'direct')),
  row_hash text,
  prev_hash text not null,
  hash text not null
);
create index if not exists ledger_branch_at_idx on private.ledger (branch_id, at);
create index if not exists ledger_row_idx on private.ledger (tbl, row_id);
alter table private.ledger enable row level security;
revoke all on private.ledger from public, anon, authenticated;

-- Har yozuvning oxirgi muhri
create table if not exists private.ledger_head (
  tbl text not null,
  row_id text not null,
  branch_id uuid,
  row_hash text not null,
  ledger_id bigint not null,
  primary key (tbl, row_id)
);
alter table private.ledger_head enable row level security;
revoke all on private.ledger_head from public, anon, authenticated;

-- Oxirgi tekshiruv natijasi (shoxobcha bo'yicha)
create table if not exists private.seal_state (
  branch_id uuid primary key,
  checked_at timestamptz not null,
  result jsonb not null
);
alter table private.seal_state enable row level security;
revoke all on private.seal_state from public, anon, authenticated;

create or replace function private.ledger_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select private.void_tables() || array['credit_entries', 'pay_items', 'fuel_categories', 'banks']::text[]
$$;

-- Yozuvning muhri: hamma ustunlari (vaqt — UTC, bo'sh ustunlar hisobga olinmaydi)
create or replace function private.row_seal(p_row jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(jsonb_strip_nulls(p_row)::text, 'UTF8')), 'hex')
$$;

create or replace function private.ledger_via()
returns text
language sql
stable
set search_path = ''
as $$
  -- Avval API so'rovining tokeni (uni foydalanuvchi o'zgartira olmaydi), keyin avtomatik ishlar belgisi
  select case
    when coalesce(current_setting('request.jwt.claims', true), '') <> '' then
      case coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '')
        when 'authenticated' then 'app'
        when 'anon' then 'device'
        when 'service_role' then 'system'
        else 'direct'
      end
    when coalesce(current_setting('app.via', true), '') in ('device', 'system') then current_setting('app.via', true)
    else 'direct'
  end
$$;

create or replace function private.ledger_append(
  p_tbl text, p_row_id text, p_branch uuid, p_op text, p_row_hash text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prev text;
  v_actor uuid := auth.uid();
  v_via text := private.ledger_via();
  v_hash text;
  v_id bigint;
begin
  -- Zanjir bitta navbatda yoziladi
  perform pg_advisory_xact_lock(hashtext('zapravka.ledger'));
  select l.hash into v_prev from private.ledger l order by l.id desc limit 1;
  v_prev := coalesce(v_prev, repeat('0', 64));
  v_hash := encode(sha256(convert_to(concat_ws('|', v_prev, p_tbl, p_row_id, p_op,
    coalesce(p_row_hash, '-'), coalesce(v_actor::text, '-'), v_via), 'UTF8')), 'hex');
  insert into private.ledger (branch_id, tbl, row_id, op, actor, via, row_hash, prev_hash, hash)
  values (p_branch, p_tbl, p_row_id, p_op, v_actor, v_via, p_row_hash, v_prev, v_hash)
  returning id into v_id;
  if p_op = 'delete' then
    delete from private.ledger_head where tbl = p_tbl and row_id = p_row_id;
  else
    insert into private.ledger_head (tbl, row_id, branch_id, row_hash, ledger_id)
    values (p_tbl, p_row_id, p_branch, p_row_hash, v_id)
    on conflict (tbl, row_id) do update
      set row_hash = excluded.row_hash, ledger_id = excluded.ledger_id, branch_id = excluded.branch_id;
  end if;
end;
$$;

create or replace function private.ledger_trigger()
returns trigger
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
begin
  if tg_op = 'DELETE' then
    perform private.ledger_append(tg_table_name, old.id::text, old.branch_id, 'delete', null);
    return old;
  end if;
  perform private.ledger_append(tg_table_name, new.id::text, new.branch_id, lower(tg_op),
    private.row_seal(to_jsonb(new)));
  return new;
end;
$$;

-- Mavjud yozuvning boshlang'ich muhri
create or replace function private.ledger_seed(p_tbl text, p_id text, p_branch uuid)
returns void
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  v_row jsonb;
begin
  execute format('select to_jsonb(x) from data.%I x where x.id::text = $1', p_tbl) into v_row using p_id;
  perform private.ledger_append(p_tbl, p_id, p_branch, 'init', private.row_seal(v_row));
end;
$$;

do $ledger$
declare
  t text;
  r record;
begin
  perform set_config('app.via', 'system', true);
  foreach t in array private.ledger_tables() loop
    execute format('drop trigger if exists %I on data.%I', 'zz_' || t || '_ledger', t);
    execute format('create trigger %I after insert or update or delete on data.%I '
      'for each row execute function private.ledger_trigger()', 'zz_' || t || '_ledger', t);
    -- Mavjud yozuvlar zanjirga bir marta "boshlang'ich" muhr bilan kiradi
    for r in execute format(
      'select x.id::text as id, x.branch_id, x.created_at from data.%I x '
      'where not exists (select 1 from private.ledger_head h where h.tbl = %L and h.row_id = x.id::text) '
      'order by x.created_at, x.id', t, t)
    loop
      perform private.ledger_seed(t, r.id, r.branch_id);
    end loop;
  end loop;
end
$ledger$;

-- Yoqilg'i qabuli bekor qilinsa — sensor topgan quyilish yana tasdiq kutadi
create or replace trigger fuel_deliveries_refill_void after update of voided_at on data.fuel_deliveries
  for each row when (old.voided_at is null and new.voided_at is not null and new.refill_id is not null)
  execute function private.sync_refill_status();

-- To'g'ridan-to'g'ri jadvaldan o'qiydigan funksiyalar bekor qilinganlarni hisobga olmasin
select private.patch_function('public.admin_customers()',
  'where cv.customer_id = c.id and (v_admin or b.station_id = v_station)',
  'where cv.customer_id = c.id and v.voided_at is null and (v_admin or b.station_id = v_station)');
select private.patch_function('public.customer_dashboard()',
  '      from data.vehicles v' || chr(10) || '      where v.plate_number = any (v_plates)',
  '      from data.vehicles v' || chr(10) || '      where v.plate_number = any (v_plates) and v.voided_at is null');
select private.patch_function('public.customer_dashboard()',
  '      join data.fuel_categories fc on fc.id = ft.fuel_category_id' || chr(10) || '    )',
  '      join data.fuel_categories fc on fc.id = ft.fuel_category_id' || chr(10)
    || '      where ft.voided_at is null' || chr(10) || '    )');
select private.patch_function('public.branches_overview(date, date)',
  '(select max(t.sold_at) from data.fuel_transactions t where t.branch_id = b.id)',
  '(select max(t.sold_at) from data.fuel_transactions t where t.branch_id = b.id and t.voided_at is null)');
select private.patch_function('private.tank_refill_step(uuid, numeric, timestamptz)',
  'where r.tank_id = p_tank and r.source = ''device'' and r.volume is not null',
  'where r.tank_id = p_tank and r.source = ''device'' and r.volume is not null and r.voided_at is null');

-- Muhrni tekshirish: zanjir butunmi, har yozuv oxirgi muhriga mosmi, bazada qo'lda o'zgartirilganlar
create or replace function private.seal_run(p_branch uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone = 'UTC'
as $$
declare
  v_prev text := repeat('0', 64);
  v_broken bigint;
  v_total bigint := 0;
  l record;
  t text;
  v_missing jsonb := '[]'::jsonb;
  v_changed jsonb := '[]'::jsonb;
  v_gone jsonb := '[]'::jsonb;
  v_part_missing jsonb;
  v_part_changed jsonb;
  v_part_gone jsonb;
  v_direct_count integer;
  v_direct jsonb;
  v_result jsonb;
begin
  -- 1) Zanjir: har halqa oldingisidan to'g'ri hisoblanganmi
  for l in
    select x.id, x.tbl, x.row_id, x.op, x.row_hash, x.actor, x.via, x.prev_hash, x.hash
    from private.ledger x order by x.id
  loop
    v_total := v_total + 1;
    if l.prev_hash <> v_prev or l.hash <> encode(sha256(convert_to(concat_ws('|', v_prev, l.tbl, l.row_id,
      l.op, coalesce(l.row_hash, '-'), coalesce(l.actor::text, '-'), l.via), 'UTF8')), 'hex')
    then
      v_broken := l.id;
      exit;
    end if;
    v_prev := l.hash;
  end loop;

  -- 2) Yozuvlar va ularning oxirgi muhri
  foreach t in array private.ledger_tables() loop
    execute format(
      'select coalesce(jsonb_agg(jsonb_build_object(''tbl'', %1$L, ''id'', x.id)) filter (where h.row_id is null), ''[]''), '
      'coalesce(jsonb_agg(jsonb_build_object(''tbl'', %1$L, ''id'', x.id)) '
      '  filter (where h.row_id is not null and h.row_hash <> private.row_seal(to_jsonb(x))), ''[]'') '
      'from data.%1$I x left join private.ledger_head h on h.tbl = %1$L and h.row_id = x.id::text '
      'where x.branch_id = $1', t)
    into v_part_missing, v_part_changed using p_branch;
    execute format(
      'select coalesce(jsonb_agg(jsonb_build_object(''tbl'', %1$L, ''id'', h.row_id)), ''[]'') '
      'from private.ledger_head h where h.tbl = %1$L and h.branch_id = $1 '
      'and not exists (select 1 from data.%1$I x where x.id::text = h.row_id)', t)
    into v_part_gone using p_branch;
    v_missing := v_missing || v_part_missing;
    v_changed := v_changed || v_part_changed;
    v_gone := v_gone || v_part_gone;
  end loop;

  -- 3) So'nggi 30 kunda bazaga to'g'ridan-to'g'ri kiritilgan o'zgarishlar
  select count(*) into v_direct_count from private.ledger x
  where x.branch_id = p_branch and x.via = 'direct' and x.at > now() - interval '30 days';
  select coalesce(jsonb_agg(jsonb_build_object('tbl', d.tbl, 'id', d.row_id, 'op', d.op, 'at', d.at)
    order by d.id desc), '[]'::jsonb)
  into v_direct
  from (
    select x.id, x.tbl, x.row_id, x.op, x.at from private.ledger x
    where x.branch_id = p_branch and x.via = 'direct' and x.at > now() - interval '30 days'
    order by x.id desc limit 20
  ) d;

  v_result := jsonb_build_object(
    'checked_at', now(),
    'entries', v_total,
    'chain_ok', v_broken is null,
    'broken_at', v_broken,
    'changed', jsonb_build_object('count', jsonb_array_length(v_changed),
      'items', coalesce((select jsonb_agg(e) from (select e from jsonb_array_elements(v_changed) e limit 20) s), '[]'::jsonb)),
    'missing', jsonb_build_object('count', jsonb_array_length(v_missing),
      'items', coalesce((select jsonb_agg(e) from (select e from jsonb_array_elements(v_missing) e limit 20) s), '[]'::jsonb)),
    'gone', jsonb_build_object('count', jsonb_array_length(v_gone),
      'items', coalesce((select jsonb_agg(e) from (select e from jsonb_array_elements(v_gone) e limit 20) s), '[]'::jsonb)),
    'direct', jsonb_build_object('count', v_direct_count, 'items', v_direct)
  );
  v_result := v_result || jsonb_build_object('ok', v_broken is null and jsonb_array_length(v_changed) = 0
    and jsonb_array_length(v_missing) = 0 and jsonb_array_length(v_gone) = 0);
  insert into private.seal_state (branch_id, checked_at, result) values (p_branch, now(), v_result)
  on conflict (branch_id) do update set checked_at = excluded.checked_at, result = excluded.result;
  return v_result;
end;
$$;

create or replace function public.seal_check()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.can('audit', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return private.seal_run(private.current_branch());
end;
$$;

-- Bekor qilingan yozuvlar (kim kiritgan, kim va nega bekor qilgan)
create or replace function public.voided_records(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t text;
  v_all jsonb := '[]'::jsonb;
  v_part jsonb;
  v_amount text;
  v_quantity text;
  v_at text;
begin
  if not private.can('audit', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if abs(p_to - p_from) > 92 then
    raise exception 'RANGE_TOO_LONG' using errcode = '22023';
  end if;
  foreach t in array private.void_tables() loop
    v_amount := case t
      when 'terminal_zreports' then 'x.z_total'
      when 'fuel_deliveries' then 'x.total_cost'
      when 'fuel_stock_counts' then 'null::numeric'
      when 'tank_readings' then 'null::numeric'
      when 'vehicles' then 'null::numeric'
      else 'x.amount'
    end;
    v_quantity := case t
      when 'fuel_transactions' then 'x.quantity'
      when 'fuel_deliveries' then 'x.quantity'
      when 'fuel_stock_counts' then 'x.measured_quantity'
      when 'tank_readings' then 'x.volume'
      when 'pump_readings' then 'x.volume'
      else 'null::numeric'
    end;
    v_at := case t
      when 'fuel_transactions' then 'x.sold_at'
      when 'income' then 'x.received_at'
      when 'expenses' then 'x.spent_at'
      when 'terminal_payments' then 'x.paid_at'
      when 'terminal_transactions' then 'x.occurred_at'
      when 'terminal_zreports' then 'private.tashkent_day_start(x.day)'
      when 'terminal_bank_arrivals' then 'private.tashkent_day_start(x.arrived_on)'
      when 'fuel_deliveries' then 'x.delivered_at'
      when 'fuel_stock_counts' then 'x.counted_at'
      else 'x.recorded_at'
    end;
    execute format(
      'select coalesce(jsonb_agg(jsonb_build_object(''table'', %1$L, ''id'', x.id, ''amount'', %2$s, '
      '''quantity'', %3$s, ''at'', %4$s, ''created_by'', cp.full_name, ''created_at'', x.created_at, '
      '''voided_by'', vp.full_name, ''voided_at'', x.voided_at, ''reason'', x.void_reason)), ''[]'') '
      'from data.%1$I x '
      'left join public.profiles cp on cp.id = x.created_by '
      'left join public.profiles vp on vp.id = x.voided_by '
      'where x.branch_id = private.current_branch() and x.voided_at is not null '
      'and x.voided_at >= private.tashkent_day_start($1) and x.voided_at < private.tashkent_day_start($2 + 1)',
      t, v_amount, v_quantity, v_at)
    into v_part using least(p_from, p_to), greatest(p_from, p_to);
    v_all := v_all || v_part;
  end loop;
  return coalesce((
    select jsonb_agg(e order by (e ->> 'voided_at')::timestamptz desc) from jsonb_array_elements(v_all) e
  ), '[]'::jsonb);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Hisob-kitob: bank bo'yicha terminal, ko'r sanoq
-- ────────────────────────────────────────────────────────────────────────────

create or replace function private.no_bank()
returns uuid
language sql
immutable
set search_path = ''
as $$
  select '00000000-0000-0000-0000-000000000000'::uuid
$$;

-- Har kun, bank va karta turi: kiritilgan, qurilmadan kelgan, Z-hisobot, komissiya, bankdan
-- kutilgan va tushgan pul. Chaqirgan odamning huquqi bilan ishlaydi (kassir — faqat o'zinikini).
create or replace function private.terminal_bank_lines(p_from date, p_to date)
returns table (
  day date, bank_id uuid, kind text, pay_count bigint, paid numeric, refunded numeric, net numeric,
  auto_net numeric, auto_count bigint, z_total numeric, z_count bigint, z_id uuid,
  arrived numeric, arrived_on date, arrival_id uuid, rate numeric, commission numeric,
  expected numeric, arrival_days integer
)
language sql
stable
set search_path = ''
as $$
  with
  span as (select least(p_from, p_to) as d_from, greatest(p_from, p_to) as d_to),
  pay as (
    select private.tashkent_date(p.paid_at) as day, coalesce(p.bank_id, private.no_bank()) as bk, p.kind,
      count(*) filter (where not p.is_refund) as n,
      coalesce(sum(p.amount) filter (where not p.is_refund), 0) as paid,
      coalesce(sum(p.amount) filter (where p.is_refund), 0) as refunded
    from public.terminal_payments p, span s
    where p.paid_at >= private.tashkent_day_start(s.d_from) and p.paid_at < private.tashkent_day_start(s.d_to + 1)
    group by 1, 2, 3
  ),
  auto as (
    select private.tashkent_date(t.occurred_at) as day, coalesce(t.bank_id, private.no_bank()) as bk, t.kind,
      count(*) filter (where t.direction = 'in') as n,
      coalesce(sum(t.amount) filter (where t.direction = 'in'), 0)
        - coalesce(sum(t.amount) filter (where t.direction = 'out'), 0) as net
    from public.terminal_transactions t, span s
    where t.occurred_at >= private.tashkent_day_start(s.d_from) and t.occurred_at < private.tashkent_day_start(s.d_to + 1)
      -- Xizmatlar terminali (daromadga yoziladi) yoqilg'i hisobiga kirmaydi
      and not exists (
        select 1 from public.terminal_sources src where src.id = t.source_id and src.income_category_id is not null
      )
    group by 1, 2, 3
  ),
  zr as (
    select z.day, coalesce(z.bank_id, private.no_bank()) as bk, z.kind,
      sum(z.z_total) as z_total, sum(z.z_count)::bigint as z_count,
      (array_agg(z.id order by z.created_at desc))[1] as z_id
    from public.terminal_zreports z, span s
    where z.day between s.d_from and s.d_to
    group by 1, 2, 3
  ),
  arr as (
    select a.sales_day as day, coalesce(a.bank_id, private.no_bank()) as bk, a.kind,
      sum(a.amount) as arrived, max(a.arrived_on) as arrived_on,
      (array_agg(a.id order by a.created_at desc))[1] as arrival_id
    from public.terminal_bank_arrivals a, span s
    where a.sales_day between s.d_from and s.d_to
    group by 1, 2, 3
  ),
  keys as (
    select pay.day, pay.bk, pay.kind from pay
    union select auto.day, auto.bk, auto.kind from auto
    union select zr.day, zr.bk, zr.kind from zr
    union select arr.day, arr.bk, arr.kind from arr
  ),
  base as (
    select k.day, k.bk, k.kind,
      coalesce(p.n, 0) as pay_count, coalesce(p.paid, 0) as paid, coalesce(p.refunded, 0) as refunded,
      coalesce(p.paid, 0) - coalesce(p.refunded, 0) as net,
      a.net as auto_net, coalesce(a.n, 0) as auto_count,
      z.z_total, z.z_count, z.z_id,
      r.arrived, r.arrived_on, r.arrival_id,
      coalesce((b.rates ->> k.kind)::numeric, 0) as rate,
      coalesce(b.arrival_days, 1) as arrival_days
    from keys k
    left join pay p on p.day = k.day and p.bk = k.bk and p.kind = k.kind
    left join auto a on a.day = k.day and a.bk = k.bk and a.kind = k.kind
    left join zr z on z.day = k.day and z.bk = k.bk and z.kind = k.kind
    left join arr r on r.day = k.day and r.bk = k.bk and r.kind = k.kind
    left join public.banks b on b.id = k.bk
  )
  select x.day, nullif(x.bk, private.no_bank()), x.kind, x.pay_count, x.paid, x.refunded, x.net,
    x.auto_net, x.auto_count, x.z_total, x.z_count, x.z_id, x.arrived, x.arrived_on, x.arrival_id,
    x.rate,
    round(x.net * x.rate / 100, 2),
    x.net - round(x.net * x.rate / 100, 2),
    x.arrival_days
  from base x
  order by x.day, x.bk, x.kind
$$;

create or replace function public.terminal_banks(p_from date, p_to date)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
begin
  if not private.can('terminal', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if abs(p_to - p_from) > 92 then
    raise exception 'RANGE_TOO_LONG' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'today', private.tashkent_date(now()),
    'all', private.can('terminal', 'all'),
    'banks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', b.id, 'name', b.name, 'short_name', b.short_name, 'color', b.color,
        'kinds', to_jsonb(b.kinds), 'rates', b.rates, 'arrival_days', b.arrival_days, 'note', b.note,
        'sort_order', b.sort_order, 'is_active', b.is_active
      ) order by b.sort_order, b.name)
      from public.banks b
    ), '[]'::jsonb),
    'lines', coalesce((
      select jsonb_agg(to_jsonb(l)) from private.terminal_bank_lines(p_from, p_to) l
    ), '[]'::jsonb)
  );
end;
$$;

-- Kassa paneli: kolonkaning oxirgi ko'rsatkichi hammaning yozuvidan; kutilgan naqd pul —
-- faqat "hammasini ko'radi"ganlarga (kassir ko'r sanaydi)
select private.patch_function('public.kassa_day(date)',
  '          ''last_meter'', coalesce((' || chr(10)
    || '            select t.meter_end from public.fuel_transactions t' || chr(10)
    || '            where t.pump_id = p.id and t.meter_end is not null' || chr(10)
    || '            order by t.sold_at desc, t.created_at desc' || chr(10)
    || '            limit 1' || chr(10)
    || '          ), p.initial_meter)',
  '          ''last_meter'', private.pump_last_meter(p.id, p.initial_meter)');
select private.patch_function('public.kassa_day(date)',
  '''cash_expected'', tt.sales - tt.terminal_net - cr.given + cr.back_card,',
  '''cash_expected'', case when private.can(''kassa'', ''all'') then tt.sales - tt.terminal_net - cr.given + cr.back_card end,');

-- Nasiya: bugungi jami — faqat "hammasini ko'radi"ganlarga
select private.patch_function('public.credit_panel()',
  '''given_today'', (select coalesce(sum(x.given), 0) from private.credit_totals(v_start, v_start + interval ''1 day'') x),',
  '''given_today'', case when private.can(''credit'', ''all'') then (select coalesce(sum(x.given), 0)'
    || ' from private.credit_totals(v_start, v_start + interval ''1 day'') x) end,');
select private.patch_function('public.credit_panel()',
  '''back_today'', (select coalesce(sum(x.back_cash + x.back_card + x.back_transfer), 0)' || chr(10)
    || '      from private.credit_totals(v_start, v_start + interval ''1 day'') x),',
  '''back_today'', case when private.can(''credit'', ''all'') then (select coalesce(sum(x.back_cash + x.back_card + x.back_transfer), 0)'
    || chr(10) || '      from private.credit_totals(v_start, v_start + interval ''1 day'') x) end,');

-- Terminal solishtiruvi va kunlik hisobot — butun shoxobcha summasi: faqat "hammasini ko'radi"ganlarga
select private.patch_function('public.terminal_reconcile(date, date)',
  'select least(p_from, p_to) as d_from, greatest(p_from, p_to) as d_to',
  'select least(p_from, p_to) as d_from, greatest(p_from, p_to) as d_to where private.require_all(''terminal'')');
select private.patch_function('public.day_report(date)',
  'if not private.can(''finance'', ''view'') then',
  'if not private.can(''finance'', ''view'') or not private.can(''finance'', ''all'') then');

-- Nosozlik tuzatilib narxi yozilsa — xarajat doim yoziladi (kim tuzatganidan qat'i nazar):
-- ta'mirlash puli hisobdan chetda qolmaydi
select private.patch_function(
  'public.fault_move(uuid, text, text, numeric, text)',
  'v_expense is null and private.can(''finance'', ''create'') then',
  'v_expense is null then');

-- Avtomatik ishlar (cron) muhrda "system" bo'lib yoziladi
select private.patch_function('private.close_day_all(date)',
  'begin' || chr(10) || '  for b in select br.id from public.branches br',
  'begin' || chr(10) || '  perform set_config(''app.via'', ''system'', true);' || chr(10)
    || '  for b in select br.id from public.branches br');
select private.patch_function('private.ai_run_checks()',
  'begin' || chr(10) || '  for b in select br.id from public.branches br',
  'begin' || chr(10) || '  perform set_config(''app.via'', ''system'', true);' || chr(10)
    || '  for b in select br.id from public.branches br');

-- ────────────────────────────────────────────────────────────────────────────
-- 7. AI tekshiruvlari
-- ────────────────────────────────────────────────────────────────────────────

alter table data.ai_alerts drop constraint if exists ai_alerts_kind_check;
alter table data.ai_alerts add constraint ai_alerts_kind_check check (kind in (
  'pump_silent', 'pressure_drop', 'pressure_cold', 'kassa_device_gap', 'terminal_gap',
  'zreport_gap', 'day_loss', 'expense_spike', 'camera_silent', 'weather_cold', 'weather_hot',
  'stock_low',
  'tank_silent', 'tank_low', 'tank_high', 'tank_pressure', 'tank_water', 'tank_temperature',
  'tank_loss', 'tank_book', 'tank_inspection', 'refill_pending', 'delivery_short',
  'post_empty', 'shift_late', 'shift_long', 'cash_gap', 'cash_uncounted', 'doc_expiring',
  'salary_due', 'money_pending',
  'credit_overdue', 'credit_limit', 'fault_stop', 'fault_old',
  'bank_z_gap', 'bank_z_missing', 'bank_auto_gap', 'bank_short', 'bank_late',
  'terminal_duplicate', 'refund_spike', 'void_spike', 'seal_broken', 'seal_direct'
));

create or replace function private.ai_control_checks()
returns table (key text, kind text, severity text, entity_id uuid, params jsonb)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_today date := private.tashkent_date(now());
  v_yesterday date := private.tashkent_date(now()) - 1;
  v_branch uuid := private.current_branch();
  r record;
  v_seal jsonb;
  v_checked timestamptz;
  v_diff numeric;
begin
  -- Bank bo'yicha terminal (banklar kiritilgandan keyin)
  if exists (select 1 from public.banks b where b.is_active) then
    for r in
      select l.*, coalesce(b.name, '') as bank
      from private.terminal_bank_lines(v_today - 14, v_today) l
      left join public.banks b on b.id = l.bank_id
    loop
      -- Kecha: Z-hisobot kassir kiritganidan farq qiladi
      if r.day = v_yesterday and r.z_total is not null and abs(r.z_total - r.net) > 1000 then
        v_diff := r.z_total - r.net;
        key := 'bank_z_gap:' || coalesce(r.bank_id::text, '-') || ':' || r.kind || ':' || r.day;
        kind := 'bank_z_gap';
        severity := case when abs(v_diff) > greatest(50000, 0.05 * greatest(r.z_total, r.net)) then 'critical' else 'warn' end;
        entity_id := r.bank_id;
        params := jsonb_build_object('bank', r.bank, 'kind', r.kind, 'day', r.day, 'z', r.z_total,
          'manual', r.net, 'diff', v_diff);
        return next;
      end if;
      -- Kecha to'lov bo'lgan, Z-hisobot yo'q
      if r.day = v_yesterday and r.z_total is null and r.pay_count > 0 then
        key := 'bank_z_missing:' || coalesce(r.bank_id::text, '-') || ':' || r.kind || ':' || r.day;
        kind := 'bank_z_missing';
        severity := 'warn';
        entity_id := r.bank_id;
        params := jsonb_build_object('bank', r.bank, 'kind', r.kind, 'day', r.day, 'manual', r.net);
        return next;
      end if;
      -- Qurilmadan kelgani kassir kiritganidan farq qiladi
      if r.day < v_today and r.auto_count > 0 and r.pay_count > 0 and abs(r.auto_net - r.net) > 1000 then
        key := 'bank_auto_gap:' || coalesce(r.bank_id::text, '-') || ':' || r.kind || ':' || r.day;
        kind := 'bank_auto_gap';
        severity := 'warn';
        entity_id := r.bank_id;
        params := jsonb_build_object('bank', r.bank, 'kind', r.kind, 'day', r.day, 'auto', r.auto_net,
          'manual', r.net, 'diff', r.auto_net - r.net);
        return next;
      end if;
      -- Bank kam o'tkazdi (komissiyadan tashqari)
      if r.arrived is not null and r.net > 0 and r.arrived < r.expected - greatest(1000, 0.005 * r.expected) then
        key := 'bank_short:' || coalesce(r.bank_id::text, '-') || ':' || r.kind || ':' || r.day;
        kind := 'bank_short';
        severity := case when r.expected - r.arrived > 0.05 * r.expected then 'critical' else 'warn' end;
        entity_id := r.bank_id;
        params := jsonb_build_object('bank', r.bank, 'kind', r.kind, 'day', r.day, 'expected', r.expected,
          'arrived', r.arrived, 'diff', r.arrived - r.expected, 'rate', r.rate);
        return next;
      end if;
      -- Bankdan pul o'z vaqtida tushmadi
      if r.arrived is null and r.net > 0 and r.bank_id is not null and r.day <= v_today - (r.arrival_days + 1) then
        key := 'bank_late:' || r.bank_id::text || ':' || r.kind || ':' || r.day;
        kind := 'bank_late';
        severity := case when r.day <= v_today - (r.arrival_days + 4) then 'critical' else 'warn' end;
        entity_id := r.bank_id;
        params := jsonb_build_object('bank', r.bank, 'kind', r.kind, 'day', r.day, 'expected', r.expected,
          'days', v_today - r.day);
        return next;
      end if;
    end loop;
  end if;

  -- Bir xil chek raqami bilan ikki marta kiritilgan to'lov
  for r in
    select p.bank_id, p.kind, p.amount, btrim(p.receipt_no) as receipt, count(*) as n,
      min(p.paid_at) as first_at, coalesce(b.name, '') as bank
    from public.terminal_payments p
    left join public.banks b on b.id = p.bank_id
    where p.paid_at >= private.tashkent_day_start(v_yesterday) and not p.is_refund
      and nullif(btrim(coalesce(p.receipt_no, '')), '') is not null
    group by p.bank_id, p.kind, p.amount, btrim(p.receipt_no), b.name
    having count(*) > 1
  loop
    key := 'terminal_duplicate:' || md5(coalesce(r.bank_id::text, '-') || r.kind || r.receipt || r.amount::text);
    kind := 'terminal_duplicate';
    severity := 'warn';
    entity_id := r.bank_id;
    params := jsonb_build_object('bank', r.bank, 'kind', r.kind, 'amount', r.amount, 'receipt', r.receipt,
      'count', r.n, 'at', r.first_at);
    return next;
  end loop;
  -- Bir odam bir xil summani bir daqiqa ichida ikki marta kiritgan (chek raqamisiz)
  for r in
    select p1.id, p1.bank_id, p1.kind, p1.amount, p1.paid_at, coalesce(b.name, '') as bank, pr.full_name as who
    from public.terminal_payments p1
    join public.terminal_payments p2 on p2.created_by = p1.created_by and p2.id <> p1.id
      and p2.amount = p1.amount and p2.kind = p1.kind and p2.is_refund = p1.is_refund
      and p2.created_at < p1.created_at and p2.created_at > p1.created_at - interval '60 seconds'
    left join public.banks b on b.id = p1.bank_id
    left join public.profiles pr on pr.id = p1.created_by
    where p1.paid_at >= private.tashkent_day_start(v_yesterday)
      and nullif(btrim(coalesce(p1.receipt_no, '')), '') is null
      and p1.transaction_id is null and p2.transaction_id is null
  loop
    key := 'terminal_duplicate:' || r.id;
    kind := 'terminal_duplicate';
    severity := 'warn';
    entity_id := r.bank_id;
    params := jsonb_build_object('bank', r.bank, 'kind', r.kind, 'amount', r.amount, 'receipt', null,
      'count', 2, 'at', r.paid_at, 'who', coalesce(r.who, ''));
    return next;
  end loop;

  -- Kecha qaytarishlar ko'p
  for r in
    select p.bank_id, coalesce(b.name, '') as bank,
      count(*) filter (where p.is_refund) as refunds,
      coalesce(sum(p.amount) filter (where p.is_refund), 0) as refunded,
      coalesce(sum(p.amount) filter (where not p.is_refund), 0) as paid
    from public.terminal_payments p
    left join public.banks b on b.id = p.bank_id
    where p.paid_at >= private.tashkent_day_start(v_yesterday) and p.paid_at < private.tashkent_day_start(v_today)
    group by p.bank_id, b.name
    having count(*) filter (where p.is_refund) >= 3
      or coalesce(sum(p.amount) filter (where p.is_refund), 0)
        > 0.1 * greatest(coalesce(sum(p.amount) filter (where not p.is_refund), 0), 1)
  loop
    key := 'refund_spike:' || coalesce(r.bank_id::text, '-') || ':' || v_yesterday;
    kind := 'refund_spike';
    severity := 'warn';
    entity_id := r.bank_id;
    params := jsonb_build_object('bank', r.bank, 'day', v_yesterday, 'count', r.refunds,
      'refunded', r.refunded, 'paid', r.paid);
    return next;
  end loop;

  -- Kecha bir odam ko'p pul yozuvini bekor qilgan
  for r in
    select x.voided_by, pr.full_name as who, count(*) as n, coalesce(sum(x.amount), 0) as amount
    from (
      select v.voided_by, v.amount from data.fuel_transactions v
      where v.branch_id = v_branch and v.voided_at >= private.tashkent_day_start(v_yesterday)
        and v.voided_at < private.tashkent_day_start(v_today)
      union all
      select v.voided_by, v.amount from data.terminal_payments v
      where v.branch_id = v_branch and v.voided_at >= private.tashkent_day_start(v_yesterday)
        and v.voided_at < private.tashkent_day_start(v_today)
      union all
      select v.voided_by, v.amount from data.cash_records v
      where v.branch_id = v_branch and v.voided_at >= private.tashkent_day_start(v_yesterday)
        and v.voided_at < private.tashkent_day_start(v_today)
      union all
      select v.voided_by, v.amount from data.income v
      where v.branch_id = v_branch and v.voided_at >= private.tashkent_day_start(v_yesterday)
        and v.voided_at < private.tashkent_day_start(v_today)
      union all
      select v.voided_by, v.amount from data.expenses v
      where v.branch_id = v_branch and v.voided_at >= private.tashkent_day_start(v_yesterday)
        and v.voided_at < private.tashkent_day_start(v_today)
    ) x
    left join public.profiles pr on pr.id = x.voided_by
    group by x.voided_by, pr.full_name
    having count(*) >= 3
  loop
    key := 'void_spike:' || coalesce(r.voided_by::text, '-') || ':' || v_yesterday;
    kind := 'void_spike';
    severity := 'warn';
    entity_id := r.voided_by;
    params := jsonb_build_object('who', coalesce(r.who, ''), 'count', r.n, 'amount', r.amount, 'day', v_yesterday);
    return next;
  end loop;

  -- Muhr: 6 soatda bir marta to'liq tekshiriladi
  select s.checked_at, s.result into v_checked, v_seal from private.seal_state s where s.branch_id = v_branch;
  if v_checked is null or v_checked < now() - interval '6 hours' then
    v_seal := private.seal_run(v_branch);
  end if;
  if not coalesce((v_seal ->> 'ok')::boolean, true) then
    key := 'seal_broken:' || v_branch;
    kind := 'seal_broken';
    severity := 'critical';
    entity_id := null;
    params := jsonb_build_object('chain', v_seal -> 'chain_ok', 'changed', v_seal #> '{changed,count}',
      'missing', v_seal #> '{missing,count}', 'gone', v_seal #> '{gone,count}');
    return next;
  end if;
  if coalesce((v_seal #>> '{direct,count}')::integer, 0) > 0 then
    key := 'seal_direct:' || v_branch;
    kind := 'seal_direct';
    severity := 'warn';
    entity_id := null;
    params := jsonb_build_object('count', (v_seal #>> '{direct,count}')::integer);
    return next;
  end if;
end;
$$;

select private.patch_function('private.ai_run_checks_one()',
  '  for r in select * from private.ai_team_checks() loop v_keys := v_keys || r.key; if private.ai_upsert(r.key, r.kind, r.severity, r.entity_id, r.params) then v_new := v_new + 1; end if; end loop;',
  '  for r in select * from private.ai_team_checks() loop v_keys := v_keys || r.key; if private.ai_upsert(r.key, r.kind, r.severity, r.entity_id, r.params) then v_new := v_new + 1; end if; end loop;'
    || chr(10)
    || '  for r in select * from private.ai_control_checks() loop v_keys := v_keys || r.key; if private.ai_upsert(r.key, r.kind, r.severity, r.entity_id, r.params) then v_new := v_new + 1; end if; end loop;');
-- Banklar kiritilgan bo'lsa, eski (faqat karta turi bo'yicha) terminal tekshiruvi takrorlanmaydi
select private.patch_function('private.ai_run_checks_one()',
  '    from jsonb_array_elements(private.terminal_reconcile_all(v_yesterday, v_today)) as x' || chr(10) || '  loop',
  '    from jsonb_array_elements(private.terminal_reconcile_all(v_yesterday, v_today)) as x' || chr(10)
    || '    where not exists (select 1 from public.banks bk where bk.is_active)' || chr(10) || '  loop');

-- ────────────────────────────────────────────────────────────────────────────
-- 8. Ruxsatlar (funksiyalar)
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.record_modules() from public, anon;
revoke all on function private.void_tables() from public, anon;
revoke all on function private.terminal_kinds() from public, anon;
revoke all on function private.valid_rates(jsonb) from public, anon;
revoke all on function private.no_bank() from public, anon;
revoke all on function private.pump_last_meter(uuid, numeric) from public, anon;
revoke all on function private.require_all(text) from public, anon;
revoke all on function private.terminal_bank_lines(date, date) from public, anon;
grant execute on function private.record_modules(), private.void_tables(), private.terminal_kinds(),
  private.valid_rates(jsonb), private.no_bank(), private.pump_last_meter(uuid, numeric),
  private.require_all(text), private.terminal_bank_lines(date, date)
  to authenticated, service_role;

revoke all on function private.void_instead_of_delete() from public, anon, authenticated;
revoke all on function private.forbid_delete() from public, anon, authenticated;
revoke all on function private.void_guard() from public, anon, authenticated;
revoke all on function private.terminal_bank_fill() from public, anon, authenticated;
revoke all on function private.ledger_tables() from public, anon, authenticated;
revoke all on function private.row_seal(jsonb) from public, anon, authenticated;
revoke all on function private.ledger_via() from public, anon, authenticated;
revoke all on function private.ledger_append(text, text, uuid, text, text) from public, anon, authenticated;
revoke all on function private.ledger_trigger() from public, anon, authenticated;
revoke all on function private.ledger_seed(text, text, uuid) from public, anon, authenticated;
revoke all on function private.seal_run(uuid) from public, anon, authenticated;
revoke all on function private.ai_control_checks() from public, anon, authenticated;

revoke all on function public.void_record(text, uuid, text) from public, anon;
revoke all on function public.seal_check() from public, anon;
revoke all on function public.voided_records(date, date) from public, anon;
revoke all on function public.terminal_banks(date, date) from public, anon;
grant execute on function public.void_record(text, uuid, text), public.seal_check(),
  public.voided_records(date, date), public.terminal_banks(date, date) to authenticated, service_role;

drop function private.patch_function(text, text, text);

-- API yangi funksiya va jadvallarni darhol ko'rsin

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
