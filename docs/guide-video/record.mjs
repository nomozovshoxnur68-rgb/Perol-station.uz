// Qo'llanma videolarini yozish (docs/guide-video.md): namuna saytni (Vite dev, ?demo=...) Chrome'da
// ochadi, clips.mjs dagi ssenariy bo'yicha harakat qiladi, ekranni kadrma-kadr oladi va ustiga o'zbekcha
// ovoz, izoh, sichqoncha hamda yoritilgan joyni qo'shib WebM (VP9 + Opus) yasaydi.
//   node record.mjs [klip kalitlari...]          — yozish
//   node record.mjs --voice [klip kalitlari...]  — faqat ovozlarni tayyorlash
//   node record.mjs --check [klip kalitlari...]  — faqat joylar topilishini tekshirish (tez)
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { CLIPS } from './clips.mjs'

const require = createRequire(import.meta.url)
const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '../..')
const OUT = path.join(ROOT, 'public/guide')
const STEPS_FILE = path.join(ROOT, 'src/features/qollanma/steps.json')
const WORK = path.join(ROOT, 'node_modules/.guide')
const BASE = process.env.GUIDE_URL || 'http://localhost:5173'
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const W = 1280
const H = 720
const VIEW = 632 // sahifa balandligi; pastdagi 88 px — izoh yozuvi uchun
const RATE = 48000
const SCROLL_SHOTS = 7 // surilish shuncha oraliq suratda ko'rsatiladi
const GAP = 450 // qadamlar orasidagi jimlik, ms

const args = process.argv.slice(2)
const CHECK = args.includes('--check')
const wanted = args.filter((arg) => !arg.startsWith('--'))
const unknown = wanted.filter((key) => !CLIPS.some((clip) => clip.key === key))
if (unknown.length) throw new Error(`Bunday klip yo'q: ${unknown.join(', ')}`)
const clips = CLIPS.filter((clip) => wanted.length === 0 || wanted.includes(clip.key))

// ——— Ovoz ———
const intro = (clip) => clip.title.replace(':', '.') + '.'
const voiceFile = (text) => {
  const code = fs.readFileSync(path.join(HERE, 'voice.py'))
  const hash = createHash('sha1').update(code).update(text).digest('hex').slice(0, 16)
  return path.join(WORK, 'voice', `${hash}.wav`)
}
/** WAV (48 kHz, mono, 16 bit) → { pcm, ms } */
const readVoice = (text) => {
  const pcm = fs.readFileSync(voiceFile(text)).subarray(44)
  return { pcm, ms: (pcm.length / 2 / RATE) * 1000 }
}
function makeVoices() {
  fs.mkdirSync(path.join(WORK, 'voice'), { recursive: true })
  const texts = clips.flatMap((clip) => [intro(clip), ...clip.steps.map((step) => step.say)])
  const jobs = [...new Set(texts)]
    .map((text) => ({ text, out: voiceFile(text) }))
    .filter((job) => !fs.existsSync(job.out))
  if (jobs.length === 0) return
  const { GUIDE_PYTHON, GUIDE_VOICE_MODEL } = process.env
  if (!GUIDE_PYTHON || !GUIDE_VOICE_MODEL)
    throw new Error('GUIDE_PYTHON va GUIDE_VOICE_MODEL kerak (docs/guide-video.md)')
  const list = path.join(WORK, `voice-${process.pid}.json`)
  fs.writeFileSync(list, JSON.stringify(jobs))
  execFileSync(GUIDE_PYTHON, [path.join(HERE, 'voice.py'), GUIDE_VOICE_MODEL, list], {
    stdio: ['ignore', 'inherit', 'ignore'],
  })
}

// ——— Sahifadagi joylar ———
const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const DIALOG = '.modal, .drawer, [role="dialog"]'
async function locate(page, spec) {
  const [, kind, body] = /^(\w+)=([\s\S]*)$/.exec(spec)
  const [value, index = '0'] = body.split('|')
  const dialog = page.locator(DIALOG).filter({ visible: true }).last()
  const scope = kind !== 'nav' && (await dialog.count()) > 0 ? dialog : page.locator('body')
  const main = (await dialog.count()) > 0 ? dialog : page.locator('main').last()
  const visible = (locator) => locator.filter({ visible: true }).nth(Number(index))
  const exact = { exact: true }
  switch (kind) {
    case 'btn':
    case 'btnx': {
      const by = (role) => main.getByRole(role, { name: value, ...(kind === 'btnx' ? exact : {}) })
      return visible(by('button').or(by('tab')).or(by('radio')).or(by('link')))
    }
    case 'label':
      return visible(scope.getByLabel(value))
    case 'ph':
      return visible(
        value === '0' ? main.getByPlaceholder('0', exact) : main.getByPlaceholder(value),
      )
    case 'nav':
      return visible(page.locator('aside, nav').getByRole('link', { name: value }))
    case 'css':
      return visible(page.locator(value))
    case 'row':
    case 'text': {
      // Yozuv turgan kichik karta (raqami bilan): chegarasi yoki foni bor eng yaqin ota-element
      const text = visible(main.getByText(value))
      await text.waitFor({ state: 'visible', timeout: 12_000 })
      await text.evaluate((el, row) => {
        document
          .querySelectorAll('[data-guide]')
          .forEach((old) => old.removeAttribute('data-guide'))
        let found = el
        for (let node = el; node && node.tagName !== 'MAIN'; node = node.parentElement) {
          const style = getComputedStyle(node)
          const rect = node.getBoundingClientRect()
          if (rect.height > 330) break
          const framed =
            parseFloat(style.borderLeftWidth) > 0 || parseFloat(style.borderRightWidth) > 0
          const filled =
            style.backgroundImage !== 'none' ||
            !/, 0\)$|\/ 0\)$|transparent/.test(style.backgroundColor)
          if (rect.height < 56 || rect.width < 110 || !(framed || filled)) continue
          found = node
          break
        }
        // row — shu kartaning yonidagilari bilan butun qatori
        for (let node = found; row && node; node = node.parentElement) {
          if (node.parentElement.getBoundingClientRect().height > 330) break
          found = node.parentElement
          if (found.children.length > 1) break
        }
        found.setAttribute('data-guide', '')
      }, kind === 'row')
      return page.locator('[data-guide]')
    }
    case 'head':
      // Sahifa sarlavhasi izohi bilan
      await page
        .locator('main h1')
        .first()
        .evaluate((el) => {
          document
            .querySelectorAll('[data-guide]')
            .forEach((old) => old.removeAttribute('data-guide'))
          let found = el
          while (found.parentElement.getBoundingClientRect().height <= 130)
            found = found.parentElement
          found.setAttribute('data-guide', '')
        })
      return page.locator('[data-guide]')
    case 'card': {
      // Avval aynan shu sarlavha, bo'lmasa ichida shu so'z bori
      const titles = main.locator('h1,h2,h3,h4,.section-title,strong')
      const same = titles.filter({
        visible: true,
        hasText: new RegExp(`^\\s*${escape(value)}\\s*$`),
      })
      const heading =
        (await same.count()) > 0
          ? same.nth(Number(index))
          : visible(titles.filter({ hasText: value }))
      const box = heading.locator(
        'xpath=ancestor::*[self::section or self::article or contains(concat(" ",@class," ")," card ")][1]',
      )
      return (await box.count()) > 0 ? box.first() : heading
    }
    default:
      throw new Error(`Noma'lum joy turi: ${spec}`)
  }
}

/**
 * Joyni ko'rinadigan qilib suradi va ekrandagi chegarasini qaytaradi.
 * scene bo'lsa (yozish paytida), surilish oraliq suratlar bilan silliq ko'rsatiladi.
 */
async function boxOf(page, spec, scene) {
  const locator = await locate(page, spec)
  await locator.waitFor({ state: 'visible', timeout: 12_000 })
  const moved = await locator.evaluate((el, view) => {
    const rect = el.getBoundingClientRect()
    const inside = rect.top >= 56 && rect.bottom <= view - 8
    if (inside || getComputedStyle(el).position === 'fixed') return false
    const boxes = [document.scrollingElement]
    for (let node = el.parentElement; node; node = node.parentElement) boxes.push(node)
    const from = boxes.map((node) => node.scrollTop)
    const tall = rect.height > view - 90
    // Oyna ichida — oynaning o'zi suriladi; sahifada — tepadagi panel ostida qolmasin
    if (el.closest('.modal, .drawer, [role="dialog"], aside, nav')) {
      if (el.matches('.modal, .drawer, [role="dialog"], aside, nav')) return false
      el.scrollIntoView({ behavior: 'instant', block: tall ? 'start' : 'center' })
    } else {
      const top = tall ? rect.top - 72 : rect.top - Math.max(72, (view - rect.height) / 2)
      window.scrollBy({ top, behavior: 'instant' })
    }
    window.guideScroll = boxes
      .map((node, i) => ({ node, from: from[i], to: node.scrollTop }))
      .filter((item) => item.from !== item.to)
    return window.guideScroll.length > 0
  }, VIEW)
  if (moved && scene) {
    scene.events.boxes.push({ t: scene.t, box: null })
    for (let i = 1; i <= SCROLL_SHOTS; i++) {
      const part = 1 - (1 - i / SCROLL_SHOTS) ** 2
      await page.evaluate((k) => {
        for (const { node, from, to } of window.guideScroll)
          node.scrollTo({ top: from + (to - from) * k, behavior: 'instant' })
      }, part)
      scene.t += 66
      await scene.shot()
    }
  }
  if (moved) {
    await settle(page)
    await scene?.shot()
  }
  const box = await locator.boundingBox()
  if (!box) return null
  const x = Math.max(4, box.x - 6)
  const y = Math.max(4, box.y - 6)
  const right = Math.min(W - 4, box.x + box.width + 6)
  const bottom = Math.min(VIEW - 4, box.y + box.height + 6)
  return right - x > 8 && bottom - y > 8 ? { x, y, w: right - x, h: bottom - y } : null
}

/** Sahifa tinchiguncha kutadi: yuklanish belgisi yo'q va matn o'zgarmayapti */
async function settle(page, quiet = 400) {
  await page.evaluate(async (quiet) => {
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
    const busy = () =>
      document.querySelector('.animate-spin, main .animate-pulse, main .skel') !== null
    const look = () => document.body.innerText + window.scrollY
    let last = look()
    let since = performance.now()
    const end = since + 40_000
    while (performance.now() - since < quiet && performance.now() < end) {
      await wait(100)
      const next = look()
      if (busy() || next !== last) since = performance.now()
      last = next
    }
  }, quiet)
}

async function openReady(page, url) {
  await page.goto(BASE + url, { waitUntil: 'load', timeout: 180_000 })
  await page.locator('main h1').first().waitFor({ timeout: 180_000 })
  await settle(page, 2500)
  // 3D ko'rinish sekin chiqadi — birinchi kadr qora bo'lib qolmasin
  if ((await page.locator('main canvas').count()) > 0) await page.waitForTimeout(6000)
}

/** Bitta qadamning harakatlari: sichqoncha boradi, bosadi yoki yozadi */
async function act(page, actions, scene) {
  for (const [kind, target, text] of actions) {
    if (kind === 'key') {
      await page.keyboard.press(target)
      await settle(page)
      if (scene) scene.t += 300
      await scene?.shot()
      continue
    }
    const box = await boxOf(page, target, scene)
    const locator = await locate(page, target)
    if (scene && box) {
      scene.events.moves.push({ t: scene.t, x: box.x + box.w / 2, y: box.y + box.h / 2 })
      scene.t += 750
    }
    await locator.click({ timeout: 12_000 })
    await settle(page)
    await scene?.shot()
    if (kind === 'type') {
      await locator.fill('')
      for (const letter of text) {
        await locator.pressSequentially(letter)
        if (scene) scene.t += 80
        await scene?.shot()
      }
      await settle(page)
      await scene?.shot()
    }
    if (scene) scene.t += 500
  }
}

async function recordClip(context, clip) {
  const page = await context.newPage()
  const dir = path.join(WORK, 'frames', clip.key)
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  const problems = []
  const run = async (step, scene) => {
    try {
      await act(page, step.do, scene)
      return await boxOf(page, step.at, scene)
    } catch (error) {
      problems.push(`${step.say.slice(0, 40)}… → ${error.message.split('\n')[0]}`)
      return null
    }
  }
  try {
    await openReady(page, clip.url)
    if (CHECK) {
      for (const [index, step] of clip.steps.entries()) {
        const box = await run(step)
        if (!box) problems.push(`yoritilmadi: ${step.at}`)
        await page.evaluate((b) => {
          document.querySelector('#guide-mark')?.remove()
          if (!b) return
          const mark = document.createElement('div')
          mark.id = 'guide-mark'
          mark.style.cssText = `position:fixed;z-index:99999;pointer-events:none;border:4px solid #ff0;left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px`
          document.body.append(mark)
        }, box)
        await page.screenshot({
          path: path.join(dir, `check-${index}.jpg`),
          type: 'jpeg',
          quality: 60,
        })
      }
      return { problems }
    }

    // Vaqt haqiqiy emas, hisoblab boriladi: har bir kadr sahifa tayyor bo'lgach olinadi, shuning
    // uchun sekin kompyuterda ham video bir xil chiqadi
    const events = { captions: [], boxes: [], moves: [] }
    const frames = []
    const scene = {
      t: 0,
      events,
      shot: async () => {
        const file = path.join(dir, `${frames.length}.jpg`)
        await page.screenshot({ path: file, type: 'jpeg', quality: 88 })
        frames.push({ t: scene.t, file })
      },
    }
    await scene.shot()
    for (const step of clip.steps) {
      const start = scene.t
      const { ms } = readVoice(step.say)
      events.captions.push({ t: start, text: step.say, ms })
      if (step.do.length) events.boxes.push({ t: start, box: null })
      const box = await run(step, scene)
      events.boxes.push({ t: scene.t, box })
      scene.t = Math.max(scene.t + 900, start + ms + GAP)
    }
    return { frames, ...events, duration: scene.t, problems }
  } finally {
    await page.close()
  }
}

// ——— Video yig'ish (sahifa ichida: canvas + WebCodecs) ———
async function composeInPage(o) {
  const canvas = document.querySelector('canvas')
  const ctx = canvas.getContext('2d', { alpha: false })
  const FPS = 15
  const total = o.intro + o.duration + 500
  const font = (weight, size) => `${weight} ${size}px "Segoe UI", system-ui, sans-serif`
  const rounded = (x, y, w, h, r) => {
    ctx.beginPath()
    ctx.roundRect(x, y, w, h, r)
  }
  const wrap = (text, max) => {
    const lines = ['']
    for (const word of text.split(' ')) {
      const next = `${lines.at(-1)} ${word}`.trim()
      if (ctx.measureText(next).width > max) lines.push(word)
      else lines[lines.length - 1] = next
    }
    return lines
  }
  const last = (list, t) => list.findLast((item) => item.t <= t)

  const drawIntro = (t) => {
    ctx.fillStyle = '#0f0f0f'
    ctx.fillRect(0, 0, o.W, o.H)
    const glow = ctx.createRadialGradient(o.W / 2, 0, 0, o.W / 2, 0, 700)
    glow.addColorStop(0, 'rgba(62,207,142,0.28)')
    glow.addColorStop(1, 'rgba(62,207,142,0)')
    ctx.fillStyle = glow
    ctx.fillRect(0, 0, o.W, o.H)
    ctx.globalAlpha = Math.min(1, t / 400)
    ctx.textAlign = 'center'
    ctx.fillStyle = '#3ecf8e'
    ctx.font = font(600, 24)
    ctx.fillText('Zapravka Manager · Video qoʻllanma', o.W / 2, 270)
    ctx.fillStyle = '#ffffff'
    ctx.font = font(700, 46)
    wrap(o.title, o.W - 220).forEach((line, i) => ctx.fillText(line, o.W / 2, 350 + i * 58))
    ctx.globalAlpha = 1
    ctx.textAlign = 'left'
  }

  let shown = null
  let image = null
  const drawFrame = (t) => {
    ctx.fillStyle = '#0f0f0f'
    ctx.fillRect(0, 0, o.W, o.H)
    if (image) ctx.drawImage(image, 0, 0, o.W, o.VIEW)
    const mark = last(o.boxes, t)
    if (mark?.box) {
      const { x, y, w, h } = mark.box
      const k = Math.min(1, (t - mark.t) / 300)
      // Kichik joy ko'rsatilsa, atrofi qorayadi (birdan: sekin qoraysa, fayl bir necha baravar kattalashadi)
      if (w * h < o.W * o.VIEW * 0.6) {
        ctx.fillStyle = `rgba(0,0,0,0.42)`
        ctx.beginPath()
        ctx.rect(0, 0, o.W, o.VIEW)
        ctx.roundRect(x, y, w, h, 10)
        ctx.fill('evenodd')
      }
      ctx.globalAlpha = k
      ctx.strokeStyle = '#3ecf8e'
      ctx.lineWidth = 3
      rounded(x, y, w, h, 10)
      ctx.stroke()
      ctx.globalAlpha = 1
    }
    // Sichqoncha: bosiladigan joyga silliq boradi, bosilganda halqa chiqadi
    const move = last(o.moves, t)
    if (move) {
      const from = o.moves[o.moves.indexOf(move) - 1] ?? { x: o.W / 2, y: o.VIEW / 2 }
      const p = Math.min(1, (t - move.t) / 550)
      const ease = 1 - (1 - p) ** 3
      const x = from.x + (move.x - from.x) * ease
      const y = from.y + (move.y - from.y) * ease
      const ring = (t - move.t - 600) / 600
      if (ring > 0 && ring < 1) {
        ctx.strokeStyle = `rgba(62,207,142,${1 - ring})`
        ctx.lineWidth = 4
        ctx.beginPath()
        ctx.arc(x, y, 10 + ring * 28, 0, Math.PI * 2)
        ctx.stroke()
      }
      if (t - move.t < 2200) {
        ctx.save()
        ctx.translate(x, y)
        ctx.scale(1.5, 1.5)
        ctx.fillStyle = '#ffffff'
        ctx.strokeStyle = '#000000'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        for (const [px, py] of [
          [0, 0],
          [0, 16],
          [4, 12.5],
          [6.8, 18.5],
          [9.4, 17.3],
          [6.7, 11.5],
          [12, 11],
        ])
          ctx.lineTo(px, py)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
        ctx.restore()
      }
    }
    // Izoh: uzun matn ovozga mos bo'lib ikki qatordan almashadi
    ctx.fillStyle = '#0f0f0f'
    ctx.fillRect(0, o.VIEW, o.W, o.H - o.VIEW)
    ctx.fillStyle = '#3ecf8e'
    ctx.fillRect(0, o.VIEW, o.W * Math.min(1, t / o.duration), 3)
    const caption = last(o.captions, t)
    if (caption) {
      ctx.font = font(600, 25)
      const lines = wrap(caption.text, o.W - 120)
      const pages = Math.ceil(lines.length / 2)
      // Sahifalar matn uzunligiga qarab almashadi
      const length = lines.join('').length
      let spent = 0
      let page = 0
      for (let i = 0; i < pages - 1; i++) {
        spent += lines.slice(i * 2, i * 2 + 2).join('').length
        if (t - caption.t > (caption.ms * spent) / length) page = i + 1
      }
      const part = lines.slice(page * 2, page * 2 + 2)
      ctx.fillStyle = '#ffffff'
      ctx.textAlign = 'center'
      const top = o.VIEW + (part.length === 1 ? 54 : 38)
      part.forEach((line, i) => ctx.fillText(line, o.W / 2, top + i * 33))
      ctx.textAlign = 'left'
    }
  }
  const animating = (t) => {
    const near = (list, ms) => list.some((item) => t >= item.t && t - item.t < ms)
    return (
      near(o.boxes, 400) ||
      near(o.moves, 1300) ||
      near(
        o.moves.map((m) => ({ t: m.t + 2100 })),
        200,
      )
    )
  }

  const muxer = new WebMMuxer.Muxer({
    target: new WebMMuxer.ArrayBufferTarget(),
    video: { codec: 'V_VP9', width: o.W, height: o.H, frameRate: FPS },
    audio: { codec: 'A_OPUS', sampleRate: o.RATE, numberOfChannels: 1 },
  })
  let failure = null
  const error = (e) => (failure = e)
  const audio = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error })
  audio.configure({ codec: 'opus', sampleRate: o.RATE, numberOfChannels: 1, bitrate: 40_000 })
  const raw = Uint8Array.from(atob(await window.guideAudio()), (c) => c.charCodeAt(0))
  const pcm = new Int16Array(raw.buffer)
  for (let i = 0; i < pcm.length; i += o.RATE) {
    const part = pcm.slice(i, i + o.RATE)
    const data = new AudioData({
      format: 's16',
      sampleRate: o.RATE,
      numberOfFrames: part.length,
      numberOfChannels: 1,
      timestamp: Math.round((i / o.RATE) * 1e6),
      data: part,
    })
    audio.encode(data)
    data.close()
  }
  await audio.flush()

  const video = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error })
  video.configure({
    codec: 'vp09.00.31.08',
    width: o.W,
    height: o.H,
    framerate: FPS,
    bitrateMode: 'quantizer',
    latencyMode: 'quality',
  })
  // O'zgarmagan kadr qayta yozilmaydi: fayl kichik, matn tiniq
  let previous = ''
  let written = -Infinity
  let key = -Infinity
  const count = Math.ceil((total / 1000) * FPS)
  for (let i = 0; i < count; i++) {
    if (failure) throw failure
    const ms = (i * 1000) / FPS
    const t = Math.min(ms - o.intro, o.duration)
    let state = `intro${Math.min(ms, 420)}`
    if (t >= 0) {
      const index = Math.max(
        0,
        o.frames.findLastIndex((frame) => frame <= t),
      )
      if (index !== shown) {
        shown = index
        image?.close()
        const bytes = Uint8Array.from(atob(await window.guideFrame(index)), (c) => c.charCodeAt(0))
        image = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }))
      }
      state = animating(t) ? `t${t}` : `${index}|${Math.floor(t / 500)}`
    }
    if (state === previous && i !== count - 1) continue
    previous = state
    if (t < 0) drawIntro(ms)
    else drawFrame(t)
    const frame = new VideoFrame(canvas, { timestamp: Math.round(ms * 1000) })
    const keyFrame = ms - key >= 15000
    if (keyFrame) key = ms
    video.encode(frame, { keyFrame, vp9: { quantizer: keyFrame ? 36 : 40 } })
    frame.close()
    written = ms
    while (video.encodeQueueSize > 4) await new Promise((resolve) => setTimeout(resolve, 4))
  }
  await video.flush()
  if (failure) throw failure
  muxer.finalize()
  const bytes = new Uint8Array(muxer.target.buffer)
  for (let i = 0; i < bytes.length; i += 0x60000) {
    let text = ''
    for (let j = i; j < Math.min(bytes.length, i + 0x60000); j += 0x8000)
      text += String.fromCharCode(
        ...bytes.subarray(j, Math.min(bytes.length, i + 0x60000, j + 0x8000)),
      )
    await window.guideWrite(btoa(text))
  }
  return written
}

async function compose(browser, clip, rec) {
  const title = readVoice(intro(clip))
  const introMs = Math.round(title.ms + 700)
  const pcm = Buffer.alloc(Math.ceil(((introMs + rec.duration + 500) / 1000) * RATE) * 2)
  const put = (voice, ms) => voice.pcm.copy(pcm, Math.round((ms / 1000) * RATE) * 2)
  put(title, 300)
  for (const caption of rec.captions) put(readVoice(caption.text), introMs + caption.t + 100)

  const context = await browser.newContext({ viewport: { width: W, height: H } })
  try {
    const page = await context.newPage()
    // localhost — xavfsiz sahifa (WebCodecs faqat shunda ishlaydi)
    await page.route('http://localhost:5999/compose', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<body style="margin:0"><canvas width="${W}" height="${H}"></canvas></body>`,
      }),
    )
    const target = path.join(OUT, `${clip.key}.webm`)
    const chunks = []
    await page.exposeFunction('guideFrame', (i) => fs.readFileSync(rec.frames[i].file, 'base64'))
    await page.exposeFunction('guideAudio', () => pcm.toString('base64'))
    await page.exposeFunction('guideWrite', (part) => void chunks.push(Buffer.from(part, 'base64')))
    await page.goto('http://localhost:5999/compose')
    await page.addScriptTag({ path: require.resolve('webm-muxer') })
    await page.evaluate(composeInPage, {
      captions: rec.captions,
      boxes: rec.boxes,
      moves: rec.moves,
      frames: rec.frames.map((frame) => frame.t),
      duration: rec.duration,
      intro: introMs,
      title: clip.title,
      W,
      H,
      VIEW,
      RATE,
    })
    fs.writeFileSync(target, Buffer.concat(chunks))
    // Saytdagi "Video matni": bosilsa, video o'sha joydan o'ynaydi
    const all = fs.existsSync(STEPS_FILE) ? JSON.parse(fs.readFileSync(STEPS_FILE, 'utf8')) : {}
    all[clip.key] = {
      seconds: Math.round((introMs + rec.duration) / 1000),
      steps: rec.captions.map((c) => ({ t: Math.round((introMs + c.t) / 100) / 10, text: c.text })),
    }
    const sorted = Object.fromEntries(
      CLIPS.filter((c) => all[c.key]).map((c) => [c.key, all[c.key]]),
    )
    fs.writeFileSync(STEPS_FILE, JSON.stringify(sorted, null, 2) + '\n')
    return fs.statSync(target).size
  } finally {
    await context.close()
  }
}

if (!CHECK) makeVoices()
if (args.includes('--voice')) process.exit(0)
fs.mkdirSync(OUT, { recursive: true })
const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
})
let failed = 0
for (const clip of clips) {
  const started = Date.now()
  const context = await browser.newContext({
    viewport: { width: W, height: VIEW },
    locale: 'uz-UZ',
    colorScheme: 'dark',
  })
  // Yozish paytida fayl o'zgarsa, Vite sahifani yangilab yubormasin
  await context.routeWebSocket(/.*/, () => undefined)
  // Ogohlantirish oynachasi (masalan "AI-92 tugayapti!") videoda kadrni to'smasin
  await context.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style')
      style.textContent = 'div[role="status"].fixed { display: none !important; }'
      document.head.append(style)
    })
  })
  try {
    const rec = await recordClip(context, clip)
    let line = `${clip.key}: `
    if (!CHECK && rec.problems.length === 0) {
      const size = await compose(browser, clip, rec)
      line += `${(rec.duration / 1000).toFixed(0)} s, ${(size / 1024).toFixed(0)} KB, `
    }
    if (rec.problems.length) {
      failed++
      line += `XATO\n  - ${rec.problems.join('\n  - ')}\n`
    }
    console.log(line + `(${((Date.now() - started) / 1000).toFixed(0)} s)`)
  } catch (error) {
    failed++
    console.log(`${clip.key}: XATO ${error.message.split('\n')[0]}`)
  }
  await context.close()
  if (!CHECK) fs.rmSync(path.join(WORK, 'frames', clip.key), { recursive: true, force: true })
}
await browser.close()
process.exitCode = failed ? 1 : 0
