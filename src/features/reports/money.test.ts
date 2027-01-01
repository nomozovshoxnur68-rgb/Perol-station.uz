import { describe, expect, it } from 'vitest'
import { emptyDay, sumFinance, type FinanceDay } from '@/features/finance/calc'
import { splitSpan } from '@/lib/dates'
import {
  cardExtras,
  countsCars,
  dayStats,
  moneyIssues,
  moneyRows,
  moneyScheme,
  rowsByMonth,
  shareOf,
  soldFuels,
  sumKinds,
  sumRows,
  unitTotals,
  usedPayKeys,
} from './money'
import type { ReportFuel, ReportFuelDay } from './types'

const TODAY = '2026-12-10'

/** Kun: savdo − terminal − nasiya = naqd */
function day(
  key: string,
  { fuel = 0, card = 0, credit = 0, expense = 0, expenseCard = 0 } = {},
): FinanceDay {
  const result = emptyDay(key)
  result.fuel = { total: fuel, card, transfer: 0, cash: fuel - card - credit }
  result.credit.given = credit
  result.expense = {
    total: expense,
    cash: expense - expenseCard,
    card: expenseCard,
    transfer: 0,
  }
  return result
}

const fuel = (id: string, unit: ReportFuel['unit']): ReportFuel => ({
  id,
  name: { uz: id, ru: id },
  kind: 'propane',
  unit,
  colorSlot: 1,
  quantity: 0,
  amount: 0,
})
const FUELS = [fuel('metan', 'm3'), fuel('propan', 'l'), fuel('ai92', 'l')]
const sold = (key: string, fuelId: string, quantity: number, amount: number): ReportFuelDay => ({
  key,
  fuelId,
  quantity,
  amount,
})

describe("yoqilg'i: miqdor × narx", () => {
  const daily = [
    sold('2026-12-08', 'propan', 100, 1_000_000),
    sold('2026-12-09', 'propan', 100, 1_200_000),
    sold('2026-12-09', 'metan', 50, 275_000),
    sold('2026-12-01', 'ai92', 999, 9_999_999),
  ]
  const span = { from: '2026-12-08', to: '2026-12-09' }

  it("faqat shu davrda sotilgani; narxi o'zgargan bo'lsa — o'rtacha narx", () => {
    const fuels = soldFuels(FUELS, daily, span)
    expect(fuels.map((item) => [item.id, item.quantity, item.amount, item.price])).toEqual([
      ['propan', 200, 2_200_000, 11_000],
      ['metan', 50, 275_000, 5_500],
    ])
  })

  it("litr va m³ bir-biriga qo'shilmaydi", () => {
    expect(unitTotals(soldFuels(FUELS, daily, span))).toEqual([
      { unit: 'l', quantity: 200, amount: 2_200_000 },
      { unit: 'm3', quantity: 50, amount: 275_000 },
    ])
  })
})

describe('kunma-kun jadval', () => {
  const days = [
    day('2026-11-30', { fuel: 1_000, card: 400, expense: 100 }),
    day('2026-12-01', { fuel: 2_000, card: 500, credit: 300, expense: 50 }),
    day('2026-12-02', { fuel: 3_000, card: 1_000 }),
  ]
  const rows = moneyRows(days, FUELS, [
    sold('2026-12-01', 'propan', 2, 2_000),
    sold('2026-12-01', 'ai92', 1, 10),
    sold('2026-12-01', 'metan', 5, 10),
  ])

  it("har kuni: terminal + naqd + nasiya = tushum, litr birlik bo'yicha", () => {
    for (const row of rows) {
      expect(row.card + row.cash + row.transfer + row.credit).toBe(row.income)
      expect(row.net).toBe(row.income - row.expense)
    }
    expect(rows[1]).toMatchObject({ cash: 1_200, cashLeft: 1_150, volume: { l: 3, m3: 5 } })
  })

  it("jami va oylar: qo'shilganda hech narsa yo'qolmaydi", () => {
    const total = sumRows(rows)
    expect(total).toMatchObject({
      income: 6_000,
      card: 1_900,
      credit: 300,
      cash: 3_800,
      net: 5_850,
    })
    const months = rowsByMonth(rows)
    expect(months.map((row) => [row.key, row.income])).toEqual([
      ['2026-11-01', 1_000],
      ['2026-12-01', 5_000],
    ])
    expect(sumRows(months)).toEqual(total)
    expect(rows[1].volume).toEqual({ l: 3, m3: 5 })
  })

  it("o'tkazma va nasiya ustuni faqat bo'lsa ko'rinadi", () => {
    expect(usedPayKeys(rows)).toEqual(['cash', 'card', 'credit'])
    expect(usedPayKeys([])).toEqual(['cash', 'card'])
  })

  it('mashina soni: savdo kunlik jami boʻlib yozilgan boʻlsa koʻrsatilmaydi', () => {
    const cars = rows.map((row) => ({ ...row, vehicles: 12 }))
    expect(countsCars(cars)).toBe(true)
    expect(countsCars([...cars, { ...cars[0], income: 0, vehicles: 0 }])).toBe(true) // yopiq kun
    expect(countsCars([{ ...cars[0], vehicles: 1 }, ...rows])).toBe(false)
    expect(countsCars([])).toBe(false)
  })

  it('ulush, kunlik oʻrtacha va eng koʻp savdo (bugun hisobga kirmaydi)', () => {
    expect(shareOf(1_900, 6_000)).toBeCloseTo(31.67, 1)
    expect(shareOf(5, 0)).toBeNull()
    const stats = dayStats(rows, '2026-12-02')
    expect(stats).toMatchObject({ days: 2, average: 1_500 })
    expect(stats?.best.key).toBe('2026-12-01')
    expect(stats?.worst.key).toBe('2026-11-30')
    expect(dayStats(rows, '2026-11-01')).toBeNull()
  })
})

describe('terminal: karta turlari', () => {
  it("turlar jamlanadi, ko'p pul keltirgani birinchi, bo'shi tushib qoladi", () => {
    expect(
      sumKinds([
        { kind: 'uzcard', count: 2, net: 100 },
        { kind: 'humo', count: 1, net: 500 },
        { kind: 'uzcard', count: 3, net: 150 },
        { kind: 'visa', count: 0, net: 0 },
      ]),
    ).toEqual([
      { kind: 'humo', count: 1, net: 500 },
      { kind: 'uzcard', count: 5, net: 250 },
    ])
  })

  it("turlar + bog'lovchi qatorlar = hisobotdagi terminal", () => {
    const one = day('2026-12-08', { fuel: 10_000, card: 4_500 })
    one.credit.backCard = 700 // terminal orqali qaytgan qarz
    one.other = { total: 300, cash: 0, card: 300, transfer: 0 }
    const totals = sumFinance([one])
    // Terminal panelida 4 200: shundan 700 — qarz; yana 1 000 — mashina bo'yicha karta sotuvi
    const kinds = [{ kind: 'humo' as const, count: 3, net: 4_200 }]
    const extras = cardExtras(totals, kinds)
    expect(extras).toEqual([
      { key: 'cardSales', value: 1_000 },
      { key: 'creditCard', value: -700 },
      { key: 'otherCard', value: 300 },
    ])
    expect(4_200 + extras.reduce((sum, item) => sum + item.value, 0)).toBe(totals.income.card)
  })

  it("odatdagi kunda bog'lovchi qator yo'q", () => {
    const totals = sumFinance([day('2026-12-08', { fuel: 10_000, card: 4_500 })])
    expect(cardExtras(totals, [{ kind: 'humo', count: 3, net: 4_500 }])).toEqual([])
  })
})

describe('hisoblash sxemasi', () => {
  const one = day('2026-12-08', {
    fuel: 1_000_000,
    card: 400_000,
    credit: 50_000,
    expense: 120_000,
    expenseCard: 20_000,
  })
  one.other = { total: 30_000, cash: 30_000, card: 0, transfer: 0 }
  one.credit.backCash = 10_000
  one.cashOut = 200_000
  const fuels = soldFuels(FUELS, [sold('2026-12-08', 'propan', 100, 1_000_000)], {
    from: '2026-12-08',
    to: '2026-12-08',
  })
  const scheme = moneyScheme(sumFinance([one]), fuels, [{ kind: 'uzcard', count: 4, net: 400_000 }])

  it("har qadam qo'shib chiqilganda natijaga teng va keyingi qadamga o'tadi", () => {
    expect(scheme.map((item) => [item.key, item.value, item.ok])).toEqual([
      ['sales', 1_030_000, true],
      ['paid', 580_000, true],
      ['cash', 290_000, true],
      ['result', 910_000, true],
    ])
    expect(scheme[1].lines[0]).toMatchObject({ key: 'income', value: scheme[0].value })
    expect(scheme[2].lines[0]).toMatchObject({ key: 'cash', value: scheme[1].value })
  })

  it("bo'sh qatorlar ko'rsatilmaydi, terminal va xarajat esa doim bor", () => {
    expect(scheme[1].lines.map((item) => item.key)).toEqual(['income', 'card', 'credit'])
    expect(scheme[2].lines.map((item) => item.key)).toEqual([
      'cash',
      'backCash',
      'expenseCash',
      'cashOut',
    ])
    const empty = moneyScheme(sumFinance([emptyDay('2026-12-08')]), [], [])
    expect(empty.every((item) => item.ok && item.value === 0)).toBe(true)
    expect(empty[1].lines.map((item) => item.key)).toEqual(['income', 'card'])
  })

  it("savdo ikki hisobda har xil bo'lsa — mos emas", () => {
    const broken = moneyScheme(sumFinance([one]), [{ ...fuels[0], amount: 900_000 }], [])
    expect(broken[0].ok).toBe(false)
  })
})

describe('tekshiruv', () => {
  const keys = (days: FinanceDay[], amount?: number) => {
    const total = amount ?? days.reduce((sum, item) => sum + item.fuel.total, 0)
    const fuels = soldFuels(FUELS, [sold('2026-12-05', 'propan', 1, total)], {
      from: '2026-12-01',
      to: TODAY,
    })
    return moneyIssues(days, moneyScheme(sumFinance(days), fuels, []), TODAY)
  }

  it("kamchiliksiz davr — bo'sh ro'yxat; bugun tekshirilmaydi", () => {
    expect(
      keys([
        emptyDay('2026-12-01'), // hisob hali boshlanmagan
        day('2026-12-08', { fuel: 1_000, card: 300 }),
        day('2026-12-09', { fuel: 1_000, card: 300 }),
        emptyDay(TODAY),
      ]),
    ).toEqual([])
  })

  it("savdosiz kun, terminali savdodan ko'p kun va terminalsiz kun topiladi", () => {
    const issues = keys([
      day('2026-12-06', { fuel: 1_000, card: 300 }),
      day('2026-12-07', { card: 500 }),
      day('2026-12-08', { fuel: 1_000, card: 1_200 }),
      day('2026-12-09', { fuel: 1_000 }),
    ])
    expect(issues.map((item) => [item.key, item.days])).toEqual([
      ['noSale', ['2026-12-07']],
      ['negativeCash', ['2026-12-08']],
      ['noTerminal', ['2026-12-09']],
    ])
  })

  it('terminal umuman ishlatilmasa — terminalsiz kun xato emas', () => {
    expect(keys([day('2026-12-08', { fuel: 1_000 }), day('2026-12-09', { fuel: 900 })])).toEqual([])
  })

  it('kassa sanogʻidagi farq va ikki xil savdo summasi', () => {
    const counted = day('2026-12-08', { fuel: 1_000_000 })
    counted.opening = 100_000
    counted.closing = 1_070_000
    expect(keys([counted])).toEqual([{ key: 'cashGap', days: ['2026-12-08'], amount: -30_000 }])
    expect(keys([day('2026-12-08', { fuel: 1_000_000 })], 900_000)).toEqual([
      { key: 'mismatch', days: [], amount: -100_000 },
    ])
  })
})

describe("uzun oraliqni bo'lib so'rash", () => {
  it('har bir kun roppa-rosa bir marta kiradi', () => {
    expect(splitSpan('2026-12-01', '2026-12-07', 400)).toEqual([
      { from: '2026-12-01', to: '2026-12-07' },
    ])
    expect(splitSpan('2026-12-01', '2026-12-07', 3)).toEqual([
      { from: '2026-12-01', to: '2026-12-03' },
      { from: '2026-12-04', to: '2026-12-06' },
      { from: '2026-12-07', to: '2026-12-07' },
    ])
  })
})
