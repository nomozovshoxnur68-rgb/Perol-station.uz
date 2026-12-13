-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — tuzatish: jonli bazadagi PostgreSQL versiyasiga moslik
--
-- Nima qiladi:
--   1) AI nazorat sahifasidagi "Bugungi holat" (ai_snapshot) jonli bazada ochilmasdi:
--      "subquery uses ungrouped column e.corrected_plate from outer query" (42803).
--      Sabab: "qaytib kelgan mashinalar" soni guruhlangan so'rovning HAVING EXISTS qismida
--      tashqi ustunga murojaat qilib hisoblangan. Testlardagi PostgreSQL 19 buni qabul qiladi,
--      Supabase'dagi PostgreSQL 17 esa yo'q. Endi raqamlar avval guruhlanadi, keyin
--      tekshiriladi — natija aynan bir xil.
--      AI tahlil ("analyze"), AI ga savol ("ask") va kunlik xulosa ham shu funksiyani
--      chaqiradi, shuning uchun ular ham jonli saytda shu xato bilan to'xtardi.
--
-- Qanday ishga tushiriladi: oldingi migratsiyalardan KEYIN, Supabase → SQL Editor →
--   shu faylni to'liq joylab → Run.
-- ════════════════════════════════════════════════════════════════════════════

begin;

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

commit;
