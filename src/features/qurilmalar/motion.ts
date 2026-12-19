/**
 * Telefon-kamera: qachon suratga olish kerak (sof hisob, brauzersiz ham sinaladi).
 *
 * Har bir suratni AI o'qiydi va u pullik. Shuning uchun telefon videoni o'zi kuzatadi: ko'rinish
 * bo'sh holatidan o'zgargan VA qimirlamay turgan bo'lsa (mashina kelib to'xtadi) — bitta surat
 * olinadi. Raqam topilmasa, shu ko'rinish yana bir marta sinaladi va keyin kutiladi.
 */

/** Kichraytirilgan kadr (kulrang) */
export const FRAME_WIDTH = 64
export const FRAME_HEIGHT = 36
/** Nuqta shunchadan ko'p o'zgarsa — "boshqa" (0–255) */
const PIXEL_STEP = 24
/** Ko'rinishning shuncha qismi o'zgargan bo'lsa — yangi narsa bor */
const CHANGED = 0.07
/** Ikki kadr orasida shunchadan kam farq — qimirlamay turibdi */
const STILL = 0.025
/** Qimirlamay turgan kadrlar soni (kadr ~0.7 soniyada bir) */
const STILL_FRAMES = 3
/** Ketma-ket suratlar orasi: kamida 15 soniya, raqam chiqmasa ikki baravardan 2 daqiqagacha */
export const MIN_GAP_MS = 15_000
export const MAX_GAP_MS = 2 * 60_000
/** Shuncha vaqt o'zgarmay turgan narsa (qo'yilgan mashina, soya) endi "bo'sh ko'rinish" hisoblanadi */
const SETTLE_MS = 10 * 60_000
/** Bo'sh ko'rinish kun yorug'iga sekin moslashadi */
const BASE_SPEED = 0.05

export type Frame = Float32Array

/** RGBA nuqtalardan kulrang kadr */
export function toFrame(pixels: ArrayLike<number>): Frame {
  const frame = new Float32Array(Math.floor(pixels.length / 4))
  for (let index = 0; index < frame.length; index += 1) {
    const at = index * 4
    frame[index] =
      0.299 * (pixels[at] ?? 0) + 0.587 * (pixels[at + 1] ?? 0) + 0.114 * (pixels[at + 2] ?? 0)
  }
  return frame
}

const mean = (frame: Frame) => frame.reduce((sum, value) => sum + value, 0) / (frame.length || 1)

/** Ikki kadrning farqi (0–1). Umumiy yorug'lik o'zgarishi (bulut, chiroq) hisobga olinmaydi */
export function difference(a: Frame, b: Frame): number {
  const light = mean(a) - mean(b)
  let changed = 0
  for (let index = 0; index < a.length; index += 1) {
    if (Math.abs((a[index] ?? 0) - (b[index] ?? 0) - light) > PIXEL_STEP) changed += 1
  }
  return a.length === 0 ? 0 : changed / a.length
}

export interface MotionGate {
  /** Yangi kadr; true — hozir suratga olish kerak */
  step: (frame: Frame, now: number) => boolean
  /** Surat natijasi: raqam topildimi (qo'lda olingan suratdan keyin ham chaqiriladi) */
  result: (found: boolean, now: number) => void
}

export function createMotionGate(): MotionGate {
  let base: Frame | null = null
  let previous: Frame | null = null
  /** Oxirgi surat olingan ko'rinish va u necha marta suratga olingani */
  let shot: Frame | null = null
  let tries = 0
  let still = 0
  let changedAt: number | null = null
  let gap = MIN_GAP_MS
  let last = Number.NEGATIVE_INFINITY

  return {
    step(frame, now) {
      const before = previous
      previous = frame
      if (!base || !before) {
        // Birinchi kadrlar: hozirgi ko'rinish "bo'sh" deb olinadi
        base = Float32Array.from(frame)
        return false
      }
      still = difference(frame, before) <= STILL ? still + 1 : 0
      if (difference(frame, base) <= CHANGED) {
        // Bo'sh ko'rinish: mashina ketgan — keyingisi uchun tayyor
        for (let index = 0; index < base.length; index += 1) {
          base[index] = (base[index] ?? 0) * (1 - BASE_SPEED) + (frame[index] ?? 0) * BASE_SPEED
        }
        shot = null
        tries = 0
        changedAt = null
        return false
      }
      changedAt ??= now
      if (still < STILL_FRAMES) return false
      if (now - changedAt > SETTLE_MS) {
        base = Float32Array.from(frame)
        shot = null
        tries = 0
        changedAt = null
        return false
      }
      const same = shot !== null && difference(frame, shot) <= CHANGED
      if (!same) tries = 0
      // Shu mashina allaqachon suratga olingan (raqami chiqqan yoki ikki marta sinalgan)
      if (tries >= 2 || now - last < gap) return false
      shot = Float32Array.from(frame)
      tries += 1
      last = now
      return true
    },
    result(found, now) {
      last = now
      if (found) {
        gap = MIN_GAP_MS
        tries = 2
        shot ??= previous ? Float32Array.from(previous) : null
      } else {
        gap = Math.min(gap * 2, MAX_GAP_MS)
      }
    },
  }
}
