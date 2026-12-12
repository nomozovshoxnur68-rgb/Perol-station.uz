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
--     20261222120000_ilova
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
  if to_regclass('public.banks') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261221120000_nazorat.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('private.plate_autofill(uuid)') is not null then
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
-- A. N bosqich: ILOVA (raqam kameradan, internetsiz sotuv, AI suhbat)
--   (manba: supabase/migrations/20261222120000_ilova.sql)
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
-- 1. Davlat raqami kameradan
-- ────────────────────────────────────────────────────────────────────────────

alter table data.vehicles
  add column if not exists plate_source text
    check (plate_source is null or plate_source in ('manual', 'camera')),
  add column if not exists client_ref uuid;
comment on column data.vehicles.plate_source is
  'Raqam qayerdan: manual — odam yozgan (yoki o''chirgan), camera — kamera ko''rgani avtomatik qo''yilgan, bo''sh — hali yo''q';
comment on column data.vehicles.client_ref is
  'Telefondagi sotuv belgisi: internetsiz kiritilgan sotuv qayta yuborilsa ikki marta yozilmasin';
create unique index if not exists vehicles_client_ref_key on data.vehicles (client_ref)
  where client_ref is not null;
-- Raqamsiz sotuvlarni tez topish (kamera yozuvi kelganda)
create index if not exists vehicles_no_plate_idx on data.vehicles (branch_id, recorded_at)
  where plate_number is null and plate_source is null and voided_at is null;
create index if not exists camera_events_unlinked_idx on data.camera_events (branch_id, occurred_at)
  where vehicle_id is null and event_type = 'vehicle_arrival';

-- Raqam manbasini sayt orqali soxtalashtirib bo'lmaydi: "kameradan" faqat tizim qo'yadi
create or replace function private.vehicle_plate_source()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.client_ref := coalesce(new.client_ref, nullif(current_setting('app.client_ref', true), '')::uuid);
  end if;
  -- Tizim funksiyalari (kamera, migratsiya) — o'zi qo'ygan qiymat qoladi
  if current_user not in ('authenticated', 'anon') then
    if tg_op = 'INSERT' and new.plate_number is not null and new.plate_source is null then
      new.plate_source := 'manual';
    end if;
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.plate_source := case when new.plate_number is not null then 'manual' end;
  else
    new.client_ref := old.client_ref;
    if new.plate_number is distinct from old.plate_number then
      -- Odam o'zgartirdi yoki o'chirdi — endi kamera tegmaydi
      new.plate_source := 'manual';
    else
      new.plate_source := old.plate_source;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists vehicles_plate_source on data.vehicles;
-- Nomi "vehicles_normalize_plate" dan keyin: raqam avval tozalanadi, keyin solishtiriladi
create trigger vehicles_plate_source before insert or update on data.vehicles
  for each row execute function private.vehicle_plate_source();

-- Raqamsiz sotuvga kamera ko'rgan raqamni qo'yadi. Qo'ygan raqamini qaytaradi (bo'lmasa — null).
-- Qoida: shu shoxobcha, sotuv vaqtidan 10 daqiqa oldin — 3 daqiqa keyin, hali bog'lanmagan
-- kamera yozuvi; shu raqam yaqin 20 daqiqada boshqa sotuvda bo'lmasin; eng yaqini olinadi.
-- Ikkinchi raqam 45 soniyadan yaqinroq farq bilan turgan bo'lsa — aniq emas, qo'yilmaydi.
create or replace function private.plate_autofill(p_vehicle uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v record;
  c record;
  v_best_plate text;
  v_best_event uuid;
  v_best_gap numeric;
  v_second_gap numeric;
  v_n integer := 0;
begin
  select x.id, x.branch_id, x.recorded_at, x.plate_number, x.plate_source, x.voided_at
  into v
  from data.vehicles x
  where x.id = p_vehicle
  for update;
  if not found or v.plate_number is not null or v.plate_source is not null or v.voided_at is not null then
    return null;
  end if;

  for c in
    with ev as (
      select e.id, coalesce(e.corrected_plate, e.detected_plate) as plate,
        abs(extract(epoch from (e.occurred_at - v.recorded_at))) as gap
      from data.camera_events e
      where e.branch_id = v.branch_id
        and e.event_type = 'vehicle_arrival'
        and e.status <> 'dismissed'
        and e.vehicle_id is null
        and coalesce(e.corrected_plate, e.detected_plate) is not null
        and e.occurred_at between v.recorded_at - interval '10 minutes' and v.recorded_at + interval '3 minutes'
    )
    select ev.plate, min(ev.gap) as gap, (array_agg(ev.id order by ev.gap, ev.id))[1] as event_id
    from ev
    where not exists (
      select 1 from data.vehicles o
      where o.branch_id = v.branch_id
        and o.id <> v.id
        and o.voided_at is null
        and o.plate_number = ev.plate
        and o.recorded_at between v.recorded_at - interval '20 minutes' and v.recorded_at + interval '20 minutes'
    )
    group by ev.plate
    order by min(ev.gap), ev.plate
    limit 2
  loop
    v_n := v_n + 1;
    if v_n = 1 then
      v_best_plate := c.plate;
      v_best_event := c.event_id;
      v_best_gap := c.gap;
    else
      v_second_gap := c.gap;
    end if;
  end loop;

  if v_best_plate is null or (v_second_gap is not null and v_second_gap - v_best_gap < 45) then
    return null;
  end if;

  update data.vehicles set plate_number = v_best_plate, plate_source = 'camera' where id = p_vehicle;
  update data.camera_events set vehicle_id = p_vehicle where id = v_best_event;
  return v_best_plate;
end;
$$;

-- Sotuv raqamsiz yozildi — kamera ko'rganini qidiramiz
create or replace function private.vehicle_plate_from_camera()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.plate_autofill(new.id);
  return null;
end;
$$;

-- Nomi "zz_vehicles_ledger" dan keyin: muhr avval yozuvning o'zini, keyin raqam qo'yilganini yozadi
drop trigger if exists zzz_vehicles_plate_from_camera on data.vehicles;
create trigger zzz_vehicles_plate_from_camera after insert on data.vehicles
  for each row when (new.plate_number is null and new.plate_source is null and new.voided_at is null)
  execute function private.vehicle_plate_from_camera();

-- Kamera yozuvi keldi — shu vaqt atrofidagi raqamsiz sotuvlarni tekshiramiz
create or replace function private.camera_plate_to_sale()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if coalesce(new.corrected_plate, new.detected_plate) is null then
    return null;
  end if;
  for r in
    select x.id from data.vehicles x
    where x.branch_id = new.branch_id
      and x.plate_number is null and x.plate_source is null and x.voided_at is null
      and x.recorded_at between new.occurred_at - interval '3 minutes' and new.occurred_at + interval '10 minutes'
    order by abs(extract(epoch from (x.recorded_at - new.occurred_at))), x.id
    limit 3
  loop
    perform private.plate_autofill(r.id);
    exit when exists (select 1 from data.camera_events e where e.id = new.id and e.vehicle_id is not null);
  end loop;
  return null;
end;
$$;

drop trigger if exists camera_events_plate_to_sale on data.camera_events;
create trigger camera_events_plate_to_sale after insert on data.camera_events
  for each row when (new.event_type = 'vehicle_arrival' and new.vehicle_id is null and new.status <> 'dismissed')
  execute function private.camera_plate_to_sale();

-- Odam kamera o'qigan raqamni tuzatsa — undan olingan sotuv raqami ham tuzaladi
create or replace function private.camera_plate_corrected()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update data.vehicles
  set plate_number = coalesce(new.corrected_plate, new.detected_plate)
  where id = new.vehicle_id
    and plate_source = 'camera'
    and plate_number is distinct from coalesce(new.corrected_plate, new.detected_plate);
  return null;
end;
$$;

drop trigger if exists camera_events_plate_corrected on data.camera_events;
create trigger camera_events_plate_corrected after update of corrected_plate on data.camera_events
  for each row when (new.vehicle_id is not null and coalesce(new.corrected_plate, new.detected_plate) is not null)
  execute function private.camera_plate_corrected();

-- Yangi ustunlar ko'rinishga ham chiqsin (bekor qilinganlar ko'rinmaydi — M bosqichdagidek)
create or replace view public.vehicles with (security_invoker = true) as
  select * from data.vehicles
  where branch_id = (select private.current_branch()) and voided_at is null
  with local check option;
alter view public.vehicles alter column branch_id set default private.current_branch();

-- Sotuvlar ro'yxatida raqam qayerdan kelgani
select private.patch_function(
  'public.list_vehicle_sales(timestamptz, timestamptz, uuid, public.payment_method, public.vehicle_type, text, integer, integer)',
  'v.id, v.recorded_at, v.plate_number, v.vehicle_type,',
  'v.id, v.recorded_at, v.plate_number, v.plate_source, v.vehicle_type,'
);
select private.patch_function(
  'public.list_vehicle_sales(timestamptz, timestamptz, uuid, public.payment_method, public.vehicle_type, text, integer, integer)',
  '''plate_number'', p.plate_number,',
  '''plate_number'', p.plate_number,' || chr(10) || '          ''plate_source'', p.plate_source,'
);

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Internetsiz kiritilgan sotuv: ikki marta yozilmaydi
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.save_vehicle_sale_offline(
  p_client_ref uuid,
  p_branch_id uuid,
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
  v_constraint text;
begin
  if p_client_ref is null then
    raise exception 'CLIENT_REF_REQUIRED' using errcode = '22023';
  end if;
  -- Sotuv kiritilgan paytdagi shoxobcha (ruxsati bo'lsa)
  if p_branch_id is not null then
    if not private.branch_allowed(auth.uid(), p_branch_id) then
      raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
    end if;
    perform set_config('app.branch_id', p_branch_id::text, true);
  end if;
  -- Avval yuborilgan (javobi yetib kelmagan) — o'shaning o'zi
  select v.id into v_id from public.vehicles v where v.client_ref = p_client_ref;
  if v_id is not null then
    return v_id;
  end if;

  perform set_config('app.client_ref', p_client_ref::text, true);
  begin
    v_id := public.save_vehicle_sale(
      null, p_recorded_at, p_plate_number, p_vehicle_type, p_fuel_category_id,
      p_quantity, p_amount, p_payment_method, p_notes
    );
  exception when unique_violation then
    get stacked diagnostics v_constraint = constraint_name;
    perform set_config('app.client_ref', '', true);
    if v_constraint <> 'vehicles_client_ref_key' then
      raise;
    end if;
    -- Bir vaqtda ikki marta yuborildi yoki avvalgisi bekor qilingan — yangisi yozilmaydi
    select v.id into v_id from public.vehicles v where v.client_ref = p_client_ref;
    return v_id;
  end;
  perform set_config('app.client_ref', '', true);
  return v_id;
end;
$$;

revoke all on function public.save_vehicle_sale_offline(
  uuid, uuid, timestamptz, text, public.vehicle_type, uuid, numeric, numeric, public.payment_method, text
) from public, anon;
grant execute on function public.save_vehicle_sale_offline(
  uuid, uuid, timestamptz, text, public.vehicle_type, uuid, numeric, numeric, public.payment_method, text
) to authenticated, service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. AI bilan suhbat: xodim yozadi, AI javob beradi va ishni tayyorlab beradi
-- ────────────────────────────────────────────────────────────────────────────
-- AI hech narsani o'zi saqlamaydi: taklifni (sotuv, kirim, xarajat, sahifa) xodim tasdiqlaydi va
-- u odatdagidek, xodimning o'z ruxsatlari bilan yoziladi. AI'ga faqat xodim ko'ra oladigan
-- narsalar beriladi: kassir — yoqilg'i narxlari va o'z sotuvlari, ega — shoxobcha raqamlari.
-- Suhbat shu shoxobchaniki: boshqa shoxobchaga o'tsa — u yerning suhbati ko'rinadi.

create or replace function public.ai_chat_context(p_message text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_today date := private.tashkent_date(now());
  v_branch uuid := private.current_branch();
  v_full boolean;
  v_sale boolean;
  v_money boolean;
begin
  -- Faqat xodimlar (mijozlarning roli yo'q)
  if v_uid is null or private.user_role() is null then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_branch is null then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  if p_message is null or char_length(btrim(p_message)) not between 2 and 1000 then
    raise exception 'AI_QUESTION_INVALID' using errcode = '22023';
  end if;
  -- Kuniga 60 ta xabar (savollar bilan birga)
  if (
    select count(*) from data.ai_questions q
    where q.user_id = v_uid and q.created_at >= private.tashkent_day_start(v_today)
  ) >= 60 then
    raise exception 'AI_ASK_LIMIT' using errcode = 'P0001';
  end if;
  v_full := coalesce(private.can('ai', 'view'), false);
  v_sale := coalesce(private.can('vehicles', 'create'), false);
  v_money := coalesce(private.can('finance', 'create'), false);

  return jsonb_build_object(
    'branch_id', v_branch,
    'branch', (select b.name_uz from public.branches b where b.id = v_branch),
    'today', v_today,
    'now', to_char(now() at time zone 'Asia/Tashkent', 'YYYY-MM-DD HH24:MI'),
    'role', private.user_role(),
    'can', jsonb_build_object('sale', v_sale, 'income', v_money, 'expense', v_money, 'data', v_full),
    'fuels', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', f.id, 'name', f.name_uz, 'name_ru', f.name_ru, 'kind', f.kind, 'unit', f.unit,
        'price', f.price_per_unit
      ) order by f.sort_order, f.name_uz), '[]'::jsonb)
      from public.fuel_categories f
      where f.is_active
    ),
    'categories', case when v_money then (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', c.id, 'type', c.type, 'name', c.name_uz, 'name_ru', c.name_ru
      ) order by c.type, c.sort_order, c.name_uz), '[]'::jsonb)
      from public.finance_categories c
      where c.is_active
    ) else '[]'::jsonb end,
    -- Xodimning bugun o'zi yozgan sotuvlari
    'my_today', (
      select jsonb_build_object(
        'sales', count(distinct v.id),
        'amount', coalesce(sum(t.amount), 0),
        'by_fuel', coalesce((
          select jsonb_agg(jsonb_build_object('fuel', x.fuel, 'quantity', x.quantity, 'amount', x.amount))
          from (
            select f.name_uz as fuel, sum(t2.quantity) as quantity, sum(t2.amount) as amount
            from public.vehicles v2
            join public.fuel_transactions t2 on t2.vehicle_id = v2.id
            join public.fuel_categories f on f.id = t2.fuel_category_id
            where v2.created_by = v_uid and v2.recorded_at >= private.tashkent_day_start(v_today)
            group by f.name_uz
          ) x
        ), '[]'::jsonb)
      )
      from public.vehicles v
      join public.fuel_transactions t on t.vehicle_id = v.id
      where v.created_by = v_uid and v.recorded_at >= private.tashkent_day_start(v_today)
    ),
    -- Shoxobcha raqamlari — faqat AI bo'limini ko'ra oladiganlarga (ega, admin)
    'station', case when v_full then jsonb_build_object(
      'today', private.ai_snapshot_one(null, v_today),
      'last_7_days', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'day', d ->> 'day',
          'vehicles', d -> 'vehicles',
          'fuel_total', d -> 'fuel_total',
          'income_total', d -> 'income_total',
          'expense_total', d -> 'expense_total',
          'fuels', d -> 'fuels'
        )), '[]'::jsonb)
        from jsonb_array_elements(private.finance_days(v_today - 6, v_today)) d
      ),
      'stock', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'fuel', f.name_uz, 'unit', f.unit, 'stock', round(s.stock, 1)
        )), '[]'::jsonb)
        from public.fuel_stock s join public.fuel_categories f on f.id = s.fuel_category_id
        where f.is_active
      ),
      'open_alerts', (
        select coalesce(jsonb_agg(jsonb_build_object(
          'kind', a.kind, 'severity', a.severity, 'params', a.params - 'employee', 'since', a.first_seen_at
        )), '[]'::jsonb)
        from public.ai_alerts a where a.resolved_at is null
      )
    ) else null end,
    -- Shu shoxobchadagi oxirgi 6 ta xabar (eskisidan yangisiga)
    'history', (
      select coalesce(jsonb_agg(jsonb_build_object('q', h.question, 'a', h.answer) order by h.created_at), '[]'::jsonb)
      from (
        select q.question, q.answer, q.created_at from public.ai_questions q
        where q.user_id = v_uid order by q.created_at desc limit 6
      ) h
    )
  );
end;
$$;

create or replace function public.ai_chat_save(
  p_message text,
  p_reply text,
  p_lang text default 'uz',
  p_model text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or private.user_role() is null then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if private.current_branch() is null then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  insert into public.ai_questions (question, answer, lang, model, user_id)
  values (
    btrim(p_message),
    left(btrim(p_reply), 8000),
    case when p_lang = 'ru' then 'ru' else 'uz' end,
    left(p_model, 80),
    auth.uid()
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.ai_chat_context(text) from public, anon;
revoke all on function public.ai_chat_save(text, text, text, text) from public, anon;
grant execute on function public.ai_chat_context(text) to authenticated, service_role;
grant execute on function public.ai_chat_save(text, text, text, text) to authenticated, service_role;

revoke all on function private.vehicle_plate_source() from public, anon, authenticated;
revoke all on function private.plate_autofill(uuid) from public, anon, authenticated;
revoke all on function private.vehicle_plate_from_camera() from public, anon, authenticated;
revoke all on function private.camera_plate_to_sale() from public, anon, authenticated;
revoke all on function private.camera_plate_corrected() from public, anon, authenticated;

drop function if exists private.patch_function(text, text, text);

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
