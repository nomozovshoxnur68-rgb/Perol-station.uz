-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — NAMUNA (SINOV) RAQAMLARINI TOZALASH
--
-- DIQQAT: bu yozuvlarni BUTUNLAY o'chiradi, qaytarib bo'lmaydi. Avval
--   "namunalarni-korish.sql" bilan nima o'chishini ko'ring.
--
-- O'CHADI (barcha shoxobchalarda): sotuvlar, kunlik sotuv, naqd pul sanoqlari, kassa
--   yozuvlari, kirim, xarajat (oylik to'lovlari ham), terminal to'lovlari, nasiya yozuvlari,
--   yoqilg'i qabuli, rezervuar va kolonka o'lchovlari, qoldiq sanoqlari, kun yopilishlari,
--   hisobotlar, mukofot/jarimalar, AI xulosalari, o'tgan smenalar (davomat).
-- QOLADI: foydalanuvchilar va ruxsatlar, zapravka va shoxobchalar, yoqilg'i turlari va
--   narxlari, kolonkalar, rezervuarlar, xodimlar, ish haqi stavkalari, smena shablonlari va
--   kelajakdagi smena jadvali, banklar, terminallar, nasiya mijozlari, nosozliklar,
--   kamera hodisalari, sozlamalar, nazorat jurnali.
--
-- Qanday ishlatiladi: Supabase → SQL Editor → New query → shu faylning hammasini
--   joylang → Run. "destructive operation" oynasi chiqsa — "Run this query".
--   Hammasi bitta bo'lak: xato bo'lsa hech narsa o'chmaydi. Oxirida qolgan yozuvlar
--   soni (hammasi 0) va muhr tekshiruvi natijasi chiqadi.
--
-- Muhr (o'zgarishlar zanjiri) buzilmaydi: har bir o'chgan yozuv zanjirga "tizim
--   o'chirdi" bo'lib yoziladi, nazorat jurnaliga bitta umumiy yozuv qo'shiladi.
-- ════════════════════════════════════════════════════════════════════════════

do $reset$
declare
  -- O'chirish tartibi: avval bog'langan (bola) yozuvlar, keyin ular bog'langanlari
  v_tables text[] := array[
    'ai_alerts', 'ai_summaries', 'ai_tank_reports', 'payroll_ai_reports', 'reports',
    'shift_reports', 'work_logs', 'cash_counts', 'daily_sales', 'credit_entries',
    'expense_receipts', 'expenses', 'income', 'terminal_payments', 'terminal_zreports',
    'terminal_bank_arrivals', 'terminal_transactions', 'fuel_transactions', 'vehicles',
    'fuel_deliveries', 'tank_refills', 'tank_readings', 'pump_readings', 'fuel_stock_counts',
    'cash_records', 'daily_closings', 'money_drafts', 'pay_items'
  ];
  v_present text[] := '{}';
  v_counts jsonb := '{}'::jsonb;
  v_n bigint;
  v_ledger bigint := 0;
  t text;
  h record;
begin
  if to_regclass('data.shifts') is null or to_regprocedure('private.ledger_append(text,text,uuid,text,text)') is null then
    raise exception 'NOTOʻGʻRI LOYIHA: bu Zapravka bazasi emas yoki baza eski — avval bazani-yangilash.sql';
  end if;
  -- O'chirishni zanjir "tizim" nomidan yozadi (SQL oynasidagi qo'lda o'zgarish emas)
  perform set_config('app.via', 'system', true);

  foreach t in array v_tables loop
    if to_regclass('data.' || t) is not null then
      v_present := v_present || t;
    end if;
  end loop;

  -- 1) Bekor qilish (void), kun qulfi, audit kabi triggerlar shu bo'lak davomida o'chiq:
  --    yozuv "bekor qilindi" bo'lib qolmaydi — haqiqatan o'chadi. Bog'lanishlar (FK) ishlaydi.
  foreach t in array v_present || array['shifts'] loop
    execute format('alter table data.%I disable trigger user', t);
  end loop;

  -- 2) O'chirish
  foreach t in array v_present loop
    execute format('delete from data.%I', t);
    get diagnostics v_n = row_count;
    v_counts := v_counts || jsonb_build_object(t, v_n);
  end loop;
  -- O'tgan smenalar (davomat); kelajakdagi jadval qoladi
  delete from data.shifts s where not (s.status = 'scheduled' and s.scheduled_end > now());
  get diagnostics v_n = row_count;
  v_counts := v_counts || jsonb_build_object('shifts', v_n);

  foreach t in array v_present || array['shifts'] loop
    execute format('alter table data.%I enable trigger user', t);
  end loop;

  -- 3) Muhr zanjiri: o'chgan har bir yozuv "delete" bo'lib yoziladi
  foreach t in array v_present loop
    if t = any(private.ledger_tables()) then
      for h in execute format(
        'select l.row_id, l.branch_id from private.ledger_head l '
        'where l.tbl = %L and not exists (select 1 from data.%I x where x.id::text = l.row_id) '
        'order by l.ledger_id', t, t)
      loop
        perform private.ledger_append(t, h.row_id, h.branch_id, 'delete', null);
        v_ledger := v_ledger + 1;
      end loop;
    end if;
  end loop;

  -- 4) Nazorat jurnali: bitta umumiy yozuv (nima, nechta)
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (null, null, 'delete', 'namuna_tozalash', null, v_counts,
    jsonb_build_object('reason', 'Namuna (sinov) raqamlari tozalandi', 'ledger', v_ledger));

  raise notice 'Tozalandi: % (muhr zanjiriga % ta yozuv)', v_counts, v_ledger;
end
$reset$;

-- Natija: qolgan yozuvlar (hammasi 0 bo'lishi kerak) va har shoxobcha muhri
select
  (select count(*) from data.vehicles) as sotuvlar,
  (select count(*) from data.cash_records) as kassa,
  (select count(*) from data.income) as kirim,
  (select count(*) from data.expenses) as xarajat,
  (select count(*) from data.pump_readings) as kolonka_olchovi,
  (select count(*) from data.shifts where not (status = 'scheduled' and scheduled_end > now())) as otgan_smenalar,
  (select count(*) from data.shifts) as qolgan_smena_jadvali,
  (select jsonb_object_agg(b.name_uz, (private.seal_run(b.id)) ->> 'ok') from public.branches b) as muhr_ok;
