import { describe, expect, it } from 'vitest'
import type { DashboardSummaryJson } from '@/types/database'
import { mapDashboardSummary } from './api'

const RAW: DashboardSummaryJson = {
  today: '2026-12-07',
  daily: [
    { day: '2026-12-01', revenue: 0, expenses: 0, vehicles: 0 },
    { day: '2026-12-02', revenue: 100, expenses: 10, vehicles: 1 },
    { day: '2026-12-03', revenue: 0, expenses: 0, vehicles: 0 },
    { day: '2026-12-04', revenue: 0, expenses: 0, vehicles: 0 },
    { day: '2026-12-05', revenue: 0, expenses: 0, vehicles: 0 },
    { day: '2026-12-06', revenue: 500_000, expenses: 30_000, vehicles: 4 },
    { day: '2026-12-07', revenue: 650_000, expenses: 2_030_000, vehicles: 6 },
  ],
  weekly: [{ start: '2026-12-07', revenue: 650_000 }],
  monthly: [{ start: '2026-12-01', revenue: 1_250_100 }],
  fuel: [
    {
      id: 'propane',
      name_uz: 'Propan',
      name_ru: 'Пропан',
      kind: 'propane',
      unit: 'l',
      color_slot: 2,
      capacity: 8000,
      stock: 1350.5,
      sold_today: 40,
    },
  ],
  cash: { cash: 50_000, card: 70_000, transfer: 0 },
  recent: [
    {
      id: 'e1',
      kind: 'expense',
      amount: 30_000,
      occurred_at: '2026-12-07T09:00:00+00:00',
      name_uz: 'Elektr energiyasi',
      name_ru: 'Электроэнергия',
      description: null,
      quantity: null,
      unit: null,
    },
    {
      id: 'd1',
      kind: 'fuel_delivery',
      amount: 0,
      occurred_at: '2026-12-07T08:00:00+00:00',
      name_uz: 'Propan',
      name_ru: 'Пропан',
      description: null,
      quantity: 500,
      unit: 'l',
    },
  ],
  shift: { id: 's1', employee_name: 'Operator Xodim', opened_at: '2026-12-07T03:00:00+00:00' },
}

describe('bosh sahifa: bazadan kelgan javob', () => {
  it('KPI: bugun — oxirgi kun, kecha — undan oldingisi', () => {
    const data = mapDashboardSummary(RAW)
    expect(data.source).toBe('database')
    expect(data.kpis.revenue).toEqual({
      today: 650_000,
      yesterday: 500_000,
      trend: [0, 100, 0, 0, 0, 500_000, 650_000],
    })
    expect(data.kpis.vehicles.today).toBe(6)
    expect(data.kpis.expenses.yesterday).toBe(30_000)
  })

  it('grafik, yoqilgʻi, kassa va smena', () => {
    const data = mapDashboardSummary(RAW)
    expect(data.sales.day.at(-1)).toEqual({ key: '2026-12-07', revenue: 650_000 })
    expect(data.sales.week).toEqual([{ key: '2026-12-07', revenue: 650_000 }])
    expect(data.sales.month).toEqual([{ key: '2026-12-01', revenue: 1_250_100 }])
    expect(data.fuel[0]).toEqual({
      id: 'propane',
      name: { uz: 'Propan', ru: 'Пропан' },
      kind: 'propane',
      unit: 'l',
      colorSlot: 2,
      stock: 1350.5,
      capacity: 8000,
      soldToday: 40,
    })
    expect(data.cash).toEqual({ cash: 50_000, card: 70_000, transfer: 0 })
    expect(data.shift).toEqual({
      id: 's1',
      employeeName: 'Operator Xodim',
      startedAt: '2026-12-07T03:00:00+00:00',
    })
  })

  it('soʻnggi operatsiyalar: turkum nomi va narxsiz qabul miqdori', () => {
    const [expense, delivery] = mapDashboardSummary(RAW).recent
    expect(expense).toMatchObject({
      kind: 'expense',
      categoryName: { uz: 'Elektr energiyasi', ru: 'Электроэнергия' },
      fuelName: undefined,
    })
    expect(delivery).toMatchObject({
      kind: 'fuel_delivery',
      amount: 0,
      quantity: 500,
      unit: 'l',
      fuelName: { uz: 'Propan', ru: 'Пропан' },
    })
  })

  it('boʻsh baza: kunlar boʻsh boʻlsa ham xato bermaydi', () => {
    const data = mapDashboardSummary({
      ...RAW,
      daily: null,
      weekly: null,
      monthly: null,
      fuel: [],
      recent: [],
      shift: null,
    })
    expect(data.kpis.revenue).toEqual({ today: 0, yesterday: 0, trend: [] })
    expect(data.sales).toEqual({ day: [], week: [], month: [] })
    expect(data.shift).toBeNull()
  })
})
