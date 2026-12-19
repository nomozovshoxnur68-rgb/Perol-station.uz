import { describe, expect, it } from 'vitest'
import {
  createMotionGate,
  difference,
  FRAME_HEIGHT,
  FRAME_WIDTH,
  MAX_GAP_MS,
  MIN_GAP_MS,
  toFrame,
  type Frame,
} from './motion'

const SIZE = FRAME_WIDTH * FRAME_HEIGHT
const TICK = 700

/** Boʻsh hovli; car — kadrning qaysi ustunlarida mashina turibdi */
function scene(car: [number, number] | null = null, light = 0, shade = 220): Frame {
  const frame = new Float32Array(SIZE)
  for (let y = 0; y < FRAME_HEIGHT; y += 1) {
    for (let x = 0; x < FRAME_WIDTH; x += 1) {
      const inside = car !== null && x >= car[0] && x < car[1] && y > 10 && y < 30
      frame[y * FRAME_WIDTH + x] = (inside ? shade : 90 + ((x * 7) % 20)) + light
    }
  }
  return frame
}

/** Bir xil koʻrinish n ta kadr davom etadi; olingan suratlar soni qaytadi */
function run() {
  const gate = createMotionGate()
  let now = 0
  return {
    gate,
    hold(frame: Frame, frames: number, found: boolean | null = null) {
      let shots = 0
      for (let index = 0; index < frames; index += 1) {
        now += TICK
        if (gate.step(Float32Array.from(frame), now)) {
          shots += 1
          if (found !== null) gate.result(found, now)
        }
      }
      return shots
    },
    skip(ms: number) {
      now += ms
    },
  }
}

describe('telefon-kamera: qachon suratga oladi', () => {
  it('kadr va farq: umumiy yorugʻlik oʻzgarishi (bulut) farq emas, mashina — farq', () => {
    expect(toFrame([255, 255, 255, 255, 0, 0, 0, 255])).toEqual(Float32Array.from([255, 0]))
    expect(difference(scene(), scene(null, 40))).toBe(0)
    expect(difference(scene(), scene([20, 45]))).toBeGreaterThan(0.1)
  })

  it('boʻsh hovli va yorugʻlik oʻzgarishi suratga olinmaydi', () => {
    const camera = run()
    expect(camera.hold(scene(), 50)).toBe(0)
    expect(camera.hold(scene(null, 35), 50)).toBe(0)
  })

  it('mashina toʻxtasa — bitta surat; raqam topilsa, turgan mashina qayta olinmaydi', () => {
    const camera = run()
    camera.hold(scene(), 10)
    // Harakatda — olinmaydi
    expect(camera.hold(scene([0, 20]), 1)).toBe(0)
    expect(camera.hold(scene([10, 35]), 1)).toBe(0)
    expect(camera.hold(scene([20, 45]), 200, true)).toBe(1)
    // Ketdi va keyingisi keldi — yana bitta
    camera.hold(scene(), 30)
    expect(camera.hold(scene([18, 50]), 100, true)).toBe(1)
  })

  it('mashina ketishi bilan oʻrniga boshqasi kelsa — u ham olinadi', () => {
    const camera = run()
    camera.hold(scene(), 10)
    expect(camera.hold(scene([20, 45]), 60, true)).toBe(1)
    expect(camera.hold(scene([5, 60], 0, 20), 60, true)).toBe(1)
  })

  it('raqam chiqmasa: shu koʻrinish koʻpi bilan ikki marta, oraliq esa uzayib boradi', () => {
    const camera = run()
    camera.hold(scene(), 10)
    expect(camera.hold(scene([20, 45]), 60, false)).toBe(2)
    camera.hold(scene(), 10)
    // Ikki marta boʻsh surat: oraliq 15 → 30 → 60 soniya, darhol olinmaydi
    expect(camera.hold(scene([10, 40]), 10, false)).toBe(0)
    camera.skip(MIN_GAP_MS * 4)
    expect(camera.hold(scene([10, 40]), 5, true)).toBe(1)
  })

  it('oraliq 2 daqiqadan oshmaydi', () => {
    const camera = run()
    camera.hold(scene(), 5)
    for (let index = 0; index < 12; index += 1) camera.gate.result(false, 0)
    camera.skip(MAX_GAP_MS)
    expect(camera.hold(scene([20, 45]), 10, true)).toBe(1)
  })

  it('uzoq turgan narsa (qoʻyilgan mashina) boʻsh koʻrinishga aylanadi — yangi mashina baribir olinadi', () => {
    const camera = run()
    camera.hold(scene(), 5)
    expect(camera.hold(scene([0, 12]), 900, false)).toBe(2)
    expect(camera.hold(scene([0, 12]), 200, false)).toBe(0)
    camera.skip(MAX_GAP_MS)
    const both = scene([0, 12])
    const car = scene([30, 55])
    const busy = both.map((value, index) => Math.max(value, car[index] ?? 0))
    expect(camera.hold(busy, 20, true)).toBe(1)
  })
})
