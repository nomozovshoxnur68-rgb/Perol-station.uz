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
--     20270106120000_hujjatlar_oylik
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
  if to_regprocedure('public.daily_entry_context(uuid, uuid, date, timestamptz, uuid)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20270105120000_kunlik_qoshish.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.documents_panel()') is not null then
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
-- A. AC bosqich: ZAPRAVKA HUJJATLARI, OYLIK VA SMENA SXEMASI
--   (manba: supabase/migrations/20270106120000_hujjatlar_oylik.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- Vaqtinchalik yordamchi: mavjud funksiyaning bir qatorini almashtiradi (oxirida o'chiriladi)
create or replace function private.patch_function(p_signature text, p_old text, p_new text)
returns void
language plpgsql
set search_path = ''
as $$
declare
  -- Windows'dan joylangan matnda satr oxiri CRLF bo'ladi — chr(13) hammasidan olib tashlanadi.
  -- Aks holda ko'p qatorli p_new qayta ishga tushirishda topilmaydi va qator ikki marta almashadi
  v_def text := replace(pg_get_functiondef(p_signature::regprocedure), chr(13), '');
  v_old text := replace(p_old, chr(13), '');
  v_new text := replace(p_new, chr(13), '');
begin
  if position(v_new in v_def) > 0 then
    return;
  end if;
  if position(v_old in v_def) = 0 then
    raise exception 'PATCH_NOT_FOUND: % in %', v_old, p_signature;
  end if;
  execute replace(v_def, v_old, v_new);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 1. "Hujjatlar" bo'limi va ruxsatlari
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
    'tasks', 'credit', 'faults', 'documents'
  ]::text[]
$$;

insert into public.role_permissions (role, module, can_view, can_create, can_edit, can_delete)
select r.role::public.app_role, 'documents',
  position('V' in r.flags) > 0, position('C' in r.flags) > 0,
  position('E' in r.flags) > 0, position('D' in r.flags) > 0
from (values
  ('owner', 'VCED'), ('manager', 'VCE'), ('accountant', 'V'), ('cashier', ''), ('operator', '')
) as r (role, flags)
on conflict (role, module) do nothing;

create table if not exists data.documents (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete restrict,
  kind text not null check (kind in (
    'license', 'certificate', 'permit', 'fire', 'metrology', 'inspection',
    'land', 'tax', 'insurance', 'contract', 'other'
  )),
  title text not null check (char_length(btrim(title)) between 2 and 160),
  doc_number text check (doc_number is null or char_length(doc_number) <= 80),
  issued_by text check (issued_by is null or char_length(issued_by) <= 160),
  issued_on date,
  -- Bo'sh — muddatsiz
  expires_on date,
  -- Muddati tugashidan necha kun oldin eslatiladi
  remind_days integer not null default 30 check (remind_days between 1 and 365),
  note text check (note is null or char_length(note) <= 1000),
  archived_at timestamptz,
  archived_by uuid references public.profiles (id) on delete set null,
  archive_reason text check (archive_reason is null or char_length(archive_reason) between 3 and 300),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint documents_dates_check check (issued_on is null or expires_on is null or expires_on >= issued_on)
);
comment on table data.documents is 'Zapravka hujjatlari: litsenziya, sertifikat, shartnoma va boshqalar';
create index if not exists documents_branch_idx on data.documents (branch_id, expires_on);

-- Elektron nusxalar. Eskisi o'chirilmaydi: yangisi qo'shilsa, avvalgisi tarixda qoladi
create table if not exists data.document_files (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  document_id uuid not null references data.documents (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  mime text not null check (mime in ('application/pdf', 'image/jpeg', 'image/png', 'image/webp')),
  size integer not null check (size between 1 and 8388608),
  content bytea not null,
  -- Shu nusxaning sanalari (uzaytirilgandan keyin ham tarixda ko'rinadi)
  issued_on date,
  expires_on date,
  uploaded_by uuid references public.profiles (id) on delete set null,
  uploaded_at timestamptz not null default clock_timestamp()
);
comment on table data.document_files is 'Hujjatlarning elektron nusxalari (faqat document_open orqali o''qiladi)';
create index if not exists document_files_document_idx on data.document_files (document_id, uploaded_at desc);
create index if not exists document_files_branch_idx on data.document_files (branch_id);

-- Asl nusxani kim va qachon ochgan
create table if not exists data.document_views (
  id bigint generated always as identity primary key,
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  document_id uuid not null references data.documents (id) on delete cascade,
  file_id uuid not null references data.document_files (id) on delete cascade,
  viewed_by uuid references public.profiles (id) on delete set null,
  viewed_at timestamptz not null default clock_timestamp()
);
comment on table data.document_views is 'Hujjatning asl nusxasini kim va qachon ochgan';
create index if not exists document_views_document_idx on data.document_views (document_id, viewed_at desc);
create index if not exists document_views_file_idx on data.document_views (file_id);
create index if not exists document_views_branch_idx on data.document_views (branch_id);

-- Oylikka ajratilgan pul
create table if not exists data.pay_budgets (
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount numeric(16, 2) not null check (amount > 0),
  note text check (note is null or char_length(note) <= 300),
  set_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (branch_id, month)
);
comment on table data.pay_budgets is 'Har oyga oyliklar uchun ajratilgan pul';

insert into private.branch_tables (name, on_branch_delete) values
  ('documents', 'restrict'), ('document_files', 'cascade'), ('document_views', 'cascade'),
  ('pay_budgets', 'cascade')
on conflict (name) do nothing;

-- Faqat funksiyalar orqali o'qiladi va yoziladi (API'dan to'g'ridan-to'g'ri — yo'q)
do $$
declare
  t text;
begin
  foreach t in array array['documents', 'document_files', 'document_views', 'pay_budgets'] loop
    execute format('alter table data.%I enable row level security', t);
    execute format('revoke all on data.%I from public, anon, authenticated', t);
    execute format('grant select, insert, update, delete on data.%I to service_role', t);
    execute format('drop policy if exists %I on data.%I', t || '_only_branch', t);
    execute format(
      'create policy %I on data.%I as restrictive for all to authenticated '
      'using (branch_id = (select private.current_branch())) '
      'with check (branch_id = (select private.current_branch()))', t || '_only_branch', t);
  end loop;
end;
$$;

create or replace trigger documents_set_updated_at before update on data.documents
  for each row execute function private.set_updated_at();
create or replace trigger documents_audit after insert or update or delete on data.documents
  for each row execute function private.write_audit_log();

-- Asl nusxani ochish huquqi: "documents" ruxsati nima bo'lishidan qat'i nazar — faqat admin va ega
create or replace function private.can_open_documents()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_active_user() and private.has_role('admin', 'owner')
$$;

-- Ro'yxat: hamma ma'lumot, lekin asl nusxaning o'zi YO'Q
create or replace function public.documents_panel()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_open boolean := private.can_open_documents();
  v_branch uuid := private.current_branch();
begin
  if not private.is_active_user() or not private.can('documents', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'today', private.tashkent_date(now()),
    'can_open', v_open,
    'documents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id, 'kind', d.kind, 'title', d.title, 'number', d.doc_number, 'issued_by', d.issued_by,
        'issued_on', d.issued_on, 'expires_on', d.expires_on, 'remind_days', d.remind_days, 'note', d.note,
        'archived_at', d.archived_at, 'archive_reason', d.archive_reason,
        'created_at', d.created_at, 'updated_at', d.updated_at,
        'created_by', (select p.full_name from public.profiles p where p.id = d.created_by),
        'files', coalesce((
          select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'mime', f.mime, 'size', f.size,
            'issued_on', f.issued_on, 'expires_on', f.expires_on, 'uploaded_at', f.uploaded_at,
            'uploaded_by', (select p.full_name from public.profiles p where p.id = f.uploaded_by))
            order by f.uploaded_at desc)
          from data.document_files f where f.document_id = d.id
        ), '[]'::jsonb),
        'views', case when v_open then coalesce((
          select jsonb_agg(jsonb_build_object('at', v.viewed_at, 'name', v.full_name) order by v.viewed_at desc)
          from (
            select w.viewed_at, p.full_name from data.document_views w
            left join public.profiles p on p.id = w.viewed_by
            where w.document_id = d.id order by w.viewed_at desc limit 10
          ) v
        ), '[]'::jsonb) else '[]'::jsonb end
      ) order by d.expires_on nulls last, d.title)
      from data.documents d where d.branch_id = v_branch
    ), '[]'::jsonb)
  );
end;
$$;

-- Yangi hujjat yoki o'zgartirish. p_file: {name, mime, data (base64)} — bo'sh bo'lsa nusxa tegilmaydi
create or replace function public.document_save(p_id uuid, p_data jsonb, p_file jsonb default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid := p_id;
  v_branch uuid := private.current_branch();
  v_today date := private.tashkent_date(now());
  v_issued date := (p_data ->> 'issued_on')::date;
  v_expires date := (p_data ->> 'expires_on')::date;
  v_content bytea;
  v_hex text;
  v_mime text := p_file ->> 'mime';
begin
  if not private.is_active_user()
    or not private.can('documents', case when p_id is null then 'create' else 'edit' end) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_branch is null then
    raise exception 'BRANCH_MISSING' using errcode = '22023';
  end if;
  if v_issued > v_today then
    raise exception 'TIME_IN_FUTURE' using errcode = '22023';
  end if;
  if v_expires < v_issued then
    raise exception 'DOCUMENT_DATES' using errcode = '22023';
  end if;

  if p_id is null then
    insert into data.documents (
      branch_id, kind, title, doc_number, issued_by, issued_on, expires_on, remind_days, note, created_by
    )
    values (
      v_branch, p_data ->> 'kind', btrim(p_data ->> 'title'), nullif(btrim(p_data ->> 'number'), ''),
      nullif(btrim(p_data ->> 'issued_by'), ''), v_issued, v_expires,
      coalesce((p_data ->> 'remind_days')::integer, 30), nullif(btrim(p_data ->> 'note'), ''), auth.uid()
    )
    returning id into v_id;
  else
    update data.documents set
      kind = p_data ->> 'kind', title = btrim(p_data ->> 'title'),
      doc_number = nullif(btrim(p_data ->> 'number'), ''),
      issued_by = nullif(btrim(p_data ->> 'issued_by'), ''),
      issued_on = v_issued, expires_on = v_expires,
      remind_days = coalesce((p_data ->> 'remind_days')::integer, 30),
      note = nullif(btrim(p_data ->> 'note'), '')
    where id = p_id and branch_id = v_branch and archived_at is null;
    if not found then
      raise exception 'DOCUMENT_NOT_FOUND' using errcode = 'P0002';
    end if;
  end if;

  if p_file is not null then
    -- 8 MB fayl base64'da ~11.2 mln belgi
    if char_length(coalesce(p_file ->> 'data', '')) not between 8 and 11200000 then
      raise exception 'DOCUMENT_FILE' using errcode = '22023';
    end if;
    begin
      v_content := decode(p_file ->> 'data', 'base64');
    exception when others then
      raise exception 'DOCUMENT_FILE' using errcode = '22023';
    end;
    -- Fayl nomiga emas, ichidagi belgisiga ishonamiz
    v_hex := encode(substring(v_content from 1 for 12), 'hex');
    if octet_length(v_content) > 8388608 or not coalesce(case v_mime
      when 'application/pdf' then v_hex like '25504446%'
      when 'image/jpeg' then v_hex like 'ffd8ff%'
      when 'image/png' then v_hex like '89504e470d0a1a0a%'
      when 'image/webp' then v_hex like '52494646________57454250'
    end, false) then
      raise exception 'DOCUMENT_FILE' using errcode = '22023';
    end if;
    insert into data.document_files (
      branch_id, document_id, name, mime, size, content, issued_on, expires_on, uploaded_by
    )
    values (
      v_branch, v_id, left(coalesce(nullif(btrim(p_file ->> 'name'), ''), 'hujjat'), 160), v_mime,
      octet_length(v_content), v_content, v_issued, v_expires, auth.uid()
    );
  else
    -- Sana xato yozilgan bo'lsa: hozirgi nusxaning sanasi ham to'g'rilanadi
    update data.document_files f set issued_on = v_issued, expires_on = v_expires
    where f.id = (
      select x.id from data.document_files x where x.document_id = v_id order by x.uploaded_at desc limit 1
    );
  end if;
  return v_id;
end;
$$;

-- Asl nusxani ochish: faqat admin va ega. Har safar jurnalga yoziladi
create or replace function public.document_open(p_file uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  f record;
begin
  if not private.can_open_documents() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select x.* into f from data.document_files x
  where x.id = p_file and x.branch_id = private.current_branch();
  if not found then
    raise exception 'DOCUMENT_NOT_FOUND' using errcode = 'P0002';
  end if;
  insert into data.document_views (branch_id, document_id, file_id, viewed_by)
  values (f.branch_id, f.document_id, f.id, auth.uid());
  return jsonb_build_object('name', f.name, 'mime', f.mime,
    'data', translate(encode(f.content, 'base64'), chr(10), ''));
end;
$$;

-- Arxiv: hujjat o'chirilmaydi, ro'yxatdan olinadi (sababi bilan) va qaytarilishi mumkin
create or replace function public.document_archive(p_id uuid, p_reason text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(p_reason), '');
begin
  if not private.is_active_user() or not private.can('documents', 'delete') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  -- Sabab yo'q — arxivdan qaytarish
  if v_reason is not null and char_length(v_reason) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  update data.documents set
    archived_at = case when v_reason is null then null else now() end,
    archived_by = case when v_reason is null then null else auth.uid() end,
    archive_reason = left(v_reason, 300)
  where id = p_id and branch_id = private.current_branch();
  if not found then
    raise exception 'DOCUMENT_NOT_FOUND' using errcode = 'P0002';
  end if;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Stavka: kunlik sxema va oylik maoshning ish kunlari
-- ────────────────────────────────────────────────────────────────────────────

alter table data.pay_rates drop constraint if exists pay_rates_kind_check;
alter table data.pay_rates add constraint pay_rates_kind_check check (kind in ('month', 'day', 'shift', 'hour'));
alter table data.pay_rates add column if not exists work_days smallint;
alter table data.pay_rates drop constraint if exists pay_rates_work_days_check;
alter table data.pay_rates add constraint pay_rates_work_days_check check (
  work_days is null or (kind = 'month' and work_days between 1 and 31)
);
comment on column data.pay_rates.work_days is
  'Oylik maosh uchun: oyda necha ish kuni. Bo''lsa — kelinmagan kunga amount / work_days ayiriladi; bo''sh — ayirilmaydi';
create or replace view public.pay_rates with (security_invoker = true) as
  select * from data.pay_rates where branch_id = (select private.current_branch())
  with local check option;
alter view public.pay_rates alter column branch_id set default private.current_branch();

select private.patch_function('public.employee_save(uuid, jsonb, jsonb, text, jsonb)',
  'overtime_rate = nullif((p_rate ->> ''overtime_rate'')::numeric, 0),',
  'overtime_rate = nullif((p_rate ->> ''overtime_rate'')::numeric, 0), work_days = (p_rate ->> ''work_days'')::smallint,');
select private.patch_function('public.employee_save(uuid, jsonb, jsonb, text, jsonb)',
  'sales_percent, note, overtime_rate)',
  'sales_percent, note, overtime_rate, work_days)');
select private.patch_function('public.employee_save(uuid, jsonb, jsonb, text, jsonb)',
  'p_rate ->> ''note'', nullif((p_rate ->> ''overtime_rate'')::numeric, 0)',
  'p_rate ->> ''note'', nullif((p_rate ->> ''overtime_rate'')::numeric, 0), (p_rate ->> ''work_days'')::smallint');

-- Kunlik: pul kunning birinchi yopilgan smenasiga yoziladi, qolgan smenalari 0
select private.patch_function('private.pay_shift_rows(uuid, date, date)',
  'when ''hour'' then p.amount * w.hours else 0 end)',
  'when ''hour'' then p.amount * w.hours when ''day'' then case when row_number() over ('
  'partition by private.tashkent_date(s.opened_at) order by s.opened_at, s.id) = 1 then p.amount else 0 end else 0 end)');
select private.patch_function('public.payroll_detail(uuid, date)',
  '''overtime_rate'', r.overtime_rate, ''note'', r.note)',
  '''overtime_rate'', r.overtime_rate, ''work_days'', r.work_days, ''note'', r.note)');

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Bitta xodimning bir oylik hisobi
-- ────────────────────────────────────────────────────────────────────────────

-- Bitta xodimning bitta oydagi hisobi. Stavka oy o'rtasida o'zgarsa, har bir kun (smena, sotuv)
-- o'sha kuni amal qilgan stavka bilan hisoblanadi. "now" — bugungacha, "full" — oy oxirigacha.
-- Yangi: days (ishlagan kunlar), missed (kelinmagan rejadagi smenalar), plan_* (oyning qolgan
-- rejadagi smenalari va ularning puli: smenabay — smena × stavka, soatbay — reja soati × stavka),
-- forecast (oy oxirigacha taxminiy jami = total_full + plan_pay).
-- Endi: missed_days (rejada bo'lib, umuman kelinmagan kunlar) va absence — oylik maoshdan shu kunlar
-- uchun ayiriladigan pul (faqat stavkada "ish kunlari" belgilangan bo'lsa; oylikdan oshmaydi).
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
  v_days integer;
  v_hours numeric;
  v_late integer;
  v_shift_pay numeric;
  v_ot_hours numeric;
  v_ot_pay numeric;
  v_open integer;
  v_missed integer;
  v_missed_days integer;
  v_absence numeric;
  v_plan_shifts integer;
  v_plan_hours numeric;
  v_plan_pay numeric;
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

  select count(*), count(distinct x.day), coalesce(sum(x.hours), 0),
    count(*) filter (where x.late_minutes is not null),
    coalesce(sum(x.pay), 0), coalesce(sum(x.overtime), 0), coalesce(sum(x.overtime_pay), 0)
    into v_shifts, v_days, v_hours, v_late, v_shift_pay, v_ot_hours, v_ot_pay
  from private.pay_shift_rows(p_employee, v_from, v_to) x;

  -- Hali yopilmagan smena oylikka tushmaydi (ketgan vaqti yozilgach qo'shiladi)
  select count(*) into v_open from public.shifts s
  where s.employee_id = p_employee and s.status = 'open'
    and s.opened_at >= private.tashkent_day_start(v_from) and s.opened_at < private.tashkent_day_start(v_to + 1);

  -- Rejada bo'lgan, vaqti o'tgan, lekin boshlanmagan smenalar (kelmagan)
  select count(*) into v_missed
  from public.shifts s
  where s.employee_id = p_employee and s.status = 'scheduled' and s.scheduled_end <= now()
    and s.scheduled_start >= private.tashkent_day_start(v_from)
    and s.scheduled_start < private.tashkent_day_start(v_to + 1);

  -- Kelinmagan KUNLAR: o'sha kuni boshqa smenada ham ishlamagan bo'lsa. Kasallik yoki ta'tilda rahbar
  -- smenani bekor qiladi — u holda ayirilmaydi.
  select count(*), coalesce(sum(p.amount / p.work_days) filter (where p.kind = 'month' and p.work_days is not null), 0)
    into v_missed_days, v_absence
  from (
    select distinct private.tashkent_date(s.scheduled_start) as day
    from public.shifts s
    where s.employee_id = p_employee and s.status = 'scheduled' and s.scheduled_end <= now()
      and s.scheduled_start >= private.tashkent_day_start(v_from)
      and s.scheduled_start < private.tashkent_day_start(v_to + 1)
      and not exists (
        select 1 from public.shifts o
        where o.employee_id = p_employee and o.status in ('open', 'closed')
          and private.tashkent_date(o.opened_at) = private.tashkent_date(s.scheduled_start)
      )
  ) d
  left join lateral (
    select x.kind, x.amount, x.work_days from public.pay_rates x
    where x.employee_id = p_employee and x.starts_on <= d.day
    order by x.starts_on desc limit 1
  ) p on true;
  v_absence := round(least(v_absence, v_month_now));

  -- Oyning qolgan rejasi: hali tugamagan rejadagi va ochiq smenalar (o'sha kuni amal qiladigan stavka)
  select count(*), coalesce(sum(w.planned), 0),
    coalesce(sum(round(case p.kind when 'shift' then p.amount when 'hour' then p.amount * w.planned
      when 'day' then case when k.first and not exists (
        -- Shu kunning puli allaqachon hisoblangan
        select 1 from public.shifts o
        where o.employee_id = p_employee and o.status = 'closed' and private.tashkent_date(o.opened_at) = k.day
      ) then p.amount else 0 end
      else 0 end)), 0)
    into v_plan_shifts, v_plan_hours, v_plan_pay
  from (
    select x.*, private.tashkent_date(coalesce(x.opened_at, x.scheduled_start)) as pay_day,
      row_number() over (
        partition by private.tashkent_date(coalesce(x.opened_at, x.scheduled_start))
        order by coalesce(x.opened_at, x.scheduled_start), x.id) = 1 as is_first
    from public.shifts x
    where x.employee_id = p_employee and ((x.status = 'scheduled' and x.scheduled_end > now()) or x.status = 'open')
  ) s
  cross join lateral (select s.pay_day as day, s.is_first as first) k
  cross join lateral (
    select case when s.scheduled_start is not null and s.scheduled_end is not null
      then round(extract(epoch from s.scheduled_end - s.scheduled_start)::numeric / 3600, 2) else 0 end as planned
  ) w
  left join lateral (
    select x.kind, x.amount from public.pay_rates x
    where x.employee_id = p_employee
      and x.starts_on <= private.tashkent_date(coalesce(s.opened_at, s.scheduled_start))
    order by x.starts_on desc limit 1
  ) p on true
  where coalesce(s.opened_at, s.scheduled_start) >= private.tashkent_day_start(v_from)
    and coalesce(s.opened_at, s.scheduled_start) < private.tashkent_day_start(v_last + 1);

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

  v_rest := v_shift_pay + v_ot_pay + round(v_percent) + v_bonus + v_allowance - v_fine - v_absence;
  return jsonb_build_object(
    'employee_id', p_employee, 'month', v_from,
    'rate', case when r.id is not null then jsonb_build_object(
      'kind', r.kind, 'amount', r.amount, 'sales_percent', r.sales_percent, 'starts_on', r.starts_on,
      'overtime_rate', r.overtime_rate, 'work_days', r.work_days) end,
    'shifts', v_shifts, 'days', v_days, 'hours', v_hours, 'late', v_late,
    'overtime_hours', v_ot_hours, 'overtime_pay', v_ot_pay, 'open_shifts', v_open,
    'missed', v_missed, 'missed_days', v_missed_days, 'absence', v_absence, 'plan_shifts', v_plan_shifts, 'plan_hours', v_plan_hours, 'plan_pay', v_plan_pay,
    'month_now', round(v_month_now), 'month_full', round(v_month_full), 'shift_pay', v_shift_pay,
    'base_now', round(v_month_now) + v_shift_pay, 'base_full', round(v_month_full) + v_shift_pay,
    'sales', v_sales, 'percent', round(v_percent),
    'bonus', v_bonus, 'allowance', v_allowance, 'fine', v_fine,
    'total_now', round(v_month_now) + v_rest, 'total_full', round(v_month_full) + v_rest,
    'forecast', round(v_month_full) + v_rest + v_plan_pay,
    'paid', v_paid, 'left_now', round(v_month_now) + v_rest - v_paid, 'left_full', round(v_month_full) + v_rest - v_paid
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Kim nechta mashinaga xizmat qildi (taxminiy, oylikka ta'sir qilmaydi)
-- ────────────────────────────────────────────────────────────────────────────

-- Har smena va kun uchun bitta qator.
--   cars   — kunning eng to'liq manbasidagi mashinalar; har biri o'sha paytda kolonkada turganlarga
--            teng bo'linadi (kolonkada hech kim bo'lmasa — kassadagilarga);
--   shared — xodim yozilmagan sotuv (kunlik jami, qurilma) summasi, o'sha kuni ishlagan soatiga
--            qarab bo'lingan. Xodim yozilgan sotuvlar bu yerda YO'Q — ular aniq hisoblanadi.
create or replace function private.staff_service(p_from date, p_to date)
returns table (shift_id uuid, employee_id uuid, day date, cars numeric, source text, shared numeric)
language sql
stable
security definer
set search_path = ''
as $$
  with bounds as (
    select private.tashkent_day_start(p_from) as a, private.tashkent_day_start(p_to + 1) as b
  ),
  sellers as (
    select s.id, s.employee_id, s.post = 'pumps' as at_pump, s.opened_at as a, coalesce(s.closed_at, now()) as b
    from public.shifts s, bounds x
    where s.post in ('pumps', 'cashbox') and s.status in ('open', 'closed') and s.opened_at is not null
      and s.opened_at < x.b and coalesce(s.closed_at, now()) > x.a
  ),
  events as (
    select 'camera' as source, 1 as rank, c.occurred_at as at, private.tashkent_date(c.occurred_at) as day
    from public.camera_events c, bounds x
    where c.event_type = 'vehicle_arrival' and c.status <> 'dismissed'
      and c.occurred_at >= x.a and c.occurred_at < x.b
    union all
    select 'card', 2, t.occurred_at, private.tashkent_date(t.occurred_at)
    from public.terminal_transactions t
    cross join bounds x
    left join public.terminal_sources z on z.id = t.source_id
    where t.direction = 'in' and z.income_category_id is null
      and t.occurred_at >= x.a and t.occurred_at < x.b
    union all
    select 'sale', 3, f.sold_at, private.tashkent_date(f.sold_at)
    from public.fuel_transactions f, bounds x
    where f.vehicle_id is not null and f.sold_at >= x.a and f.sold_at < x.b
  ),
  best as (
    select distinct on (n.day) n.day, n.source
    from (select e.day, e.source, min(e.rank) as rank, count(*) as cars from events e group by e.day, e.source) n
    order by n.day, n.cars desc, n.rank
  ),
  picked as (
    select row_number() over () as no, e.day, e.source, e.at
    from events e join best b on b.day = e.day and b.source = e.source
  ),
  matched as (
    select p.no, p.day, p.source, s.id, s.employee_id, s.at_pump,
      bool_or(s.at_pump) over (partition by p.no) as any_pump
    from picked p join sellers s on p.at >= s.a and p.at < s.b
  ),
  car_part as (
    select m.day, m.source, m.id, m.employee_id,
      1.0 / count(*) over (partition by m.no) as part
    from matched m where m.at_pump = m.any_pump
  ),
  cars as (
    select c.id, c.employee_id, c.day, c.source, sum(c.part) as cars
    from car_part c group by c.id, c.employee_id, c.day, c.source
  ),
  untagged as (
    select private.tashkent_date(f.sold_at) as day, sum(f.amount) as amount
    from public.fuel_transactions f, bounds x
    where f.employee_id is null and f.shift_id is null and f.sold_at >= x.a and f.sold_at < x.b
    group by 1
  ),
  worked as (
    select u.day, u.amount, s.id, s.employee_id, s.at_pump,
      bool_or(s.at_pump) over (partition by u.day) as any_pump,
      extract(epoch from least(s.b, private.tashkent_day_start(u.day + 1))
        - greatest(s.a, private.tashkent_day_start(u.day)))::numeric as seconds
    from untagged u
    join sellers s on s.a < private.tashkent_day_start(u.day + 1) and s.b > private.tashkent_day_start(u.day)
  ),
  money as (
    select w.id, w.employee_id, w.day,
      w.amount * w.seconds / nullif(sum(w.seconds) over (partition by w.day), 0) as shared
    from worked w where w.at_pump = w.any_pump
  )
  select coalesce(c.id, m.id), coalesce(c.employee_id, m.employee_id), coalesce(c.day, m.day),
    coalesce(c.cars, 0), c.source, coalesce(m.shared, 0)
  from cars c full join money m on m.id = c.id and m.day = c.day
$$;

-- Xodim (yoki smena) → {cars, source, shared}. source: bir necha manba bo'lsa — eng ko'p mashina bergani
create or replace function private.staff_service_json(p_from date, p_to date, p_by_shift boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(g.key, jsonb_build_object(
    'cars', round(g.cars), 'source', g.source, 'shared', round(g.shared))), '{}'::jsonb)
  from (
    select case when p_by_shift then s.shift_id else s.employee_id end as key,
      sum(s.cars) as cars, sum(s.shared) as shared,
      (array_agg(s.source order by s.cars desc) filter (where s.source is not null))[1] as source
    from private.staff_service(p_from, p_to) s
    group by 1
  ) g
$$;

-- Smena jadvali: har bir smenaga xizmat ma'lumoti. Ruxsati yo'q xodim — faqat o'zinikini
select private.patch_function('public.shift_board(date, date)',
  '    ''shifts'', v_rows,',
  '    ''service'', coalesce((
      select jsonb_object_agg(x.key, x.value)
      from jsonb_each(private.staff_service_json(v_from, v_to + 1, true)) x
      where exists (
        select 1 from jsonb_array_elements(v_rows) r
        where r.value ->> ''id'' = x.key
          and (private.can(''shifts'', ''edit'') or (r.value ->> ''mine'')::boolean)
      )
    ), ''{}''::jsonb),
    ''shifts'', v_rows,');

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Oylikka ajratilgan pul
-- ────────────────────────────────────────────────────────────────────────────

select private.patch_function('public.payroll_month(date)',
  '    ''all'', v_all,',
  '    ''all'', v_all,
    ''budget'', case when v_all then (
      select jsonb_build_object(''amount'', b.amount, ''note'', b.note, ''updated_at'', b.updated_at,
        ''by'', (select p.full_name from public.profiles p where p.id = b.set_by))
      from data.pay_budgets b where b.branch_id = private.current_branch() and b.month = v_month
    ) end,
    ''budget_prev'', case when v_all then (
      select b.amount from data.pay_budgets b
      where b.branch_id = private.current_branch() and b.month < v_month order by b.month desc limit 1
    ) end,
    ''service'', coalesce((
      select jsonb_object_agg(x.key, x.value)
      from jsonb_each(private.staff_service_json(v_month, (v_month + interval ''1 month'')::date - 1, false)) x
      where v_all or exists (
        select 1 from public.employees e where e.id = x.key::uuid and e.profile_id = auth.uid())
    ), ''{}''::jsonb),');

create or replace function public.payroll_budget_save(p_month date, p_amount numeric, p_note text default null)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_month date := date_trunc('month', p_month)::date;
  v_branch uuid := private.current_branch();
  v_old numeric;
begin
  if not private.is_active_user() or not private.can('payroll', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_month is null or p_amount is null or p_amount < 0 or p_amount > 100000000000 then
    raise exception 'AMOUNT_INVALID' using errcode = '22023';
  end if;
  if v_branch is null then
    raise exception 'BRANCH_MISSING' using errcode = '22023';
  end if;
  select b.amount into v_old from data.pay_budgets b where b.branch_id = v_branch and b.month = v_month;
  -- 0 — belgilangan summa olib tashlanadi
  if p_amount = 0 then
    delete from data.pay_budgets where branch_id = v_branch and month = v_month;
  else
    insert into data.pay_budgets as b (branch_id, month, amount, note, set_by)
    values (v_branch, v_month, p_amount, nullif(left(btrim(p_note), 300), ''), auth.uid())
    on conflict (branch_id, month) do update
      set amount = excluded.amount, note = excluded.note, set_by = excluded.set_by, updated_at = now();
  end if;
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), private.user_role(), 'update', 'pay_budgets', null,
    jsonb_build_object('month', v_month, 'amount', v_old),
    jsonb_build_object('month', v_month, 'amount', nullif(p_amount, 0)));
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. AI kelgan vaqtni o'zi yozadi
-- ────────────────────────────────────────────────────────────────────────────

alter table data.shifts drop constraint if exists shifts_attendance_check;
alter table data.shifts add constraint shifts_attendance_check check (
  break_minutes between 0 and 1440
  and (open_source is null or open_source in ('self', 'manager', 'auto', 'camera'))
  and (close_source is null or close_source in ('self', 'manager', 'auto'))
  and (fix_reason is null or char_length(fix_reason) <= 300)
  and (break_started_at is null or status = 'open')
);
alter table data.work_modes drop constraint if exists work_modes_area_check;
alter table data.work_modes add constraint work_modes_area_check check (
  area in ('pump_sales', 'terminal', 'shift_open', 'shift_close', 'day_close')
);

create or replace function private.work_mode(p_area text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select m.mode from data.work_modes m where m.branch_id = private.current_branch() and m.area = p_area),
    case when p_area in ('day_close', 'shift_open') then 'auto' else 'manual' end
  )
$$;
select private.patch_function('public.work_modes_panel()',
  '''terminal'', ''shift_close'', ''day_close''',
  '''terminal'', ''shift_open'', ''shift_close'', ''day_close''');

-- Shu ish joyiga hozir kelishi kerak bo'lgan YAGONA xodimning smenasi (boshlanishidan 30 daqiqa
-- oldindan to tugashigacha). Ikki kishi kutilsa — null: kamera kim ekanini bilmaydi.
-- Xodim kamera haqida ogohlantirilgan bo'lishi shart (camera_notice_on).
create or replace function private.camera_arrival(p_post text, p_at timestamptz)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case when count(*) = 1 and bool_and(x.ready) then (array_agg(x.id))[1] end
  from (
    select s.id, e.is_active and e.camera_notice_on is not null
        and e.camera_notice_on <= private.tashkent_date(p_at)
        and not exists (select 1 from public.shifts o where o.employee_id = e.id and o.status = 'open') as ready
    from public.shifts s join public.employees e on e.id = s.employee_id
    where s.post = p_post and s.status = 'scheduled'
      and p_at >= s.scheduled_start - interval '30 minutes' and p_at < s.scheduled_end
  ) x
  where private.work_mode('shift_open') = 'auto'
$$;

-- Smena boshlanishidan oldin ham rasm so'raladi (avval faqat navbatchi bo'lsa so'ralardi)
select private.patch_function('public.camera_image_plan(text)',
  'if c.watch_post is not null and exists (select 1 from private.on_duty(c.watch_post, now())) then',
  'if c.watch_post is not null and (exists (select 1 from private.on_duty(c.watch_post, now()))
    or private.camera_arrival(c.watch_post, now()) is not null) then');

-- Odam ko'rindi: agar smenasi ochilganlardan ko'p bo'lsa — kutilgan xodim keldi
select private.patch_function('public.camera_work_save(text, jsonb)',
  '  select count(*), bool_and(d.noticed), (array_agg(d.shift_id))[1] into v_count, v_noticed, v_shift',
  '  if v_activity <> ''absent'' and coalesce(v_people, 1) > (
    select count(*) from public.shifts s where s.post = c.watch_post and s.status = ''open''
  ) then
    v_shift := private.camera_arrival(c.watch_post, v_at);
    if v_shift is not null then
      perform set_config(''app.shift_rpc'', ''on'', true);
      update public.shifts set status = ''open'', opened_at = v_at, open_source = ''camera''
      where id = v_shift and status = ''scheduled'';
      perform set_config(''app.shift_rpc'', '''', true);
      insert into public.work_modes as m (area, mode, last_run_at, last_count)
      values (''shift_open'', ''auto'', now(), 1)
      on conflict (branch_id, area) do update set last_run_at = excluded.last_run_at, last_count = 1;
    end if;
  end if;
  select count(*), bool_and(d.noticed), (array_agg(d.shift_id))[1] into v_count, v_noticed, v_shift');

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

drop function private.patch_function(text, text, text);

revoke all on function private.can_open_documents() from public, anon;
grant execute on function private.can_open_documents() to authenticated, service_role;
revoke all on function private.staff_service(date, date) from public, anon, authenticated;
revoke all on function private.staff_service_json(date, date, boolean) from public, anon, authenticated;
revoke all on function private.camera_arrival(text, timestamptz) from public, anon, authenticated;

revoke all on function public.documents_panel() from public, anon;
revoke all on function public.document_save(uuid, jsonb, jsonb) from public, anon;
revoke all on function public.document_open(uuid) from public, anon;
revoke all on function public.document_archive(uuid, text) from public, anon;
revoke all on function public.payroll_budget_save(date, numeric, text) from public, anon;
grant execute on function public.documents_panel(), public.document_save(uuid, jsonb, jsonb),
  public.document_open(uuid), public.document_archive(uuid, text),
  public.payroll_budget_save(date, numeric, text)
  to authenticated, service_role;

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
