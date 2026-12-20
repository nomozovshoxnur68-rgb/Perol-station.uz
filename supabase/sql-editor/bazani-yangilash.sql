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
--     20270104120000_har_tolov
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
  if to_regprocedure('public.qr_login_start(text)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20270103120000_qr_kirish.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.terminal_flow(date, date)') is not null then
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
-- A. HAR BIR KARTA TOʻLOVI, KUNMA-KUN
--   (manba: supabase/migrations/20270104120000_har_tolov.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- Oldingi funksiyaning bitta joyini almashtiradi (oxirida o'chiriladi)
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
-- 1. Ustunlar
-- ────────────────────────────────────────────────────────────────────────────

alter table data.terminal_transactions
  add column if not exists terminal_no text,
  add column if not exists sales_day date;
alter table data.terminal_transactions drop constraint if exists terminal_transactions_terminal_no_check;
alter table data.terminal_transactions add constraint terminal_transactions_terminal_no_check check (
  terminal_no is null or terminal_no ~ '^[0-9A-Za-z-]{2,40}$'
);
comment on column data.terminal_transactions.terminal_no is 'Qaysi terminaldan (chekdagi TID)';
comment on column data.terminal_transactions.sales_day is
  'Savdo kuni — bank sanasidan farq qilsa. Bo''sh: to''lov vaqtining Toshkent kuni';
create index if not exists terminal_transactions_sales_day_idx
  on data.terminal_transactions (branch_id, sales_day) where sales_day is not null;

-- Yangi ustunlar ko'rinishlarga ham chiqsin
create or replace view public.terminal_transactions with (security_invoker = true) as
  select * from data.terminal_transactions
  where branch_id = (select private.current_branch()) and voided_at is null
  with local check option;
alter view public.terminal_transactions alter column branch_id set default private.current_branch();

create or replace view private.fuel_terminal_transactions as
  select t.* from public.terminal_transactions t
  where not exists (
    select 1 from public.terminal_sources s where s.id = t.source_id and s.income_category_id is not null
  );
revoke all on private.fuel_terminal_transactions from public, anon, authenticated;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. To'lovni yozish: terminal raqami, yashirin karta, qaytarishning o'z kaliti
-- ────────────────────────────────────────────────────────────────────────────

-- To'liq karta raqami → "**** 1234". Allaqachon yashirilgani (8600 **** **** 1234) o'zgarmaydi.
create or replace function private.card_mask(p_value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when char_length(regexp_replace(coalesce(p_value, ''), '[^0-9]', '', 'g')) > 10
      then '**** ' || right(regexp_replace(p_value, '[^0-9]', '', 'g'), 4)
    else nullif(btrim(coalesce(p_value, '')), '')
  end
$$;

-- (20261221120000_nazorat.sql dagi funksiyaning o'zi; terminal raqami, karta va izohni yashirish,
--  qaytarishning alohida kaliti qo'shildi.)
create or replace function private.terminal_add(
  p_item jsonb,
  p_index integer,
  p_origin text,
  p_source_id uuid,
  p_default_kind text,
  p_file text
)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_at timestamptz;
  v_amount numeric;
  v_kind text;
  v_direction text;
  v_ref text;
  v_card text;
  v_desc text;
  v_terminal text;
  v_bank uuid;
  v_dedup text;
  v_rows integer;
begin
  if jsonb_typeof(p_item) is distinct from 'object' then
    raise exception 'TRANSACTION_INVALID %', p_index using errcode = '22023';
  end if;
  begin
    v_at := coalesce((p_item ->> 'time')::timestamptz, now());
    v_amount := (p_item ->> 'amount')::numeric;
  exception when others then
    raise exception 'TRANSACTION_INVALID %', p_index using errcode = '22023';
  end;
  v_kind := lower(btrim(coalesce(p_item ->> 'kind', p_default_kind)));
  v_direction := case lower(btrim(coalesce(p_item ->> 'type', p_item ->> 'direction', 'payment')))
    when 'payment' then 'in' when 'in' then 'in' when 'income' then 'in'
    when 'refund' then 'out' when 'out' then 'out' when 'withdrawal' then 'out' when 'expense' then 'out'
  end;
  -- Manfiy summa — chiqim
  if v_amount is not null and v_amount < 0 then
    v_amount := -v_amount;
    v_direction := 'out';
  end if;
  v_ref := nullif(btrim(coalesce(p_item ->> 'id', p_item ->> 'rrn', p_item ->> 'reference', '')), '');
  -- Karta raqami to'liq kelsa ham faqat oxirgi 4 tasi yoziladi
  v_card := private.card_mask(p_item ->> 'card');
  -- Izohdagi 13 va undan uzun raqamlar (karta, hisob raqami) yashiriladi
  v_desc := nullif(btrim(regexp_replace(coalesce(p_item ->> 'description', ''), '[0-9]{13,}', '***', 'g')), '');
  -- Terminal raqami: tushunarsiz yozuv xato emas — shunchaki yozilmaydi
  v_terminal := btrim(coalesce(p_item ->> 'terminal', p_item ->> 'tid', ''));
  if v_terminal !~ '^[0-9A-Za-z-]{2,40}$' then
    v_terminal := null;
  end if;

  if v_amount is null or v_amount <= 0 or v_amount > 10000000000
    or v_direction is null
    or not (v_kind = any (private.terminal_kinds()))
    or v_at > now() + interval '10 minutes' or v_at < now() - interval '400 days'
    or (v_ref is not null and char_length(v_ref) > 80)
    or (v_card is not null and v_card !~ '^[0-9*xX ]{4,24}$')
    or (v_desc is not null and char_length(v_desc) > 300)
  then
    raise exception 'TRANSACTION_INVALID %', p_index using errcode = '22023';
  end if;

  v_dedup := case
    when v_ref is not null then 'ref:' || v_kind || ':' || v_ref
    else 'h:' || md5(v_kind || '|' || v_direction || '|' || v_amount::text || '|'
      || to_char(v_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS'))
  end;
  -- Qaytarish bankda o'z to'lovining RRN raqami bilan keladi: u takror emas, alohida yozuv.
  -- (Oldin saqlangan qaytarishlar eski kalitda turibdi — ikkinchi marta yozilmaydi.)
  if v_ref is not null and v_direction = 'out' and not exists (
    select 1 from data.terminal_transactions t
    where t.branch_id = private.current_branch() and t.dedup_key = v_dedup and t.direction = 'out'
  ) then
    v_dedup := v_dedup || ':out';
  end if;

  -- Ko'chirmadagi to'lov: bank ro'yxatdagi terminal raqamidan topiladi
  if p_source_id is null and v_terminal is not null then
    select s.bank_id into v_bank from public.terminal_sources s
    where private.terminal_no_key(s.terminal_no) = private.terminal_no_key(v_terminal)
    limit 1;
  end if;

  insert into public.terminal_transactions (
    origin, source_id, kind, direction, amount, occurred_at, reference, card_mask, description,
    dedup_key, import_file, terminal_no, bank_id
  )
  values (
    p_origin, p_source_id, v_kind, v_direction, round(v_amount, 2), v_at, v_ref, v_card, v_desc,
    v_dedup, p_file, v_terminal, v_bank
  )
  on conflict (branch_id, dedup_key) do nothing;
  get diagnostics v_rows = row_count;
  return v_rows > 0;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Taxminiy litr uchun: shu kuni sotilgan yoqilg'i va uning narxi
-- ────────────────────────────────────────────────────────────────────────────

-- Faqat bitta tur sotilgan bo'lsa qaytaradi: ikki xil yoqilg'ida karta to'lovi qaysi biriniki
-- ekanini bilib bo'lmaydi. Narx: shu kunning o'rtacha sotuv narxi → narx tarixi → eng yaqin sotuv.
create or replace function private.flow_fuel(p_day date)
returns table (name_uz text, name_ru text, unit text, price numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := private.tashkent_day_start(p_day);
  v_end timestamptz := private.tashkent_day_start(p_day + 1);
  v_ids uuid[];
  v_price numeric;
begin
  select array_agg(distinct t.fuel_category_id), sum(t.amount) / nullif(sum(t.quantity), 0)
  into v_ids, v_price
  from public.fuel_transactions t
  where t.sold_at >= v_start and t.sold_at < v_end and t.amount > 0;

  if v_ids is null then
    select array_agg(distinct t.fuel_category_id) into v_ids
    from public.fuel_transactions t
    where t.sold_at >= v_start - interval '31 days' and t.sold_at < v_end + interval '31 days' and t.amount > 0;
    if v_ids is null then
      select array_agg(c.id) into v_ids from public.fuel_categories c where c.is_active;
    end if;
    if cardinality(v_ids) = 1 then
      if exists (
        select 1 from data.fuel_price_changes h
        where h.fuel_category_id = v_ids[1] and h.cancelled_at is null and h.price > 0 and h.starts_at < v_end
      ) then
        v_price := private.fuel_price_at(v_ids[1], least(v_end, now()));
      else
        select t.unit_price into v_price from public.fuel_transactions t
        where t.fuel_category_id = v_ids[1] and t.unit_price > 0
          and t.sold_at >= v_start - interval '31 days' and t.sold_at < v_end + interval '31 days'
        order by abs(extract(epoch from t.sold_at - v_start)) limit 1;
        v_price := coalesce(v_price, private.fuel_price_at(v_ids[1], v_start));
      end if;
    end if;
  end if;

  if cardinality(v_ids) = 1 and v_price > 0 then
    return query
      select c.name_uz, c.name_ru, c.unit::text, round(v_price, 2)
      from public.fuel_categories c where c.id = v_ids[1];
  end if;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Kunma-kun va har bir to'lov
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.terminal_flow(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from date := least(p_from, p_to);
  v_to date := greatest(p_from, p_to);
  v_start timestamptz := private.tashkent_day_start(least(p_from, p_to));
  v_end timestamptz := private.tashkent_day_start(greatest(p_from, p_to) + 1);
begin
  if not private.can('terminal', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  perform private.require_all('terminal');
  if v_from is null or v_to - v_from > 92 then
    raise exception 'RANGE_TOO_LONG' using errcode = '22023';
  end if;
  return coalesce((
    with
    tx as materialized (
      select coalesce(t.sales_day, private.tashkent_date(t.occurred_at)) as day, t.kind, t.direction,
        t.amount, t.sales_day, coalesce(t.terminal_no, s.terminal_no) as terminal_no, s.name as source
      from private.fuel_terminal_transactions t
      left join public.terminal_sources s on s.id = t.source_id
      where t.sales_day between v_from and v_to
        or (t.sales_day is null and t.occurred_at >= v_start and t.occurred_at < v_end)
    ),
    flow as (
      select x.day,
        count(*) filter (where x.direction = 'in') as n,
        coalesce(sum(x.amount) filter (where x.direction = 'in'), 0) as paid,
        count(*) filter (where x.direction = 'out') as refunds,
        coalesce(sum(x.amount) filter (where x.direction = 'out'), 0) as refunded,
        count(*) filter (where x.sales_day is not null) as moved
      from tx x group by x.day
    ),
    by_kind as (
      select g.day, jsonb_agg(jsonb_build_object('kind', g.kind, 'count', g.n, 'net', g.net)
        order by g.net desc, g.kind) as list
      from (
        select x.day, x.kind, count(*) filter (where x.direction = 'in') as n,
          sum(case when x.direction = 'in' then x.amount else -x.amount end) as net
        from tx x group by x.day, x.kind
      ) g group by g.day
    ),
    by_terminal as (
      select g.day, jsonb_agg(jsonb_build_object('no', g.terminal_no, 'count', g.n, 'net', g.net)
        order by g.net desc, g.terminal_no) as list
      from (
        select x.day, x.terminal_no, count(*) filter (where x.direction = 'in') as n,
          sum(case when x.direction = 'in' then x.amount else -x.amount end) as net
        from tx x group by x.day, x.terminal_no
      ) g group by g.day
    ),
    entered as (
      select g.day, sum(g.n) as n, sum(g.net) as net,
        jsonb_agg(jsonb_build_object('kind', g.kind, 'count', g.n, 'net', g.net) order by g.net desc, g.kind) as list
      from (
        select private.tashkent_date(p.paid_at) as day, p.kind, count(*) filter (where not p.is_refund) as n,
          sum(case when p.is_refund then -p.amount else p.amount end) as net
        from public.terminal_payments p
        where p.paid_at >= v_start and p.paid_at < v_end
        group by 1, 2
      ) g group by g.day
    ),
    sale as (
      select private.tashkent_date(f.sold_at) as day, sum(f.amount) as amount
      from public.fuel_transactions f
      where f.sold_at >= v_start and f.sold_at < v_end
      group by 1
    ),
    keys as (select f.day from flow f union select e.day from entered e)
    select jsonb_agg(jsonb_build_object(
      'day', k.day,
      'count', coalesce(f.n, 0), 'paid', coalesce(f.paid, 0),
      'refunds', coalesce(f.refunds, 0), 'refunded', coalesce(f.refunded, 0),
      'moved', coalesce(f.moved, 0),
      'kinds', coalesce(bk.list, '[]'::jsonb),
      'terminals', coalesce(bt.list, '[]'::jsonb),
      'entered', e.net, 'entered_count', coalesce(e.n, 0), 'entered_kinds', coalesce(e.list, '[]'::jsonb),
      'sale', s.amount,
      'fuel', (select to_jsonb(x) from private.flow_fuel(k.day) x)
    ) order by k.day desc)
    from keys k
    left join flow f on f.day = k.day
    left join by_kind bk on bk.day = k.day
    left join by_terminal bt on bt.day = k.day
    left join entered e on e.day = k.day
    left join sale s on s.day = k.day
  ), '[]'::jsonb);
end;
$$;

-- Bir kunning har bir to'lovi (savdo kuni bo'yicha), vaqt tartibida
create or replace function public.terminal_flow_day(p_day date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can('terminal', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  perform private.require_all('terminal');
  if p_day is null then
    raise exception 'DATE_INVALID' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', t.id, 'origin', t.origin, 'kind', t.kind, 'direction', t.direction, 'amount', t.amount,
      'at', t.occurred_at, 'moved', t.sales_day is not null,
      'terminal_no', coalesce(t.terminal_no, s.terminal_no),
      -- Ro'yxatdagi terminal nomi: o'zi yuborgan bo'lsa — manbaniki, bo'lmasa — raqami bo'yicha
      'terminal', coalesce(s.name, (
        select x.name from public.terminal_sources x
        where private.terminal_no_key(x.terminal_no) = private.terminal_no_key(t.terminal_no)
        limit 1
      )),
      'card', t.card_mask, 'reference', t.reference, 'description', t.description, 'file', t.import_file
    ) order by t.occurred_at, t.direction, t.id)
    from private.fuel_terminal_transactions t
    left join public.terminal_sources s on s.id = t.source_id
    where t.sales_day = p_day
      or (t.sales_day is null and t.occurred_at >= private.tashkent_day_start(p_day)
        and t.occurred_at < private.tashkent_day_start(p_day + 1))
  ), '[]'::jsonb);
end;
$$;

-- To'lovlarni o'z savdo kuniga ko'chirish. p_day bo'sh — bankdagi kuniga qaytarish.
-- Bankdagi vaqt o'zgarmaydi. Qaytaradi: nechta to'lov ko'chdi.
create or replace function public.terminal_flow_move(p_ids uuid[], p_day date, p_reason text)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_branch uuid := private.current_branch();
  v_ids uuid[];
  v_total numeric;
  v_days jsonb;
  v_far integer;
  v_count integer;
begin
  if not private.can('terminal', 'edit') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  perform private.require_all('terminal');
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'REASON_REQUIRED' using errcode = '22023';
  end if;
  select array_agg(distinct x) into v_ids from unnest(p_ids) x where x is not null;
  if v_ids is null then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  if cardinality(v_ids) > 2000 then
    raise exception 'TOO_MANY_TRANSACTIONS' using errcode = '22023';
  end if;
  if p_day > private.tashkent_date(now()) then
    raise exception 'FUTURE_DAY' using errcode = '22023';
  end if;

  select count(*), sum(t.amount),
    jsonb_agg(distinct coalesce(t.sales_day, private.tashkent_date(t.occurred_at))),
    count(*) filter (where abs(p_day - private.tashkent_date(t.occurred_at)) > 31)
  into v_count, v_total, v_days, v_far
  from data.terminal_transactions t
  where t.id = any (v_ids) and t.branch_id = v_branch and t.voided_at is null;
  if v_count <> cardinality(v_ids) then
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  -- Bankdagi sanadan bir oydan uzoqqa ko'chirish — aniq xato
  if v_far > 0 then
    raise exception 'DATE_INVALID' using errcode = '22023';
  end if;

  update data.terminal_transactions t
  set sales_day = nullif(p_day, private.tashkent_date(t.occurred_at))
  where t.id = any (v_ids) and t.branch_id = v_branch and t.voided_at is null
    and t.sales_day is distinct from nullif(p_day, private.tashkent_date(t.occurred_at));
  get diagnostics v_count = row_count;

  if v_count > 0 then
    insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
    values (auth.uid(), private.user_role(), 'update', 'terminal_transactions', null,
      jsonb_build_object('sales_days', v_days),
      jsonb_build_object('sales_day', p_day, 'count', v_count, 'amount', v_total,
        'edit_reason', left(btrim(p_reason), 300)));
  end if;
  return v_count;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Solishtirish ham savdo kuni bo'yicha
-- ────────────────────────────────────────────────────────────────────────────

select private.patch_function('public.terminal_reconcile(date, date)',
  'select private.tashkent_date(t.occurred_at) as day, t.kind,',
  'select coalesce(t.sales_day, private.tashkent_date(t.occurred_at)) as day, t.kind,');
select private.patch_function('public.terminal_reconcile(date, date)',
  '    where t.occurred_at >= private.tashkent_day_start(s.d_from)' || chr(10)
    || '      and t.occurred_at < private.tashkent_day_start(s.d_to + 1)',
  '    where t.sales_day between s.d_from and s.d_to or (t.sales_day is null' || chr(10)
    || '      and t.occurred_at >= private.tashkent_day_start(s.d_from)' || chr(10)
    || '      and t.occurred_at < private.tashkent_day_start(s.d_to + 1))');

select private.patch_function('private.terminal_reconcile_all(date, date)',
  'select private.tashkent_date(t.occurred_at) as day, t.kind,',
  'select coalesce(t.sales_day, private.tashkent_date(t.occurred_at)) as day, t.kind,');
select private.patch_function('private.terminal_reconcile_all(date, date)',
  '    where t.occurred_at >= private.tashkent_day_start(p_from)' || chr(10)
    || '      and t.occurred_at < private.tashkent_day_start(p_to + 1)',
  '    where t.sales_day between p_from and p_to or (t.sales_day is null' || chr(10)
    || '      and t.occurred_at >= private.tashkent_day_start(p_from)' || chr(10)
    || '      and t.occurred_at < private.tashkent_day_start(p_to + 1))');

select private.patch_function('private.terminal_bank_lines(date, date)',
  'select private.tashkent_date(t.occurred_at) as day, coalesce(t.bank_id, private.no_bank()) as bk, t.kind,',
  'select coalesce(t.sales_day, private.tashkent_date(t.occurred_at)) as day, coalesce(t.bank_id, private.no_bank()) as bk, t.kind,');
select private.patch_function('private.terminal_bank_lines(date, date)',
  'where t.occurred_at >= private.tashkent_day_start(s.d_from) and t.occurred_at < private.tashkent_day_start(s.d_to + 1)',
  'where (t.sales_day between s.d_from and s.d_to or (t.sales_day is null'
    || ' and t.occurred_at >= private.tashkent_day_start(s.d_from)'
    || ' and t.occurred_at < private.tashkent_day_start(s.d_to + 1)))');

drop function private.patch_function(text, text, text);

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.card_mask(text) from public, anon, authenticated;
revoke all on function private.terminal_add(jsonb, integer, text, uuid, text, text) from public, anon, authenticated;
revoke all on function private.flow_fuel(date) from public, anon, authenticated;
revoke all on function public.terminal_flow(date, date) from public, anon;
revoke all on function public.terminal_flow_day(date) from public, anon;
revoke all on function public.terminal_flow_move(uuid[], date, text) from public, anon;
grant execute on function public.terminal_flow(date, date) to authenticated, service_role;
grant execute on function public.terminal_flow_day(date) to authenticated, service_role;
grant execute on function public.terminal_flow_move(uuid[], date, text) to authenticated, service_role;

-- API yangi ustun va funksiyalarni darhol ko'rsin

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
