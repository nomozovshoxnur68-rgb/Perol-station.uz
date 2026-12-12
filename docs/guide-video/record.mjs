// Qo'llanma videolarini yozish (docs/guide-video.md): namuna saytni (Vite dev, ?demo=...) Chrome'da ochadi,
// har bir bo'lim bo'yicha harakat qiladi, CDP screencast kadrlarini yig'adi va canvas +
// WebCodecs (VP9) bilan izohli WebM yasaydi. Ishlatish: node record.mjs [klip nomlari...]
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const require = createRequire(import.meta.url)
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const OUT = path.join(ROOT, 'public/guide')
const BASE = 'http://localhost:5173'
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const W = 1280
const H = 720
const BITRATE = 360_000
const DUMP = process.env.DUMP_FRAMES === '1'

const scrollToText = (text) => async ({ page }) => {
  await page.evaluate((needle) => {
    const nodes = [...document.querySelectorAll('main h1, main h2, main h3, main .section-title')]
    const el = nodes.find((node) => node.textContent.includes(needle))
    if (!el) return
    const top = el.getBoundingClientRect().top + window.scrollY - 86
    window.scrollTo({ top, behavior: 'smooth' })
  }, text)
}
const scrollBy = (px) => async ({ page }) => {
  await page.evaluate((dy) => window.scrollBy({ top: dy, behavior: 'smooth' }), px)
}
const scrollTop = async ({ page }) => {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }))
}
const clickButton = (name, exact = true) => async ({ click, page }) => {
  await click(page.getByRole('button', { name, exact }).first())
}
const press = (key) => async ({ page }) => {
  await page.keyboard.press(key)
}

const CLIPS = [
  {
    name: 'start',
    file: '01-boshlash.webm',
    title: 'Boshlash: menyu, shoxobcha, til va jonli zapravka',
    url: '/?demo=ega',
    steps: [
      { say: 'Bosh sahifa «Mening ishim»: bugungi ishlar, vazifalar va tezkor amallar', hold: 4200 },
      {
        say: 'Chapda — rolingizga ochiq boʻlimlar. Yuqorida — shoxobcha, qidiruv, til va mavzu',
        hold: 4400,
      },
      {
        act: scrollToText('Zapravka hozir'),
        say: '«Zapravka hozir» — kolonkalar va rezervuarlarning jonli 3D koʻrinishi',
        hold: 5200,
      },
      {
        say: 'Rezervuar yorligʻida hozirgi hajm: har bir sotuv bilan avtomatik kamayadi',
        hold: 4800,
      },
      {
        act: scrollToText('Bugungi raqamlar'),
        say: 'Pastda — bugungi raqamlar: savdo, kirim, xarajat va shoxobchalar',
        hold: 4000,
      },
    ],
  },
  {
    name: 'kassa',
    file: '02-kassa.webm',
    title: 'Kassir paneli: kunlik savdo va kassani sanash',
    url: '/kassa?demo=kassir',
    steps: [
      { say: 'Kassir paneli: smenani boshlang va kun davomidagi ishni shu yerda yuriting', hold: 4200 },
      {
        act: scrollToText('Sotuvni kiritish'),
        say: 'Sotuvni kiritish: kolonka hisoblagichining hozirgi koʻrsatkichini yozing',
        hold: 4600,
      },
      {
        say: 'Miqdor va summa narx boʻyicha oʻzi hisoblanadi. Qurilma ulangan boʻlsa — bir bosishda olinadi',
        hold: 5000,
      },
      {
        act: scrollToText('Kassadagi naqd pul'),
        say: 'Kassada boʻlishi kerak = savdo − terminal − nasiya + naqd qaytgan qarz',
        hold: 5200,
      },
      {
        act: scrollToText('Kiritilgan yozuvlar'),
        say: 'Kiritilgan yozuvlar: xato boʻlsa, sababini yozib bekor qilinadi',
        hold: 4000,
      },
    ],
  },
  {
    name: 'kolonka',
    file: '03-kolonkalar.webm',
    title: 'Kolonkalar: hisoblagich, bosim va qurilma',
    url: '/kolonkalar?demo=ega',
    steps: [
      {
        say: 'Kolonkalar: har birida yoqilgʻi turi, bosim, bugungi sotuv va qurilma holati',
        hold: 4600,
      },
      {
        act: clickButton('Ochish'),
        say: '«Ochish» — hisoblagich tarixi va qurilmadan kelgan maʼlumotlar',
        hold: 5000,
      },
      {
        act: press('Escape'),
        say: 'Rahbar kolonkani sozlaydi: yoqilgʻi, boshlangʻich hisoblagich va qaysi rezervuardan olishi',
        hold: 5000,
      },
      {
        say: 'Kolonka rezervuarga ulansa — sotilgan yoqilgʻi aynan shu rezervuardan ayiriladi',
        hold: 4600,
      },
    ],
  },
  {
    name: 'rezervuar',
    file: '04-rezervuar.webm',
    title: 'Rezervuar: hozirgi hajm, oʻlchov va 3D',
    url: '/rezervuar?demo=ega',
    steps: [
      { say: 'Rezervuar: har bir rezervuarning hozirgi hajmi va toʻlganlik foizi', hold: 4400 },
      {
        act: clickButton(/AI-92 №1/, false),
        say: 'Rezervuarni tanlang — 3D modelda yoqilgʻi sathi koʻrinadi',
        hold: 4800,
      },
      {
        act: scrollBy(420),
        say: 'Hozirgi hajm = oxirgi oʻlchov + undan keyin kelgani − undan keyin sotilgani',
        hold: 5200,
      },
      {
        act: scrollToText('Oʻlchovlar'),
        say: 'Oʻlchov kiritish: sath yoki bosim — hajm oʻzi hisoblanadi',
        hold: 4400,
      },
    ],
  },
  {
    name: 'qabul',
    file: '05-qabul.webm',
    title: 'Yoqilgʻi qabuli: kelgan yoqilgʻini kiritish',
    url: '/yoqilgi-qabuli?demo=ega',
    steps: [
      { say: 'Yoqilgʻi qabuli: kelgan har bir yoqilgʻi shu yerda yoziladi', hold: 4000 },
      {
        act: clickButton('Qabul qoʻshish'),
        say: '«Qabul qoʻshish»: tur, miqdor, xarid narxi va qaysi rezervuarga quyilgani',
        hold: 5400,
      },
      {
        act: press('Escape'),
        say: 'Yoqilgʻi rezervuarga qoʻshiladi, xarid narxi esa foyda hisobida (FIFO) ishlatiladi',
        hold: 5000,
      },
    ],
  },
  {
    name: 'nasiya',
    file: '06-nasiya.webm',
    title: 'Nasiya: qarzga berish va qaytarish',
    url: '/nasiya?demo=ega',
    steps: [
      { say: 'Nasiya: kimda qancha qarz borligi bir qarashda', hold: 4000 },
      {
        act: clickButton('Qarzi bor'),
        say: 'Saralash: qarzi bor yoki muddati oʻtgan mijozlar',
        hold: 4000,
      },
      {
        act: clickButton('Hammasi'),
        say: '«Berish» — qarzga yoqilgʻi, «Toʻlov» — qarz qaytdi. Naqd qaytgani kassaga qoʻshiladi',
        hold: 5400,
      },
    ],
  },
  {
    name: 'terminal',
    file: '07-terminal.webm',
    title: 'Terminal: karta toʻlovlari va bank',
    url: '/terminal?demo=ega',
    steps: [
      { say: 'Terminal: karta va QR toʻlovlar banklar boʻyicha', hold: 4000 },
      {
        act: scrollToText('Kunma-kun'),
        say: 'Har kuni Z-hisobotni kiriting va bankdan pul tushganini belgilang',
        hold: 4800,
      },
      {
        say: 'Toʻlangan va bankdan kelgan pul farqi — bank komissiyasi, u foydadan ayiriladi',
        hold: 4800,
      },
    ],
  },
  {
    name: 'rahbar',
    file: '08-rahbar.webm',
    title: 'Rahbar paneli: foyda va asosiy raqamlar',
    url: '/rahbar?demo=ega',
    steps: [
      { say: 'Rahbar paneli: tushum, chiqim va foyda tanlangan davr uchun', hold: 4200 },
      { act: clickButton('30 kun'), say: 'Davrni tanlang: 7 kun, 30 kun, oy yoki yil', hold: 4000 },
      {
        act: scrollToText('Foyda qanday hosil boʻldi'),
        say: '«Foyda qanday hosil boʻldi»: savdodan tannarx (FIFO) va xarajatlar ayiriladi',
        hold: 5200,
      },
      {
        act: scrollToText('Yoqilgʻi boʻyicha foyda'),
        say: 'Har bir yoqilgʻi turi qancha foyda keltirgani',
        hold: 4000,
      },
    ],
  },
  {
    name: 'kunlik',
    file: '09-kunlik.webm',
    title: 'Kunlik hisobot: kun yakuni va kassa',
    url: '/kunlik-hisobot?demo=ega',
    steps: [
      { say: 'Kunlik hisobot: tanlangan kunning savdosi, kirimi va xarajati', hold: 4200 },
      {
        act: scrollToText('Kassa sxemasi'),
        say: 'Kassa sxemasi: kun boshidagi qoldiqdan kun oxirigacha naqd pul qanday oʻzgargani',
        hold: 5400,
      },
      {
        act: scrollToText('Kun tekshiruvi'),
        say: 'Kun tekshiruvi: farq va ogohlantirishlar. Hammasi toʻgʻri boʻlsa — «Kunni yopish»',
        hold: 5000,
      },
    ],
  },
  {
    name: 'hisob',
    file: '10-hisob-markazi.webm',
    title: 'Hisob markazi: hisob qanday bogʻlangan',
    url: '/hisob-markazi?demo=ega',
    steps: [
      { say: 'Hisob markazi: hisob toʻgʻriligi bir qarashda — umumiy natija yuqorida', hold: 4400 },
      {
        act: scrollToText('Hisoblash sxemasi'),
        say: 'Sxema: manbalar (kim kiritadi) → hisob → panellar (qayerda koʻrinadi)',
        hold: 5400,
      },
      {
        act: scrollToText('Formulalar'),
        say: 'Formulalar raqamlar bilan: sahifa oʻzi qoʻshib chiqadi va «mos» deb tasdiqlaydi',
        hold: 5400,
      },
      {
        act: scrollToText('Tekshiruvlar'),
        say: 'Tekshiruvlar: sariq yoki qizil boʻlsa — «Tuzatish» kerakli boʻlimni ochadi',
        hold: 5000,
      },
    ],
  },
  {
    name: 'reports',
    file: '11-hisobotlar.webm',
    title: 'Hisobotlar: davr boʻyicha tahlil',
    url: '/reports?demo=ega',
    steps: [
      { say: 'Hisobotlar: davr boʻyicha savdo, kirim va chiqim', hold: 4000 },
      { act: clickButton('Oy'), say: 'Davrni tanlang: bugun, hafta, oy yoki yil', hold: 4000 },
      {
        act: scrollToText('Kirim va chiqim'),
        say: 'Grafiklar: yoqilgʻi savdosi, kirim-chiqim va xarajatlar tarkibi',
        hold: 4800,
      },
      {
        act: scrollTop,
        say: 'PDF yoki Excel tugmasi bilan hisobotni yuklab oling',
        hold: 4000,
      },
    ],
  },
]

// Sahifa to'liq chiqquncha kutadi (dev server birinchi marta sekin yuklaydi)
async function openReady(page, url) {
  await page.goto(BASE + url, { waitUntil: 'load', timeout: 180_000 })
  await page.waitForFunction(() => document.querySelector('main h1') !== null, null, { timeout: 180_000 })
  await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => undefined)
  // "Yuklanmoqda" kulrang bloklari yo'qolguncha
  await page
    .waitForFunction(() => document.querySelectorAll('main .animate-pulse').length === 0, null, {
      timeout: 60_000,
      polling: 500,
    })
    .catch(() => console.warn('  skeleton qoldi:', url))
}

async function recordClip(context, clip) {
  const page = await context.newPage()
  await openReady(page, clip.url)
  await page.waitForTimeout(2500)
  const cdp = await context.newCDPSession(page)
  const frames = []
  const captions = []
  const clicks = []
  let t0 = Date.now()
  cdp.on('Page.screencastFrame', (event) => {
    frames.push({ t: Date.now() - t0, data: event.data })
    cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => undefined)
  })
  await cdp.send('Page.startScreencast', {
    format: 'jpeg',
    quality: 78,
    maxWidth: W,
    maxHeight: H,
    everyNthFrame: 1,
  })
  t0 = Date.now()
  const click = async (locator) => {
    const box = await locator.boundingBox().catch(() => null)
    if (box) clicks.push({ t: Date.now() - t0, x: box.x + box.width / 2, y: box.y + box.height / 2 })
    await page.waitForTimeout(350)
    await locator.click({ timeout: 4000 }).catch((error) => console.warn('  click failed:', error.message.split('\n')[0]))
  }
  for (const step of clip.steps) {
    // Izoh harakat tugagach chiqadi (ekran surilib bo'lgach)
    const settle = step.act ? 650 : 0
    if (step.act) {
      await step.act({ page, click })
      await page.waitForTimeout(settle)
    }
    captions.push({ t: Date.now() - t0, text: step.say })
    await page.waitForTimeout(Math.max(1500, (step.hold ?? 4000) - settle) + 400)
  }
  const duration = Date.now() - t0
  await cdp.send('Page.stopScreencast')
  await page.close()
  return { frames, captions, clicks, duration }
}

async function composeInPage(o) {
  const canvas = document.querySelector('canvas')
  const ctx = canvas.getContext('2d')
  const imgs = []
  for (const frame of window.__frames) {
    const img = new Image()
    img.src = 'data:image/jpeg;base64,' + frame.data
    await img.decode()
    imgs.push({ t: frame.t, img })
  }
  const total = o.INTRO + o.duration + o.OUTRO
  const font = (weight, size) => `${weight} ${size}px "Segoe UI", system-ui, sans-serif`
  const rounded = (x, y, w, h, r) => {
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
  }
  const wrap = (text, max) => {
    const words = text.split(' ')
    const lines = []
    let line = ''
    for (const word of words) {
      const next = line ? line + ' ' + word : word
      if (ctx.measureText(next).width > max && line) {
        lines.push(line)
        line = word
      } else line = next
    }
    if (line) lines.push(line)
    return lines
  }
  const drawIntro = (t) => {
    const g = ctx.createLinearGradient(0, 0, o.W, o.H)
    g.addColorStop(0, '#0b1220')
    g.addColorStop(1, '#173d9e')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, o.W, o.H)
    const alpha = Math.min(1, t / 400)
    ctx.globalAlpha = alpha
    ctx.fillStyle = '#93c5fd'
    ctx.font = font(600, 26)
    ctx.textAlign = 'center'
    ctx.fillText('Zapravka Manager · Video qoʻllanma', o.W / 2, o.H / 2 - 90)
    ctx.fillStyle = '#2357e0'
    rounded(o.W / 2 - 60, o.H / 2 - 62, 120, 44, 22)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = font(700, 24)
    ctx.fillText(`${o.number} / ${o.count}`, o.W / 2, o.H / 2 - 32)
    ctx.font = font(700, 44)
    const lines = wrap(o.title, o.W - 200)
    lines.forEach((line, i) => ctx.fillText(line, o.W / 2, o.H / 2 + 40 + i * 54))
    ctx.globalAlpha = 1
    ctx.textAlign = 'left'
  }
  const drawFrame = (t) => {
    let current = imgs[0]
    for (const f of imgs) {
      if (f.t <= t) current = f
      else break
    }
    if (current) ctx.drawImage(current.img, 0, 0, o.W, o.H)
    else {
      ctx.fillStyle = '#0b1220'
      ctx.fillRect(0, 0, o.W, o.H)
    }
    // Bosilgan joy — ko'k doira
    for (const c of o.clicks) {
      const d = t - c.t
      if (d < 0 || d > 900) continue
      const k = d / 900
      ctx.beginPath()
      ctx.arc(c.x, c.y, 14 + k * 40, 0, Math.PI * 2)
      ctx.fillStyle = `rgba(35,87,224,${0.28 * (1 - k)})`
      ctx.fill()
      ctx.lineWidth = 5
      ctx.strokeStyle = `rgba(35,87,224,${1 - k})`
      ctx.stroke()
    }
    // Bo'lim belgisi (yuqori chapda)
    ctx.font = font(700, 19)
    const label = `${o.number}/${o.count} · ${o.short}`
    const lw = ctx.measureText(label).width + 30
    ctx.fillStyle = 'rgba(35,87,224,0.95)'
    rounded(12, 10, lw, 38, 19)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.fillText(label, 27, 36)
    // Izoh (pastda)
    let caption = null
    for (const c of o.captions) if (c.t <= t) caption = c
    if (caption) {
      const fade = Math.min(1, (t - caption.t) / 250)
      ctx.font = font(600, 28)
      const lines = wrap(caption.text, 1040)
      const boxW = Math.min(1120, Math.max(...lines.map((l) => ctx.measureText(l).width)) + 56)
      const boxH = lines.length * 38 + 28
      const x = (o.W - boxW) / 2
      const y = o.H - boxH - 26
      ctx.globalAlpha = fade
      ctx.fillStyle = 'rgba(11,18,32,0.88)'
      rounded(x, y, boxW, boxH, 14)
      ctx.fill()
      ctx.fillStyle = '#2357e0'
      rounded(x, y, 8, boxH, 4)
      ctx.fill()
      ctx.fillStyle = '#ffffff'
      ctx.textAlign = 'center'
      lines.forEach((line, i) => ctx.fillText(line, o.W / 2 + 4, y + 42 + i * 38))
      ctx.textAlign = 'left'
      ctx.globalAlpha = 1
    }
  }
  // Kadr-kadr kodlash (WebCodecs): real vaqtga bog'liq emas, kadr tushib qolmaydi
  const FPS = 25
  const muxer = new WebMMuxer.Muxer({
    target: new WebMMuxer.ArrayBufferTarget(),
    video: { codec: 'V_VP9', width: o.W, height: o.H, frameRate: FPS },
  })
  const encoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (error) => {
      throw error
    },
  })
  encoder.configure({
    codec: 'vp09.00.10.08',
    width: o.W,
    height: o.H,
    bitrate: o.bitrate,
    framerate: FPS,
    latencyMode: 'quality',
  })
  const count = Math.ceil((total / 1000) * FPS)
  for (let i = 0; i < count; i++) {
    const t = (i * 1000) / FPS
    if (t < o.INTRO) drawIntro(t)
    else drawFrame(Math.min(t - o.INTRO, o.duration))
    const frame = new VideoFrame(canvas, { timestamp: Math.round(t * 1000), duration: Math.round(1e6 / FPS) })
    encoder.encode(frame, { keyFrame: i % (FPS * 8) === 0 })
    frame.close()
    if (encoder.encodeQueueSize > 8) await new Promise((resolve) => setTimeout(resolve, 5))
  }
  await encoder.flush()
  muxer.finalize()
  const blob = new Blob([muxer.target.buffer], { type: 'video/webm' })
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000))
  }
  return btoa(binary)
}

async function compose(browser, clip, rec, number, count) {
  const context = await browser.newContext({ viewport: { width: W, height: H } })
  const page = await context.newPage()
  // localhost — xavfsiz sahifa (WebCodecs faqat shunda ishlaydi)
  await page.route('http://localhost:5999/compose', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<html><body style="margin:0;background:#000"><canvas width="${W}" height="${H}"></canvas></body></html>`,
    }),
  )
  await page.goto('http://localhost:5999/compose')
  await page.addScriptTag({ path: require.resolve('webm-muxer') })
  await page.evaluate(() => {
    window.__frames = []
  })
  for (let i = 0; i < rec.frames.length; i += 25) {
    await page.evaluate((chunk) => window.__frames.push(...chunk), rec.frames.slice(i, i + 25))
  }
  const short = clip.title.split(':')[0]
  const base64 = await page.evaluate(composeInPage, {
    captions: rec.captions,
    clicks: rec.clicks,
    duration: rec.duration,
    title: clip.title,
    short,
    number,
    count,
    W,
    H,
    INTRO: 1800,
    OUTRO: 700,
    bitrate: BITRATE,
  })
  await context.close()
  const target = path.join(OUT, clip.file)
  fs.writeFileSync(target, Buffer.from(base64, 'base64'))
  return fs.statSync(target).size
}

const wanted = process.argv.slice(2)
fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
})
const context = await browser.newContext({
  viewport: { width: W, height: H },
  deviceScaleFactor: 1,
  locale: 'uz-UZ',
  colorScheme: 'light',
})
// Bir marta ochib qo'yamiz — Vite modullarni tayyorlab oladi (birinchi klip sekin yuklanmasin)
// Ogohlantirish oynachasi (masalan "AI-92 tugayapti!") videoda kadrni to'smasin
await context.addInitScript(() => {
  const style = document.createElement('style')
  style.textContent = 'div[role="status"].fixed { display: none !important; }'
  document.addEventListener('DOMContentLoaded', () => document.head.appendChild(style))
})
// Har bir sahifani bir marta ochib chiqamiz — Vite modullarni tayyorlab oladi
const warm = await context.newPage()
for (const clip of CLIPS) {
  if (wanted.length && !wanted.includes(clip.name)) continue
  const started = Date.now()
  await openReady(warm, clip.url)
  console.log(`isitildi ${clip.url}: ${((Date.now() - started) / 1000).toFixed(1)} s`)
}
await warm.close()

for (const [index, clip] of CLIPS.entries()) {
  if (wanted.length && !wanted.includes(clip.name)) continue
  const started = Date.now()
  const rec = await recordClip(context, clip)
  if (DUMP) {
    const dir = path.join(ROOT, 'node_modules/.guide-frames', clip.name)
    fs.mkdirSync(dir, { recursive: true })
    const pick = [0.15, 0.4, 0.6, 0.85].map((k) => rec.frames[Math.floor(rec.frames.length * k)]).filter(Boolean)
    pick.forEach((frame, i) => fs.writeFileSync(path.join(dir, `${i}.jpg`), Buffer.from(frame.data, 'base64')))
  }
  const size = await compose(browser, clip, rec, index + 1, CLIPS.length)
  console.log(`${clip.file}: ${rec.frames.length} kadr, ${(rec.duration / 1000).toFixed(1)} s, ${(size / 1024).toFixed(0)} KB, ${((Date.now() - started) / 1000).toFixed(0)} s`)
}
await browser.close()
