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
--     20261229120000_naqd_pul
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
  if to_regprocedure('public.kunlik_sotuv(date)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261228120000_kunlik_sotuv.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.naqd_pul(date)') is not null then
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
-- A. U bosqich: NAQD PUL PANELI va OYLIK HISOBI
--   (manba: supabase/migrations/20261229120000_naqd_pul.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- Migratsiya o'zi yozadigan qatorlar muhrda "system" bo'lib ko'rinsin
select set_config('app.via', 'system', true);

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Kupyuralar va hisob
-- ────────────────────────────────────────────────────────────────────────────

-- O'zbekiston so'mi: muomaladagi banknotalar va tangalar (kattasidan kichigiga)
create or replace function private.cash_denominations()
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'notes', jsonb_build_array(200000, 100000, 50000, 20000, 10000, 5000, 2000, 1000),
    'coins', jsonb_build_array(1000, 500, 200, 100, 50)
  )
$$;

-- Kiritilgan sonlarni tekshiradi va tozalaydi: {"200000": 3, "5000": 0} → {"200000": 3}.
-- Faqat ro'yxatdagi kupyuralar, butun son 0..100 000. Boshqasi — COUNT_INVALID.
create or replace function private.cash_clean(p_counts jsonb, p_kind text)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_allowed jsonb := private.cash_denominations() -> p_kind;
  v_out jsonb := '{}'::jsonb;
  v_n numeric;
  r record;
begin
  if v_allowed is null then
    raise exception 'COUNT_INVALID' using errcode = '22023';
  end if;
  if p_counts is null or jsonb_typeof(p_counts) = 'null' then
    return v_out;
  end if;
  if jsonb_typeof(p_counts) <> 'object' then
    raise exception 'COUNT_INVALID' using errcode = '22023';
  end if;
  for r in select e.key, e.value from jsonb_each(p_counts) e loop
    if r.key !~ '^[0-9]{1,6}$' or not (v_allowed @> jsonb_build_array(r.key::integer))
      or jsonb_typeof(r.value) <> 'number'
    then
      raise exception 'COUNT_INVALID' using errcode = '22023';
    end if;
    v_n := (r.value #>> '{}')::numeric;
    if v_n < 0 or v_n > 100000 or v_n <> trunc(v_n) then
      raise exception 'COUNT_INVALID' using errcode = '22023';
    end if;
    if v_n > 0 then
      v_out := v_out || jsonb_build_object(r.key::integer::text, v_n::integer);
    end if;
  end loop;
  return v_out;
end;
$$;

-- Σ (kupyura × soni)
create or replace function private.cash_sum(p_counts jsonb)
returns numeric
language sql
immutable
set search_path = ''
as $$
  select coalesce(sum(e.key::numeric * (e.value #>> '{}')::numeric), 0)
  from jsonb_each(coalesce(p_counts, '{}'::jsonb)) e
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Jadval: kunlik naqd pul sanog'i
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists data.cash_counts (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default private.current_branch()
    references public.branches (id) on delete restrict,
  day date not null,
  -- Banknotalar: {"200000": 3, "100000": 12, ...}; tangalar: {"500": 4, ...}
  notes jsonb not null default '{}'::jsonb,
  coins jsonb not null default '{}'::jsonb,
  -- Server hisoblagan jami (kupyura × soni)
  total numeric(16, 2) not null default 0 check (total >= 0 and total <= 100000000000),
  note text check (note is null or char_length(note) <= 300),
  -- draft — yozilmoqda (avtomatik saqlanadi); locked — qulflangan
  status text not null default 'draft' check (status in ('draft', 'locked')),
  shift_id uuid references data.shifts (id) on delete set null,
  employee_id uuid references data.employees (id) on delete set null,
  -- Oxirgi marta kim sanadi (qoralamani davom ettirgan ham shu)
  counted_by uuid references public.profiles (id) on delete set null,
  locked_at timestamptz,
  locked_by uuid references public.profiles (id) on delete set null,
  -- manual — "Saqlash va qulflash"; shift_end — smena yopilganda; day_end — kun tugaganda
  lock_source text check (lock_source is null or lock_source in ('manual', 'shift_end', 'day_end')),
  -- Administrator o'zgartirgani (oxirgisi) va hammasining tarixi
  edited_at timestamptz,
  edited_by uuid references public.profiles (id) on delete set null,
  edit_reason text check (edit_reason is null or char_length(edit_reason) between 3 and 300),
  edit_count integer not null default 0 check (edit_count >= 0),
  history jsonb not null default '[]'::jsonb,
  -- Kunning "kassa sanog'i (yopilish)" yozuvi (qulflanganda yaratiladi)
  cash_record_id uuid references data.cash_records (id) on delete set null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cash_counts_day_key unique (branch_id, day),
  constraint cash_counts_json_check check (
    jsonb_typeof(notes) = 'object' and jsonb_typeof(coins) = 'object'
    and octet_length(notes::text) <= 600 and octet_length(coins::text) <= 600
    and jsonb_typeof(history) = 'array'
  ),
  constraint cash_counts_lock_check check (
    status = 'draft' or (locked_at is not null and lock_source is not null)
  )
);
comment on table data.cash_counts is
  'Naqd pul sanog''i: kupyuralar bo''yicha, shoxobchada kuniga bitta, qulflanadi (faqat admin o''zgartiradi)';

create index if not exists cash_counts_shift_idx on data.cash_counts (shift_id) where shift_id is not null;
create index if not exists cash_counts_draft_idx on data.cash_counts (branch_id, day) where status = 'draft';

-- Faqat funksiyalar orqali o'qiladi va yoziladi (API'dan to'g'ridan-to'g'ri — yo'q)
alter table data.cash_counts enable row level security;
revoke all on data.cash_counts from public, anon, authenticated;
drop policy if exists cash_counts_only_branch on data.cash_counts;
create policy cash_counts_only_branch on data.cash_counts as restrictive for all to authenticated
  using (branch_id = (select private.current_branch()))
  with check (branch_id = (select private.current_branch()));
insert into private.branch_tables (name, on_branch_delete) values ('cash_counts', 'restrict')
  on conflict (name) do nothing;

create or replace trigger cash_counts_set_updated_at before update on data.cash_counts
  for each row execute function private.set_updated_at();
create or replace trigger cash_counts_audit after insert or update or delete on data.cash_counts
  for each row execute function private.write_audit_log();

-- Muhr (M bosqich): sanoq ham zanjirga kiradi — bazada qo'lda o'zgartirilsa ko'rinadi
create or replace function private.ledger_tables()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select private.void_tables()
    || array['credit_entries', 'pay_items', 'fuel_categories', 'banks', 'daily_sales', 'cash_counts']::text[]
$$;
drop trigger if exists zz_cash_counts_ledger on data.cash_counts;
create trigger zz_cash_counts_ledger after insert or update or delete on data.cash_counts
  for each row execute function private.ledger_trigger();

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Qulflash va kunning yopilish yozuvi
-- ────────────────────────────────────────────────────────────────────────────

-- Qulflangan sanoq → kunning "kassa sanog'i (yopilish)" yozuvi. Admin o'zgartirsa — o'sha yozuv
-- yangilanadi (bekor qilingan bo'lsa — yangisi yoziladi). Qaytaradi: cash_records id.
create or replace function private.cash_count_post(p_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c data.cash_counts;
  v_at timestamptz;
  v_rec uuid;
begin
  select * into c from data.cash_counts x where x.id = p_id;
  if not found or c.status <> 'locked' then
    return null;
  end if;
  -- Bugungi sanoq — qulflangan payt; o'tgan kun — o'sha kunning oxiri
  v_at := greatest(
    private.tashkent_day_start(c.day),
    least(coalesce(c.locked_at, now()), private.tashkent_day_start(c.day + 1) - interval '1 minute')
  );
  if c.cash_record_id is not null then
    update data.cash_records r
    set amount = c.total, banknotes = nullif(c.notes, '{}'::jsonb)
    where r.id = c.cash_record_id and r.voided_at is null
    returning r.id into v_rec;
  end if;
  if v_rec is null then
    insert into data.cash_records (
      branch_id, record_type, amount, recorded_at, employee_id, shift_id, description, created_by, banknotes
    )
    values (
      c.branch_id, 'closing', c.total, v_at, c.employee_id, c.shift_id,
      'Naqd pul paneli', coalesce(c.counted_by, c.created_by), nullif(c.notes, '{}'::jsonb)
    )
    returning id into v_rec;
    update data.cash_counts set cash_record_id = v_rec where id = c.id;
  end if;
  return v_rec;
end;
$$;

-- Sanoqni qulflaydi (p_source: manual | shift_end | day_end)
create or replace function private.cash_count_lock(p_id uuid, p_source text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  update data.cash_counts
  set status = 'locked', locked_at = now(), locked_by = auth.uid(), lock_source = p_source
  where id = p_id and status = 'draft';
  if found then
    perform private.cash_count_post(p_id);
  end if;
end;
$$;

-- Unutilgan qoralamalar o'zi qulflanadi: kuni o'tgan yoki smenasi yopilgan (joriy shoxobcha).
-- Qaytaradi: nechta qulflandi.
create or replace function private.cash_count_autolock()
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_count integer := 0;
  r record;
begin
  for r in
    select c.id, c.day < v_today as past
    from data.cash_counts c
    where c.branch_id = private.current_branch() and c.status = 'draft'
      and (c.day < v_today or exists (
        select 1 from data.shifts s where s.id = c.shift_id and s.status in ('closed', 'cancelled')
      ))
    order by c.day
  loop
    perform private.cash_count_lock(r.id, case when r.past then 'day_end' else 'shift_end' end);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- Smena yopilganda shu smenadagi qoralama sanoq o'zi qulflanadi
create or replace function private.cash_count_shift_end()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  for r in select c.id from data.cash_counts c where c.shift_id = new.id and c.status = 'draft' loop
    perform private.cash_count_lock(r.id, 'shift_end');
  end loop;
  return new;
end;
$$;
drop trigger if exists shifts_cash_count_lock on data.shifts;
create trigger shifts_cash_count_lock after update of status on data.shifts
  for each row when (new.status in ('closed', 'cancelled') and old.status is distinct from new.status)
  execute function private.cash_count_shift_end();

-- Kunni yopish (har kuni 00:05): avval unutilgan sanoqlar qulflanadi — yopilish raqamiga kirsin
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
    perform private.cash_count_autolock();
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
-- 4. Sahifa uchun funksiyalar
-- ────────────────────────────────────────────────────────────────────────────

-- Sanoqning JSON ko'rinishi. p_full — tahrirlar tarixi bilan (admin, rahbar, "hammasini ko'radi")
create or replace function private.cash_count_json(p_row data.cash_counts, p_full boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_row.id,
    'day', p_row.day,
    'status', p_row.status,
    'notes', p_row.notes,
    'coins', p_row.coins,
    'total', p_row.total,
    'note', p_row.note,
    'counted_by', (select p.full_name from public.profiles p where p.id = p_row.counted_by),
    'employee', (select e.full_name from data.employees e where e.id = p_row.employee_id),
    'created_at', p_row.created_at,
    'updated_at', p_row.updated_at,
    'locked_at', p_row.locked_at,
    'locked_by', (select p.full_name from public.profiles p where p.id = p_row.locked_by),
    'lock_source', p_row.lock_source,
    'edited_at', p_row.edited_at,
    'edited_by', (select p.full_name from public.profiles p where p.id = p_row.edited_by),
    'edit_reason', p_row.edit_reason,
    'edit_count', p_row.edit_count,
    'history', case when p_full then p_row.history else '[]'::jsonb end,
    'mine', coalesce(p_row.counted_by = auth.uid() or p_row.created_by = auth.uid(), false)
  )
$$;

-- Kassada qancha bo'lishi kerak (Kunlik hisobot va Hisob markazi bilan bir xil formula):
--   kutilgan = kun boshidagi qoldiq + (yoqilg'i naqd + naqd kirim − naqd xarajat
--              + kassaga qo'shilgan − kassadan olingan + naqd qaytgan nasiya)
create or replace function private.cash_expected_of(p_fin jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'opening', (p_fin ->> 'opening')::numeric,
    'fuel_cash', coalesce((p_fin ->> 'fuel_cash')::numeric, 0),
    'income_cash', coalesce((p_fin ->> 'income_cash')::numeric, 0),
    'expense_cash', coalesce((p_fin ->> 'expense_cash')::numeric, 0),
    'cash_in', coalesce((p_fin ->> 'cash_in')::numeric, 0),
    'cash_out', coalesce((p_fin ->> 'cash_out')::numeric, 0),
    'credit_cash', coalesce((p_fin ->> 'credit_cash')::numeric, 0),
    'flow', (private.cash_state(p_fin) ->> 'flow')::numeric,
    'expected', coalesce((p_fin ->> 'opening')::numeric, 0) + (private.cash_state(p_fin) ->> 'flow')::numeric
  )
$$;

-- Naqd pul sahifasi: kunning sanog'i, smena holati, (rahbarga) kutilgan summa va oxirgi kunlar
create or replace function public.naqd_pul(p_day date default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_day date := coalesce(p_day, private.tashkent_date(now()));
  v_manager boolean := private.kassa_manager();
  v_admin boolean := private.is_active_user() and private.has_role('admin');
  v_see_all boolean;
  v_can_create boolean := private.can('cash', 'create');
  v_shift record;
  v_has_shift boolean;
  c data.cash_counts;
  v_found boolean;
  v_visible boolean;
  v_expected jsonb;
  v_recent jsonb;
begin
  if not private.is_active_user() or not private.can('cash', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  v_see_all := v_manager or private.can('cash', 'all');
  if v_day > v_today then
    raise exception 'FUTURE_DAY' using errcode = '22023';
  end if;
  if v_day < v_today and not v_see_all then
    raise exception 'ONLY_TODAY' using errcode = '42501';
  end if;

  perform private.cash_count_autolock();

  select * into v_shift from private.kassa_shift();
  v_has_shift := found;

  select * into c from data.cash_counts x where x.branch_id = private.current_branch() and x.day = v_day;
  v_found := found;
  -- Kassir: o'zi sanagan yoki hozir smenasi bo'lsa (smenadoshi boshlagan qoralamani davom ettiradi)
  v_visible := v_found and (
    v_see_all or c.counted_by = auth.uid() or c.created_by = auth.uid()
    or (v_has_shift and v_day = v_today)
  );

  if v_see_all then
    v_expected := private.cash_expected_of(private.finance_days(v_day, v_day) -> 0);
    -- Oxirgi 31 kun: sanalgan, kutilgan, farq
    with fin as (
      select (d ->> 'day')::date as day, private.cash_expected_of(d) as e
      from jsonb_array_elements(private.finance_days(v_today - 30, v_today)) d
    )
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id, 'day', x.day, 'status', x.status, 'total', x.total,
        'counted_by', p.full_name, 'locked_at', x.locked_at, 'lock_source', x.lock_source,
        'edit_count', x.edit_count, 'expected', (f.e ->> 'expected')::numeric
      ) order by x.day desc), '[]'::jsonb)
      into v_recent
    from data.cash_counts x
    left join public.profiles p on p.id = x.counted_by
    left join fin f on f.day = x.day
    where x.branch_id = private.current_branch() and x.day >= v_today - 30;
  else
    -- Xodim — faqat o'zi sanaganlari, summasi bilan (kutilgan summa ko'rsatilmaydi)
    select coalesce(jsonb_agg(jsonb_build_object(
        'id', x.id, 'day', x.day, 'status', x.status, 'total', x.total,
        'counted_by', p.full_name, 'locked_at', x.locked_at, 'lock_source', x.lock_source,
        'edit_count', x.edit_count, 'expected', null
      ) order by x.day desc), '[]'::jsonb)
      into v_recent
    from data.cash_counts x
    left join public.profiles p on p.id = x.counted_by
    where x.branch_id = private.current_branch() and x.day >= v_today - 30
      and (x.counted_by = auth.uid() or x.created_by = auth.uid());
  end if;

  return jsonb_build_object(
    'day', v_day,
    'today', v_today,
    'denominations', private.cash_denominations(),
    'count', case
      when v_visible then private.cash_count_json(c, v_see_all)
      when v_found then jsonb_build_object('id', c.id, 'day', c.day, 'status', c.status, 'hidden', true)
    end,
    'manager', v_manager,
    'admin', v_admin,
    'see_all', v_see_all,
    'can_create', v_can_create,
    -- Kiritish mumkinmi: Administrator / Rahbar — har doim; kassir — bugun, smenada
    'can_enter', v_can_create and (not v_found or c.status = 'draft')
      and (v_manager or (v_day = v_today and v_has_shift)),
    -- Qulflanganini o'zgartirish — faqat Administrator
    'can_edit', v_admin and v_found and c.status = 'locked',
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
        'next_start', (
          select min(s.scheduled_start) from public.shifts s join public.employees e on e.id = s.employee_id
          where e.profile_id = auth.uid() and s.status = 'scheduled' and s.scheduled_start > now()
        ))
    end,
    'expected', case when v_see_all then v_expected || jsonb_build_object(
      'gap', case when v_found then c.total - (v_expected ->> 'expected')::numeric end
    ) end,
    'recent', v_recent
  );
end;
$$;

-- Sanoqni saqlash (avtomatik qoralama) yoki saqlab qulflash (p_lock).
-- Kassir — bugun va smenada; Administrator / Rahbar — istalgan o'tgan kun ham.
-- Qulflangan bo'lsa — COUNT_LOCKED (o'zgartirish faqat naqd_pul_edit orqali, admin).
create or replace function public.naqd_pul_save(
  p_notes jsonb,
  p_coins jsonb default null,
  p_note text default null,
  p_lock boolean default false,
  p_day date default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_day date := coalesce(p_day, private.tashkent_date(now()));
  v_manager boolean := private.kassa_manager();
  v_shift record;
  v_has_shift boolean;
  v_employee uuid;
  v_notes jsonb;
  v_coins jsonb;
  v_total numeric;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
  c data.cash_counts;
begin
  if not private.is_active_user() or not private.can('cash', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_day > v_today then
    raise exception 'FUTURE_DAY' using errcode = '22023';
  end if;
  if v_day < v_today and not v_manager then
    raise exception 'ONLY_TODAY' using errcode = '42501';
  end if;
  select * into v_shift from private.kassa_shift();
  v_has_shift := found;
  if not v_manager and not v_has_shift then
    raise exception 'NOT_ON_SHIFT' using errcode = '42501';
  end if;

  perform private.cash_count_autolock();

  v_notes := private.cash_clean(p_notes, 'notes');
  v_coins := private.cash_clean(p_coins, 'coins');
  v_total := private.cash_sum(v_notes) + private.cash_sum(v_coins);
  if v_total > 100000000000 then
    raise exception 'COUNT_INVALID' using errcode = '22023';
  end if;

  v_employee := case when v_has_shift then v_shift.employee_id else (
    select e.id from data.employees e
    where e.profile_id = auth.uid() and e.branch_id = private.current_branch() and e.is_active
    limit 1
  ) end;

  insert into data.cash_counts as x (
    branch_id, day, notes, coins, total, note, shift_id, employee_id, counted_by, created_by
  )
  values (
    private.current_branch(), v_day, v_notes, v_coins, v_total, v_note,
    case when v_has_shift and v_day = v_today then v_shift.shift_id end, v_employee, auth.uid(), auth.uid()
  )
  on conflict (branch_id, day) do update
    set notes = excluded.notes, coins = excluded.coins, total = excluded.total, note = excluded.note,
      shift_id = coalesce(excluded.shift_id, x.shift_id),
      employee_id = coalesce(excluded.employee_id, x.employee_id),
      counted_by = excluded.counted_by
    where x.status = 'draft'
  returning x.* into c;
  if not found then
    raise exception 'COUNT_LOCKED' using errcode = '22023';
  end if;

  if p_lock then
    perform private.cash_count_lock(c.id, 'manual');
    select * into c from data.cash_counts x where x.id = c.id;
  end if;
  return private.cash_count_json(c, v_manager or private.can('cash', 'all'));
end;
$$;

-- Qulflangan sanoqni o'zgartirish: FAQAT Administrator, majburiy sabab bilan.
-- Avvalgi raqamlar history ga yoziladi; kunning yopilish yozuvi ham yangilanadi.
create or replace function public.naqd_pul_edit(
  p_id uuid,
  p_notes jsonb,
  p_coins jsonb,
  p_reason text,
  p_note text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reason text := btrim(coalesce(p_reason, ''));
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
  v_notes jsonb;
  v_coins jsonb;
  v_total numeric;
  v_entry jsonb;
  c data.cash_counts;
begin
  if not private.is_active_user() or not private.has_role('admin') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  select * into c from data.cash_counts x
  where x.id = p_id and x.branch_id = private.current_branch()
  for update;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;

  v_notes := private.cash_clean(p_notes, 'notes');
  v_coins := private.cash_clean(p_coins, 'coins');
  v_total := private.cash_sum(v_notes) + private.cash_sum(v_coins);
  if v_total > 100000000000 then
    raise exception 'COUNT_INVALID' using errcode = '22023';
  end if;

  v_entry := jsonb_build_object(
    'at', now(),
    'by', (select p.full_name from public.profiles p where p.id = auth.uid()),
    'reason', left(v_reason, 300),
    'before', c.total,
    'after', v_total,
    'notes', c.notes,
    'coins', c.coins
  );
  update data.cash_counts
  set notes = v_notes, coins = v_coins, total = v_total, note = coalesce(v_note, c.note),
    status = 'locked',
    locked_at = coalesce(c.locked_at, now()),
    locked_by = coalesce(c.locked_by, auth.uid()),
    lock_source = coalesce(c.lock_source, 'manual'),
    edited_at = now(), edited_by = auth.uid(), edit_reason = left(v_reason, 300),
    edit_count = c.edit_count + 1,
    -- Tarixda oxirgi 50 ta o'zgartirish
    history = case when jsonb_array_length(c.history) >= 50 then (c.history - 0) else c.history end || v_entry
  where id = c.id
  returning * into c;
  perform private.cash_count_post(c.id);
  select * into c from data.cash_counts x where x.id = c.id;
  return private.cash_count_json(c, true);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Oylik: ishlagan kunlar, kelmagan smenalar, oyning qolgan rejasi va prognoz
-- ────────────────────────────────────────────────────────────────────────────

-- Bitta xodimning bitta oydagi hisobi. Stavka oy o'rtasida o'zgarsa, har bir kun (smena, sotuv)
-- o'sha kuni amal qilgan stavka bilan hisoblanadi. "now" — bugungacha, "full" — oy oxirigacha.
-- Yangi: days (ishlagan kunlar), missed (kelinmagan rejadagi smenalar), plan_* (oyning qolgan
-- rejadagi smenalari va ularning puli: smenabay — smena × stavka, soatbay — reja soati × stavka),
-- forecast (oy oxirigacha taxminiy jami = total_full + plan_pay).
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
  select count(*) into v_open from public.shifts s where s.employee_id = p_employee and s.status = 'open';

  -- Rejada bo'lgan, vaqti o'tgan, lekin boshlanmagan smenalar (kelmagan)
  select count(*) into v_missed
  from public.shifts s
  where s.employee_id = p_employee and s.status = 'scheduled' and s.scheduled_end <= now()
    and s.scheduled_start >= private.tashkent_day_start(v_from)
    and s.scheduled_start < private.tashkent_day_start(v_to + 1);

  -- Oyning qolgan rejasi: hali tugamagan rejadagi va ochiq smenalar (o'sha kuni amal qiladigan stavka)
  select count(*), coalesce(sum(w.planned), 0),
    coalesce(sum(round(case p.kind when 'shift' then p.amount when 'hour' then p.amount * w.planned else 0 end)), 0)
    into v_plan_shifts, v_plan_hours, v_plan_pay
  from public.shifts s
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
  where s.employee_id = p_employee
    and (
      (s.status = 'scheduled' and s.scheduled_end > now())
      or s.status = 'open'
    )
    and coalesce(s.opened_at, s.scheduled_start) >= private.tashkent_day_start(v_from)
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

  v_rest := v_shift_pay + v_ot_pay + round(v_percent) + v_bonus + v_allowance - v_fine;
  return jsonb_build_object(
    'employee_id', p_employee, 'month', v_from,
    'rate', case when r.id is not null then jsonb_build_object(
      'kind', r.kind, 'amount', r.amount, 'sales_percent', r.sales_percent, 'starts_on', r.starts_on,
      'overtime_rate', r.overtime_rate) end,
    'shifts', v_shifts, 'days', v_days, 'hours', v_hours, 'late', v_late,
    'overtime_hours', v_ot_hours, 'overtime_pay', v_ot_pay, 'open_shifts', v_open,
    'missed', v_missed, 'plan_shifts', v_plan_shifts, 'plan_hours', v_plan_hours, 'plan_pay', v_plan_pay,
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
-- 6. Ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.cash_denominations() from public, anon;
revoke all on function private.cash_clean(jsonb, text) from public, anon;
revoke all on function private.cash_sum(jsonb) from public, anon;
revoke all on function private.cash_count_post(uuid) from public, anon, authenticated;
revoke all on function private.cash_count_lock(uuid, text) from public, anon, authenticated;
revoke all on function private.cash_count_autolock() from public, anon, authenticated;
revoke all on function private.cash_count_shift_end() from public, anon, authenticated;
revoke all on function private.cash_count_json(data.cash_counts, boolean) from public, anon, authenticated;
revoke all on function private.cash_expected_of(jsonb) from public, anon;
grant execute on function private.cash_denominations(), private.cash_clean(jsonb, text),
  private.cash_sum(jsonb), private.cash_expected_of(jsonb)
  to authenticated, service_role;
grant execute on function private.cash_count_post(uuid), private.cash_count_lock(uuid, text),
  private.cash_count_autolock(), private.cash_count_json(data.cash_counts, boolean)
  to service_role;

revoke all on function public.naqd_pul(date) from public, anon;
revoke all on function public.naqd_pul_save(jsonb, jsonb, text, boolean, date) from public, anon;
revoke all on function public.naqd_pul_edit(uuid, jsonb, jsonb, text, text) from public, anon;
grant execute on function public.naqd_pul(date), public.naqd_pul_save(jsonb, jsonb, text, boolean, date),
  public.naqd_pul_edit(uuid, jsonb, jsonb, text, text)
  to authenticated, service_role;

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
