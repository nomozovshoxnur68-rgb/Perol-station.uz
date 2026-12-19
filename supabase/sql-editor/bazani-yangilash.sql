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
--     20261231120000_mijoz_narxi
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
  if to_regprocedure('public.fuel_price_history(integer)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261230120000_narx_tarixi.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.branch_fuel_sources(uuid)') is not null then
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
-- A. W bosqich: MIJOZLAR SAHIFASIDAGI NARX O'ZI YANGILANADI
--   (manba: supabase/migrations/20261231120000_mijoz_narxi.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- Migratsiya o'zi yozadigan qatorlar jurnalda "system" bo'lib ko'rinsin
select set_config('app.via', 'system', true);

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Bog'lanish
-- ────────────────────────────────────────────────────────────────────────────

-- Yoqilg'i turi o'chirilsa, qator oxirgi narxi bilan qoladi (qo'lda yuritiladigan bo'ladi)
alter table public.branch_fuels add column if not exists fuel_category_id uuid
  references data.fuel_categories (id) on delete set null;
comment on column public.branch_fuels.fuel_category_id is
  'Narxi olinadigan yoqilg''i turi. Bo''sh — narx qo''lda yoziladi';

-- Bitta yoqilg'i turi mijozlar ro'yxatida bir marta turadi
create unique index if not exists branch_fuels_category_key
  on public.branch_fuels (fuel_category_id) where fuel_category_id is not null;

-- Bog'langan qator: narx, birlik va tur faqat yoqilg'i turidan. Trigger nomi alifboda
-- branch_fuels_stamp dan oldin — "narx yangilangan vaqti" haqiqiy narxga qarab qo'yiladi.
create or replace function private.branch_fuel_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fuel record;
begin
  if new.fuel_category_id is null then
    return new;
  end if;
  select c.branch_id, c.kind, c.unit, c.price_per_unit into v_fuel
  from data.fuel_categories c where c.id = new.fuel_category_id;
  if not found or v_fuel.branch_id is distinct from new.branch_id then
    raise exception 'FUEL_BRANCH_MISMATCH' using errcode = '22023';
  end if;
  new.kind := v_fuel.kind;
  new.unit := v_fuel.unit;
  new.price := v_fuel.price_per_unit;
  return new;
end;
$$;
create or replace trigger branch_fuels_link before insert or update on public.branch_fuels
  for each row execute function private.branch_fuel_link();

-- Yoqilg'i turining narxi o'zgardi — mijozlar sahifasi ham. Narxni o'zgartirgan rahbarda
-- "Shoxobchalar" bo'limi huquqi bo'lmasligi mumkin, shuning uchun buni bazaning o'zi qiladi.
create or replace function private.branch_fuel_price_sync()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.branch_fuels f
  set price = new.price_per_unit,
      unit = new.unit,
      kind = new.kind,
      -- Narxi kiritilmagani uchun "yo'q" bo'lib turgan edi — birinchi narx bilan sotuvga chiqadi
      is_available = f.is_available or (f.price = 0 and new.price_per_unit > 0)
  where f.fuel_category_id = new.id
    and (f.price, f.unit, f.kind) is distinct from (new.price_per_unit, new.unit, new.kind);
  return null;
end;
$$;
create or replace trigger fuel_categories_customer_price
  after update of price_per_unit, unit, kind on data.fuel_categories
  for each row execute function private.branch_fuel_price_sync();

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Bor qatorlarni bog'lash
-- ────────────────────────────────────────────────────────────────────────────

-- Shoxobchaning bog'lanmagan qatorlariga yoqilg'i turini topadi. Ikkilanadigan joyda
-- (bir xil nomli yoki bir turdagi ikkita yoqilg'i) tegmaydi — admin o'zi tanlaydi.
create or replace function private.branch_fuels_match(p_branch uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_by_name integer;
  v_by_kind integer;
begin
  with free_rows as (
    select f.id, f.kind, lower(regexp_replace(btrim(f.name_uz), '\s+', ' ', 'g')) as name
    from public.branch_fuels f
    where f.branch_id = p_branch and f.fuel_category_id is null
  ), free_fuels as (
    select c.id, c.kind, lower(regexp_replace(btrim(c.name_uz), '\s+', ' ', 'g')) as name
    from data.fuel_categories c
    where c.branch_id = p_branch
      and not exists (select 1 from public.branch_fuels f where f.fuel_category_id = c.id)
  ), pairs as (
    select r.id as row_id, c.id as fuel_id,
      count(*) over (partition by r.id) as fuels, count(*) over (partition by c.id) as rows
    from free_rows r join free_fuels c on c.kind = r.kind and c.name = r.name
  )
  update public.branch_fuels f set fuel_category_id = p.fuel_id
  from pairs p where f.id = p.row_id and p.fuels = 1 and p.rows = 1;
  get diagnostics v_by_name = row_count;

  with free_rows as (
    select f.id, f.kind, f.unit from public.branch_fuels f
    where f.branch_id = p_branch and f.fuel_category_id is null and f.kind <> 'petrol'
  ), free_fuels as (
    select c.id, c.kind, c.unit from data.fuel_categories c
    where c.branch_id = p_branch and c.is_active and c.kind <> 'petrol'
      and not exists (select 1 from public.branch_fuels f where f.fuel_category_id = c.id)
  ), pairs as (
    select r.id as row_id, c.id as fuel_id, r.unit = c.unit as same_unit,
      count(*) over (partition by r.id) as fuels, count(*) over (partition by c.id) as rows
    from free_rows r join free_fuels c on c.kind = r.kind
  )
  update public.branch_fuels f set fuel_category_id = p.fuel_id
  from pairs p where f.id = p.row_id and p.fuels = 1 and p.rows = 1 and p.same_unit;
  get diagnostics v_by_kind = row_count;

  return v_by_name + v_by_kind;
end;
$$;

-- Faqat bir marta: keyin admin ataylab "qo'lda" qilgan qatorga qayta ishga tushirish tegmasin
do $link$
begin
  if not exists (select 1 from public.branch_fuels f where f.fuel_category_id is not null) then
    perform private.branch_fuels_match(b.id) from public.branches b;
  end if;
end
$link$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Admin sahifasi uchun
-- ────────────────────────────────────────────────────────────────────────────

-- Shoxobchaning yoqilg'i turlari: mijozlar ro'yxatidagi qatorni qaysi biriga bog'lash mumkin
-- (yoqilg'i turlari ko'rinishi faqat tanlangan shoxobchanikini beradi, admin esa hammasini yuritadi)
create or replace function public.branch_fuel_sources(p_branch uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.can('branches', 'edit') or not private.branch_in_scope(p_branch) then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name_uz', c.name_uz, 'name_ru', c.name_ru, 'kind', c.kind, 'unit', c.unit,
      'price', c.price_per_unit, 'is_active', c.is_active, 'row_id', f.id
    ) order by c.sort_order, c.name_uz)
    from data.fuel_categories c
    left join public.branch_fuels f on f.fuel_category_id = c.id
    where c.branch_id = p_branch
  ), '[]'::jsonb);
end;
$$;

-- "Yoqilg'i turlaridan olish": avval borlarini bog'laydi, keyin yo'qlarini qo'shadi
create or replace function public.branch_fuels_import(p_branch uuid)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_linked integer;
  v_added integer;
begin
  if not private.can('branches', 'edit') or not private.branch_in_scope(p_branch) then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  v_linked := private.branch_fuels_match(p_branch);
  insert into public.branch_fuels (
    branch_id, fuel_category_id, kind, name_uz, name_ru, unit, price, is_available, sort_order, created_by
  )
  select c.branch_id, c.id, c.kind, btrim(c.name_uz), c.name_ru, c.unit, c.price_per_unit,
    c.price_per_unit > 0, c.sort_order, auth.uid()
  from data.fuel_categories c
  where c.branch_id = p_branch and c.is_active
    and not exists (select 1 from public.branch_fuels f where f.fuel_category_id = c.id)
  on conflict do nothing;
  get diagnostics v_added = row_count;
  return v_linked + v_added;
end;
$$;

-- Yangi zapravka: mijozlar ro'yxati boshidanoq yoqilg'i turlariga bog'langan bo'ladi.
-- (20261217120000_zapravkalar.sql dagi funksiyaning o'zi; faqat oxirgi insert o'zgargan.)
create or replace function public.admin_create_station(p_data jsonb, p_fuels jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_station uuid;
  v_branch uuid;
  v_name text := btrim(coalesce(p_data ->> 'name', ''));
  v_tax_id text := regexp_replace(coalesce(p_data ->> 'tax_id', ''), '[^0-9]', '', 'g');
  v_address text := btrim(coalesce(p_data ->> 'address', ''));
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  if v_name = '' or v_address = '' or v_tax_id !~ '^[0-9]{9}$'
    or btrim(coalesce(p_data ->> 'owner_first_name', '')) = ''
    or btrim(coalesce(p_data ->> 'owner_last_name', '')) = ''
    or btrim(coalesce(p_data ->> 'owner_phone', '')) = ''
  then
    raise exception 'STATION_INVALID' using errcode = '22023';
  end if;
  if jsonb_typeof(p_fuels) is distinct from 'array'
    or jsonb_array_length(p_fuels) not between 1 and 20
  then
    raise exception 'STATION_FUELS_INVALID' using errcode = '22023';
  end if;

  insert into public.stations (
    name, tax_id, address, owner_first_name, owner_last_name, owner_phone, staff_count, created_by
  ) values (
    v_name,
    v_tax_id,
    v_address,
    btrim(p_data ->> 'owner_first_name'),
    btrim(p_data ->> 'owner_last_name'),
    btrim(p_data ->> 'owner_phone'),
    nullif(p_data ->> 'staff_count', '')::integer,
    auth.uid()
  ) returning id into v_station;

  -- Eganing telefoni shaxsiy — mijozlar ko'radigan shoxobcha kartasiga yozilmaydi
  insert into public.branches (station_id, name_uz, name_ru, address_uz, is_main, created_by)
  values (v_station, left(v_name, 80), left(v_name, 80), v_address, true, auth.uid())
  returning id into v_branch;

  -- Kassa va hisobotlar uchun yoqilg'i turlari
  insert into data.fuel_categories (
    branch_id, kind, name_uz, name_ru, unit, price_per_unit, color_slot, sort_order, created_by
  )
  select
    v_branch,
    (f.value ->> 'kind')::public.fuel_kind,
    btrim(f.value ->> 'name_uz'),
    coalesce(nullif(btrim(f.value ->> 'name_ru'), ''), btrim(f.value ->> 'name_uz')),
    (f.value ->> 'unit')::public.fuel_unit,
    coalesce(nullif(f.value ->> 'price', '')::numeric, 0),
    ((f.ordinality - 1) % 8 + 1)::smallint,
    f.ordinality::integer * 10,
    auth.uid()
  from jsonb_array_elements(p_fuels) with ordinality as f;

  -- Mijozlar sahifasi uchun narxlar (narxi kiritilmagani — hozircha "yo'q")
  insert into public.branch_fuels (
    branch_id, fuel_category_id, kind, name_uz, name_ru, unit, price, is_available, sort_order, created_by
  )
  select c.branch_id, c.id, c.kind, c.name_uz, c.name_ru, c.unit, c.price_per_unit,
    c.price_per_unit > 0, c.sort_order, auth.uid()
  from data.fuel_categories c
  where c.branch_id = v_branch;

  return jsonb_build_object('station_id', v_station, 'branch_id', v_branch);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.branch_fuel_link() from public, anon, authenticated;
revoke all on function private.branch_fuel_price_sync() from public, anon, authenticated;
revoke all on function private.branch_fuels_match(uuid) from public, anon, authenticated;

revoke all on function public.branch_fuel_sources(uuid) from public, anon;
grant execute on function public.branch_fuel_sources(uuid) to authenticated, service_role;

-- API yangi ustun va funksiyani darhol ko'rsin

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
