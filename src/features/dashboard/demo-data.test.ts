import { describe, expect, it } from 'vitest'
import { toDateKey } from '@/lib/dates'
import { createDemoDashboard } from './demo-data'

/** Namuna maʼlumotlar oʻzaro mos boʻlishi kerak — aks holda dizayn notoʻgʻri koʻrinadi */
describe('namuna (demo) maʼlumotlar', () => {
  const now = new Date('2026-12-06T10:00:00Z')
  const demo = createDemoDashboard(now)

  it('demo deb belgilangan', () => {
    expect(demo.source).toBe('demo')
  })

  it('kassa jami = bugungi kirim', () => {
    const { cash, card, transfer } = demo.cash
    expect(cash + card + transfer).toBe(demo.kpis.revenue.today)
  })

  it('kunlik grafikning oxirgi nuqtasi — bugun', () => {
    const lastDay = demo.sales.day.at(-1)
    expect(lastDay?.key).toBe(toDateKey(now))
    expect(lastDay?.revenue).toBe(demo.kpis.revenue.today)
    expect(demo.kpis.revenue.trend.at(-1)).toBe(demo.kpis.revenue.today)
  })

  it('davrlar uzunligi va sanalar oʻsish tartibida', () => {
    expect(demo.sales.day).toHaveLength(7)
    expect(demo.sales.week).toHaveLength(8)
    expect(demo.sales.month).toHaveLength(12)
    for (const points of Object.values(demo.sales)) {
      const keys = points.map((point) => point.key)
      expect([...keys].sort()).toEqual(keys)
    }
  })
})
