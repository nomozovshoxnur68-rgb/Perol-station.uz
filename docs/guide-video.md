# Video qoʻllanmani qayta yozish

“Qoʻllanma” sahifasidagi videolar (`public/guide/*.webm`) namuna maʼlumot bilan avtomatik
yoziladi: skript saytni Chrome'da ochadi, har bir boʻlimda kerakli joylarga suradi va bosadi,
ekranni yozib oladi va ustiga oʻzbekcha izoh hamda boʻlim nomini qoʻshadi.

Sayt oʻzgarganda (yangi tugma, yangi boʻlim) videoni shu tartibda qayta yozing.

## Kerak boʻladi

- Kompyuterda Google Chrome oʻrnatilgan boʻlsin.
- Ikki yordamchi paket (loyihaga yozilmaydi, faqat vaqtincha):

```powershell
npm i --no-save playwright-core@1 webm-muxer@5
```

## Yozish

1. Saytni namuna rejimida ishga tushiring (`?demo=...` faqat dev rejimida ishlaydi):

```powershell
npm run dev
```

2. Boshqa oynada hamma videoni yozing (har biri 1–3 daqiqa):

```powershell
node docs/guide-video/record.mjs
```

Faqat bittasini yozish uchun nomini bering: `start`, `kassa`, `kolonka`, `rezervuar`, `qabul`,
`nasiya`, `terminal`, `rahbar`, `kunlik`, `hisob`, `reports`.

```powershell
node docs/guide-video/record.mjs hisob kassa
```

## Qanday tuzilgan

- Boʻlimlar, izohlar va harakatlar `docs/guide-video/record.mjs` ichidagi `CLIPS` roʻyxatida.
  Izoh matnini oʻzgartirish yoki yangi qadam qoʻshish uchun shu roʻyxatni tahrirlang.
- Video nomi `src/features/qollanma/content.ts` dagi `GUIDE_VIDEOS` bilan bir xil boʻlishi kerak.
- Hajm: 1280×720, VP9, ~360 kbit/s — har bir video 1–2 MB (11 tasi jami ~14 MB). Android ilova
  ularni saytdan ochadi: `android/app/build.gradle` dagi `!*.webm` ularni APK ichiga qo'shmaydi.
- Videoda haqiqiy maʼlumot yoʻq: hammasi namuna rejimidan (`?demo=ega`, `?demo=kassir`).
