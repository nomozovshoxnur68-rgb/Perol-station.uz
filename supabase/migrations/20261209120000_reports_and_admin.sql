-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — hisobotlar va admin panel uchun funksiyalar
--
--   report_summary(p_from, p_to) — berilgan kunlar oralig'i bo'yicha kunlik raqamlar:
--       mashinalar, yoqilg'i savdosi (turlar bo'yicha), boshqa kirimlar, xarajatlar.
--       "Hisobotlar", "Yoqilg'i hisoboti" va "Excel Manager" sahifalari ishlatadi.
--   admin_overview()             — admin panel bosh sahifasi: foydalanuvchilar,
--       so'nggi 14 kunlik faollik va jadvallardagi yozuvlar soni. FAQAT admin uchun.
--
-- Xavfsizlik: ikkala funksiya ham chaqirgan foydalanuvchi huquqi bilan ishlaydi
--   (security invoker) — har bir raqam uning RLS ruxsatlari doirasida hisoblanadi.
--   Masalan, operator xarajatlarni ko'ra olmaydi — unga xarajat 0 bo'lib chiqadi.
--
-- Yangi jadval yo'q, shuning uchun jadval ruxsatlari o'zgarmaydi.
--
-- Qanday ishga tushiriladi: oldingi migratsiyalardan KEYIN, Supabase → SQL Editor →
--   shu faylni to'liq joylab → Run.
-- ════════════════════════════════════════════════════════════════════════════

begin;

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Hisobot: kunlar oralig'i bo'yicha raqamlar
-- ────────────────────────────────────────────────────────────────────────────

-- Sanalar Toshkent vaqti bo'yicha, ikkala chet ham kiradi. Oraliq ko'pi bilan 800 kun
-- (yil + o'tgan yil bilan solishtirish uchun).
create or replace function public.report_summary(p_from date, p_to date)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with
  bounds as (
    select
      least(p_from, p_to) as d_from,
      least(greatest(p_from, p_to), least(p_from, p_to) + 799) as d_to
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
  sales as (
    select private.tashkent_date(t.sold_at) as day, t.fuel_category_id, t.quantity, t.amount
    from public.fuel_transactions t, span s
    where t.sold_at >= s.t_from and t.sold_at < s.t_to
  ),
  arrivals as (
    select private.tashkent_date(v.recorded_at) as day, count(*) as vehicles
    from public.vehicles v, span s
    where v.recorded_at >= s.t_from and v.recorded_at < s.t_to
    group by 1
  ),
  other_income as (
    select private.tashkent_date(i.received_at) as day, sum(i.amount) as amount
    from public.income i, span s
    where i.received_at >= s.t_from and i.received_at < s.t_to
    group by 1
  ),
  spent as (
    select private.tashkent_date(x.spent_at) as day, x.category_id, x.amount
    from public.expenses x, span s
    where x.spent_at >= s.t_from and x.spent_at < s.t_to
  ),
  sales_by_day as (
    select day, sum(amount) as amount from sales group by day
  ),
  spent_by_day as (
    select day, sum(amount) as amount from spent group by day
  ),
  fuel_by_day as (
    select day, fuel_category_id, sum(quantity) as quantity, sum(amount) as amount
    from sales
    group by day, fuel_category_id
  ),
  fuel_totals as (
    select fuel_category_id, sum(quantity) as quantity, sum(amount) as amount
    from sales
    group by fuel_category_id
  )
  select jsonb_build_object(
    'from', s.d_from,
    'to', s.d_to,
    'days', (
      select jsonb_agg(
        jsonb_build_object(
          'day', d.day,
          'vehicles', coalesce(a.vehicles, 0),
          'fuel_revenue', coalesce(sd.amount, 0),
          'other_income', coalesce(oi.amount, 0),
          'expenses', coalesce(sp.amount, 0)
        )
        order by d.day
      )
      from days d
      left join arrivals a on a.day = d.day
      left join sales_by_day sd on sd.day = d.day
      left join other_income oi on oi.day = d.day
      left join spent_by_day sp on sp.day = d.day
    ),
    'fuel_daily', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'day', f.day,
          'fuel_category_id', f.fuel_category_id,
          'quantity', f.quantity,
          'amount', f.amount
        )
        order by f.day, f.fuel_category_id
      )
      from fuel_by_day f
    ), '[]'::jsonb),
    -- Faol turlar + shu davrda sotilgan (keyin o'chirilgan/faolsizlantirilgan) turlar
    'fuel', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', c.id,
          'name_uz', c.name_uz,
          'name_ru', c.name_ru,
          'kind', c.kind,
          'unit', c.unit,
          'color_slot', c.color_slot,
          'quantity', coalesce(ft.quantity, 0),
          'amount', coalesce(ft.amount, 0)
        )
        order by c.sort_order, c.name_uz
      )
      from public.fuel_categories c
      left join fuel_totals ft on ft.fuel_category_id = c.id
      where c.is_active or ft.fuel_category_id is not null
    ), '[]'::jsonb),
    'expense_categories', coalesce((
      select jsonb_agg(
        jsonb_build_object('id', x.category_id, 'name_uz', fc.name_uz, 'name_ru', fc.name_ru, 'amount', x.amount)
        order by x.amount desc
      )
      from (select category_id, sum(amount) as amount from spent group by category_id) x
      join public.finance_categories fc on fc.id = x.category_id
    ), '[]'::jsonb)
  )
  from span s
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Admin panel bosh sahifasi
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_since timestamptz := private.tashkent_day_start(private.tashkent_date(now()) - 13);
  v_result jsonb;
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;

  with
  days as (
    select (v_today - g)::date as day from generate_series(0, 13) as g
  ),
  arrivals as (
    select private.tashkent_date(v.recorded_at) as day, count(*) as n
    from public.vehicles v
    where v.recorded_at >= v_since
    group by 1
  ),
  revenue as (
    select private.tashkent_date(t.sold_at) as day, sum(t.amount) as amount
    from public.fuel_transactions t
    where t.sold_at >= v_since
    group by 1
  ),
  changes as (
    select private.tashkent_date(l.occurred_at) as day, count(*) as n
    from public.audit_logs l
    where l.occurred_at >= v_since
    group by 1
  )
  select jsonb_build_object(
    'today', v_today,
    'users', (
      select jsonb_build_object(
        'total', count(*),
        'active', count(*) filter (where p.is_active),
        'pending', count(*) filter (where not p.is_active),
        'by_role', coalesce((
          select jsonb_object_agg(r.role, r.n)
          from (
            select p2.role, count(*) as n
            from public.profiles p2
            where p2.is_active
            group by p2.role
          ) r
        ), '{}'::jsonb)
      )
      from public.profiles p
    ),
    'activity', (
      select jsonb_agg(
        jsonb_build_object(
          'day', d.day,
          'vehicles', coalesce(a.n, 0),
          'revenue', coalesce(r.amount, 0),
          'changes', coalesce(c.n, 0)
        )
        order by d.day
      )
      from days d
      left join arrivals a on a.day = d.day
      left join revenue r on r.day = d.day
      left join changes c on c.day = d.day
    ),
    'tables', jsonb_build_object(
      'vehicles', (select count(*) from public.vehicles),
      'fuel_transactions', (select count(*) from public.fuel_transactions),
      'fuel_deliveries', (select count(*) from public.fuel_deliveries),
      'fuel_categories', (select count(*) from public.fuel_categories),
      'employees', (select count(*) from public.employees),
      'shifts', (select count(*) from public.shifts),
      'income', (select count(*) from public.income),
      'expenses', (select count(*) from public.expenses),
      'camera_events', (select count(*) from public.camera_events),
      'audit_logs', (select count(*) from public.audit_logs)
    ),
    'last_change_at', (select max(l.occurred_at) from public.audit_logs l)
  )
  into v_result;

  return v_result;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Ruxsatlar: faqat tizimga kirganlar va server
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function public.report_summary(date, date) from public, anon;
revoke all on function public.admin_overview() from public, anon;
grant execute on function public.report_summary(date, date) to authenticated, service_role;
grant execute on function public.admin_overview() to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
