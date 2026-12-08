-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — kunlik kirim-chiqim: avtomatik hisob va kunni yopish (server)
--
--   daily_finance(p_from, p_to) — har bir kun uchun avtomatik hisob:
--       yoqilg'i savdosi, boshqa kirimlar, xarajatlar (naqd / karta-terminal / o'tkazma),
--       kassaga qo'shilgan va olingan pul, kun boshidagi va oxiridagi kassa sanog'i.
--       Raqamlar chaqirgan odamning ruxsatlari (RLS) doirasida hisoblanadi.
--   daily_closings              — "yopilgan kunlar": har kecha server kunning to'liq
--       hisobini saqlab qo'yadi. Keyin kimdir eski yozuvni o'zgartirsa, ilova
--       "yopilgandan keyin o'zgargan" deb ko'rsatadi — ega va admin uchun nazorat.
--   close_day(p_day)            — kunni qo'lda yopish/qayta yopish (admin va ega).
--   pg_cron vazifasi            — har kuni 00:05 da (Toshkent) kechagi kunni avtomatik yopadi.
--
-- Qanday ishga tushiriladi: 20261210130000_permissions.sql dan KEYIN,
--   Supabase → SQL Editor → shu faylni to'liq joylab → Run.
--   pg_cron kengaytmasi bo'lmasa, fayl baribir ishlaydi — faqat avtomatik yopish
--   o'rniga kunni admin paneldan qo'lda yopasiz (oxiridagi xabarga qarang).
-- ════════════════════════════════════════════════════════════════════════════

begin;

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Kunlar bo'yicha hisob (bitta joyda yozilgan — ham sahifa, ham server ishlatadi)
-- ────────────────────────────────────────────────────────────────────────────

-- Chaqirgan foydalanuvchi huquqi bilan ishlaydi (security invoker).
-- Oraliq ko'pi bilan 400 kun.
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
      sum(t.amount) filter (where t.payment_method = 'transfer') as transfer
    from public.fuel_transactions t, span s
    where t.sold_at >= s.t_from and t.sold_at < s.t_to
    group by 1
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
        'fuel_cash', coalesce(sa.cash, 0),
        'fuel_card', coalesce(sa.card, 0),
        'fuel_transfer', coalesce(sa.transfer, 0),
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
  left join inc i on i.day = d.day
  left join exp e on e.day = d.day
  left join till c on c.day = d.day
$$;

-- Sahifalar uchun: ruxsatlar doirasidagi kunlik hisob
create or replace function public.daily_finance(p_from date, p_to date)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'from', least(p_from, p_to),
    'to', greatest(p_from, p_to),
    'days', private.finance_days(p_from, p_to)
  )
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Yopilgan kunlar
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists public.daily_closings (
  id uuid primary key default gen_random_uuid(),
  day date not null unique,
  -- Shu kunning to'liq hisobi (finance_days bilan bir xil ko'rinishda), yopilgan paytdagi holat
  data jsonb not null,
  -- null — server avtomatik yopgan
  closed_by uuid references public.profiles (id) on delete set null,
  closed_at timestamptz not null default now()
);
comment on table public.daily_closings is 'Yopilgan kunlar: kunlik hisobning saqlangan nusxasi';

create index if not exists daily_closings_day_idx on public.daily_closings (day desc);

-- Kunni yopadi yoki qayta yopadi (to'liq raqamlar bilan, RLS'siz — shuning uchun faqat
-- server va quyidagi public.close_day() orqali chaqiriladi)
create or replace function private.close_day(p_day date, p_by uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_data jsonb := private.finance_days(p_day, p_day) -> 0;
begin
  insert into public.daily_closings (day, data, closed_by, closed_at)
  values (p_day, v_data, p_by, now())
  on conflict (day) do update
    set data = excluded.data, closed_by = excluded.closed_by, closed_at = excluded.closed_at;
  return v_data;
end;
$$;

-- Admin yoki ega kunni qo'lda yopadi (masalan, kechagi sanoq kiritilgandan keyin)
create or replace function public.close_day(p_day date)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin', 'owner') then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;
  if p_day > private.tashkent_date(now()) then
    raise exception 'TIME_IN_FUTURE' using errcode = '22023';
  end if;
  return private.close_day(p_day, auth.uid());
end;
$$;

alter table public.daily_closings enable row level security;

-- Ko'rish: moliyani tuzata oladiganlar va ega (kassir emas — unda faqat o'z yozuvlari)
drop policy if exists "daily_closings_select" on public.daily_closings;
create policy "daily_closings_select" on public.daily_closings for select to authenticated
  using ((select private.can('finance', 'edit')) or (select private.has_role('owner')));
-- Yozish faqat close_day() orqali; o'chirish — admin
drop policy if exists "daily_closings_delete" on public.daily_closings;
create policy "daily_closings_delete" on public.daily_closings for delete to authenticated
  using ((select private.has_role('admin')));

create or replace trigger daily_closings_audit after insert or update or delete on public.daily_closings
  for each row execute function private.write_audit_log();

grant select, delete on public.daily_closings to authenticated;
grant select, insert, update, delete on public.daily_closings to service_role;
revoke truncate, references, trigger on public.daily_closings from authenticated;
revoke all on public.daily_closings from anon;

revoke all on function private.finance_days(date, date) from public, anon;
revoke all on function private.close_day(date, uuid) from public, anon, authenticated;
revoke all on function public.daily_finance(date, date) from public, anon;
revoke all on function public.close_day(date) from public, anon;
grant execute on function private.finance_days(date, date) to authenticated, service_role;
grant execute on function private.close_day(date, uuid) to service_role;
grant execute on function public.daily_finance(date, date) to authenticated, service_role;
grant execute on function public.close_day(date) to authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Server vazifasi: har kuni 00:05 da (Toshkent = UTC+5 → 19:05 UTC) kechagi kunni yopish
-- ────────────────────────────────────────────────────────────────────────────

do $cron$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice 'pg_cron yoʻq: kunlar avtomatik yopilmaydi, admin paneldan qoʻlda yoping';
    return;
  end if;
  begin
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule(
      'zapravka-close-day',
      '5 19 * * *',
      'select private.close_day(private.tashkent_date(now()) - 1, null)'
    );
  exception when others then
    -- Bu holda: Supabase → Integrations → Cron ni yoqing, so'ng SQL Editor'da bitta qator:
    --   select cron.schedule('zapravka-close-day', '5 19 * * *',
    --     'select private.close_day(private.tashkent_date(now()) - 1, null)');
    raise notice 'pg_cron vazifasini qoʻshib boʻlmadi (%). Cron ni yoqib, shu fayldagi 3-boʻlim izohidagi bitta qatorni ishga tushiring', sqlerrm;
  end;
end
$cron$;

commit;
