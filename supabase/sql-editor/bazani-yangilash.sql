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
--     20261226120000_moslik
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
  if to_regprocedure('public.attendance_month(date)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20261225120000_davomat.sql ni Run qiling, keyin shu faylni';
  end if;
  if (select 1 from pg_proc where oid = to_regprocedure('private.ai_snapshot_one(text, date)') and prosrc like '%= q.plate%') is not null then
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
-- A. tuzatish: jonli bazadagi PostgreSQL versiyasiga moslik
--   (manba: supabase/migrations/20261226120000_moslik.sql)
-- ════════════════════════════════════════════════════════════════════════════

do $moslik$
declare
  -- Windows'dan joylangan funksiyalarda satr oxiri CRLF bo'ladi — chr(13) olib tashlanadi
  v_def text := replace(
    pg_get_functiondef('private.ai_snapshot_one(text, date)'::regprocedure), chr(13), ''
  );
  v_new text;
begin
  if position('= q.plate' in v_def) > 0 then
    return; -- allaqachon tuzatilgan
  end if;
  -- Bo'shliqlar (probel, satr oxiri) qanday bo'lishidan qat'i nazar topiladi
  v_new := regexp_replace(
    v_def,
    'group by 1\s+having exists \(\s+select 1 from public\.camera_events x\s+'
      || 'where coalesce\(x\.corrected_plate, x\.detected_plate\) = '
      || 'coalesce\(e\.corrected_plate, e\.detected_plate\)\s+'
      || 'and x\.occurred_at < v_start\s+\)\s+\) q\)',
    'group by 1
      ) q
      where exists (
        select 1 from public.camera_events x
        where coalesce(x.corrected_plate, x.detected_plate) = q.plate
          and x.occurred_at < v_start
      ))'
  );
  if v_new = v_def then
    raise exception 'PATCH_NOT_FOUND: returning_plates in private.ai_snapshot_one';
  end if;
  execute v_new;
end
$moslik$;

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
