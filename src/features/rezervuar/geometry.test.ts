import { describe, expect, it } from 'vitest'
import {
  capacityFromSize,
  fillFraction,
  healthScore,
  levelFromFraction,
  volumeFromLevel,
  volumeFromPressure,
  worstStatus,
} from './geometry'
import type { TankCheck, TankShape } from './types'

const SHAPES: TankShape[] = ['horizontal', 'vertical', 'rect', 'sphere']
const check = (code: TankCheck['code'], status: TankCheck['status']): TankCheck => ({
  code,
  status,
  params: {},
})

describe('daraja va hajm', () => {
  it('boʻsh, yarim va toʻla rezervuar — hamma shaklda bir xil', () => {
    for (const shape of SHAPES) {
      expect(fillFraction(shape, 0)).toBeCloseTo(0, 6)
      expect(fillFraction(shape, 0.5)).toBeCloseTo(0.5, 6)
      expect(fillFraction(shape, 1)).toBeCloseTo(1, 6)
    }
  })

  it('yotiq silindrda 25% balandlik — hajmning 19,6 foizi', () => {
    expect(fillFraction('horizontal', 0.25)).toBeCloseTo(0.1955, 4)
    expect(fillFraction('sphere', 0.25)).toBeCloseTo(0.15625, 5)
    expect(fillFraction('vertical', 0.25)).toBe(0.25)
  })

  it('chegaradan tashqari daraja 0 va 1 ga tenglanadi', () => {
    expect(fillFraction('horizontal', -1)).toBeCloseTo(0, 6)
    expect(fillFraction('horizontal', 1.4)).toBeCloseTo(1, 6)
  })

  it('hajmdan darajaga va qaytib — oʻsha son', () => {
    for (const shape of SHAPES) {
      for (const level of [0.03, 0.2, 0.5, 0.77, 0.98]) {
        expect(levelFromFraction(shape, fillFraction(shape, level))).toBeCloseTo(level, 6)
      }
    }
  })

  it('reyka (mm) dan litr', () => {
    const tank = {
      shape: 'vertical',
      capacity: 10_000,
      heightMm: 2_500,
      pressureMax: null,
    } as const
    expect(volumeFromLevel(tank, 1_000)).toBeCloseTo(4_000, 6)
    expect(volumeFromLevel({ ...tank, heightMm: null }, 1_000)).toBeNull()
  })

  it('gaz ballonlari: bosimdan, harorat hisobga olinadi', () => {
    const tank = { shape: 'cascade', capacity: 2_000, heightMm: null, pressureMax: 250 } as const
    expect(volumeFromPressure(tank, 200, 15)).toBeCloseTo(1_600, 6)
    expect(volumeFromPressure(tank, 200, null)).toBeCloseTo(1_600, 6)
    // Sovuqda oʻsha bosim koʻproq gazni bildiradi
    expect(volumeFromPressure(tank, 200, -10)).toBeGreaterThan(1_700)
    expect(volumeFromPressure({ ...tank, pressureMax: null }, 200, 15)).toBeNull()
  })
})

describe('oʻlchamlardan sigʻim', () => {
  it('litrda', () => {
    expect(
      capacityFromSize('horizontal', { height: 2_000, length: 6_400, width: null }),
    ).toBeCloseTo(20_106, 0)
    expect(capacityFromSize('rect', { height: 1_000, length: 2_000, width: 1_500 })).toBe(3_000)
    expect(capacityFromSize('vertical', { height: 1_000, length: null, width: 1_000 })).toBeCloseTo(
      785.4,
      1,
    )
    expect(capacityFromSize('sphere', { height: 2_000, length: null, width: null })).toBeCloseTo(
      4_188.8,
      1,
    )
  })

  it('oʻlcham yetishmasa — null', () => {
    expect(capacityFromSize('horizontal', { height: 2_000, length: null, width: null })).toBeNull()
    expect(capacityFromSize('rect', { height: null, length: 1, width: 1 })).toBeNull()
  })
})

describe('umumiy holat', () => {
  it('oʻlchov boʻlmasa baho yoʻq', () => {
    expect(healthScore([check('level', 'unknown'), check('inspection', 'ok')])).toBeNull()
  })

  it('ogohlantirish −12, jiddiysi −35, eng kami 0', () => {
    expect(healthScore([check('level', 'ok'), check('water', 'warn')])).toBe(88)
    expect(healthScore([check('level', 'critical'), check('water', 'warn')])).toBe(53)
    expect(
      healthScore([
        check('level', 'critical'),
        check('water', 'critical'),
        check('pressure', 'critical'),
      ]),
    ).toBe(0)
  })

  it('eng yomon holat tanlanadi', () => {
    expect(worstStatus([])).toBe('unknown')
    expect(worstStatus([check('level', 'ok'), check('water', 'warn')])).toBe('warn')
  })
})
