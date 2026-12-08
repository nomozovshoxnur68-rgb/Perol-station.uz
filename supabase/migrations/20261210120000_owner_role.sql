-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — yangi rol: "owner" (Ega, zapravka egasi)
--
-- Nega alohida fayl:
--   PostgreSQL'da enum'ga qo'shilgan yangi qiymatni o'sha tranzaksiyaning o'zida
--   ishlatib bo'lmaydi. Shuning uchun avval faqat shu fayl ishga tushiriladi,
--   keyin 20261210130000_permissions.sql (u 'owner' rolini ishlatadi).
--
-- Qanday ishga tushiriladi: Supabase → SQL Editor → shu faylni joylab → Run.
--   Qayta ishga tushirsa ham zarar qilmaydi ("if not exists").
-- ════════════════════════════════════════════════════════════════════════════

alter type public.app_role add value if not exists 'owner' after 'admin';
