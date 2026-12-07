-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — 4-bosqich: mashinalar, yoqilg'i sotuvi va qoldig'i, bosh sahifa
--
-- Nima qo'shadi:
--   1) fuel_stock_counts — rezervuardagi yoqilg'ini o'lchash (inventarizatsiya):
--      o'lchangan miqdor va o'sha paytdagi hisobdagi qoldiq saqlanadi, farqi ko'rinadi.
--   2) Qoldiq hisobi: oxirgi o'lchov + undan keyin qabul qilingan − undan keyin sotilgan.
--      (O'lchovdan oldingi sanaga kiritilgan yozuv qoldiqni buzmaydi — u o'lchovga
--      allaqachon "kirgan".)
--   3) Xodim va smena avtomatik bog'lanadi: yozuvni kiritgan foydalanuvchining xodim
--      kartasi va uning ochiq smenasi (smenalar 5-bosqichda ishga tushadi).
--   4) Funksiyalar (API orqali chaqiriladi, RLS qoidalari ular ichida ham ishlaydi):
--        save_vehicle_sale   — mashina + sotuvni bitta tranzaksiyada saqlash/o'zgartirish
--        list_vehicle_sales  — mashinalar ro'yxati: filtrlar, sahifalash, jami summalar
--        record_fuel_count   — o'lchov natijasini yozish
--        dashboard_summary   — bosh sahifa raqamlari bitta so'rovda
--
-- Kun chegaralari Toshkent vaqti (UTC+5, yozgi vaqt yo'q) bo'yicha hisoblanadi.
--
-- Qanday ishga tushiriladi: oldingi migratsiyalardan KEYIN, Supabase → SQL Editor →
--   shu faylni to'liq joylab → Run. Bir marta ishga tushiriladi.
-- ════════════════════════════════════════════════════════════════════════════

begin;

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Toshkent vaqti bo'yicha sana
-- ────────────────────────────────────────────────────────────────────────────

-- Vaqt Toshkentda qaysi kunga to'g'ri keladi
create function private.tashkent_date(value timestamptz)
returns date
language sql
immutable
set search_path = ''
as $$
  select ((value at time zone 'UTC') + interval '5 hours')::date
$$;

-- Toshkentdagi kun boshlanishi (00:00) — UTC vaqtda
create function private.tashkent_day_start(value date)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select (value::timestamp - interval '5 hours') at time zone 'UTC'
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Yoqilg'i o'lchovlari (inventarizatsiya)
-- ────────────────────────────────────────────────────────────────────────────

create table public.fuel_stock_counts (
  id uuid primary key default gen_random_uuid(),
  fuel_category_id uuid not null references public.fuel_categories (id) on delete restrict,
  -- Rezervuarda haqiqatda o'lchangan miqdor
  measured_quantity numeric(14, 3) not null check (measured_quantity >= 0),
  -- O'lchov paytida hisob bo'yicha bo'lishi kerak bo'lgan qoldiq (avtomatik)
  book_quantity numeric(14, 3) not null,
  -- Farq: musbat — ortiqcha, manfiy — kamomad
  difference numeric(14, 3) generated always as (measured_quantity - book_quantity) stored,
  counted_at timestamptz not null default now(),
  employee_id uuid references public.employees (id) on delete restrict,
  shift_id uuid references public.shifts (id) on delete set null,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.fuel_stock_counts is 'Rezervuardagi yoqilg''ini o''lchash natijalari';

create index fuel_stock_counts_category_idx
  on public.fuel_stock_counts (fuel_category_id, counted_at desc);
create index fuel_stock_counts_employee_idx on public.fuel_stock_counts (employee_id);
create index fuel_stock_counts_shift_idx on public.fuel_stock_counts (shift_id);
create index fuel_categories_active_idx on public.fuel_categories (is_active, sort_order);

create trigger fuel_stock_counts_set_updated_at before update on public.fuel_stock_counts
  for each row execute function private.set_updated_at();
create trigger fuel_stock_counts_audit after insert or update or delete on public.fuel_stock_counts
  for each row execute function private.write_audit_log();
create trigger fuel_stock_counts_set_creator before insert or update on public.fuel_stock_counts
  for each row execute function private.set_creator();

alter table public.fuel_stock_counts enable row level security;

create policy "fuel_stock_counts_select" on public.fuel_stock_counts for select to authenticated
  using ((select private.is_active_user()));
create policy "fuel_stock_counts_insert" on public.fuel_stock_counts for insert to authenticated
  with check ((select private.has_role('admin', 'manager')));
create policy "fuel_stock_counts_update" on public.fuel_stock_counts for update to authenticated
  using ((select private.has_role('admin', 'manager')))
  with check ((select private.has_role('admin', 'manager')));
create policy "fuel_stock_counts_delete" on public.fuel_stock_counts for delete to authenticated
  using ((select private.has_role('admin', 'manager')));

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Xodim va smenani avtomatik bog'lash
-- ────────────────────────────────────────────────────────────────────────────

-- Yozuvda xodim ko'rsatilmagan bo'lsa — kiritayotgan foydalanuvchining xodim kartasi;
-- smena ko'rsatilmagan bo'lsa — o'sha xodimning ochiq smenasi
create function private.fill_employee_and_shift()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.employee_id is null and auth.uid() is not null then
    select e.id into new.employee_id
    from public.employees e
    where e.profile_id = auth.uid() and e.is_active;
  end if;
  if new.shift_id is null and new.employee_id is not null then
    select s.id into new.shift_id
    from public.shifts s
    where s.employee_id = new.employee_id and s.status = 'open';
  end if;
  return new;
end;
$$;

do $$
declare
  t text;
begin
  foreach t in array array['vehicles', 'fuel_transactions', 'fuel_deliveries', 'fuel_stock_counts']
  loop
    execute format(
      'create trigger %I before insert on public.%I for each row execute function private.fill_employee_and_shift()',
      t || '_fill_employee', t
    );
  end loop;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Qoldiq hisobi
-- ────────────────────────────────────────────────────────────────────────────

-- Berilgan vaqtdagi hisob bo'yicha qoldiq:
--   oxirgi o'lchov (shu vaqtgacha) + keyin qabul qilingan − keyin sotilgan
-- O'lchov bo'lmasa: barcha qabul qilingan − barcha sotilgan.
create function private.fuel_book_stock(p_category_id uuid, p_at timestamptz)
returns numeric
language sql
stable
set search_path = ''
as $$
  with last_count as (
    select s.counted_at, s.measured_quantity
    from public.fuel_stock_counts s
    where s.fuel_category_id = p_category_id and s.counted_at <= p_at
    order by s.counted_at desc, s.created_at desc
    limit 1
  ),
  since as (
    select coalesce((select counted_at from last_count), '-infinity'::timestamptz) as value
  )
  select
    coalesce((select measured_quantity from last_count), 0)
    + coalesce((
        select sum(d.quantity) from public.fuel_deliveries d, since
        where d.fuel_category_id = p_category_id
          and d.delivered_at > since.value and d.delivered_at <= p_at
      ), 0)
    - coalesce((
        select sum(t.quantity) from public.fuel_transactions t, since
        where t.fuel_category_id = p_category_id
          and t.sold_at > since.value and t.sold_at <= p_at
      ), 0)
$$;

-- Har bir yoqilg'i turining hozirgi qoldig'i
create view public.fuel_stock
with (security_invoker = true)
as
select
  c.id as fuel_category_id,
  private.fuel_book_stock(c.id, 'infinity'::timestamptz) as stock,
  (
    select max(s.counted_at) from public.fuel_stock_counts s where s.fuel_category_id = c.id
  ) as last_counted_at
from public.fuel_categories c;
comment on view public.fuel_stock is 'Yoqilg''i turlari bo''yicha hozirgi qoldiq';

-- O'lchov natijasini yozish: hisobdagi qoldiq shu yerda (serverda) hisoblanadi
create function public.record_fuel_count(
  p_fuel_category_id uuid,
  p_measured_quantity numeric,
  p_counted_at timestamptz default null,
  p_notes text default null
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_at timestamptz := coalesce(p_counted_at, now());
  v_id uuid;
begin
  if v_at > now() + interval '5 minutes' then
    raise exception 'TIME_IN_FUTURE' using errcode = '22023';
  end if;
  if not exists (select 1 from public.fuel_categories c where c.id = p_fuel_category_id) then
    raise exception 'FUEL_CATEGORY_NOT_FOUND' using errcode = '22023';
  end if;

  insert into public.fuel_stock_counts (
    fuel_category_id, measured_quantity, book_quantity, counted_at, notes
  )
  values (
    p_fuel_category_id,
    p_measured_quantity,
    private.fuel_book_stock(p_fuel_category_id, v_at),
    v_at,
    nullif(btrim(p_notes), '')
  )
  returning id into v_id;
  return v_id;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Mashina va sotuv
-- ────────────────────────────────────────────────────────────────────────────

-- Mashina kelishi va uning yoqilg'i sotuvini bitta tranzaksiyada saqlaydi.
--   p_vehicle_id = null  → yangi yozuv (admin, menejer, kassir, operator)
--   p_vehicle_id berilsa → mavjud yozuvni o'zgartirish (admin, menejer)
-- Narx (unit_price) brauzerdan olinmaydi: yangi sotuvda — yoqilg'i turining joriy narxi,
-- o'zgartirishda yoqilg'i turi o'zgarmasa — sotuv paytidagi narx saqlanadi.
create function public.save_vehicle_sale(
  p_vehicle_id uuid,
  p_recorded_at timestamptz,
  p_plate_number text,
  p_vehicle_type public.vehicle_type,
  p_fuel_category_id uuid,
  p_quantity numeric,
  p_amount numeric,
  p_payment_method public.payment_method,
  p_notes text
)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
  v_price numeric;
  v_active boolean;
  v_lines integer;
  v_old_category uuid;
  v_old_price numeric;
begin
  if p_recorded_at is null or p_recorded_at > now() + interval '5 minutes' then
    raise exception 'TIME_IN_FUTURE' using errcode = '22023';
  end if;

  select c.price_per_unit, c.is_active into v_price, v_active
  from public.fuel_categories c
  where c.id = p_fuel_category_id;
  if not found then
    raise exception 'FUEL_CATEGORY_NOT_FOUND' using errcode = '22023';
  end if;

  -- Yangi yozuv
  if p_vehicle_id is null then
    if not v_active then
      raise exception 'FUEL_CATEGORY_INACTIVE' using errcode = '22023';
    end if;

    insert into public.vehicles (recorded_at, plate_number, vehicle_type, notes)
    values (p_recorded_at, p_plate_number, p_vehicle_type, nullif(btrim(p_notes), ''))
    returning id into v_id;

    insert into public.fuel_transactions (
      vehicle_id, fuel_category_id, quantity, unit_price, amount, payment_method,
      sold_at, employee_id, shift_id
    )
    select v.id, p_fuel_category_id, p_quantity, v_price, p_amount, p_payment_method,
           v.recorded_at, v.employee_id, v.shift_id
    from public.vehicles v
    where v.id = v_id;

    return v_id;
  end if;

  -- Mavjud yozuvni o'zgartirish
  select count(*), min(t.fuel_category_id::text)::uuid, min(t.unit_price)
  into v_lines, v_old_category, v_old_price
  from public.fuel_transactions t
  where t.vehicle_id = p_vehicle_id;

  if v_lines > 1 then
    raise exception 'MULTI_LINE_SALE' using errcode = '22023';
  end if;
  if v_old_category is distinct from p_fuel_category_id and not v_active then
    raise exception 'FUEL_CATEGORY_INACTIVE' using errcode = '22023';
  end if;

  update public.vehicles
  set recorded_at = p_recorded_at,
      plate_number = p_plate_number,
      vehicle_type = p_vehicle_type,
      notes = nullif(btrim(p_notes), '')
  where id = p_vehicle_id
  returning id into v_id;

  -- Yozuv topilmadi yoki RLS o'zgartirishga ruxsat bermadi
  if v_id is null then
    raise exception 'NOT_ALLOWED' using errcode = '42501';
  end if;

  if v_lines = 0 then
    insert into public.fuel_transactions (
      vehicle_id, fuel_category_id, quantity, unit_price, amount, payment_method,
      sold_at, employee_id, shift_id
    )
    select v.id, p_fuel_category_id, p_quantity, v_price, p_amount, p_payment_method,
           v.recorded_at, v.employee_id, v.shift_id
    from public.vehicles v
    where v.id = v_id;
  else
    update public.fuel_transactions
    set fuel_category_id = p_fuel_category_id,
        quantity = p_quantity,
        unit_price = case when v_old_category = p_fuel_category_id then v_old_price else v_price end,
        amount = p_amount,
        payment_method = p_payment_method,
        sold_at = p_recorded_at
    where vehicle_id = v_id;
  end if;

  return v_id;
end;
$$;

-- Mashinalar ro'yxati: filtrlar, sahifalash va tanlangan davr bo'yicha jami
create function public.list_vehicle_sales(
  p_from timestamptz,
  p_to timestamptz,
  p_fuel_category_id uuid default null,
  p_payment_method public.payment_method default null,
  p_vehicle_type public.vehicle_type default null,
  p_plate text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with search as (
    select private.normalize_plate(p_plate) as plate
  ),
  filtered as (
    select
      v.id, v.recorded_at, v.plate_number, v.vehicle_type, v.notes, v.employee_id, v.created_by,
      t.id as transaction_id, t.fuel_category_id, t.quantity, t.unit_price, t.amount,
      t.payment_method
    from public.vehicles v
    left join public.fuel_transactions t on t.vehicle_id = v.id
    cross join search
    where v.recorded_at >= p_from
      and v.recorded_at < p_to
      and (p_fuel_category_id is null or t.fuel_category_id = p_fuel_category_id)
      and (p_payment_method is null or t.payment_method = p_payment_method)
      and (p_vehicle_type is null or v.vehicle_type = p_vehicle_type)
      and (search.plate is null or v.plate_number like '%' || search.plate || '%')
  ),
  page as (
    select f.*
    from filtered f
    order by f.recorded_at desc, f.id desc
    limit least(greatest(coalesce(p_limit, 20), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0)
  )
  select jsonb_build_object(
    'total_rows', (select count(*) from filtered),
    'vehicle_count', (select count(distinct f.id) from filtered f),
    'total_amount', coalesce((select sum(f.amount) from filtered f), 0),
    'by_fuel', coalesce((
      select jsonb_agg(
        jsonb_build_object('fuel_category_id', x.fuel_category_id, 'quantity', x.quantity, 'amount', x.amount)
        order by x.amount desc
      )
      from (
        select f.fuel_category_id, sum(f.quantity) as quantity, sum(f.amount) as amount
        from filtered f
        where f.fuel_category_id is not null
        group by f.fuel_category_id
      ) x
    ), '[]'::jsonb),
    'rows', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', p.id,
          'transaction_id', p.transaction_id,
          'recorded_at', p.recorded_at,
          'plate_number', p.plate_number,
          'vehicle_type', p.vehicle_type,
          'notes', p.notes,
          'fuel_category_id', p.fuel_category_id,
          'quantity', p.quantity,
          'unit_price', p.unit_price,
          'amount', p.amount,
          'payment_method', p.payment_method,
          'employee_name', e.full_name,
          'created_by_name', nullif(pr.full_name, '')
        )
        order by p.recorded_at desc, p.id desc
      )
      from page p
      left join public.employees e on e.id = p.employee_id
      left join public.profiles pr on pr.id = p.created_by
    ), '[]'::jsonb)
  )
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Bosh sahifa raqamlari
-- ────────────────────────────────────────────────────────────────────────────

-- Hamma raqam foydalanuvchining o'z ruxsatlari (RLS) doirasida hisoblanadi:
-- masalan, xarajatlarni ko'ra olmaydigan rol uchun xarajat 0 bo'lib chiqadi.
create function public.dashboard_summary()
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
      'cash', coalesce((select sum(r.amount) from revenue r where r.day = b.today and r.payment_method = 'cash'), 0),
      'card', coalesce((select sum(r.amount) from revenue r where r.day = b.today and r.payment_method = 'card'), 0),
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
-- 7. Ruxsatlar (yangi Supabase loyihalari jadvallarni API'ga avtomatik ochmaydi)
-- ────────────────────────────────────────────────────────────────────────────

grant select, insert, update, delete on public.fuel_stock_counts to authenticated, service_role;
revoke truncate, references, trigger on public.fuel_stock_counts from authenticated;
revoke all on public.fuel_stock_counts from anon;

grant select on public.fuel_stock to authenticated, service_role;
revoke all on public.fuel_stock from anon;

revoke all on function public.record_fuel_count(uuid, numeric, timestamptz, text) from public, anon;
revoke all on function public.save_vehicle_sale(
  uuid, timestamptz, text, public.vehicle_type, uuid, numeric, numeric, public.payment_method, text
) from public, anon;
revoke all on function public.list_vehicle_sales(
  timestamptz, timestamptz, uuid, public.payment_method, public.vehicle_type, text, integer, integer
) from public, anon;
revoke all on function public.dashboard_summary() from public, anon;

grant execute on function public.record_fuel_count(uuid, numeric, timestamptz, text)
  to authenticated, service_role;
grant execute on function public.save_vehicle_sale(
  uuid, timestamptz, text, public.vehicle_type, uuid, numeric, numeric, public.payment_method, text
) to authenticated, service_role;
grant execute on function public.list_vehicle_sales(
  timestamptz, timestamptz, uuid, public.payment_method, public.vehicle_type, text, integer, integer
) to authenticated, service_role;
grant execute on function public.dashboard_summary() to authenticated, service_role;

-- Yangi yordamchi funksiyalar: faqat tizimga kirganlar va server uchun
revoke all on function private.tashkent_date(timestamptz) from public, anon;
revoke all on function private.tashkent_day_start(date) from public, anon;
revoke all on function private.fill_employee_and_shift() from public, anon;
revoke all on function private.fuel_book_stock(uuid, timestamptz) from public, anon;
grant execute on function private.tashkent_date(timestamptz) to authenticated, service_role;
grant execute on function private.tashkent_day_start(date) to authenticated, service_role;
grant execute on function private.fill_employee_and_shift() to authenticated, service_role;
grant execute on function private.fuel_book_stock(uuid, timestamptz) to authenticated, service_role;

notify pgrst, 'reload schema';

commit;
