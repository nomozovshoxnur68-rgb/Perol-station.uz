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
--     20261223120000_foyda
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
  if to_regprocedure('private.plate_autofill(uuid)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261222120000_ilova.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.profit_report(date, date)') is not null then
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
-- A. P bosqich: FOYDA VA ZARAR (ega paneli uchun)
--   (manba: supabase/migrations/20261223120000_foyda.sql)
-- ════════════════════════════════════════════════════════════════════════════

create or replace function private.profit_span(p_from date, p_to date, p_detail boolean)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with
  span as (
    select private.tashkent_day_start(p_from) as t_from, private.tashkent_day_start(p_to + 1) as t_to
  ),
  days as (
    select g::date as day
    from generate_series(p_from::timestamp, p_to::timestamp, interval '1 day') as g
  ),
  sales as (
    select
      private.tashkent_date(t.sold_at) as day,
      t.fuel_category_id as fuel,
      sum(t.quantity) as quantity,
      sum(t.amount) as amount
    from public.fuel_transactions t, span s
    where t.sold_at >= s.t_from and t.sold_at < s.t_to
    group by 1, 2
  ),
  priced as (
    select
      sa.day,
      sa.fuel,
      sa.quantity,
      sa.amount,
      uc.unit_cost,
      sa.quantity * uc.unit_cost as cost
    from sales sa
    left join lateral (
      select sum(coalesce(d.total_cost, d.unit_cost * d.quantity)) / nullif(sum(d.quantity), 0) as unit_cost
      from public.fuel_deliveries d
      where d.fuel_category_id = sa.fuel
        and (d.total_cost is not null or d.unit_cost is not null)
        and d.delivered_at < private.tashkent_day_start(sa.day + 1)
    ) uc on true
  ),
  inc as (
    select private.tashkent_date(i.received_at) as day, i.category_id, sum(i.amount) as amount, count(*) as n
    from public.income i, span s
    where i.received_at >= s.t_from and i.received_at < s.t_to
    group by 1, 2
  ),
  exp as (
    select
      private.tashkent_date(e.spent_at) as day,
      e.category_id,
      coalesce(c.code = 'fuel_purchase', false) as fuel_purchase,
      sum(e.amount) as amount,
      count(*) as n
    from public.expenses e
    left join public.finance_categories c on c.id = e.category_id
    cross join span s
    where e.spent_at >= s.t_from and e.spent_at < s.t_to
    group by 1, 2, 3
  ),
  term as (
    select
      private.tashkent_date(tp.paid_at) as day,
      tp.kind,
      sum(case when tp.is_refund then -tp.amount else tp.amount end) as net
    from public.terminal_payments tp, span s
    where tp.paid_at >= s.t_from and tp.paid_at < s.t_to
    group by 1, 2
  ),
  bank as (
    select a.sales_day as day, a.kind, sum(a.amount) as arrived
    from public.terminal_bank_arrivals a
    where a.sales_day between p_from and p_to
    group by 1, 2
  ),
  comm as (
    select b.day, sum(greatest(coalesce(t.net, 0) - b.arrived, 0)) as commission
    from bank b
    left join term t on t.day = b.day and t.kind = b.kind
    group by 1
  ),
  per_day as (
    select
      d.day,
      coalesce((select sum(p.amount) from priced p where p.day = d.day), 0) as revenue,
      coalesce((select sum(p.amount) from priced p where p.day = d.day and p.unit_cost is null), 0)
        as unknown_revenue,
      coalesce((select sum(p.cost) from priced p where p.day = d.day), 0) as cost,
      coalesce((select sum(x.amount) from inc x where x.day = d.day), 0) as income,
      coalesce((select sum(x.amount) from exp x where x.day = d.day and not x.fuel_purchase), 0) as expense,
      coalesce((select sum(x.amount) from exp x where x.day = d.day and x.fuel_purchase), 0) as fuel_purchase,
      coalesce((select c.commission from comm c where c.day = d.day), 0) as commission
    from days d
  ),
  totals as (
    select
      coalesce(sum(revenue), 0) as revenue,
      coalesce(sum(unknown_revenue), 0) as unknown_revenue,
      coalesce(sum(cost), 0) as cost,
      coalesce(sum(income), 0) as income,
      coalesce(sum(expense), 0) as expense,
      coalesce(sum(fuel_purchase), 0) as fuel_purchase,
      coalesce(sum(commission), 0) as commission,
      count(*) filter (where revenue + income > 0) as active_days,
      count(*) filter (
        where revenue + income + expense + commission > 0
          and revenue - unknown_revenue - cost + income - expense - commission < 0
      ) as loss_days
    from per_day
  )
  select jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'revenue', round(t.revenue, 0),
    'unknown_revenue', round(t.unknown_revenue, 0),
    'cost', round(t.cost, 0),
    'gross', round(t.revenue - t.unknown_revenue - t.cost, 0),
    'income', round(t.income, 0),
    'expense', round(t.expense, 0),
    'fuel_purchase', round(t.fuel_purchase, 0),
    'commission', round(t.commission, 0),
    'profit', round(t.revenue - t.unknown_revenue - t.cost + t.income - t.expense - t.commission, 0),
    'complete', t.unknown_revenue = 0,
    'active_days', t.active_days,
    'loss_days', t.loss_days,
    'days', case when p_detail then (
      select coalesce(jsonb_agg(jsonb_build_object(
        'day', pd.day,
        'revenue', round(pd.revenue, 0),
        'unknown_revenue', round(pd.unknown_revenue, 0),
        'cost', round(pd.cost, 0),
        'income', round(pd.income, 0),
        'expense', round(pd.expense, 0),
        'commission', round(pd.commission, 0),
        'profit', round(pd.revenue - pd.unknown_revenue - pd.cost + pd.income - pd.expense - pd.commission, 0)
      ) order by pd.day), '[]'::jsonb)
      from per_day pd
    ) end,
    'fuels', case when p_detail then (
      select coalesce(jsonb_agg(jsonb_build_object(
        'fuel_category_id', f.fuel,
        'quantity', f.quantity,
        'revenue', round(f.revenue, 0),
        'cost', case when f.known then round(f.cost, 0) end,
        'profit', case when f.known then round(f.revenue - f.cost, 0) end
      ) order by f.revenue desc), '[]'::jsonb)
      from (
        select p.fuel, sum(p.quantity) as quantity, sum(p.amount) as revenue,
          sum(p.cost) as cost, bool_and(p.unit_cost is not null) as known
        from priced p
        group by p.fuel
      ) f
    ) end,
    'expenses', case when p_detail then (
      select coalesce(jsonb_agg(jsonb_build_object(
        'category_id', x.category_id,
        'code', c.code,
        'name_uz', c.name_uz,
        'name_ru', c.name_ru,
        'amount', round(x.amount, 0),
        'count', x.n,
        'in_profit', not x.fuel_purchase
      ) order by x.amount desc), '[]'::jsonb)
      from (
        select e.category_id, bool_or(e.fuel_purchase) as fuel_purchase, sum(e.amount) as amount, sum(e.n) as n
        from exp e
        group by e.category_id
      ) x
      left join public.finance_categories c on c.id = x.category_id
    ) end,
    'income_categories', case when p_detail then (
      select coalesce(jsonb_agg(jsonb_build_object(
        'category_id', x.category_id,
        'code', c.code,
        'name_uz', c.name_uz,
        'name_ru', c.name_ru,
        'amount', round(x.amount, 0),
        'count', x.n
      ) order by x.amount desc), '[]'::jsonb)
      from (
        select i.category_id, sum(i.amount) as amount, sum(i.n) as n
        from inc i
        group by i.category_id
      ) x
      left join public.finance_categories c on c.id = x.category_id
    ) end
  )
  from totals t
$$;

create or replace function public.profit_report(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_from date := least(p_from, p_to);
  v_to date := least(greatest(p_from, p_to), least(p_from, p_to) + 399);
  v_len integer;
begin
  if p_from is null or p_to is null then
    raise exception 'INVALID_RANGE' using errcode = '22023';
  end if;
  if not (private.can('rahbar', 'view') or private.can('finance', 'all')) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  v_len := v_to - v_from + 1;
  return jsonb_build_object(
    'from', v_from,
    'to', v_to,
    'current', private.profit_span(v_from, v_to, true),
    'previous', private.profit_span(v_from - v_len, v_from - 1, false),
    -- Nasiyaga berilgan, hali qaytmagan pul (bugungi holat) — foydada bor, lekin kassada yo'q
    'credit_balance', (
      select coalesce(round(sum(greatest(s.balance, 0)), 0), 0)
      from public.credit_clients c
      cross join lateral private.credit_state(c.id) s
    )
  );
end;
$$;

revoke all on function private.profit_span(date, date, boolean) from public, anon, authenticated;
revoke all on function public.profit_report(date, date) from public, anon;
grant execute on function public.profit_report(date, date) to authenticated, service_role;

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
