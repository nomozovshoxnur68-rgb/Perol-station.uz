# Ovozli video qoʻllanmani qayta yozish

“Qoʻllanma” sahifasidagi videolar (`public/guide/*.webm`) namuna maʼlumot bilan avtomatik yoziladi:
skript saytni Chrome'da ochadi, ssenariy boʻyicha bosadi va yozadi, ekranni yozib oladi, ustiga
oʻzbekcha ovoz, izoh, sichqoncha va yoritilgan joyni qoʻshadi.

Sayt oʻzgarganda (yangi tugma, yangi boʻlim) tegishli videoni shu tartibda qayta yozing.

## Kerak boʻladi

- Google Chrome.
- Ikki yordamchi paket (`package.json` ga yozilmaydi, `npm ci` ularni olib tashlaydi):

```powershell
npm i --no-save playwright-core@1 webm-muxer@5
```

- Ovoz uchun Python va PyTorch (loyihadan tashqaridagi papkada), hamda Silero ovoz modeli
  `v5_cis_base_nostress` (ovoz: `uzb_saida`, litsenziya: MIT, <https://github.com/snakers4/silero-models>):

```powershell
uv venv C:/tts --python 3.12
```

```powershell
uv pip install --python C:/tts torch numpy --index-url https://download.pytorch.org/whl/cpu
```

```powershell
curl.exe -L -o C:/tts/saida.pt https://models.silero.ai/models/tts/ru/v5_cis_base_nostress.pt
```

## Yozish

1. Saytni namuna rejimida ishga tushiring (`?demo=...` faqat dev rejimida ishlaydi): `npm run dev`

2. Boshqa oynada avval joylar topilishini tekshiring (ovozsiz, har biri 10–20 soniya). Rasmlar
   `node_modules/.guide/frames/<nom>/` ga tushadi, sariq ramka — video yoritadigan joy:

```powershell
node docs/guide-video/record.mjs --check kassa hisob
```

3. Keyin yozing. Nom berilmasa, hammasi yoziladi (yozish video davomiyligicha ketadi):

```powershell
$env:GUIDE_PYTHON="C:/tts/Scripts/python.exe"; $env:GUIDE_VOICE_MODEL="C:/tts/saida.pt"; node docs/guide-video/record.mjs kassa hisob
```

## Qanday tuzilgan

- `docs/guide-video/clips.mjs` — ssenariy: aytiladigan gap, bosiladigan va yoritiladigan joy.
- `docs/guide-video/voice.py` — matnni ovozga aylantiradi (sonlarni soʻz bilan oʻqiydi). Oʻzgarmagan
  gap qayta oʻqilmaydi.
- `docs/guide-video/record.mjs` — yozadi va `public/guide/<nom>.webm` hamda
  `src/features/qollanma/steps.json` (gaplar va vaqtlari: “Video matni”) ni yangilaydi.
- `src/features/qollanma/content.ts` — qaysi video kimga koʻrinishi. Yangi video qoʻshilsa, shu yerga
  va `guide.video.chapters` tarjimalariga (uz, ru) ham yoziladi; `content.test.ts` tekshiradi.
- Hajm: 1280×720, VP9 + Opus. Android ilova ularni saytdan ochadi: `android/app/build.gradle` dagi
  `!*.webm` ularni APK ichiga qoʻshmaydi.
- Videoda haqiqiy maʼlumot yoʻq: hammasi namuna rejimidan.
