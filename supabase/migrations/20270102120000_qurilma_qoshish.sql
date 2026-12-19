-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — X bosqich, 2-bo'lak: KAMERA VA TERMINAL QO'SHISH
--
-- Muammo: kamera va terminal faqat "kalit + JSON" ko'rinishida qo'shilardi — dasturchisiz ulab
--   bo'lmasdi; terminal esa qaysi bankniki va raqami qanday ekani yozilmasdi.
--
-- Nima qiladi:
--   1) Kamera qanday ulangani (link): phone — eski telefon kamera bo'lib turadi (QR bilan),
--      ip — IP kamera o'zi yuboradi (HTTP Listening), api — boshqa dastur.
--   2) Terminal: raqami (terminal_no — chekdagi TID) va puli tizimga qanday tushishi (intake):
--      cheque — chek surati yoki qo'lda, statement — bank ko'chirmasi, api — kalit bilan o'zi.
--   3) camera_ping: kamera "men ishlayapman" deb xabar beradi — AI chaqirilmaydi, pul ketmaydi.
--      Qo'shish oynasi shu xabarni kutadi va "Ulandi" deydi.
--   4) AI chekni o'qiganda ro'yxatdagi terminal raqamidan bankni aniq topadi.
--
-- Qanday ishga tushiriladi: oldingi migratsiyalardan KEYIN, Supabase → SQL Editor →
--   shu faylni to'liq joylab → Run. Qayta ishga tushirsa ham buzilmaydi.
-- ════════════════════════════════════════════════════════════════════════════

begin;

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
notify pgrst, 'reload schema';

commit;
