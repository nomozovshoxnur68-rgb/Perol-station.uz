# Zapravka Manager

Bitta yoqilgʻi quyish shoxobchasini (zapravka) boshqarish tizimi.
Oʻzbek va rus tillarida, kompyuter, telefon va planshetda ishlaydi.

## Ishga tushirish

Kompyuterda [Node.js](https://nodejs.org) (20 yoki undan yangi) oʻrnatilgan boʻlishi kerak.

```powershell
npm install
```

Kutubxonalarni `node_modules` papkasiga yuklab oladi. Faqat birinchi marta yoki `package.json` oʻzgarganda kerak.

```powershell
npm run dev
```

Ishlab chiqish serverini ishga tushiradi. Brauzerda <http://localhost:5173> ni oching.
Kodni oʻzgartirsangiz, sahifa oʻzi yangilanadi. Toʻxtatish: terminalda `Ctrl + C`.

## Supabase (maʼlumotlar bazasi va kirish) ni ulash

1. **Kalitlar.** `.env.example` dan nusxa olib `.env.local` faylini yarating va Supabase →
   Project Settings → API Keys sahifasidan ikkita qiymatni yozing:
   `VITE_SUPABASE_URL` va `VITE_SUPABASE_PUBLISHABLE_KEY` (`sb_publishable_...`).
   **Secret / service_role kalitini hech qachon yozmang**: ilova bunday kalitni koʻrsa,
   ishga tushmaydi.
2. **Jadvallar.** `supabase/migrations/` papkasidagi fayllarni **nomi boʻyicha tartib bilan**,
   har birini alohida ishga tushiring: Supabase → SQL Editor → New query → faylning **butun**
   matnini qoʻying → **Run**. Har bir fayl bitta tranzaksiya: xato boʻlsa, hech narsa
   oʻzgarmaydi. Bir marta ishga tushirilgan faylni qayta yubormang ("already exists" xatosi
   chiqadi). Matnni nusxalash uchun:
   `Get-Content -Raw -Encoding utf8 supabase\migrations\<fayl>.sql | Set-Clipboard`

   | Fayl                                   | Nima qiladi                                                              |
   | -------------------------------------- | ------------------------------------------------------------------------ |
   | `20261206120000_initial_schema.sql`    | Jadvallar, RLS qoidalari, triggerlar, audit jurnali                      |
   | `20261207120000_api_grants.sql`        | Kirgan foydalanuvchiga jadvallar bilan ishlash ruxsati                   |
   | `20261208120000_fuel_and_vehicles.sql` | Mashina + sotuv, yoqilgʻi qoldigʻi va oʻlchovi, bosh sahifa maʼlumotlari |

   Yangi Supabase loyihalari jadvallarni API'ga avtomatik ochmaydi, shuning uchun
   ikkinchi fayl shart: usiz ilova bazadan hech narsa oʻqiy olmaydi.

3. **Roʻyxatdan oʻtishni yopish.** Authentication → Sign In / Providers →
   "Allow new users to sign up" ni oʻchiring. Akkauntlarni faqat administrator yaratadi.
4. **Birinchi foydalanuvchi.** Authentication → Users → Add user → Create new user:
   email, parol, "Auto Confirm User" belgisi. **Birinchi yaratilgan foydalanuvchi
   avtomatik administrator boʻladi.** Keyingilar "Tasdiqlanmagan" holatda yaratiladi;
   administrator ularga Sozlamalar → Foydalanuvchilar boʻlimida rol beradi va faollashtiradi.

### Rollar

| Boʻlim                            | Admin | Menejer | Kassir | Operator | Buxgalter |
| --------------------------------- | :---: | :-----: | :----: | :------: | :-------: |
| Bosh sahifa, mashinalar, yoqilgʻi |   ✓   |    ✓    |   ✓    |    ✓     |     ✓     |
| Kirim-chiqim, xarajatlar          |   ✓   |    ✓    |   ✓    |          |     ✓     |
| Xodimlar, hisobotlar, Excel       |   ✓   |    ✓    |        |          |     ✓     |
| Kameralar                         |   ✓   |    ✓    |        |    ✓     |           |
| Foydalanuvchilarni boshqarish     |   ✓   |         |        |          |           |

Bu cheklovlar faqat ekranda emas, maʼlumotlar bazasining oʻzida ham (RLS) ishlaydi.

### Namuna (demo) rejimi

Maʼlumotlar bazasi ulanmaguncha dashboard boʻsh turadi: soxta raqamlar koʻrsatilmaydi.
Dizaynni toʻldirilgan holda koʻrish uchun manzil oxiriga `?demo=1` qoʻshing:
<http://localhost:5173/?demo=1>. Oʻchirish: `?demo=0`. Bu rejimda ilova "Namuna
foydalanuvchi" (administrator) sifatida kiradi va Supabase'ga umuman ulanmaydi.

Bu rejim faqat `npm run dev` da ishlaydi. Tayyor ilovaga (`npm run build`) namuna
maʼlumotlar umuman kirmaydi, va sahifa tepasida doim "NAMUNA MAʼLUMOT" yozuvi turadi.

## Boshqa buyruqlar

| Buyruq               | Nima qiladi                                                         |
| -------------------- | ------------------------------------------------------------------- |
| `npm run build`      | Tekshiradi va tayyor ilovani `dist/` papkasiga yigʻadi              |
| `npm run preview`    | `dist/` dagi tayyor ilovani brauzerda koʻrsatadi                    |
| `npm test`           | Avtomatik testlarni bir marta ishga tushiradi (2–4 daqiqa)          |
| `npm run test:watch` | Testlarni fayl oʻzgarganda qayta ishga tushirib turadi              |
| `npm run typecheck`  | Faqat TypeScript xatolarini tekshiradi                              |
| `npm run lint`       | Kodda xatoga olib kelishi mumkin boʻlgan joylarni qidiradi (oxlint) |
| `npm run format`     | Kodni bir xil uslubda chiroyli qilib tekislaydi (Prettier)          |

## Papkalar tuzilmasi

```
src/
├─ app/                 ilova "skeleti": App.tsx, sahifalar roʻyxati (router)
├─ components/
│  ├─ brand/            logotip
│  ├─ layout/           sidebar, pastki menyu, til almashtirgich
│  └─ ui/               umumiy elementlar: tugma, karta, oyna, jadval
├─ features/            har bir boʻlim oʻz papkasida (dashboard, fuel, finance ...)
├─ i18n/                tillar: locales/uz.json, locales/ru.json
├─ lib/                 yordamchi funksiyalar (soʻm formati, Toshkent vaqti)
├─ styles/globals.css   dizayn ranglari va umumiy uslublar
└─ types/               umumiy TypeScript turlari
supabase/
├─ migrations/          maʼlumotlar bazasi jadvallari va himoya qoidalari (SQL)
└─ tests/               bazani kompyuterning oʻzida (PGlite) tekshiradigan testlar
docs/design/            dizayn namunasi
docs/uzcloud-s3.md      fayl ombori (UzCloud S3): qanday ishlaydi va qanday yoqiladi
```

`supabase/tests` dagi testlar haqiqiy Supabase'ga ulanmaydi: SQL fayl kompyuterda
ishlaydigan Postgres nusxasida (PGlite) ishga tushiriladi va har bir rol nimani
koʻra/oʻzgartira olishi tekshiriladi.

## Boʻlimlar

- **Bosh sahifa** — bugungi tushum, mashinalar soni, xarajat, yoqilgʻi qoldigʻi, kassa va
  soʻnggi operatsiyalar. Hammasi bazadan, foydalanuvchi koʻrishi mumkin boʻlgan
  maʼlumotlar boʻyicha hisoblanadi.
- **Mashinalar** — har bir mashina va uning sotuvi bitta yozuv: vaqt, davlat raqami
  (ixtiyoriy), mashina turi, yoqilgʻi, miqdor, summa, toʻlov usuli. Narxni server yoqilgʻi
  turidan oladi; xodim va smena avtomatik bogʻlanadi. Qidiruv (raqam boʻyicha), filtrlar
  (davr, yoqilgʻi, toʻlov, mashina turi), sahifalash va tanlangan davr jamlari.
- **Yoqilgʻi** — uchta varaq:
  - _Qoldiq_: har bir faol tur uchun hisobdagi qoldiq va rezervuar sigʻimi. Qoldiq =
    oxirgi oʻlchov + undan keyingi qabullar − undan keyingi sotuvlar. Menejer rezervuarni
    oʻlchab natijani kiritadi; farq (kam/koʻp) tarixda saqlanadi.
  - _Qabul_: yetkazib berilgan yoqilgʻi (miqdor, narx, yetkazib beruvchi, hujjat raqami).
  - _Turlar va narxlar_: metan, propan, benzin, dizel; narx, oʻlchov birligi, sigʻim.

Kim nima qila oladi: sotuvni administrator, menejer, kassir va operator kiritadi;
qabulni administrator, menejer va operator; oʻzgartirish/oʻchirish va oʻlchovni
administrator va menejer; yoqilgʻi turini oʻchirishni faqat administrator.

## Muhim qoidalar

- **Vaqt:** "bugun", "shu oy" hamisha Toshkent vaqti (UTC+5) boʻyicha hisoblanadi: `src/lib/dates.ts`.
- **Pul:** `formatUZS(25000000, 'uz')` → `25 000 000 soʻm`: `src/lib/format.ts`.
- **Matnlar:** komponentga matnni toʻgʻridan-toʻgʻri yozmang. Avval `uz.json` va `ru.json` ga
  qoʻshing, keyin `t('kalit')` bilan chaqiring. Test ikkala faylda kalitlar bir xilligini tekshiradi.
- **Maxfiy kalitlar:** `.env.local` faylida turadi va git'ga tushmaydi. Supabase `service_role`
  kaliti hech qachon frontend kodiga yoki `.env.local` ga yozilmaydi.

## Bosqichlar

- [x] 1. Loyihani oʻrnatish
- [x] 2. Dizayn va dashboard
- [x] 3. Login va maʼlumotlar bazasi (Supabase)
- [x] 4. Mashinalar va yoqilgʻi hisobi
- [ ] 5. Daromad, xarajat, smenalar
- [ ] 6. Hisobotlar va grafiklar
- [ ] 7. Excel Manager
- [ ] 8. Kamera integratsiyasi arxitekturasi
- [ ] 9. Testlar va xavfsizlik
- [ ] 10. PWA, Android APK, Windows ilova
