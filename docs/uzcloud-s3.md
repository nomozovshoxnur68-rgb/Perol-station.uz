# Fayl ombori: UzCloud S3

Hujjat nusxalari, xarajat cheklari va terminal cheklari UzCloud'dagi yopiq omborga ko'chiriladi.
Supabase'dagi baza va kirish (Auth) o'zgarmaydi.

## Qanday ishlaydi

1. Fayl avvalgidek bazaga yoziladi. UzCloud ishlamay qolsa ham fayl yo'qolmaydi.
2. Baza har 10 daqiqada saytning server qismini (`/api/fayl`) chaqiradi. U faylni UzCloud'ga yozadi,
   qayta o'qiydi va asliga bitma-bit tengligini (SHA-256) tekshiradi. Xato bo'lsa, keyinroq qayta uriniladi.
3. Fayl ochilganda ruxsatni baza tekshiradi, server 5 daqiqalik havola beradi, brauzer faylni
   to'g'ridan-to'g'ri UzCloud'dan oladi. UzCloud javob bermasa, fayl bazadan ochiladi.
4. Ilovada o'chirilgan yoki almashtirilgan chek UzCloud'da yana 30 kun turadi, keyin o'chadi.

Bazadagi asl fayllar **o'chirilmaydi**. Bazani bo'shatish — alohida, keyingi bosqich.

## Yoqish

Tartib muhim: avval 1–3, keyin 4.

1. **UzCloud** → Object Storage: 20 GB, "Standard" turi. Bitta bucket yarating, turi **private**
   (yopiq). Versiyalash (versioning) bo'lsa, yoqing. Shu ombor uchun kalit yarating.
2. **Vercel** → loyiha → Settings → Environment Variables → Production:

   | Nomi                   | Qiymati                                         |
   | ---------------------- | ----------------------------------------------- |
   | `S3_BUCKET`            | bucket'ning to'liq nomi (oxiridagi raqam bilan) |
   | `S3_ACCESS_KEY_ID`     | Access Key                                      |
   | `S3_SECRET_ACCESS_KEY` | Secret Key                                      |

   Manzil boshqacha berilgan bo'lsagina: `S3_ENDPOINT` (standart `https://s3.uzcstorage.uz`) va
   `S3_REGION` (standart `default`).

   Nomlar `VITE_` bilan **boshlanmasin**: shundaylari brauzerga chiqib ketadi.

3. **Supabase** → SQL Editor: `supabase/sql-editor/bazani-yangilash.sql` ning hammasini joylab, Run.
   So'ng saytning yangi versiyasi deploy qilinadi (kalitlar ham faqat deploy'dan keyin kuchga kiradi).
4. **Sayt** → Admin panel → Tizim → "Fayl ombori (UzCloud)" → **Ulash**. Sayt yozish, o'qish va
   ombor yopiqligini o'zi tekshiradi, brauzer ruxsatini (CORS) o'zi qo'yadi. Xato bo'lsa — sababini
   yozadi va yoqmaydi.

## Orqaga qaytarish

Admin panel → Tizim → **Uzish**. Fayllar yana bazadan ochiladi, deploy kerak emas.

## Kod

- Server: `api/fayl.ts` · Brauzer: `src/lib/fayl-ombori.ts` · Karta: `src/features/admin/FileStoreCard.tsx`
- Baza: `supabase/migrations/20270108120000_fayl_ombori.sql`
- Testlar: `supabase/tests/fayl.test.ts`, `src/lib/fayl-ombori.test.ts`
