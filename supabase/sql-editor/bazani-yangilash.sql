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
--     20270110120000_telegram_hisobot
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
  if to_regprocedure('public.telegram_run(text, bigint, text, jsonb)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20270109120000_telegram_bot.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('private.telegram_report(uuid, date, date, date, date)') is not null then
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
-- A. Telegram bot hisobotlari (AK-bosqich)
--   (manba: supabase/migrations/20270110120000_telegram_hisobot.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- Hisobot qaysi shoxobchaniki: odamniki ekanini tekshiradi va shu so'rov uchun tanlaydi
create or replace function private.telegram_look(p_branch uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_branch is null then
    raise exception 'BRANCH_MISSING' using errcode = '22023';
  end if;
  if not private.branch_allowed(auth.uid(), p_branch) then
    raise exception 'BRANCH_FORBIDDEN' using errcode = '42501';
  end if;
  perform set_config('app.branch_id', p_branch::text, true);
  return private.telegram_place(p_branch);
end;
$$;

-- Davr hisoboti (ko'pi bilan bir oy). Invoker: odamning o'z ruxsatlari va RLS ishlaydi.
-- before — solishtirish davri (oldingi kun yoki o'tgan oyning shu kunlari).
-- entries — bir kunlik hisobotda kirim va chiqimlarning o'zi.
create or replace function private.telegram_report(
  p_branch uuid, p_from date, p_to date, p_before_from date, p_before_to date
)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_place text := private.telegram_look(p_branch);
  v_today date := private.tashkent_date(now());
  v_to date := least(p_to, v_today);
  v_from timestamptz := private.tashkent_day_start(p_from);
  v_until timestamptz := private.tashkent_day_start(v_to + 1);
begin
  if p_from is null or p_to is null or p_from > v_to or v_to - p_from > 31
    or coalesce(p_before_to - p_before_from, 0) not between 0 and 31 then
    raise exception 'INVALID_RANGE' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'branch_id', p_branch, 'place', v_place, 'today', v_today, 'from', p_from, 'to', v_to,
    'days', private.finance_days(p_from, v_to),
    'before', case when p_before_from is not null and p_before_to is not null then (
      select jsonb_build_object('fuel_total', sum((x.value ->> 'fuel_total')::numeric),
        'expense_total', sum((x.value ->> 'expense_total')::numeric))
      from jsonb_array_elements(private.finance_days(p_before_from, p_before_to)) x
    ) end,
    'fuels', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name_uz, 'unit', f.unit)
        order by f.sort_order, f.name_uz)
      from public.fuel_categories f
    ), '[]'::jsonb),
    -- Kunlar bu yerda takrorlanmaydi: ular "days" da bor
    'profit', (public.profit_report(p_from, v_to) -> 'current') - 'days',
    'cash', case when p_from = v_to then public.day_report(p_from) -> 'cash' end,
    'entries', case when p_from = v_to then coalesce((
      select jsonb_agg(jsonb_build_object('type', x.type, 'amount', x.amount, 'method', x.method, 'at', x.at,
        'category', c.name_uz, 'note', left(x.note, 80), 'recipient', left(x.recipient, 60)) order by x.at)
      from (
        select * from (
          select 'expense' as type, e.category_id, e.amount, e.payment_method as method, e.spent_at as at,
            e.description as note, e.recipient
          from public.expenses e where e.spent_at >= v_from and e.spent_at < v_until
          union all
          select 'income', i.category_id, i.amount, i.payment_method, i.received_at, i.description, null
          from public.income i where i.received_at >= v_from and i.received_at < v_until
        ) every order by every.amount desc limit 80
      ) x
      left join public.finance_categories c on c.id = x.category_id
    ), '[]'::jsonb) end
  );
end;
$$;

-- Botning barcha amallari (20270109120000_telegram_bot.sql dagi bilan bir xil, "report" qo'shildi):
--   report {from, to, before_from, before_to, branch} — branch berilmasa, tanlangani
create or replace function public.telegram_run(
  p_secret text, p_telegram_id bigint, p_action text, p_args jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_branch uuid;
  v_id bigint := (p_args ->> 'id')::bigint;
  -- "private" turi yozilmaydi: funksiya ochilayotganda rol hali "anon" — bu sxemaga kira olmaydi
  e record;
begin
  perform set_config('role', 'authenticated', true);
  v_branch := private.telegram_enter(p_secret, p_telegram_id);

  if p_action = 'context' then
    -- Tugma bosilganda — yozuvning o'z shoxobchasi (hozir boshqasi tanlangan bo'lishi mumkin)
    if p_args ->> 'entry' is not null then
      select * into e from private.telegram_take((p_args ->> 'entry')::bigint);
      v_branch := e.branch_id;
    end if;
    return private.telegram_context(v_branch, coalesce((p_args ->> 'take')::boolean, false));
  elsif p_action = 'branches' then
    return public.my_branches();
  elsif p_action = 'branch' then
    return private.telegram_choose(p_telegram_id, (p_args ->> 'branch')::uuid);
  elsif p_action = 'batch' then
    return private.telegram_entries_json((p_args ->> 'batch')::bigint, null);
  elsif p_action = 'entry' then
    return private.telegram_entries_json(null, v_id);
  elsif p_action = 'report' then
    return private.telegram_report(coalesce((p_args ->> 'branch')::uuid, v_branch), (p_args ->> 'from')::date,
      (p_args ->> 'to')::date, (p_args ->> 'before_from')::date, (p_args ->> 'before_to')::date);
  elsif p_action = 'day' then
    if v_branch is null then
      raise exception 'BRANCH_MISSING' using errcode = '22023';
    end if;
    return public.day_report((p_args ->> 'day')::date);
  end if;

  if p_action = 'save' then
    if v_branch is null then
      raise exception 'BRANCH_MISSING' using errcode = '22023';
    end if;
    select * into e from private.telegram_add(p_args);
    v_id := e.id;
    if e.reason is null then
      perform private.telegram_store(v_id, false, nullif(p_args -> 'blob', 'null'::jsonb));
    end if;
  elsif p_action = 'confirm' then
    perform private.telegram_store(v_id, true, nullif(p_args -> 'blob', 'null'::jsonb));
  elsif p_action = 'set' then
    perform private.telegram_take(v_id);
    perform private.telegram_patch(v_id, p_args ->> 'field', p_args ->> 'value');
    perform private.telegram_store(v_id, false, nullif(p_args -> 'blob', 'null'::jsonb));
  elsif p_action = 'drop' then
    select * into e from private.telegram_take(v_id);
    if e.status = 'pending' then
      perform private.telegram_mark(v_id, 'dropped', null);
    end if;
  elsif p_action = 'undo' then
    perform private.telegram_undo(v_id);
  else
    raise exception 'NOT_FOUND' using errcode = '22023';
  end if;
  return private.telegram_entries_json(null, v_id);
end;
$$;

do $grants$
declare
  f text;
begin
  -- telegram_run() odam nomidan chaqiradi; private sxema API'da ochiq emas
  foreach f in array array[
    'private.telegram_look(uuid)', 'private.telegram_report(uuid, date, date, date, date)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$grants$;

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
