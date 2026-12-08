import { describe, expect, it } from 'vitest'
import {
  cashFlow,
  cashGap,
  closingState,
  emptyDay,
  expectedCash,
  groupByCategory,
  mapFinanceDay,
  netResult,
  sumFinance,
  totalIncome,
  type FinanceDay,
} from './calc'

function day(key: string, patch: Partial<FinanceDay> = {}): FinanceDay {
  return { ...emptyDay(key), ...patch }
}

const sample = day('2026-12-07', {
  vehicles: 120,
  fuel: { total: 5_000_000, cash: 3_000_000, card: 1_500_000, transfer: 500_000 },
  other: { total: 400_000, cash: 300_000, card: 100_000, transfer: 0 },
  expense: { total: 900_000, cash: 600_000, card: 0, transfer: 300_000 },
  cashIn: 100_000,
  cashOut: 2_000_000,
  opening: 1_000_000,
  closing: 1_750_000,
})

describe('kunlik kirim-chiqim hisobi', () => {
  it('kirim = yoqilgʻi savdosi + boshqa kirim, natija = kirim − chiqim', () => {
    expect(totalIncome(sample)).toBe(5_400_000)
    expect(netResult(sample)).toBe(4_500_000)
  })

  it('kassadagi naqd: kun boshi + naqd kirim − naqd chiqim ± kassa harakati', () => {
    // 3 000 000 + 300 000 − 600 000 + 100 000 − 2 000 000 = 800 000
    expect(cashFlow(sample)).toBe(800_000)
    expect(expectedCash(sample)).toBe(1_800_000)
    // Sanoq 1 750 000 → 50 000 kam
    expect(cashGap(sample)).toBe(-50_000)
  })

  it('kun boshidagi yoki oxiridagi sanoq boʻlmasa — farq nomaʼlum', () => {
    expect(expectedCash({ ...sample, opening: null })).toBeNull()
    expect(cashGap({ ...sample, closing: null })).toBeNull()
  })

  it('bazadagi javobni oʻqiydi (sonlar satr boʻlib kelsa ham)', () => {
    const mapped = mapFinanceDay({
      day: '2026-12-07',
      vehicles: 3,
      fuel_total: '150000' as unknown as number,
      fuel_cash: 100_000,
      fuel_card: 50_000,
      fuel_transfer: 0,
      income_total: 0,
      income_cash: 0,
      income_card: 0,
      income_transfer: 0,
      expense_total: 20_000,
      expense_cash: 20_000,
      expense_card: 0,
      expense_transfer: 0,
      cash_in: 0,
      cash_out: 0,
      opening: null,
      closing: 80_000,
    })
    expect(mapped.fuel.total).toBe(150_000)
    expect(mapped.opening).toBeNull()
    expect(mapped.closing).toBe(80_000)
    expect(netResult(mapped)).toBe(130_000)
  })

  it('davr yigʻindisi, oʻrtacha va eng yaxshi kun', () => {
    const quiet = day('2026-12-06')
    const weak = day('2026-12-05', {
      fuel: { total: 1_000_000, cash: 1_000_000, card: 0, transfer: 0 },
      expense: { total: 1_500_000, cash: 0, card: 0, transfer: 1_500_000 },
    })
    const totals = sumFinance([weak, quiet, sample])
    expect(totals.days).toBe(3)
    expect(totals.activeDays).toBe(2)
    expect(totals.income.total).toBe(6_400_000)
    expect(totals.expense.total).toBe(2_400_000)
    expect(totals.net).toBe(4_000_000)
    expect(totals.averageNet).toBe(2_000_000)
    expect(totals.best).toEqual({ key: '2026-12-07', net: 4_500_000 })
    expect(totals.worst).toEqual({ key: '2026-12-05', net: -500_000 })
  })
})

describe('yopilgan kunlar', () => {
  it('bugungi kun yopilmaydi, oʻtgan kun — ochiq, yopilgan yoki oʻzgargan', () => {
    expect(closingState(sample, undefined, '2026-12-07')).toBe('today')
    expect(closingState(sample, undefined, '2026-12-08')).toBe('open')
    expect(closingState(sample, structuredClone(sample), '2026-12-08')).toBe('closed')
    const before = structuredClone(sample)
    before.expense.total -= 1000
    expect(closingState(sample, before, '2026-12-08')).toBe('changed')
  })
})

describe('toifalar boʻyicha', () => {
  it('yigʻib, kattasidan kichigiga tartiblaydi', () => {
    expect(
      groupByCategory([
        { categoryId: 'a', amount: 100 },
        { categoryId: 'b', amount: 500 },
        { categoryId: 'a', amount: 50 },
      ]),
    ).toEqual([
      { categoryId: 'b', amount: 500, count: 1 },
      { categoryId: 'a', amount: 150, count: 2 },
    ])
  })
})
