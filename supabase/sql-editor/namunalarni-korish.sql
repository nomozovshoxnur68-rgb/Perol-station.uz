-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — NAMUNA YOZUVLARNI KO'RISH (hech narsa o'zgarmaydi)
--
-- "namunalarni-tozalash.sql" ni ishga tushirishdan OLDIN shu faylni ishga tushiring:
--   har bir jadvalda nechta yozuv borligi va tozalashda nima bo'lishi ko'rinadi.
--   Supabase → SQL Editor → New query → shu faylning hammasini joylang → Run.
-- ════════════════════════════════════════════════════════════════════════════

with list (tartib, jadval, guruh, nima_boladi) as (
  values
    (1, 'vehicles', 'Sotuv', 'o''chadi'),
    (2, 'fuel_transactions', 'Sotuv', 'o''chadi'),
    (3, 'daily_sales', 'Sotuv (kunlik sotuv)', 'o''chadi'),
    (4, 'cash_counts', 'Kassa (naqd pul sanog''i)', 'o''chadi'),
    (5, 'cash_records', 'Kassa (ochilish, yopilish, inkassa)', 'o''chadi'),
    (6, 'income', 'Kirim', 'o''chadi'),
    (7, 'expenses', 'Xarajat (oylik to''lovlari ham)', 'o''chadi'),
    (8, 'expense_receipts', 'Xarajat cheki rasmlari', 'o''chadi'),
    (9, 'money_drafts', 'Takroriy to''lov qoralamalari', 'o''chadi'),
    (10, 'daily_closings', 'Kun yopilishi', 'o''chadi'),
    (11, 'reports', 'Hisobotlar', 'o''chadi'),
    (12, 'terminal_payments', 'Terminal', 'o''chadi'),
    (13, 'terminal_transactions', 'Terminal (qurilmadan)', 'o''chadi'),
    (14, 'terminal_zreports', 'Terminal Z-hisobot', 'o''chadi'),
    (15, 'terminal_bank_arrivals', 'Bankdan tushum', 'o''chadi'),
    (16, 'credit_entries', 'Nasiya yozuvlari (mijozlar qoladi)', 'o''chadi'),
    (17, 'fuel_deliveries', 'Yoqilg''i qabuli', 'o''chadi'),
    (18, 'tank_refills', 'Rezervuar quyilishi (sensor)', 'o''chadi'),
    (19, 'tank_readings', 'Rezervuar o''lchovi', 'o''chadi'),
    (20, 'pump_readings', 'Kolonka hisoblagichi', 'o''chadi'),
    (21, 'fuel_stock_counts', 'Yoqilg''i qoldig''i sanog''i', 'o''chadi'),
    (22, 'pay_items', 'Mukofot, qo''shimcha, jarima', 'o''chadi'),
    (23, 'payroll_ai_reports', 'Oylik AI xulosalari', 'o''chadi'),
    (24, 'shift_reports', 'Smena hisobotlari', 'o''chadi'),
    (25, 'work_logs', 'Ish jurnali', 'o''chadi'),
    (26, 'ai_alerts', 'AI ogohlantirishlar', 'o''chadi'),
    (27, 'ai_summaries', 'AI xulosalar', 'o''chadi'),
    (28, 'ai_tank_reports', 'AI rezervuar xulosalari', 'o''chadi'),
    (29, 'shifts', 'Smenalar (davomat)', 'o''tganlari o''chadi, kelajakdagi jadval qoladi'),
    (40, 'employees', 'Xodimlar', 'QOLADI'),
    (41, 'pay_rates', 'Ish haqi stavkalari', 'QOLADI'),
    (42, 'fuel_categories', 'Yoqilg''i turlari va narxlari', 'QOLADI'),
    (43, 'pumps', 'Kolonkalar', 'QOLADI'),
    (44, 'fuel_tanks', 'Rezervuarlar', 'QOLADI'),
    (45, 'credit_clients', 'Nasiya mijozlari', 'QOLADI'),
    (46, 'banks', 'Banklar', 'QOLADI'),
    (47, 'terminal_sources', 'Terminallar', 'QOLADI'),
    (48, 'shift_templates', 'Smena shablonlari', 'QOLADI'),
    (49, 'faults', 'Nosozliklar', 'QOLADI (xarajatga bog''lanishi bo''shaydi)'),
    (50, 'camera_events', 'Kamera hodisalari', 'QOLADI (mashinaga bog''lanishi bo''shaydi)')
)
select
  l.jadval,
  l.guruh,
  l.nima_boladi as "nima bo'ladi",
  case
    when to_regclass('data.' || l.jadval) is null then null
    else (xpath('/row/c/text()', query_to_xml(
      format('select count(*) as c from data.%I', l.jadval), false, true, '')))[1]::text::bigint
  end as yozuvlar,
  case
    when l.jadval = 'shifts' and to_regclass('data.shifts') is not null then
      (select count(*) from data.shifts s
       where not (s.status = 'scheduled' and s.scheduled_end > now()))
  end as "shundan o'chadi"
from list l
order by l.tartib;
