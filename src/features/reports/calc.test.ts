import { describe, expect, it } from 'vitest'
import {
  chartSpan,
  coveringSpan,
  daysIn,
  fuelSeries,
  fuelTotals,
  groupByMonth,
  periodSpan,
  previousSpan,
  shouldGroupByMonth,
  spanLength,
  sumDays,
} from './calc'
import type { ReportDay, ReportFuelDay } from './types'

// 7-dekabr, Toshkent vaqti bilan tushdan keyin
const NOW = new Date('2026-12-07T10:00:00Z')

function day(key: string, revenue: number, expenses: number, vehicles = 1): ReportDay {
  return {
    key,
    vehicles,
    fuelRevenue: revenue,
    otherIncome: 0,
    revenue,
    expenses,
    net: revenue - expenses,
  }
}

describe('davrlar', () => {
  it('Bugun / Hafta / Oy / Yil oraliqlari', () => {
    expect(periodSpan('today', NOW)).toEqual({ from: '2026-12-07', to: '2026-12-07' })
    expect(periodSpan('week', NOW)).toEqual({ from: '2026-12-01', to: '2026-12-07' })
    expect(periodSpan('month', NOW)).toEqual({ from: '2026-11-08', to: '2026-12-07' })
    // Yil: joriy oy bilan birga so'nggi 12 oy
    expect(periodSpan('year', NOW)).toEqual({ from: '2026-01-01', to: '2026-12-07' })
  })

  it('oraliq uzunligi va oldingi davr', () => {
    expect(spanLength({ from: '2026-12-01', to: '2026-12-07' })).toBe(7)
    expect(previousSpan({ from: '2026-12-01', to: '2026-12-07' })).toEqual({
      from: '2026-11-24',
      to: '2026-11-30',
    })
    expect(previousSpan({ from: '2026-12-07', to: '2026-12-07' })).toEqual({
      from: '2026-12-06',
      to: '2026-12-06',
    })
  })

  it('bir kunlik davr grafigi — so‘nggi 7 kun; qamrov oralig‘i', () => {
    expect(chartSpan({ from: '2026-12-07', to: '2026-12-07' })).toEqual({
      from: '2026-12-01',
      to: '2026-12-07',
    })
    expect(chartSpan({ from: '2026-11-01', to: '2026-12-07' })).toEqual({
      from: '2026-11-01',
      to: '2026-12-07',
    })
    expect(
      coveringSpan(
        { from: '2026-12-01', to: '2026-12-07' },
        { from: '2026-11-24', to: '2026-11-30' },
      ),
    ).toEqual({ from: '2026-11-24', to: '2026-12-07' })
  })

  it('uzun davr oylarga yig‘iladi', () => {
    expect(shouldGroupByMonth({ from: '2026-11-08', to: '2026-12-07' })).toBe(false)
    expect(shouldGroupByMonth({ from: '2026-01-01', to: '2026-12-07' })).toBe(true)
  })
})

describe('yig‘indilar', () => {
  const days = [
    day('2026-11-30', 500, 100),
    day('2026-12-01', 1000, 200, 3),
    day('2026-12-02', 2000, 300, 4),
  ]

  it('davrdagi kunlar va jami', () => {
    const inSpan = daysIn(days, { from: '2026-12-01', to: '2026-12-07' })
    expect(inSpan.map((item) => item.key)).toEqual(['2026-12-01', '2026-12-02'])
    expect(sumDays(inSpan)).toEqual({
      vehicles: 7,
      revenue: 3000,
      fuelRevenue: 3000,
      otherIncome: 0,
      expenses: 500,
      net: 2500,
    })
  })

  it('oylarga guruhlash', () => {
    const months = groupByMonth(days)
    expect(months.map((item) => [item.key, item.revenue, item.net])).toEqual([
      ['2026-11-01', 500, 400],
      ['2026-12-01', 3000, 2500],
    ])
  })
})

describe('yoqilg‘i', () => {
  const fuelDaily: ReportFuelDay[] = [
    { key: '2026-12-01', fuelId: 'methane', quantity: 100, amount: 593_000 },
    { key: '2026-12-01', fuelId: 'propane', quantity: 50, amount: 300_000 },
    { key: '2026-12-02', fuelId: 'methane', quantity: 120, amount: 711_600 },
    { key: '2026-11-15', fuelId: 'methane', quantity: 90, amount: 533_700 },
  ]

  it('tur bo‘yicha jami (m³ va litr alohida)', () => {
    const totals = fuelTotals(fuelDaily, { from: '2026-12-01', to: '2026-12-07' })
    expect(totals.get('methane')).toEqual({ quantity: 220, amount: 1_304_600 })
    expect(totals.get('propane')).toEqual({ quantity: 50, amount: 300_000 })
  })

  it('grafik qatorlari: kunlar va oylar', () => {
    expect(fuelSeries(fuelDaily, ['2026-12-01', '2026-12-02'], 'quantity')).toEqual([
      { key: '2026-12-01', methane: 100, propane: 50 },
      { key: '2026-12-02', methane: 120 },
    ])
    expect(fuelSeries(fuelDaily, ['2026-11-01', '2026-12-01'], 'amount', true)).toEqual([
      { key: '2026-11-01', methane: 533_700 },
      { key: '2026-12-01', methane: 1_304_600, propane: 300_000 },
    ])
  })
})
