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
--     20261224120000_hisob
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
  if to_regprocedure('public.profit_report(date, date)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261223120000_foyda.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.calc_audit(date)') is not null then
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
-- A. Q bosqich: hisob-kitobni tuzatish va tekshiruv
--   (manba: supabase/migrations/20261224120000_hisob.sql)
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
-- 1. Kolonka qaysi rezervuardan oladi
-- ────────────────────────────────────────────────────────────────────────────

alter table data.pumps
  add column if not exists tank_id uuid references data.fuel_tanks (id) on delete set null;
comment on column data.pumps.tank_id is 'Kolonka yoqilg''ini qaysi rezervuardan oladi (sotuv shu rezervuardan ayiriladi)';
create index if not exists pumps_tank_idx on data.pumps (tank_id) where tank_id is not null;

-- Ko'rinish yangi ustunni ham ko'rsatishi uchun qayta yaratiladi (ruxsatlar saqlanadi)
create or replace view public.pumps with (security_invoker = true) as
  select * from data.pumps where branch_id = (select private.current_branch())
  with local check option;
alter view public.pumps alter column branch_id set default private.current_branch();

-- Rezervuar shu shoxobchada va shu yoqilg'i turida bo'lishi shart
create or replace function private.guard_pump_tank()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.tank_id is not null and not exists (
    select 1 from data.fuel_tanks t
    where t.id = new.tank_id and t.branch_id = new.branch_id
      and t.fuel_category_id = new.fuel_category_id
  ) then
    raise exception 'PUMP_TANK_MISMATCH' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists pumps_tank_guard on data.pumps;
create trigger pumps_tank_guard
  before insert or update of tank_id, fuel_category_id, branch_id on data.pumps
  for each row execute function private.guard_pump_tank();

-- Kolonkalar paneli kolonka qaysi rezervuarga ulanganini ham ko'rsatadi
select private.patch_function('public.pump_overview()',
  '''is_active'', p.is_active,',
  '''is_active'', p.is_active, ''tank_id'', p.tank_id,');

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Rezervuardagi hozirgi hajm
-- ────────────────────────────────────────────────────────────────────────────

-- Bitta rezervuar: oxirgi o'lchovdan keyin qancha keldi, qancha sotildi va hozir qancha qoldi.
--   base = 'reading' — oxirgi o'lchov (sensor yoki qo'lda) asos;
--   base = 'book'    — o'lchov yo'q: hisobdagi qoldiq (qabul − sotuv) sig'im ulushi bo'yicha.
-- Gaz ballonlari (cascade) uchun null: ular kompressordan uzluksiz to'ladi, hajm bosimdan o'lchanadi.
create or replace function private.tank_live(p_tank uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tank data.fuel_tanks%rowtype;
  v_total numeric;
  v_share numeric;
  v_base numeric;
  v_base_at timestamptz;
  v_kind text;
  v_came numeric;
  v_sold numeric;
  v_raw numeric;
begin
  select * into v_tank from data.fuel_tanks where id = p_tank;
  if not found or v_tank.shape = 'cascade' or not v_tank.is_active then
    return null;
  end if;
  -- Shu yoqilg'idagi faol rezervuarlar ichida shu rezervuarning sig'im ulushi
  select sum(t.capacity) into v_total
  from data.fuel_tanks t
  where t.branch_id = v_tank.branch_id and t.fuel_category_id = v_tank.fuel_category_id
    and t.is_active and t.shape <> 'cascade';
  v_share := coalesce(v_tank.capacity / nullif(v_total, 0), 1);

  select r.volume, r.recorded_at into v_base, v_base_at
  from data.tank_readings r
  where r.tank_id = p_tank and r.volume is not null and r.voided_at is null
  order by r.recorded_at desc, r.created_at desc
  limit 1;

  if v_base is not null then
    v_kind := 'reading';
    -- O'lchovdan keyin kelgan qabul: shu rezervuarga yozilgani to'liq, rezervuarsizi — ulush bo'yicha
    select coalesce(sum(d.quantity * case
        when d.tank_id = p_tank then 1
        when d.tank_id is null then v_share
        else 0 end), 0)
      into v_came
    from data.fuel_deliveries d
    where d.branch_id = v_tank.branch_id and d.voided_at is null
      and d.fuel_category_id = v_tank.fuel_category_id
      and d.delivered_at > v_base_at and d.delivered_at <= now();
    -- O'lchovdan keyin sotilgani: kolonkasi shu rezervuarga ulangan bo'lsa — to'liq;
    -- boshqa (faol, shu yoqilg'idagi) rezervuarga ulangan bo'lsa — yo'q; aks holda ulush bo'yicha
    select coalesce(sum(x.quantity * case
        when lt.id = p_tank then 1
        when lt.id is not null then 0
        else v_share end), 0)
      into v_sold
    from data.fuel_transactions x
    left join data.pumps p on p.id = x.pump_id
    left join data.fuel_tanks lt on lt.id = p.tank_id and lt.is_active
      and lt.fuel_category_id = x.fuel_category_id and lt.shape <> 'cascade'
    where x.branch_id = v_tank.branch_id and x.voided_at is null
      and x.fuel_category_id = v_tank.fuel_category_id
      and x.sold_at > v_base_at and x.sold_at <= now();
    v_raw := v_base + v_came - v_sold;
  else
    -- O'lchov yo'q: qabul yoki inventarizatsiya bo'lsa — hisobdagi qoldiqdan
    if not exists (
      select 1 from data.fuel_deliveries d
      where d.branch_id = v_tank.branch_id and d.voided_at is null
        and d.fuel_category_id = v_tank.fuel_category_id
    ) and not exists (
      select 1 from data.fuel_stock_counts s
      where s.branch_id = v_tank.branch_id and s.voided_at is null
        and s.fuel_category_id = v_tank.fuel_category_id
    ) then
      return null;
    end if;
    v_kind := 'book';
    v_raw := private.fuel_book_stock(v_tank.fuel_category_id, now()) * v_share;
  end if;

  return jsonb_build_object(
    'base', v_kind,
    'base_volume', round(v_base, 3),
    'base_at', v_base_at,
    'came', round(v_came, 3),
    'sold', round(v_sold, 3),
    'raw', round(v_raw, 3),
    'volume', round(greatest(v_raw, 0), 3),
    'percent', round(greatest(v_raw, 0) / v_tank.capacity * 100, 1)
  );
end;
$$;

-- Rezervuarning oxirgi qiymatlari + hozirgi hajm (live_*). Bekor qilingan o'lchovlar hisobga olinmaydi.
create or replace function private.tank_state(p_tank uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tank data.fuel_tanks%rowtype;
  v_vol record;
  v_prs record;
  v_tmp record;
  v_wat record;
  v_first record;
  v_last_at timestamptz;
  v_seen timestamptz;
  v_has_key boolean;
  v_hours numeric;
  v_live jsonb;
begin
  select * into v_tank from data.fuel_tanks where id = p_tank;
  select k.last_seen_at into v_seen from private.tank_device_keys k where k.tank_id = p_tank;
  v_has_key := found;
  select max(r.recorded_at) into v_last_at
  from data.tank_readings r where r.tank_id = p_tank and r.voided_at is null;
  select r.volume as value, r.recorded_at as at, r.source into v_vol
  from data.tank_readings r
  where r.tank_id = p_tank and r.volume is not null and r.voided_at is null
  order by r.recorded_at desc, r.created_at desc limit 1;
  select r.pressure as value, r.recorded_at as at into v_prs
  from data.tank_readings r
  where r.tank_id = p_tank and r.pressure is not null and r.voided_at is null
    and r.recorded_at > now() - interval '7 days'
  order by r.recorded_at desc, r.created_at desc limit 1;
  select r.temperature as value, r.recorded_at as at into v_tmp
  from data.tank_readings r
  where r.tank_id = p_tank and r.temperature is not null and r.voided_at is null
    and r.recorded_at > now() - interval '7 days'
  order by r.recorded_at desc, r.created_at desc limit 1;
  select r.water_mm as value, r.recorded_at as at into v_wat
  from data.tank_readings r
  where r.tank_id = p_tank and r.water_mm is not null and r.voided_at is null
    and r.recorded_at > now() - interval '30 days'
  order by r.recorded_at desc, r.created_at desc limit 1;

  -- Hozirgi sarf tezligi: oxirgi 3 soatdagi sensor o'lchovlari (oxirgi qabuldan keyin)
  select r.volume as value, r.recorded_at as at into v_first
  from data.tank_readings r
  where r.tank_id = p_tank and r.source = 'device' and r.volume is not null and r.voided_at is null
    and r.recorded_at >= greatest(
      now() - interval '3 hours',
      coalesce((select max(f.finished_at) from data.tank_refills f where f.tank_id = p_tank), '-infinity')
    )
  order by r.recorded_at limit 1;
  v_hours := extract(epoch from v_vol.at - v_first.at) / 3600;
  v_live := private.tank_live(p_tank);

  return jsonb_build_object(
    'last_at', v_last_at,
    'volume', v_vol.value,
    'volume_at', v_vol.at,
    'volume_source', v_vol.source,
    'percent', round(v_vol.value / v_tank.capacity * 100, 1),
    'pressure', v_prs.value,
    'pressure_at', v_prs.at,
    'temperature', v_tmp.value,
    'temperature_at', v_tmp.at,
    'water', v_wat.value,
    'water_at', v_wat.at,
    'has_device', v_has_key,
    'device_last_seen_at', v_seen,
    'rate_per_hour', case when v_hours >= 0.5 and v_vol.source = 'device'
      then round((v_first.value - v_vol.value) / v_hours, 2) end,
    -- Hozirgi hajm: o'lchov + keyingi qabul − keyingi sotuv (gaz ballonida — o'lchovning o'zi)
    'live_volume', coalesce((v_live ->> 'volume')::numeric, v_vol.value),
    'live_percent', coalesce((v_live ->> 'percent')::numeric, round(v_vol.value / v_tank.capacity * 100, 1)),
    'live_base', coalesce(v_live ->> 'base', case when v_vol.value is not null then 'reading' end),
    'live_base_at', coalesce((v_live ->> 'base_at')::timestamptz, v_vol.at),
    'came_since', (v_live ->> 'came')::numeric,
    'sold_since', (v_live ->> 'sold')::numeric,
    -- Hisob bo'yicha rezervuarda bor narsadan ko'p sotilgan: o'lchash vaqti keldi
    'live_short', coalesce((v_live ->> 'raw')::numeric < 0, false)
  );
end;
$$;

-- Kun boshi/oxiridagi hajm (balans uchun): bekor qilingan o'lchovsiz
create or replace function private.tank_volume_near(p_tank uuid, p_at timestamptz)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select r.volume
  from data.tank_readings r
  where r.tank_id = p_tank and r.volume is not null and r.voided_at is null
    and r.recorded_at between p_at - interval '3 hours' and p_at + interval '3 hours'
  order by abs(extract(epoch from r.recorded_at - p_at))
  limit 1
$$;

-- Yoqilg'i turlari bo'yicha: o'lchangan, hozirgi (live), hisobdagi qoldiq, necha kunga yetadi
create or replace function private.tank_fuels()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with today as (select private.tashkent_day_start(private.tashkent_date(now())) as t_from),
  tanks as (
    select t.fuel_category_id, t.capacity, t.shape, private.tank_state(t.id) as st
    from public.fuel_tanks t where t.is_active
  ),
  measured as (
    select k.fuel_category_id, count(*) as tanks, sum(k.capacity) as capacity,
      bool_or(k.shape = 'cascade') as gas,
      case when count(k.st ->> 'volume') = count(*) then sum((k.st ->> 'volume')::numeric) end as volume,
      case when count(k.st ->> 'live_volume') = count(*) then sum((k.st ->> 'live_volume')::numeric) end as live,
      min((k.st ->> 'volume_at')::timestamptz) as volume_at
    from tanks k group by 1
  ),
  rows as (
    select c.*, m.tanks, m.capacity as tanks_capacity, m.volume, m.live, m.volume_at, coalesce(m.gas, false) as gas,
      private.fuel_book_stock(c.id, now()) as book,
      (
        exists (select 1 from public.fuel_deliveries d where d.fuel_category_id = c.id)
        or exists (select 1 from public.fuel_stock_counts s where s.fuel_category_id = c.id)
      ) as has_book,
      coalesce((select sum(x.quantity) from public.fuel_transactions x, today
        where x.fuel_category_id = c.id and x.sold_at >= today.t_from), 0) as sold_today,
      coalesce((select sum(d.quantity) from public.fuel_deliveries d, today
        where d.fuel_category_id = c.id and d.delivered_at >= today.t_from), 0) as came_today,
      coalesce((select sum(x.quantity) from public.fuel_transactions x
        where x.fuel_category_id = c.id and x.sold_at >= now() - interval '7 days'), 0) / 7.0 as per_day
    from public.fuel_categories c
    left join measured m on m.fuel_category_id = c.id
    where c.is_active or m.tanks > 0
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id, 'kind', r.kind, 'name_uz', r.name_uz, 'name_ru', r.name_ru, 'unit', r.unit,
    'color_slot', r.color_slot, 'price', r.price_per_unit,
    'tanks', coalesce(r.tanks, 0), 'gas', r.gas,
    'capacity', coalesce(r.tanks_capacity, r.tank_capacity),
    'measured', r.volume, 'measured_at', r.volume_at,
    'live', r.live,
    'book', case when r.has_book then round(r.book, 3) end,
    'sold_today', r.sold_today, 'came_today', r.came_today,
    'per_day', round(r.per_day, 2),
    'days_left', case when r.per_day > 0
        and coalesce(r.live, r.volume, case when r.has_book then r.book end) is not null
      then round(greatest(coalesce(r.live, r.volume, r.book), 0) / r.per_day, 1) end
  ) order by r.sort_order, r.name_uz), '[]'::jsonb)
  from rows r
$$;

-- Daraja tekshiruvi endi hozirgi hajm bo'yicha (sotuvdan keyin kam qolsa — darhol ogohlantiradi)
select private.patch_function('private.tank_checks(uuid, jsonb, jsonb)',
  'v_percent numeric := (p_state ->> ''percent'')::numeric;',
  'v_percent numeric := coalesce((p_state ->> ''live_percent'')::numeric, (p_state ->> ''percent'')::numeric);');
select private.patch_function('private.tank_checks(uuid, jsonb, jsonb)',
  'v_volume numeric := (p_state ->> ''volume'')::numeric;',
  'v_volume numeric := coalesce((p_state ->> ''live_volume'')::numeric, (p_state ->> ''volume'')::numeric);');

-- 3D zapravka: rezervuar hozirgi hajmi, kolonka qaysi rezervuarga ulangani
create or replace function public.station_live()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_active_user() then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'now', now(),
    'fuels', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'name_uz', f.name_uz, 'name_ru', f.name_ru, 'kind', f.kind,
        'unit', f.unit, 'price', f.price_per_unit, 'color_slot', f.color_slot) order by f.sort_order, f.name_uz)
      from public.fuel_categories f where f.is_active
    ), '[]'::jsonb),
    --   off — o'chirilgan; fault — nosoz; busy — hozir quyilyapti; ready — qurilma ishlayapti;
    --   silent — qurilma jim; manual — qurilmasiz, qo'lda yuritiladi
    'pumps', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'fuel_category_id', p.fuel_category_id,
        'tank_id', lt.id,
        'state', case
          when not p.is_active then 'off'
          when exists (select 1 from public.faults f
            where f.pump_id = p.id and f.status <> 'done' and f.priority = 'stop') then 'fault'
          when k.pump_id is null then 'manual'
          when l.at > now() - interval '4 minutes' and l.volume > 0 then 'busy'
          when k.last_seen_at > now() - interval '30 minutes' then 'ready'
          else 'silent'
        end,
        'pressure', l.pressure, 'last_at', greatest(l.at, k.last_seen_at),
        'sold_today', coalesce((
          select sum(x.quantity) from public.fuel_transactions x
          where x.pump_id = p.id and x.sold_at >= private.tashkent_day_start(private.tashkent_date(now()))
        ), 0)
      ) order by p.sort_order, p.name)
      from public.pumps p
      left join private.pump_device_keys k on k.pump_id = p.id
      left join public.fuel_tanks lt on lt.id = p.tank_id and lt.is_active
      left join lateral (
        select r.recorded_at as at, r.volume, r.pressure from public.pump_readings r
        where r.pump_id = p.id and r.source = 'device' and r.recorded_at > now() - interval '1 day'
        order by r.recorded_at desc limit 1
      ) l on true
    ), '[]'::jsonb),
    'tanks', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'name', t.name, 'fuel_category_id', t.fuel_category_id, 'shape', t.shape,
        'placement', t.placement, 'capacity', t.capacity,
        'percent', s.state -> 'live_percent', 'volume', s.state -> 'live_volume',
        'measured_percent', s.state -> 'percent', 'base', s.state -> 'live_base',
        'pressure', s.state -> 'pressure', 'last_at', s.state -> 'last_at',
        'low', t.min_percent
      ) order by t.sort_order, t.name)
      from public.fuel_tanks t cross join lateral (select private.tank_state(t.id) as state) s
      where t.is_active
    ), '[]'::jsonb)
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Kassa: "Kassada bo'lishi kerak" — to'liq formula
-- ────────────────────────────────────────────────────────────────────────────

-- Kunlik savdo − terminal (yoqilg'i uchun; qarzni terminal orqali qaytarish bu yerga kirmaydi)
--   − nasiyaga berilgan + naqd qaytarilgan qarz
select private.patch_function('public.kassa_day(date)',
  '''cash_expected'', case when private.can(''kassa'', ''all'') then tt.sales - tt.terminal_net - cr.given + cr.back_card end, ''credit'', to_jsonb(cr),',
  '''cash_expected'', case when private.can(''kassa'', ''all'') then tt.sales - (tt.terminal_net - cr.back_card) - cr.given + cr.back_cash end, ''terminal_fuel'', tt.terminal_net - cr.back_card, ''credit'', to_jsonb(cr),');

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Foyda: FIFO tannarx
-- ────────────────────────────────────────────────────────────────────────────

-- Davrdagi sotuv kun va yoqilg'i bo'yicha, FIFO tannarx bilan (public.fuel_batches bilan bir xil
-- tartib: qabullar kelgan vaqti bo'yicha navbat, sotuvlar shu navbatdan ketma-ket oladi).
--   known_quantity — xarid narxi ma'lum partiyaga to'g'ri kelgan miqdor;
--   qolgani (qabuldan ko'p sotilgan yoki narxsiz partiya) — tannarxi noma'lum.
create or replace function private.fifo_sales(p_from timestamptz, p_to timestamptz)
returns table (day date, fuel uuid, quantity numeric, amount numeric,
  known_quantity numeric, known_amount numeric, cost numeric)
language sql
stable
security definer
set search_path = ''
as $$
  with
  dl as (
    select
      d.fuel_category_id as fuel,
      d.quantity,
      coalesce(d.unit_cost, d.total_cost / d.quantity) as unit_cost,
      sum(d.quantity) over (
        partition by d.fuel_category_id
        order by d.delivered_at, d.created_at, d.id
        rows unbounded preceding
      ) as c_to
    from public.fuel_deliveries d
  ),
  sl as (
    select
      t.id, t.fuel_category_id as fuel, t.sold_at, t.quantity, t.amount,
      sum(t.quantity) over (
        partition by t.fuel_category_id
        order by t.sold_at, t.created_at, t.id
        rows unbounded preceding
      ) as c_to
    from public.fuel_transactions t
    where t.sold_at < p_to
  ),
  cur as (
    select * from sl where sl.sold_at >= p_from
  ),
  ov as (
    select
      cur.id,
      sum(least(dl.c_to, cur.c_to) - greatest(dl.c_to - dl.quantity, cur.c_to - cur.quantity))
        filter (where dl.unit_cost is not null) as q_known,
      sum((least(dl.c_to, cur.c_to) - greatest(dl.c_to - dl.quantity, cur.c_to - cur.quantity)) * dl.unit_cost)
        filter (where dl.unit_cost is not null) as cost
    from cur
    join dl on dl.fuel = cur.fuel
      and cur.c_to - cur.quantity < dl.c_to
      and cur.c_to > dl.c_to - dl.quantity
    group by cur.id
  )
  select
    private.tashkent_date(c.sold_at),
    c.fuel,
    sum(c.quantity),
    sum(c.amount),
    sum(coalesce(o.q_known, 0)),
    sum(c.amount * coalesce(o.q_known, 0) / c.quantity),
    sum(coalesce(o.cost, 0))
  from cur c
  left join ov o on o.id = c.id
  group by 1, 2
$$;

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
  -- Sotuv FIFO tannarx bilan: unknown — xarid narxi noma'lum qismning savdo summasi
  priced as (
    select f.day, f.fuel, f.quantity, f.amount, f.amount - f.known_amount as unknown, f.cost
    from span s, private.fifo_sales(s.t_from, s.t_to) f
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
      coalesce((select sum(p.unknown) from priced p where p.day = d.day), 0) as unknown_revenue,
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
    'complete', round(t.unknown_revenue, 0) = 0,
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
          sum(p.cost) as cost, round(sum(p.unknown), 0) = 0 as known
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

-- Kunlik hisobotdagi foyda — ega panelidagi bilan bir xil formula (bitta kun uchun)
create or replace function private.day_profit(p_day date)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'day', p_day,
    'revenue', (s ->> 'revenue')::numeric,
    'unknown_revenue', (s ->> 'unknown_revenue')::numeric,
    'cost', (s ->> 'cost')::numeric,
    'income', (s ->> 'income')::numeric,
    'expense', (s ->> 'expense')::numeric,
    'commission', (s ->> 'commission')::numeric,
    'complete', (s ->> 'complete')::boolean,
    'profit', (s ->> 'profit')::numeric
  )
  from (select private.profit_span(p_day, p_day, false) as s) x
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Hisob tekshiruvi: bir kun bo'yicha hamma bo'g'in bir-biriga mosmi
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.calc_audit(p_day date default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := private.tashkent_date(now());
  v_day date := coalesce(p_day, private.tashkent_date(now()));
  v_from timestamptz := private.tashkent_day_start(coalesce(p_day, private.tashkent_date(now())));
  v_to timestamptz := private.tashkent_day_start(coalesce(p_day, private.tashkent_date(now())) + 1);
  v_fin jsonb;
  v_report numeric;
  v_profit jsonb;
  v_kassa jsonb;
  v_sources jsonb;
  v_fuels jsonb;
  v_cash jsonb;
  v_checks jsonb := '[]'::jsonb;
  v_total numeric;
  v_kassa_total numeric;
  v_split numeric;
  v_terminal_fuel numeric;
  v_mixed numeric;
  v_card numeric;
  v_n integer;
  v_list jsonb;
  v_closing jsonb;
  v_status text;
begin
  if not (private.has_role('admin', 'owner') or (private.can('finance', 'view') and private.can('finance', 'all'))) then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_day > v_today then
    raise exception 'TIME_IN_FUTURE' using errcode = '22023';
  end if;

  v_fin := private.finance_days(v_day, v_day) -> 0;
  v_report := (public.report_summary(v_day, v_day) -> 'days' -> 0 ->> 'fuel_revenue')::numeric;
  v_profit := private.profit_span(v_day, v_day, false);
  v_kassa := public.kassa_day(v_day);
  v_cash := private.cash_state(v_fin);

  -- Manbalar: kim qayerdan kiritdi
  select jsonb_build_object(
    'kassa', jsonb_build_object(
      'amount', coalesce(sum(t.amount) filter (where t.vehicle_id is null and t.source = 'manual'), 0),
      'quantity', coalesce(sum(t.quantity) filter (where t.vehicle_id is null and t.source = 'manual'), 0),
      'count', count(*) filter (where t.vehicle_id is null and t.source = 'manual')),
    'device', jsonb_build_object(
      'amount', coalesce(sum(t.amount) filter (where t.source = 'device'), 0),
      'quantity', coalesce(sum(t.quantity) filter (where t.source = 'device'), 0),
      'count', count(*) filter (where t.source = 'device')),
    'vehicles', jsonb_build_object(
      'amount', coalesce(sum(t.amount) filter (where t.vehicle_id is not null and t.source = 'manual'), 0),
      'quantity', coalesce(sum(t.quantity) filter (where t.vehicle_id is not null and t.source = 'manual'), 0),
      'count', count(*) filter (where t.vehicle_id is not null and t.source = 'manual')),
    'terminal', jsonb_build_object(
      'paid', coalesce((v_fin ->> 'terminal_in')::numeric, 0),
      'refunded', coalesce((v_fin ->> 'terminal_refund')::numeric, 0),
      'fuel', coalesce((v_kassa ->> 'terminal_fuel')::numeric, 0)),
    'credit', jsonb_build_object(
      'given', coalesce((v_fin ->> 'fuel_credit')::numeric, 0),
      'back_cash', coalesce((v_fin ->> 'credit_cash')::numeric, 0),
      'back_card', coalesce((v_fin ->> 'credit_card')::numeric, 0),
      'back_transfer', coalesce((v_fin ->> 'credit_transfer')::numeric, 0)),
    'income', jsonb_build_object(
      'total', coalesce((v_fin ->> 'income_total')::numeric, 0),
      'cash', coalesce((v_fin ->> 'income_cash')::numeric, 0)),
    'expense', jsonb_build_object(
      'total', coalesce((v_fin ->> 'expense_total')::numeric, 0),
      'cash', coalesce((v_fin ->> 'expense_cash')::numeric, 0),
      'fuel_purchase', coalesce((v_profit ->> 'fuel_purchase')::numeric, 0)),
    'deliveries', (
      select jsonb_build_object('quantity', coalesce(sum(d.quantity), 0), 'cost', coalesce(sum(d.total_cost), 0),
        'count', count(*))
      from public.fuel_deliveries d where d.delivered_at >= v_from and d.delivered_at < v_to),
    'cash', jsonb_build_object(
      'opening', v_fin -> 'opening', 'closing', v_fin -> 'closing',
      'in', coalesce((v_fin ->> 'cash_in')::numeric, 0), 'out', coalesce((v_fin ->> 'cash_out')::numeric, 0))
  )
  into v_sources
  from public.fuel_transactions t
  where t.sold_at >= v_from and t.sold_at < v_to;

  -- Yoqilg'i: kun oxiridagi hisobdagi qoldiq, rezervuarlar, FIFO partiyalardagi qoldiq
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', c.id, 'name_uz', c.name_uz, 'name_ru', c.name_ru, 'unit', c.unit, 'color_slot', c.color_slot,
      'sold', coalesce((select sum(x.quantity) from public.fuel_transactions x
        where x.fuel_category_id = c.id and x.sold_at >= v_from and x.sold_at < v_to), 0),
      'came', coalesce((select sum(d.quantity) from public.fuel_deliveries d
        where d.fuel_category_id = c.id and d.delivered_at >= v_from and d.delivered_at < v_to), 0),
      'credit', coalesce((select sum(e.quantity) from public.credit_entries e
        where e.fuel_category_id = c.id and e.type = 'sale' and e.cancelled_at is null
          and e.happened_at >= v_from and e.happened_at < v_to), 0),
      'book', round(private.fuel_book_stock(c.id, least(v_to, now())), 3),
      'has_book', exists (select 1 from public.fuel_deliveries d where d.fuel_category_id = c.id)
        or exists (select 1 from public.fuel_stock_counts s where s.fuel_category_id = c.id),
      'has_counts', exists (select 1 from public.fuel_stock_counts s where s.fuel_category_id = c.id),
      'fifo', (select round(coalesce(sum(greatest(b.remaining, 0)), 0), 3) from public.fuel_batches(c.id) b),
      'tanks', (select count(*) from public.fuel_tanks t where t.fuel_category_id = c.id and t.is_active),
      'tanks_capacity', (select sum(t.capacity) from public.fuel_tanks t where t.fuel_category_id = c.id and t.is_active),
      'tanks_live', case when v_day = v_today then (
        select case when count(*) > 0 and count(s.st ->> 'live_volume') = count(*)
          then round(sum((s.st ->> 'live_volume')::numeric), 3) end
        from public.fuel_tanks t cross join lateral (select private.tank_state(t.id) as st) s
        where t.fuel_category_id = c.id and t.is_active and t.shape <> 'cascade') end,
      'tanks_reading', (
        select bool_and(s.st ->> 'live_base' = 'reading')
        from public.fuel_tanks t cross join lateral (select private.tank_state(t.id) as st) s
        where t.fuel_category_id = c.id and t.is_active and t.shape <> 'cascade')
    ) order by c.sort_order, c.name_uz), '[]'::jsonb)
  into v_fuels
  from public.fuel_categories c
  where c.is_active or exists (select 1 from public.fuel_transactions x
    where x.fuel_category_id = c.id and x.sold_at >= v_from and x.sold_at < v_to);

  -- 1) Hamma panel bir xil savdo summasini ko'rsatyaptimi
  v_total := coalesce((v_fin ->> 'fuel_total')::numeric, 0);
  v_kassa_total := coalesce((v_kassa ->> 'sales_total')::numeric, 0)
    + coalesce((v_kassa -> 'other_sales' ->> 'cash')::numeric, 0)
    + coalesce((v_kassa -> 'other_sales' ->> 'card')::numeric, 0)
    + coalesce((v_kassa -> 'other_sales' ->> 'transfer')::numeric, 0);
  v_checks := v_checks || jsonb_build_object('code', 'revenue_link',
    'status', case when abs(v_total - coalesce(v_report, 0)) < 1
      and abs(round(v_total, 0) - coalesce((v_profit ->> 'revenue')::numeric, 0)) < 1
      and abs(v_total - v_kassa_total) < 1 then 'ok' else 'fail' end,
    'params', jsonb_build_object('daily', v_total, 'reports', coalesce(v_report, 0),
      'profit', (v_profit ->> 'revenue')::numeric, 'kassa', v_kassa_total));

  -- 2) To'lov turlari jami savdoga tengmi (naqd + karta + o'tkazma + nasiya = jami)
  v_split := coalesce((v_fin ->> 'fuel_cash')::numeric, 0) + coalesce((v_fin ->> 'fuel_card')::numeric, 0)
    + coalesce((v_fin ->> 'fuel_transfer')::numeric, 0) + coalesce((v_fin ->> 'fuel_credit')::numeric, 0);
  v_checks := v_checks || jsonb_build_object('code', 'split',
    'status', case when abs(v_split - v_total) >= 1 then 'fail'
      when coalesce((v_fin ->> 'fuel_cash')::numeric, 0) < 0 then 'warn' else 'ok' end,
    'params', jsonb_build_object('total', v_total, 'cash', v_fin -> 'fuel_cash', 'card', v_fin -> 'fuel_card',
      'transfer', v_fin -> 'fuel_transfer', 'credit', v_fin -> 'fuel_credit', 'sum', v_split));

  -- 3) Terminal (yoqilg'i uchun) kunlik savdodan oshmaganmi
  v_terminal_fuel := coalesce((v_kassa ->> 'terminal_fuel')::numeric, 0);
  v_mixed := coalesce((v_kassa ->> 'sales_total')::numeric, 0);
  v_card := coalesce((v_kassa -> 'other_sales' ->> 'card')::numeric, 0);
  if v_terminal_fuel <> 0 or v_mixed <> 0 then
    v_checks := v_checks || jsonb_build_object('code', 'terminal_sales',
      'status', case when v_terminal_fuel > v_mixed + v_card + 1 then 'warn' else 'ok' end,
      'params', jsonb_build_object('terminal', v_terminal_fuel, 'sales', v_mixed + v_card,
        'gap', v_terminal_fuel - v_mixed - v_card));
  end if;

  -- 4) Nasiyaga berilgan yoqilg'i shu kungi savdo ichida bormi (nasiya kolonka savdosidan oshmasin)
  select jsonb_agg(f) into v_list
  from jsonb_array_elements(v_fuels) f
  where (f ->> 'credit')::numeric > (f ->> 'sold')::numeric + 0.001;
  if exists (select 1 from jsonb_array_elements(v_fuels) f where (f ->> 'credit')::numeric > 0) then
    v_checks := v_checks || jsonb_build_object('code', 'credit_sales',
      'status', case when v_list is null then 'ok' else 'warn' end,
      'params', jsonb_build_object('fuels', coalesce((
        select jsonb_agg(jsonb_build_object('name_uz', f ->> 'name_uz', 'name_ru', f ->> 'name_ru',
          'credit', f -> 'credit', 'sold', f -> 'sold', 'unit', f -> 'unit')) from jsonb_array_elements(v_list) f), '[]'::jsonb)));
  end if;

  -- 5) Kassa sanog'i
  v_checks := v_checks || jsonb_build_object('code', 'cash',
    'status', case when (v_cash ->> 'gap') is null then 'unknown'
      when abs((v_cash ->> 'gap')::numeric) < 1000 then 'ok'
      when abs((v_cash ->> 'gap')::numeric) < 100000 then 'warn' else 'fail' end,
    'params', jsonb_build_object('expected', v_cash -> 'expected', 'closing', v_fin -> 'closing',
      'gap', v_cash -> 'gap', 'flow', v_cash -> 'flow'));

  -- 6) Qoldiq manfiy emasmi (qabuldan ko'p sotilgan — boshlang'ich qoldiq kiritilmagan)
  select jsonb_agg(f) into v_list
  from jsonb_array_elements(v_fuels) f
  where (f ->> 'book')::numeric < -0.001;
  v_checks := v_checks || jsonb_build_object('code', 'stock_negative',
    'status', case when v_list is null then 'ok' else 'fail' end,
    'params', jsonb_build_object('fuels', coalesce((
      select jsonb_agg(jsonb_build_object('name_uz', f ->> 'name_uz', 'name_ru', f ->> 'name_ru',
        'book', f -> 'book', 'unit', f -> 'unit')) from jsonb_array_elements(v_list) f), '[]'::jsonb)));

  -- 7) Rezervuar o'lchovi va hisobdagi qoldiq mosmi (faqat o'lchovga asoslangan rezervuarlarda)
  if v_day = v_today and exists (
    select 1 from jsonb_array_elements(v_fuels) f
    where (f ->> 'tanks_reading')::boolean and f ->> 'tanks_live' is not null and (f ->> 'has_book')::boolean
  ) then
    select jsonb_agg(jsonb_build_object('name_uz', f ->> 'name_uz', 'name_ru', f ->> 'name_ru', 'unit', f -> 'unit',
        'book', f -> 'book', 'tanks', f -> 'tanks_live',
        'diff', round((f ->> 'tanks_live')::numeric - (f ->> 'book')::numeric, 1),
        'ok', abs((f ->> 'tanks_live')::numeric - (f ->> 'book')::numeric)
          <= greatest(coalesce((f ->> 'tanks_capacity')::numeric, 0) * 0.02, 50)))
      into v_list
    from jsonb_array_elements(v_fuels) f
    where (f ->> 'tanks_reading')::boolean and f ->> 'tanks_live' is not null and (f ->> 'has_book')::boolean;
    v_checks := v_checks || jsonb_build_object('code', 'stock_tanks',
      'status', case when exists (select 1 from jsonb_array_elements(v_list) x where not (x ->> 'ok')::boolean)
        then 'warn' else 'ok' end,
      'params', jsonb_build_object('fuels', v_list));
  end if;

  -- 8) FIFO partiyalardagi qoldiq hisobdagi qoldiqqa tengmi (bugun; inventarizatsiya bo'lmagan turlarda)
  select jsonb_agg(jsonb_build_object('name_uz', f ->> 'name_uz', 'name_ru', f ->> 'name_ru', 'unit', f -> 'unit',
      'book', f -> 'book', 'fifo', f -> 'fifo'))
    into v_list
  from jsonb_array_elements(v_fuels) f
  where (f ->> 'has_book')::boolean and not (f ->> 'has_counts')::boolean
    and abs(greatest((f ->> 'book')::numeric, 0) - (f ->> 'fifo')::numeric) > 0.01;
  if v_day = v_today and exists (select 1 from jsonb_array_elements(v_fuels) f where (f ->> 'has_book')::boolean) then
    v_checks := v_checks || jsonb_build_object('code', 'fifo',
      'status', case when v_list is null then 'ok' else 'warn' end,
      'params', jsonb_build_object('fuels', coalesce(v_list, '[]'::jsonb)));
  end if;

  -- 9) Tannarxi noma'lum savdo
  if v_total > 0 then
    v_checks := v_checks || jsonb_build_object('code', 'unknown_cost',
      'status', case when coalesce((v_profit ->> 'unknown_revenue')::numeric, 0) > 0 then 'warn' else 'ok' end,
      'params', jsonb_build_object('amount', v_profit -> 'unknown_revenue'));
  end if;

  -- 10) Kolonka hisoblagichi uzilmaganmi (har yozuv oldingisining oxiridan boshlanishi kerak)
  select count(*) into v_n
  from (
    select t.meter_start,
      lag(t.meter_end) over (partition by t.pump_id order by t.sold_at, t.created_at) as prev_end,
      t.sold_at
    from public.fuel_transactions t
    where t.pump_id is not null and t.meter_end is not null and t.sold_at < v_to
  ) m
  where m.sold_at >= v_from and m.prev_end is not null and abs(m.meter_start - m.prev_end) > 0.001;
  if exists (select 1 from public.fuel_transactions t
    where t.pump_id is not null and t.meter_end is not null and t.sold_at >= v_from and t.sold_at < v_to)
  then
    v_checks := v_checks || jsonb_build_object('code', 'meters',
      'status', case when v_n > 0 then 'warn' else 'ok' end,
      'params', jsonb_build_object('gaps', v_n));
  end if;

  -- 11) Kun yopilgandan keyin raqamlar o'zgarmaganmi
  select c.data into v_closing from public.daily_closings c where c.day = v_day;
  if v_closing is not null then
    v_status := case when coalesce((v_closing ->> 'fuel_total')::numeric, 0) = v_total
        and coalesce((v_closing ->> 'income_total')::numeric, 0) = coalesce((v_fin ->> 'income_total')::numeric, 0)
        and coalesce((v_closing ->> 'expense_total')::numeric, 0) = coalesce((v_fin ->> 'expense_total')::numeric, 0)
      then 'ok' else 'warn' end;
    v_checks := v_checks || jsonb_build_object('code', 'closing', 'status', v_status,
      'params', jsonb_build_object('closed_total', v_closing -> 'fuel_total', 'total', v_total));
  end if;

  return jsonb_build_object(
    'day', v_day,
    'today', v_today,
    'sources', v_sources,
    'totals', jsonb_build_object(
      'revenue', v_total,
      'cash', v_fin -> 'fuel_cash', 'card', v_fin -> 'fuel_card', 'transfer', v_fin -> 'fuel_transfer',
      'credit', v_fin -> 'fuel_credit',
      'kassa_sales', v_kassa -> 'sales_total',
      'kassa_expected', v_kassa -> 'cash_expected',
      'cash_flow', v_cash -> 'flow', 'cash_expected', v_cash -> 'expected', 'cash_gap', v_cash -> 'gap'
    ),
    'profit', v_profit,
    'fuels', v_fuels,
    'checks', v_checks
  );
end;
$$;

revoke all on function private.tank_live(uuid) from public, anon, authenticated;
revoke all on function private.fifo_sales(timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function private.guard_pump_tank() from public, anon, authenticated;
revoke all on function public.calc_audit(date) from public, anon;
grant execute on function public.calc_audit(date) to authenticated, service_role;

drop function if exists private.patch_function(text, text, text);

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
