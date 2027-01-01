import { describe, expect, it } from 'vitest'
import {
  changePercent,
  countedRevenue,
  cumulative,
  fuelMargin,
  mapProfitReport,
  profitBridge,
  profitMargin,
  profitState,
  totalCosts,
} from './profit'

const raw = {
  from: '2026-12-11',
  to: '2026-12-12',
  current: {
    from: '2026-12-11',
    to: '2026-12-12',
    revenue: 550000,
    unknown_revenue: 100000,
    cost: 300000,
    gross: 150000,
    income: 50000,
    expense: 80000,
    fuel_purchase: 3000000,
    commission: 2000,
    profit: 118000,
    complete: false,
    active_days: 1,
    loss_days: 0,
    days: [
      { day: '2026-12-11', revenue: 0, unknown_revenue: 0, cost: 0, income: 0, expense: 0, commission: 0, profit: 0 },
      { day: '2026-12-12', revenue: '550000', unknown_revenue: 100000, cost: 300000, income: 50000, expense: 80000, commission: 2000, profit: 118000 },
    ],
    fuels: [
      { fuel_category_id: 'm', quantity: '100.000', revenue: 450000, cost: 300000, profit: 150000 },
      { fuel_category_id: 'p', quantity: 10, revenue: 100000, cost: null, profit: null },
    ],
    expenses: [
      { category_id: 'e1', code: 'fuel_purchase', name_uz: 'Yoqilgʻi xaridi', name_ru: 'Закупка', amount: 3000000, count: 1, in_profit: false },
      { category_id: 'e2', code: 'electricity', name_uz: 'Elektr', name_ru: 'Электро', amount: 80000, count: 1, in_profit: true },
    ],
    income_categories: [{ category_id: 'i1', code: 'car_wash', name_uz: 'Moyka', name_ru: 'Мойка', amount: 50000, count: 1 }],
  },
  previous: { revenue: 0, expense: 20000, profit: -20000, complete: true, days: null, fuels: null },
  credit_balance: '75000',
}

describe('foyda-zarar maʼlumoti', () => {
  it('bazadagi JSON ni turlarga oʻtkazadi', () => {
    const report = mapProfitReport(raw)
    expect(report.creditBalance).toBe(75000)
    expect(report.current).toMatchObject({ revenue: 550000, profit: 118000, complete: false })
    expect(report.current.days[1]).toMatchObject({ day: '2026-12-12', revenue: 550000 })
    expect(report.current.fuels[0]).toMatchObject({ fuelId: 'm', quantity: 100, cost: 300000 })
    expect(report.current.fuels[1]).toMatchObject({ cost: null, profit: null })
    expect(report.current.expenses[0]).toMatchObject({ code: 'fuel_purchase', inProfit: false })
    expect(report.current.incomeCategories[0]).toMatchObject({ name: { uz: 'Moyka', ru: 'Мойка' } })
    // Oldingi davr: tafsilotlarsiz
    expect(report.previous).toMatchObject({ profit: -20000, days: [], fuels: [], expenses: [] })
  })

  it('notoʻgʻri javobda yiqilmaydi', () => {
    const report = mapProfitReport(null)
    expect(report.current).toMatchObject({ revenue: 0, profit: 0, days: [], complete: true })
  })

  it('foyda holati: xarid narxi yoʻq boʻlsa foyda oʻrniga sababi aytiladi', () => {
    const { current } = mapProfitReport(raw)
    expect(profitState(current)).toBe('partial') // metan maʼlum, benzin nomaʼlum
    expect(profitState({ ...current, unknownRevenue: 0, complete: true })).toBe('known')
    expect(profitState({ ...current, unknownRevenue: 550000, cost: 0 })).toBe('unknown')
  })

  it('marja, jami chiqim va hisoblangan tushum', () => {
    const { current } = mapProfitReport(raw)
    expect(countedRevenue(current)).toBe(500000) // 550 000 − 100 000 + 50 000
    expect(totalCosts(current)).toBe(382000) // 300 000 + 80 000 + 2 000
    expect(profitMargin(current)).toBeCloseTo(23.6, 5) // 118 000 / 500 000
    expect(fuelMargin(current.fuels[0]!)).toBeCloseTo(33.33, 1)
    expect(fuelMargin(current.fuels[1]!)).toBeNull()
    expect(profitMargin({ ...current, revenue: 0, unknownRevenue: 0, income: 0 })).toBeNull()
  })

  it('oʻzgarish foizi manfiy asosda ham toʻgʻri yoʻnalishda', () => {
    expect(changePercent(120, 100)).toBeCloseTo(20)
    expect(changePercent(80, 100)).toBeCloseTo(-20)
    expect(changePercent(-50, -100)).toBeCloseTo(50) // zarar kamaydi — yaxshilandi
    expect(changePercent(-150, -100)).toBeCloseTo(-50)
    expect(changePercent(10, 0)).toBeNull()
  })

  it('foyda zinapoyasi sof foydaga teng boʻladi', () => {
    const { current } = mapProfitReport(raw)
    const steps = profitBridge(current)
    const sum = steps.filter((step) => !step.total).reduce((total, step) => total + step.value, 0)
    expect(sum).toBe(current.profit)
    expect(steps.at(-1)).toMatchObject({ key: 'profit', value: 118000, total: true })
    expect(steps.find((step) => step.key === 'gross')?.value).toBe(150000)
  })

  it('yigʻilib boruvchi foyda', () => {
    const { current } = mapProfitReport(raw)
    expect(cumulative(current.days)).toEqual([0, 118000])
  })
})
