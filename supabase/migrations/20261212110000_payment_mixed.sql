-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — to'lov turi: "mixed" (aralash: naqd + terminal)
--
-- Kassir kun davomida har bir mashinani emas, yoqilg'i bo'yicha JAMI sotuvni kiritadi.
-- Bu summaning bir qismi naqd, bir qismi terminal (karta, QR) orqali kelgan bo'ladi.
-- Shunday yozuvlar "mixed" deb belgilanadi; naqd/terminal ulushini server terminal
-- to'lovlaridan o'zi hisoblaydi (20261212120000_kassa_terminal.sql).
--
-- Nega alohida fayl: PostgreSQL'da enum'ga qo'shilgan qiymatni o'sha tranzaksiyaning
--   o'zida ishlatib bo'lmaydi, shuning uchun bu qator boshqalardan oldin saqlanadi.
-- Qayta ishga tushirsa ham zarar qilmaydi ("if not exists").
-- ════════════════════════════════════════════════════════════════════════════

alter type public.payment_method add value if not exists 'mixed';
