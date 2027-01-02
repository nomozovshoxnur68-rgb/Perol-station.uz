# Telegram bot

Rahbar botga rasm, PDF yoki oddiy matn yuboradi, bot uni o'qib saytga yozadi.

## Nima qabul qiladi

| Yuborilgan narsa                                  | Saytda qayerga tushadi        |
| ------------------------------------------------- | ----------------------------- |
| Terminal cheki rasmi                              | Terminal (chek rasmi bilan)   |
| Xarid cheki, o'tkazma skrinshoti                  | Xarajatlar (chek rasmi bilan) |
| "svetga 500 ming", "avtomoykadan 300 ming tushdi" | Xarajatlar / Kirimlar         |
| "92 dan 1200 litr sotildi"                        | Kunlik sotuv                  |
| "92 keldi 10000 litr, narxi 9800"                 | Yoqilg'i qabuli               |
| Litsenziya, shartnoma (rasm yoki PDF, 8 MB gacha) | Hujjatlar (fayli bilan)       |

Ovozli xabar va Excel qabul qilinmaydi (bank fayli — saytda Terminal bo'limiga yuklanadi).

## Hisobotlar

Faqat Telegram'ini ulagan ega (o'z zapravkasi) va administrator (tanlagan zapravkasi) oladi.

| Tugma        | Buyruq    | Nima chiqadi                                                                      |
| ------------ | --------- | --------------------------------------------------------------------------------- |
| 📊 Bugun     | `/bugun`  | Savdo, boshqa kirim, chiqim, natija, naqd, terminal, kassa va sof foyda           |
| 📅 Kecha     | `/kecha`  | Xuddi shu, kechagi kun va undan oldingi kunga nisbatan o'zgarish                  |
| 🗓 Shu oy     | `/oy`     | Oy jami, kuniga o'rtacha, eng ko'p savdo, o'tgan oyga nisbatan, savdosiz kunlar   |
| 📆 Kunma-kun | `/kunlar` | Har kun: savdo, kirim, chiqim. Kun raqami bosilsa — o'sha kunning to'liq hisoboti |
| 🧾 Chiqimlar | `/chiqim` | Oy chiqimlari turkum bo'yicha                                                     |

Yozib ham so'rasa bo'ladi: "25.12", "dekabr", "o'tgan oy", "chiqimlar" (AI ishlatilmaydi) yoki oddiy
savol bilan. Savolda AI faqat hisobot turini tanlaydi, raqamlar doim bazadan.

Raqamlar saytdagi Hisobotlar bilan bir xil funksiyalardan olinadi. **Natija** = savdo + boshqa kirim −
hamma chiqim (yoqilg'i xaridi ham). **Sof foyda** — Rahbar panelidagidek, yoqilg'i tannarxi bilan; kelish
narxi to'liq kiritilmagan bo'lsa, ko'rsatilmaydi.

Boshqa buyruqlar: `/zapravka` — zapravkani tanlash, `/uzish` — Telegram'ni saytdan uzish, `/yordam`.
Pastdagi tugmalar ko'rinmasa — `/start` ni bosing. Buyruqlar ro'yxati "Qayta ulash"da yangilanadi.

## Qachon o'zi yozadi, qachon so'raydi

- Hammasi aniq o'qilsa — darhol yozadi va "Bekor qilish" tugmasini beradi.
- Avval so'raydi: AI ishonchi 80% dan past; faylda sana yo'q, sana kelajakda yoki 45 kundan eski;
  fayldagi summa 20 mln dan katta; to'lov rad etilgan; Z-hisobot; litr × narx summaga to'g'ri kelmaydi;
  turkum, karta turi yoki kolonka noma'lum; shu rasm yoki shunday yozuv avval ham bor.
- Bekor qilingan yozuv saytdagidek izi bilan qoladi.

## Xavfsizlik

- Botning alohida huquqi yo'q: har bir yozuv Telegram'ini ulagan odam nomidan, saytdagi ruxsat va
  tekshiruvlar bilan tushadi. Faqat administrator va ega ulay oladi. Roli olinsa yoki faolsizlansa —
  bot darhol to'xtaydi.
- Ulash havolasi bir martalik, 10 daqiqa. Administrator uni faqat 2FA'dan o'tgan holda oladi, keyin
  bot undan kod so'ramaydi — shuning uchun Telegram'ning o'zida ham ikki bosqichli parol yoqilgani ma'qul.
- Token faqat Vercel'da. Bazada undan hosil qilingan kalitning xeshi turadi.
- Xabar va rasm o'qish uchun AI xizmatiga yuboriladi.

## Yoqish

Tartib muhim.

1. **Supabase** → SQL Editor: `supabase/sql-editor/bazani-yangilash.sql` ning hammasini joylab, Run.
2. **Telegram** → `@BotFather` → `/newbot` → nom bering. U token beradi.
3. **Vercel** → loyiha → Settings → Environment Variables → Production: `TELEGRAM_BOT_TOKEN` = token.
   Nom `VITE_` bilan **boshlanmasin**. Bot AI kalitidan ham foydalanadi (`OPENAI_API_KEY` yoki
   `ANTHROPIC_API_KEY` — saytda allaqachon bor).
4. Saytning yangi versiyasi deploy qilinadi (token faqat deploy'dan keyin kuchga kiradi).
5. **Sayt** → Sozlamalar → Telegram bot → **Botni ulash**, keyin **Telegramimni ulash**.

Token almashtirilsa: Vercel'da yangilang, Redeploy qiling va **Qayta ulash**ni bosing.

## Orqaga qaytarish

Sozlamalar → Telegram bot → **Botni o'chirish**. Qo'shilgan yozuvlar qoladi.

## Kod

- Server: `api/telegram.ts` (hisobotlar — `api/_hisobot.ts`, AI qismi — `api/ai.ts`) · Sahifa: `src/features/telegram/`
- Baza: `supabase/migrations/20270109120000_telegram_bot.sql`, `20270110120000_telegram_hisobot.sql`
- Testlar: `supabase/tests/telegram.test.ts`, `supabase/tests/telegram-hisobot.test.ts`, `src/features/telegram/telegram.test.tsx`
