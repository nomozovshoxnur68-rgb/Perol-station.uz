import { toDateKey } from '@/lib/dates'
import { mapCalcAudit } from './api'
import type { CalcAudit } from './types'

/**
 * Namuna rejimi uchun hisob markazi. Raqamlar bir-biriga bog'liq qilib quriladi:
 * savdo = manbalar yig'indisi = to'lov turlari yig'indisi, kassa = qismlari, foyda = qismlari.
 */

function seed(day: string): number {
  let hash = 0
  for (const char of day) hash = (hash * 31 + char.charCodeAt(0)) % 1000
  return 0.82 + (hash % 37) / 100
}

const round = (value: number, step = 1000) => Math.round(value / step) * step

export function demoCalcAudit(day: string, now: Date): CalcAudit {
  const today = toDateKey(now)
  const isToday = day === today
  const k = isToday ? 1 : seed(day)

  const kassa = round(9_420_000 * k)
  const device = round(3_180_000 * k)
  const vehicles = round(1_260_000 * k)
  const revenue = kassa + device + vehicles
  const card = round(4_460_000 * k)
  const transfer = round(900_000 * k)
  const credit = round(600_000 * k)
  const cash = revenue - card - transfer - credit
  const backCash = round(250_000 * k)
  const backTransfer = round(100_000 * k)
  const incomeCash = round(300_000 * k)
  const incomeTotal = round(450_000 * k)
  const expenseCash = round(380_000 * k)
  const fuelPurchase = isToday ? 1_800_000 : 0
  const opening = 1_500_000
  const cashOut = 5_000_000
  const flow = cash + incomeCash - expenseCash - cashOut + backCash
  const expected = opening + flow
  const closing = isToday ? expected - 5_000 : expected
  const kassaSales = kassa + device
  const kassaExpected = kassaSales - card - credit + backCash
  const cost = round(revenue * 0.8)
  const commission = round(card * 0.01, 100)
  const profit = revenue - cost + incomeTotal - expenseCash - commission
  const fuels = [
    {
      id: 'demo-fuel-metan',
      name_uz: 'Metan',
      name_ru: 'Метан',
      unit: 'm3',
      color_slot: 1,
      sold: Math.round(2_010 * k),
      came: 0,
      credit: 60,
      book: 0,
      has_book: false,
      has_counts: false,
      fifo: 0,
      tanks: 1,
      tanks_capacity: 4_000,
      tanks_live: null,
      tanks_reading: null,
    },
    {
      id: 'demo-fuel-ai92',
      name_uz: 'AI-92',
      name_ru: 'АИ-92',
      unit: 'l',
      color_slot: 2,
      sold: Math.round(420 * k),
      came: 0,
      credit: 0,
      book: 7_650,
      has_book: true,
      has_counts: false,
      fifo: 7_650,
      tanks: 1,
      tanks_capacity: 20_000,
      tanks_live: isToday ? 7_600 : null,
      tanks_reading: true,
    },
    {
      id: 'demo-fuel-propan',
      name_uz: 'Propan',
      name_ru: 'Пропан',
      unit: 'l',
      color_slot: 3,
      sold: Math.round(210 * k),
      came: isToday ? 1_000 : 0,
      credit: 0,
      book: 1_230,
      has_book: true,
      has_counts: false,
      fifo: 1_230,
      tanks: 1,
      tanks_capacity: 10_000,
      tanks_live: isToday ? 1_200 : null,
      tanks_reading: true,
    },
  ]
  const tankLines = fuels
    .filter((fuel) => fuel.tanks_live !== null)
    .map((fuel) => ({
      name_uz: fuel.name_uz,
      name_ru: fuel.name_ru,
      unit: fuel.unit,
      book: fuel.book,
      tanks: fuel.tanks_live,
      diff: (fuel.tanks_live ?? 0) - fuel.book,
      ok: true,
    }))
  const checks = [
    {
      code: 'revenue_link',
      status: 'ok',
      params: { daily: revenue, reports: revenue, profit: revenue, kassa: revenue },
    },
    {
      code: 'split',
      status: 'ok',
      params: { total: revenue, cash, card, transfer, credit, sum: revenue },
    },
    {
      code: 'terminal_sales',
      status: 'ok',
      params: { terminal: card, sales: kassaSales, gap: card - kassaSales },
    },
    { code: 'credit_sales', status: 'ok', params: { fuels: [] } },
    {
      code: 'cash',
      status: closing === expected ? 'ok' : 'warn',
      params: { expected, closing, gap: closing - expected, flow },
    },
    { code: 'stock_negative', status: 'ok', params: { fuels: [] } },
    ...(isToday
      ? [
          { code: 'stock_tanks', status: 'ok', params: { fuels: tankLines } },
          { code: 'fifo', status: 'ok', params: { fuels: [] } },
        ]
      : []),
    { code: 'unknown_cost', status: 'ok', params: { amount: 0 } },
    { code: 'meters', status: 'ok', params: { gaps: 0 } },
  ]
  return mapCalcAudit({
    day,
    today,
    sources: {
      kassa: { amount: kassa, quantity: Math.round(1_570 * k), count: 6 },
      device: { amount: device, quantity: Math.round(530 * k), count: 84 },
      vehicles: { amount: vehicles, quantity: Math.round(210 * k), count: 23 },
      terminal: { paid: card + 60_000, refunded: 60_000, fuel: card },
      credit: { given: credit, back_cash: backCash, back_card: 0, back_transfer: backTransfer },
      income: { total: incomeTotal, cash: incomeCash },
      expense: { total: expenseCash + fuelPurchase, cash: expenseCash, fuel_purchase: fuelPurchase },
      deliveries: {
        quantity: isToday ? 1_000 : 0,
        cost: isToday ? 9_000_000 : 0,
        count: isToday ? 1 : 0,
      },
      cash: { opening, closing, in: 0, out: cashOut },
    },
    totals: {
      revenue,
      cash,
      card,
      transfer,
      credit,
      kassa_sales: kassaSales,
      kassa_expected: kassaExpected,
      cash_flow: flow,
      cash_expected: expected,
      cash_gap: closing - expected,
    },
    profit: {
      revenue,
      unknown_revenue: 0,
      cost,
      gross: revenue - cost,
      income: incomeTotal,
      expense: expenseCash,
      fuel_purchase: fuelPurchase,
      commission,
      profit,
      complete: true,
    },
    fuels,
    checks,
  })
}
