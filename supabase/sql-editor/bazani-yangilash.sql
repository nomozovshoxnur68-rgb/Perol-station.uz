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
-- Ichida, tartib bilan, quyidagi 2 ta migratsiya bor (ularni alohida ishga
--   tushirish shart emas):
--     20270101120000_cheklar
--     20270102120000_qurilma_qoshish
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
  if to_regprocedure('public.branch_fuel_sources(uuid)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261231120000_mijoz_narxi.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.camera_ping(text)') is not null then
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
-- A. X bosqich: TERMINAL CHEKLARI VA ESKI SANA
--   (manba: supabase/migrations/20270101120000_cheklar.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. To'lov vaqti
-- ────────────────────────────────────────────────────────────────────────────

-- (20261212120000_kassa_terminal.sql dagi funksiyaning o'zi; faqat to'lov vaqti qoidasi
--  o'zgargan: avval kassir yozgan vaqt jimgina "hozir"ga almashtirilardi.)
create or replace function private.guard_cashier_entry()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.edit_reason := null;
    if tg_table_name = 'terminal_payments' then
      if new.paid_at is null then
        new.paid_at := now();
      elsif new.paid_at > now() + interval '5 minutes' then
        raise exception 'TIME_IN_FUTURE' using errcode = '22023';
      elsif private.tashkent_date(new.paid_at) < private.tashkent_date(now()) - 1
        and not private.can('terminal', 'edit')
      then
        raise exception 'ONLY_YESTERDAY' using errcode = '42501';
      end if;
    elsif tg_table_name = 'terminal_zreports' then
      if new.day > private.tashkent_date(now()) then
        raise exception 'FUTURE_DAY' using errcode = '22023';
      end if;
      if new.day < private.tashkent_date(now()) - 1 and not private.can('terminal', 'edit') then
        raise exception 'ONLY_TODAY' using errcode = '42501';
      end if;
    end if;
    return new;
  end if;

  if new.edit_reason is null
     or char_length(btrim(new.edit_reason)) < 3
     or new.edit_reason is not distinct from old.edit_reason then
    raise exception 'EDIT_REASON_REQUIRED' using errcode = '22023';
  end if;
  if tg_table_name = 'terminal_payments' and new.paid_at > now() + interval '5 minutes' then
    raise exception 'TIME_IN_FUTURE' using errcode = '22023';
  end if;
  return new;
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Cheklar ombori
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists data.terminal_receipts (
  payment_id uuid primary key references data.terminal_payments (id) on delete cascade,
  branch_id uuid not null default private.current_branch() references public.branches (id) on delete cascade,
  -- Brauzerda kichraytirilgan rasm (data URL, ~100–250 KB); rasmsiz ham bo'ladi
  image text,
  -- Chekdagi yozuvlar. Karta raqami saqlanmaydi — faqat oxirgi 4 raqami
  rrn text check (rrn is null or rrn ~ '^[0-9A-Za-z-]{4,40}$'),
  auth_code text check (auth_code is null or char_length(auth_code) between 1 and 20),
  terminal_no text check (terminal_no is null or char_length(terminal_no) between 1 and 40),
  merchant text check (merchant is null or char_length(merchant) between 1 and 120),
  card_last4 text check (card_last4 is null or card_last4 ~ '^[0-9]{4}$'),
  -- ai — AI rasmdan o'qigan (confidence — ishonchi, foiz); manual — odam biriktirgan
  source text not null default 'manual' check (source in ('ai', 'manual')),
  confidence smallint check (confidence is null or confidence between 0 and 100),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint terminal_receipts_image_check check (
    image is null or (
      char_length(image) <= 400000
      and image ~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$'
    )
  )
);
comment on table data.terminal_receipts is 'Terminal cheklari: rasmi va undan o''qilgan raqamlar (faqat funksiyalar orqali)';
create index if not exists terminal_receipts_rrn_idx
  on data.terminal_receipts (branch_id, rrn) where rrn is not null;
create index if not exists terminal_receipts_branch_idx on data.terminal_receipts (branch_id);
create index if not exists terminal_receipts_created_by_idx on data.terminal_receipts (created_by);
-- Takror chekni qidirish uchun
create index if not exists terminal_payments_receipt_no_idx
  on data.terminal_payments (branch_id, receipt_no) where receipt_no is not null;

alter table data.terminal_receipts enable row level security;
revoke all on data.terminal_receipts from public, anon, authenticated;
drop policy if exists terminal_receipts_only_branch on data.terminal_receipts;
create policy terminal_receipts_only_branch on data.terminal_receipts as restrictive for all to authenticated
  using (branch_id = (select private.current_branch()))
  with check (branch_id = (select private.current_branch()));
insert into private.branch_tables (name, on_branch_delete) values ('terminal_receipts', 'cascade')
  on conflict (name) do nothing;

-- To'lovni ko'ra oladimi: o'ziniki, terminal o'zi yozgani yoki "hammasini ko'radi"
create or replace function private.sees_payment(p_created_by uuid, p_transaction uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select private.can('terminal', 'view') and (
    private.can('terminal', 'all') or p_created_by = auth.uid()
    or (p_created_by is null and p_transaction is not null)
  )
$$;

-- Matnni tozalaydi: ortiqcha bo'shliqsiz, belgilangan uzunlikda; bo'sh — null
create or replace function private.receipt_text(p_value text, p_length integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(left(btrim(regexp_replace(coalesce(p_value, ''), '\s+', ' ', 'g')), p_length), '')
$$;

-- Chekni yozadi (faqat pastdagi funksiyalar chaqiradi; ruxsat o'sha yerda tekshirilgan).
-- Rasm berilmasa, avvalgi rasm qoladi; bor raqamlar bo'sh qiymat bilan almashtirilmaydi.
create or replace function private.terminal_receipt_put(p_payment uuid, p_branch uuid, p_receipt jsonb, p_image text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_image text := nullif(p_image, '');
  v_rrn text := nullif(regexp_replace(coalesce(p_receipt ->> 'rrn', ''), '[^0-9A-Za-z-]', '', 'g'), '');
  v_last4 text := nullif(right(regexp_replace(coalesce(p_receipt ->> 'card_last4', ''), '[^0-9]', '', 'g'), 4), '');
  v_confidence numeric := case when jsonb_typeof(p_receipt -> 'confidence') = 'number'
    then (p_receipt ->> 'confidence')::numeric end;
begin
  if v_image is not null and (char_length(v_image) > 400000
    or v_image !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$')
  then
    raise exception 'IMAGE_INVALID' using errcode = '22023';
  end if;
  if char_length(v_rrn) not between 4 and 40 then
    v_rrn := null;
  end if;
  if char_length(v_last4) <> 4 then
    v_last4 := null;
  end if;
  insert into data.terminal_receipts as r (
    payment_id, branch_id, image, rrn, auth_code, terminal_no, merchant, card_last4, source, confidence, created_by
  )
  values (
    p_payment, p_branch, v_image, v_rrn,
    private.receipt_text(p_receipt ->> 'auth_code', 20),
    private.receipt_text(p_receipt ->> 'terminal_no', 40),
    private.receipt_text(p_receipt ->> 'merchant', 120),
    v_last4,
    case when p_receipt ->> 'source' = 'ai' then 'ai' else 'manual' end,
    least(greatest(round(v_confidence), 0), 100)::smallint,
    auth.uid()
  )
  on conflict (payment_id) do update set
    image = coalesce(excluded.image, r.image),
    rrn = coalesce(excluded.rrn, r.rrn),
    auth_code = coalesce(excluded.auth_code, r.auth_code),
    terminal_no = coalesce(excluded.terminal_no, r.terminal_no),
    merchant = coalesce(excluded.merchant, r.merchant),
    card_last4 = coalesce(excluded.card_last4, r.card_last4),
    source = case when excluded.image is null then r.source else excluded.source end,
    confidence = case when excluded.image is null then r.confidence else excluded.confidence end,
    created_by = case when excluded.image is null then r.created_by else excluded.created_by end,
    created_at = case when excluded.image is null then r.created_at else now() end;
end;
$$;

-- Shu chek avval kiritilganmi? Aniq (RRN yoki chek raqami bir xil) yoki o'xshash (bir daqiqada
-- shu turdagi, shu summali to'lov, chek raqami ikkalasida ham bo'lmasa yoki bir xil bo'lsa).
create or replace function private.terminal_receipt_twin(
  p_branch uuid, p_kind text, p_amount numeric, p_refund boolean, p_paid_at timestamptz,
  p_receipt_no text, p_rrn text
)
returns table (payment_id uuid, exact boolean, owned boolean, has_image boolean, paid_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  with input as (
    select private.receipt_text(p_receipt_no, 40) as receipt_no,
      nullif(regexp_replace(coalesce(p_rrn, ''), '[^0-9A-Za-z-]', '', 'g'), '') as rrn
  )
  select p.id,
    coalesce(i.rrn in (r.rrn, p.receipt_no), false)
      or coalesce(p.receipt_no = i.receipt_no and p.amount = p_amount and p.kind = p_kind
        and private.tashkent_date(p.paid_at) = private.tashkent_date(p_paid_at)
        and (r.rrn is null or i.rrn is null), false) as exact,
    (p.created_by is null or p.created_by = auth.uid()),
    r.image is not null,
    p.paid_at
  from data.terminal_payments p
  cross join input i
  left join data.terminal_receipts r on r.payment_id = p.id
  where p.branch_id = p_branch and p.voided_at is null and p.is_refund = p_refund
    and (
      (i.rrn is not null and (r.rrn = i.rrn or p.receipt_no = i.rrn))
      or (i.receipt_no is not null and p.receipt_no = i.receipt_no and p.amount = p_amount and p.kind = p_kind
        and private.tashkent_date(p.paid_at) = private.tashkent_date(p_paid_at)
        and (r.rrn is null or i.rrn is null))
      or (p.kind = p_kind and p.amount = p_amount
        and date_trunc('minute', p.paid_at) = date_trunc('minute', p_paid_at)
        and (p.receipt_no is null or i.receipt_no is null) and (r.rrn is null or i.rrn is null))
    )
  order by 2 desc, r.image is not null, p.created_at
  limit 1
$$;

-- Chekdan to'lov qo'shish. Javob: {"status": "saved" | "attached" | "duplicate", "id": ..., "paid_at": ...}
--   saved     — yangi to'lov yozildi;
--   attached  — to'lov bor edi, rasmi yo'q edi: rasm biriktirildi, summa ikki marta yozilmadi;
--   duplicate — shu chek kiritilgan. "exact" false bo'lsa (faqat o'xshash), p_force bilan yoziladi.
-- To'lovning o'zi oddiy yo'l bilan yoziladi (huquq va vaqt qoidalari ishlaydi) — shuning uchun invoker.
create or replace function public.terminal_receipt_add(
  p_payment jsonb, p_receipt jsonb, p_image text default null, p_force boolean default false
)
returns jsonb
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_branch uuid := private.current_branch();
  v_kind text := p_payment ->> 'kind';
  v_amount numeric := round((p_payment ->> 'amount')::numeric, 2);
  v_refund boolean := coalesce((p_payment ->> 'is_refund')::boolean, false);
  v_paid_at timestamptz := coalesce((p_payment ->> 'paid_at')::timestamptz, now());
  v_receipt_no text := private.receipt_text(p_payment ->> 'receipt_no', 40);
  v_twin record;
  v_id uuid;
begin
  if v_branch is null or not private.is_active_user() or not private.can('terminal', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_kind is null or not (v_kind = any (private.terminal_kinds())) or v_amount is null or v_amount <= 0 then
    raise exception 'RECEIPT_INVALID' using errcode = '22023';
  end if;
  -- Bir chek bir vaqtda ikki marta yuborilsa ham (tugma ikki marta bosildi) bitta yozuv qolsin
  perform pg_advisory_xact_lock(hashtextextended('terminal_receipt:' || v_branch::text, 0));

  select * into v_twin from private.terminal_receipt_twin(
    v_branch, v_kind, v_amount, v_refund, v_paid_at, v_receipt_no, p_receipt ->> 'rrn');
  if found and (v_twin.exact or not coalesce(p_force, false)) then
    if v_twin.exact and not v_twin.has_image and nullif(p_image, '') is not null
      and (v_twin.owned or private.can('terminal', 'edit'))
    then
      perform private.terminal_receipt_attach(v_twin.payment_id, p_receipt, p_image);
      return jsonb_build_object('status', 'attached', 'id', v_twin.payment_id, 'exact', true,
        'paid_at', v_twin.paid_at);
    end if;
    return jsonb_build_object('status', 'duplicate', 'id', v_twin.payment_id, 'exact', v_twin.exact,
      'paid_at', v_twin.paid_at);
  end if;

  insert into public.terminal_payments (kind, amount, is_refund, paid_at, receipt_no, note, bank_id)
  values (v_kind, v_amount, v_refund, v_paid_at, v_receipt_no,
    private.receipt_text(p_payment ->> 'note', 300), nullif(p_payment ->> 'bank_id', '')::uuid)
  returning id into v_id;
  perform private.terminal_receipt_attach(v_id, p_receipt, p_image);
  return jsonb_build_object('status', 'saved', 'id', v_id, 'exact', false, 'paid_at', v_paid_at);
end;
$$;

-- Bor to'lovga chek biriktirish: yozgan odam (rasmi hali yo'q bo'lsa) yoki tahrirlash huquqi borlar.
-- Biriktirilgan rasmni kassir almashtira olmaydi.
create or replace function private.terminal_receipt_attach(p_payment uuid, p_receipt jsonb, p_image text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_payment record;
begin
  if not private.is_active_user() or not private.can('terminal', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  select p.branch_id, p.created_by, p.transaction_id, r.image is not null as has_image into v_payment
  from data.terminal_payments p
  left join data.terminal_receipts r on r.payment_id = p.id
  where p.id = p_payment and p.branch_id = private.current_branch() and p.voided_at is null;
  if not found then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  if not private.can('terminal', 'edit') and (v_payment.has_image
    or not (v_payment.created_by is not distinct from auth.uid()
      or (v_payment.created_by is null and v_payment.transaction_id is not null)))
  then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  perform private.terminal_receipt_put(p_payment, v_payment.branch_id, coalesce(p_receipt, '{}'::jsonb), p_image);
end;
$$;

create or replace function public.terminal_receipt_save(p_payment_id uuid, p_receipt jsonb, p_image text)
returns void
language plpgsql
volatile
set search_path = ''
as $$
begin
  if nullif(p_image, '') is null then
    raise exception 'IMAGE_INVALID' using errcode = '22023';
  end if;
  perform private.terminal_receipt_attach(p_payment_id, p_receipt, p_image);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Cheklarni ko'rish
-- ────────────────────────────────────────────────────────────────────────────

-- Davrdagi cheklar (rasmsiz — og'ir): qaysi to'lovning rasmi va qanday raqamlari bor.
-- To'lovning o'zi (summa, vaqt) terminal_payments dan olinadi; terminal yuborganida RRN va
-- karta niqobi qurilmadan keladi.
create or replace function public.terminal_receipts(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_branch uuid := private.current_branch();
  v_from date := least(p_from, p_to);
  v_to date := greatest(p_from, p_to);
begin
  if not private.is_active_user() or not private.can('terminal', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if v_from is null or v_to - v_from > 92 then
    raise exception 'RANGE_TOO_LONG' using errcode = '22023';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'payment_id', p.id,
      'has_image', r.image is not null,
      'rrn', coalesce(r.rrn, case when p.transaction_id is not null then t.reference end),
      'auth_code', r.auth_code,
      'terminal_no', r.terminal_no,
      'merchant', r.merchant,
      'card_last4', coalesce(r.card_last4, substring(t.card_mask from '([0-9]{4})\s*$')),
      'source', case when r.payment_id is not null then r.source
        when p.transaction_id is not null then 'device' else 'none' end,
      'confidence', r.confidence
    ) order by p.paid_at desc)
    from data.terminal_payments p
    left join data.terminal_receipts r on r.payment_id = p.id
    left join data.terminal_transactions t on t.id = p.transaction_id
    where p.branch_id = v_branch and p.voided_at is null
      and p.paid_at >= private.tashkent_day_start(v_from) and p.paid_at < private.tashkent_day_start(v_to + 1)
      and (r.payment_id is not null or p.transaction_id is not null)
      and (select private.sees_payment(p.created_by, p.transaction_id))
  ), '[]'::jsonb);
end;
$$;

-- Bitta chekning rasmi; rasmi yo'q — null
create or replace function public.terminal_receipt_image(p_payment_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_active_user() or not private.can('terminal', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return (
    select r.image
    from data.terminal_receipts r
    join data.terminal_payments p on p.id = r.payment_id
    where r.payment_id = p_payment_id and p.branch_id = private.current_branch() and p.voided_at is null
      and private.sees_payment(p.created_by, p.transaction_id)
  );
end;
$$;

-- Chek sarlavhasi uchun: zapravka nomi, STIR, shoxobcha manzili va telefoni
create or replace function public.terminal_receipt_header()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.is_active_user() or not private.can('terminal', 'view') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  return (
    select jsonb_build_object(
      'station', s.name, 'tax_id', s.tax_id,
      'branch_uz', b.name_uz, 'branch_ru', coalesce(nullif(b.name_ru, ''), b.name_uz),
      'address_uz', coalesce(b.address_uz, s.address),
      'address_ru', coalesce(b.address_ru, b.address_uz, s.address),
      'phone', coalesce(b.phone, s.phone)
    )
    from public.branches b
    join public.stations s on s.id = b.station_id
    where b.id = private.current_branch()
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. AI chekni o'qishi uchun: ruxsat, kunlik limit, karta turlari va banklar
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.terminal_receipt_ai_context()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_active_user() or not private.can('terminal', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not private.ai_take('terminal_receipt', 300) then
    raise exception 'AI_TASK_LIMIT' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'today', private.tashkent_date(now()),
    'kinds', to_jsonb(private.terminal_kinds()),
    'banks', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'short_name', b.short_name, 'kinds', b.kinds)
        order by b.sort_order, b.name)
      from data.banks b where b.branch_id = private.current_branch() and b.is_active
    ), '[]'::jsonb),
    -- Qaysi terminal qaysi bankniki: oldingi cheklardan (odam bir marta tanlasa, keyingisida o'zi topiladi)
    'terminals', coalesce((
      select jsonb_object_agg(x.terminal_no, x.bank_id) from (
        select distinct on (r.terminal_no) r.terminal_no, p.bank_id
        from data.terminal_receipts r
        join data.terminal_payments p on p.id = r.payment_id
        where r.branch_id = private.current_branch() and r.terminal_no is not null
          and p.bank_id is not null and p.voided_at is null and r.created_at > now() - interval '180 days'
        order by r.terminal_no, r.created_at desc
        limit 200
      ) x
    ), '{}'::jsonb)
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.sees_payment(uuid, uuid) from public, anon;
revoke all on function private.receipt_text(text, integer) from public, anon;
revoke all on function private.terminal_receipt_put(uuid, uuid, jsonb, text) from public, anon, authenticated;
revoke all on function private.terminal_receipt_twin(uuid, text, numeric, boolean, timestamptz, text, text)
  from public, anon;
revoke all on function private.terminal_receipt_attach(uuid, jsonb, text) from public, anon;
grant execute on function private.sees_payment(uuid, uuid), private.receipt_text(text, integer),
  private.terminal_receipt_twin(uuid, text, numeric, boolean, timestamptz, text, text),
  private.terminal_receipt_attach(uuid, jsonb, text) to authenticated, service_role;

do $grants$
declare
  f text;
begin
  foreach f in array array[
    'public.terminal_receipt_add(jsonb, jsonb, text, boolean)',
    'public.terminal_receipt_save(uuid, jsonb, text)',
    'public.terminal_receipts(date, date)',
    'public.terminal_receipt_image(uuid)',
    'public.terminal_receipt_header()',
    'public.terminal_receipt_ai_context()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end
$grants$;

-- API yangi funksiyalarni darhol ko'rsin

-- ════════════════════════════════════════════════════════════════════════════
-- B. X bosqich, 2-bo'lak: KAMERA VA TERMINAL QO'SHISH
--   (manba: supabase/migrations/20270102120000_qurilma_qoshish.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Ustunlar
-- ────────────────────────────────────────────────────────────────────────────

alter table data.cameras add column if not exists link text not null default 'api';
alter table data.cameras drop constraint if exists cameras_link_check;
alter table data.cameras add constraint cameras_link_check check (link in ('phone', 'ip', 'api'));

alter table data.terminal_sources
  add column if not exists terminal_no text,
  add column if not exists intake text not null default 'api';
alter table data.terminal_sources drop constraint if exists terminal_sources_terminal_no_check;
alter table data.terminal_sources add constraint terminal_sources_terminal_no_check check (
  terminal_no is null or terminal_no ~ '^[0-9A-Za-z-]{2,40}$'
);
alter table data.terminal_sources drop constraint if exists terminal_sources_intake_check;
alter table data.terminal_sources add constraint terminal_sources_intake_check check (
  intake in ('cheque', 'statement', 'api')
);
-- Bitta terminal shoxobchada bir marta yoziladi (bir bankning ikki terminali — ikki xil raqam)
create unique index if not exists terminal_sources_terminal_no_key
  on data.terminal_sources (branch_id, terminal_no) where terminal_no is not null;

-- Yangi ustunlar sayt o'qiydigan ko'rinishlarga ham chiqsin
do $views$
declare
  t text;
begin
  foreach t in array array['cameras', 'terminal_sources'] loop
    execute format(
      'create or replace view public.%1$I with (security_invoker = true) as '
      'select * from data.%1$I where branch_id = (select private.current_branch()) '
      'with local check option', t
    );
    execute format('alter view public.%I alter column branch_id set default private.current_branch()', t);
  end loop;
end
$views$;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Kamera: "ishlayapman"
-- ────────────────────────────────────────────────────────────────────────────

-- Javob: kamera nomi, raqam o'qilsinmi (plates) va ish joyi necha daqiqada bir suratga olinsin
-- (watch_every; kuzatmasa — null). Telefon-kamera shunga qarab ishlaydi.
create or replace function public.camera_ping(p_key text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  c record;
begin
  select x.* into c from private.camera_device_keys k
  join data.cameras x on x.id = k.camera_id
  where k.key_hash = private.key_hash(p_key);
  perform private.use_device_branch(c.branch_id);
  -- Kalit yaroqsiz yoki kamera o'chirilgan bo'lsa, shu yerda to'xtaydi
  perform private.camera_key_check_one(p_key);
  update private.camera_device_keys set last_seen_at = now() where camera_id = c.id;
  return jsonb_build_object(
    'ok', true, 'camera', c.name,
    'plates', c.watch_post is null or c.place <> 'other',
    'watch_every', case when c.watch_post is not null then c.watch_every end
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Chek → terminal → bank
-- ────────────────────────────────────────────────────────────────────────────

-- Terminal raqami solishtirish uchun: faqat harf va raqam, katta harflarda
create or replace function private.terminal_no_key(p_value text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(upper(regexp_replace(coalesce(p_value, ''), '[^0-9A-Za-z]', '', 'g')), '')
$$;

-- (20270101120000_cheklar.sql dagi funksiyaning o'zi; "terminals" ga qo'shilgan terminallar ham
--  kirdi va ular oldingi cheklardan ustun.)
create or replace function public.terminal_receipt_ai_context()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not private.is_active_user() or not private.can('terminal', 'create') then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;
  if not private.ai_take('terminal_receipt', 300) then
    raise exception 'AI_TASK_LIMIT' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'today', private.tashkent_date(now()),
    'kinds', to_jsonb(private.terminal_kinds()),
    'banks', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name, 'short_name', b.short_name, 'kinds', b.kinds)
        order by b.sort_order, b.name)
      from data.banks b where b.branch_id = private.current_branch() and b.is_active
    ), '[]'::jsonb),
    'terminals',
      -- Oldingi cheklardan (odam bir marta bankni tanlagan)
      coalesce((
        select jsonb_object_agg(x.no, x.bank_id) from (
          select distinct on (private.terminal_no_key(r.terminal_no))
            private.terminal_no_key(r.terminal_no) as no, p.bank_id
          from data.terminal_receipts r
          join data.terminal_payments p on p.id = r.payment_id
          where r.branch_id = private.current_branch() and private.terminal_no_key(r.terminal_no) is not null
            and p.bank_id is not null and p.voided_at is null and r.created_at > now() - interval '180 days'
          order by private.terminal_no_key(r.terminal_no), r.created_at desc
          limit 200
        ) x
      ), '{}'::jsonb)
      -- Admin qo'shgan terminallar (aniqrog'i shu)
      || coalesce((
        select jsonb_object_agg(private.terminal_no_key(s.terminal_no), s.bank_id)
        from data.terminal_sources s
        where s.branch_id = private.current_branch() and s.is_active and s.bank_id is not null
          and private.terminal_no_key(s.terminal_no) is not null
      ), '{}'::jsonb)
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Ruxsatlar
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.terminal_no_key(text) from public, anon;
grant execute on function private.terminal_no_key(text) to authenticated, service_role;
-- Kamera tizimga kirmaydi: himoya — uning o'z kaliti
revoke all on function public.camera_ping(text) from public;
grant execute on function public.camera_ping(text) to anon, authenticated, service_role;
revoke all on function public.terminal_receipt_ai_context() from public, anon;
grant execute on function public.terminal_receipt_ai_context() to authenticated, service_role;

-- API yangi ustun va funksiyalarni darhol ko'rsin

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
