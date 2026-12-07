-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — API rollariga jadval ruxsatlari (3-bosqich tuzatishi)
--
-- Nega kerak:
--   Yangi Supabase loyihalarida "Automatically expose new tables" o'chiq bo'ladi:
--   SQL Editor'da yaratilgan jadvallarga tizimga kirgan foydalanuvchi (authenticated)
--   select/insert/update/delete ruxsatini OLMAYDI. Natijada ilova hech narsa
--   o'qiy olmaydi, API esa jadvallarni umuman "ko'rmaydi" (404).
--   Bu fayl kerakli ruxsatlarni aniq beradi.
--
-- Xavfsizlik: jadval darajasidagi ruxsat faqat "eshikni ochadi". QAYSI qatorlarni
--   kim ko'rishi va o'zgartirishi mumkinligini avvalgidek RLS qoidalari hal qiladi.
--
-- Keyingi bosqichlarda yangi jadval qo'shilsa, uning ruxsatlari ham shu tarzda
--   o'z migratsiyasida aniq yoziladi.
--
-- Qanday ishga tushiriladi: boshlang'ich migratsiyadan KEYIN, Supabase → SQL Editor →
--   shu faylni to'liq joylab → Run. Qayta ishga tushirsa ham zarar qilmaydi.
-- ════════════════════════════════════════════════════════════════════════════

begin;

-- Tizimga kirgan foydalanuvchi: jadvallar bilan ishlash (qatorlarni RLS cheklaydi)
grant select, insert, update, delete on all tables in schema public to authenticated;

-- Boshlang'ich migratsiyadagi cheklovlar saqlanadi:
-- audit jurnalini faqat trigger yozadi, hech kim qo'lda o'zgartira olmaydi
revoke insert, update, delete on public.audit_logs from authenticated;
-- profil Auth orqali yaratiladi/o'chiriladi; shoxobcha sozlamasi bitta qator
revoke insert, delete on public.profiles, public.station_settings from authenticated;
-- TRUNCATE ga RLS ta'sir qilmaydi — umuman taqiqlangan
revoke truncate, references, trigger on all tables in schema public from authenticated;

-- Server tomoni (service_role): kelajakdagi Edge Function'lar uchun.
-- Bu kalit hech qachon brauzerga tushmaydi.
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;

-- Tizimga kirmagan (anon) foydalanuvchi hech narsaga tega olmaydi
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;

-- API jadvallar ro'yxatini darhol yangilasin (tranzaksiya tugaganda yuboriladi)
notify pgrst, 'reload schema';

commit;
