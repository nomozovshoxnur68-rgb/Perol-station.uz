import { describe, expect, it } from 'vitest'
import { EMPTY_DASHBOARD } from './api'
import {
  buildNotifications,
  hasAnyValue,
  isIncoming,
  netKpi,
  percentChange,
  stockStatus,
} from './calc'
import { createDemoDashboard } from './demo-data'

describe('percentChange', () => {
  it('kechaga nisbatan foizni hisoblaydi', () => {
    expect(percentChange(110, 100)).toBeCloseTo(10)
    expect(percentChange(90, 100)).toBeCloseTo(-10)
    expect(percentChange(16_500_000, 18_500_000)).toBeCloseTo(-10.81, 2)
  })

  it('kecha 0 yoki manfiy boʻlsa foiz chiqarmaydi', () => {
    expect(percentChange(5, 0)).toBeNull()
    expect(percentChange(0, 0)).toBeNull()
    expect(percentChange(5, -100)).toBeNull()
    expect(percentChange(Number.NaN, 1)).toBeNull()
  })
})

describe('netKpi', () => {
  it('sof natija = kirim − chiqim', () => {
    const net = netKpi(
      { today: 16_500_000, yesterday: 18_500_000, trend: [10, 20, 30] },
      { today: 8_500_000, yesterday: 9_100_000, trend: [4, 5, 6] },
    )
    expect(net).toEqual({ today: 8_000_000, yesterday: 9_400_000, trend: [6, 15, 24] })
  })

  it('zarar boʻlsa manfiy chiqadi', () => {
    expect(
      netKpi({ today: 1, yesterday: 0, trend: [] }, { today: 3, yesterday: 0, trend: [] }).today,
    ).toBe(-2)
  })
})

describe('stockStatus', () => {
  it('sigʻim nomaʼlum boʻlsa foiz yoʻq', () => {
    expect(stockStatus({ stock: 100, capacity: null })).toEqual({ ratio: null, level: 'ok' })
    expect(stockStatus({ stock: 100, capacity: 0 })).toEqual({ ratio: null, level: 'ok' })
  })

  it('chegaralar: 25% dan kam — kam, 10% dan kam — juda kam', () => {
    expect(stockStatus({ stock: 2_500, capacity: 10_000 })).toEqual({ ratio: 0.25, level: 'ok' })
    expect(stockStatus({ stock: 1_200, capacity: 8_000 }).level).toBe('low')
    expect(stockStatus({ stock: 450, capacity: 8_000 }).level).toBe('critical')
  })

  it('qiymatni 0..1 oraligʻida ushlaydi', () => {
    expect(stockStatus({ stock: 12_000, capacity: 10_000 }).ratio).toBe(1)
    expect(stockStatus({ stock: -5, capacity: 10_000 })).toEqual({ ratio: 0, level: 'critical' })
  })
})

describe('yordamchi funksiyalar', () => {
  it('kirim turlarini ajratadi', () => {
    expect(isIncoming('fuel_sale')).toBe(true)
    expect(isIncoming('income')).toBe(true)
    expect(isIncoming('expense')).toBe(false)
    expect(isIncoming('salary')).toBe(false)
    expect(isIncoming('fuel_delivery')).toBe(false)
  })

  it('hasAnyValue', () => {
    expect(hasAnyValue([])).toBe(false)
    expect(hasAnyValue([0, 0])).toBe(false)
    expect(hasAnyValue([0, -3])).toBe(true)
  })
})

describe('buildNotifications', () => {
  it('maʼlumot yoʻq boʻlsa boʻsh', () => {
    expect(buildNotifications(undefined)).toEqual([])
    expect(buildNotifications(EMPTY_DASHBOARD)).toEqual([])
  })

  it('kam qolgan yoqilgʻini xavfliligi boʻyicha tartiblaydi', () => {
    const notifications = buildNotifications(createDemoDashboard(new Date('2026-12-06T10:00:00Z')))
    expect(notifications.map((item) => [item.item.id, item.level])).toEqual([
      ['demo-petrol', 'critical'],
      ['demo-propane', 'low'],
    ])
  })
})
