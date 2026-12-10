import type { CheckStatus, TankCheck, TankShape } from './types'

/**
 * Rezervuar geometriyasi: daraja ↔ hajm, o'lchamlardan sig'im.
 * Formulalar bazadagi private.tank_fraction / private.tank_volume bilan bir xil —
 * formada ko'ringan son saqlangandan keyin ham o'zgarmaydi (supabase/tests/rezervuar.test.ts solishtiradi).
 */

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Daraja ulushi (0..1) → hajm ulushi (0..1) */
export function fillFraction(shape: TankShape, level: number): number {
  const h = clamp(level, 0, 1)
  if (shape === 'horizontal') {
    // Yotiq silindr kesimi — doira segmenti
    return (Math.acos(1 - 2 * h) - (1 - 2 * h) * 2 * Math.sqrt(h - h * h)) / Math.PI
  }
  if (shape === 'sphere') return 3 * h * h - 2 * h * h * h
  return h
}

/** Hajm ulushi (0..1) → daraja ulushi (0..1); fillFraction ning teskarisi (yarmiga bo'lish usuli) */
export function levelFromFraction(shape: TankShape, fraction: number): number {
  const target = clamp(fraction, 0, 1)
  if (shape !== 'horizontal' && shape !== 'sphere') return target
  let low = 0
  let high = 1
  for (let step = 0; step < 40; step += 1) {
    const middle = (low + high) / 2
    if (fillFraction(shape, middle) < target) low = middle
    else high = middle
  }
  return (low + high) / 2
}

export interface TankSize {
  shape: TankShape
  capacity: number
  heightMm: number | null
  pressureMax: number | null
}

export function volumeFromLevel(tank: TankSize, levelMm: number): number | null {
  if (!tank.heightMm || tank.shape === 'cascade') return null
  return tank.capacity * fillFraction(tank.shape, levelMm / tank.heightMm)
}

/** Bosimni 15 °C ga keltiradi (bazadagi private.pressure_at_15c): sovuqda bosim o'zi pasayadi */
export function pressureAt15(pressure: number, temperature: number | null): number {
  if (temperature === null) return pressure
  return Math.round((((pressure + 1.013) * 288.15) / (273.15 + temperature) - 1.013) * 10) / 10
}

/** Gaz ballonlari: hajm bosimga mutanosib */
export function volumeFromPressure(
  tank: TankSize,
  pressure: number,
  temperature: number | null,
): number | null {
  if (tank.shape !== 'cascade' || !tank.pressureMax) return null
  return (tank.capacity * Math.max(0, pressureAt15(pressure, temperature))) / tank.pressureMax
}

/** O'lchamlar (mm, ichki) → sig'im, litr. Yetishmasa — null */
export function capacityFromSize(
  shape: TankShape,
  size: { height: number | null; length: number | null; width: number | null },
): number | null {
  const { height, length, width } = size
  if (!height) return null
  const litres = (mm3: number) => mm3 / 1_000_000
  switch (shape) {
    case 'horizontal':
      return length ? litres((Math.PI / 4) * height * height * length) : null
    // Tik silindr: eni — diametri
    case 'vertical':
      return width ? litres((Math.PI / 4) * width * width * height) : null
    case 'rect':
      return length && width ? litres(height * length * width) : null
    case 'sphere':
      return litres((Math.PI / 6) * height ** 3)
    case 'cascade':
      return null
  }
}

const PENALTY: Record<CheckStatus, number> = { ok: 0, unknown: 0, warn: 12, critical: 35 }

/**
 * Umumiy holat bahosi, 0–100: har bir ogohlantirish −12, jiddiysi −35.
 * Hech narsa o'lchanmagan bo'lsa — null (baho yo'q, "yaxshi" deb aldamaymiz).
 */
export function healthScore(checks: readonly TankCheck[]): number | null {
  const measured = checks.filter(
    (check) => check.status !== 'unknown' && check.code !== 'refill' && check.code !== 'inspection',
  )
  if (measured.length === 0) return null
  return Math.max(
    0,
    checks.reduce((score, check) => score - PENALTY[check.status], 100),
  )
}

const RANK: Record<CheckStatus, number> = { unknown: 0, ok: 1, warn: 2, critical: 3 }

/** Eng yomon holat: karta rangi shundan */
export function worstStatus(checks: readonly TankCheck[]): CheckStatus {
  return checks.reduce<CheckStatus>(
    (worst, check) => (RANK[check.status] > RANK[worst] ? check.status : worst),
    'unknown',
  )
}
