import { toNumber, toNullableNumber } from '@/lib/api-client'
import type { FinanceDayJson, PaymentMethodEnum } from '@/types/database'

/**
 * Kunlik kirim-chiqim hisobi (sof funksiyalar — testlanadi).
 *
 *   Kirim   = yoqilg'i savdosi + boshqa kirimlar
 *   Natija  = kirim − chiqim
 *   Kassa (naqd) harakati = naqd savdo + naqd kirim − naqd chiqim + kassaga qo'shilgan − olingan
 *   Kun oxirida kassada bo'lishi kerak = kun boshidagi sanoq + naqd harakat
 *   Farq    = kun oxiridagi sanoq − bo'lishi kerak (+ ortiqcha, − kam)
 */

export type Method = PaymentMethodEnum
export const METHODS: readonly Method[] = ['cash', 'card', 'transfer']

export interface Split {
  total: number
  cash: number
  card: number
  transfer: number
}

export interface FinanceDay {
  /** "2026-12-08" */
  key: string
  vehicles: number
  /** Yoqilg'i savdosi */
  fuel: Split
  /** Boshqa kirimlar (ijara, xizmat ...) */
  other: Split
  expense: Split
  cashIn: number
  cashOut: number
  /** Kun boshidagi kassa sanog'i (birinchisi) */
  opening: number | null
  /** Kun oxiridagi kassa sanog'i (oxirgisi) */
  closing: number | null
}

export function emptySplit(): Split {
  return { total: 0, cash: 0, card: 0, transfer: 0 }
}

export function addSplit(a: Split, b: Split): Split {
  return {
    total: a.total + b.total,
    cash: a.cash + b.cash,
    card: a.card + b.card,
    transfer: a.transfer + b.transfer,
  }
}

export function emptyDay(key: string): FinanceDay {
  return {
    key,
    vehicles: 0,
    fuel: emptySplit(),
    other: emptySplit(),
    expense: emptySplit(),
    cashIn: 0,
    cashOut: 0,
    opening: null,
    closing: null,
  }
}

/** Bazadagi javob (daily_finance / daily_closings.data) → ilova ko'rinishi */
export function mapFinanceDay(raw: FinanceDayJson): FinanceDay {
  const split = (prefix: 'fuel' | 'income' | 'expense'): Split => ({
    total: toNumber(raw[`${prefix}_total`]),
    cash: toNumber(raw[`${prefix}_cash`]),
    card: toNumber(raw[`${prefix}_card`]),
    transfer: toNumber(raw[`${prefix}_transfer`]),
  })
  return {
    key: String(raw.day).slice(0, 10),
    vehicles: toNumber(raw.vehicles),
    fuel: split('fuel'),
    other: split('income'),
    expense: split('expense'),
    cashIn: toNumber(raw.cash_in),
    cashOut: toNumber(raw.cash_out),
    opening: toNullableNumber(raw.opening),
    closing: toNullableNumber(raw.closing),
  }
}

/** Jami kirim to'lov turlari bo'yicha (yoqilg'i + boshqa kirim) */
export function incomeSplit(day: FinanceDay): Split {
  return addSplit(day.fuel, day.other)
}

export function totalIncome(day: FinanceDay): number {
  return day.fuel.total + day.other.total
}

export function netResult(day: FinanceDay): number {
  return totalIncome(day) - day.expense.total
}

/** Kun davomida kassadagi naqd pulning o'zgarishi */
export function cashFlow(day: FinanceDay): number {
  return day.fuel.cash + day.other.cash - day.expense.cash + day.cashIn - day.cashOut
}

/** Kun oxirida kassada bo'lishi kerak bo'lgan naqd (kun boshidagi sanoq bo'lmasa — noma'lum) */
export function expectedCash(day: FinanceDay): number | null {
  return day.opening === null ? null : day.opening + cashFlow(day)
}

/** Sanoq farqi: + ortiqcha, − kamomad; sanoq yoki kun boshi bo'lmasa — null */
export function cashGap(day: FinanceDay): number | null {
  const expected = expectedCash(day)
  return day.closing === null || expected === null ? null : day.closing - expected
}

export function hasActivity(day: FinanceDay): boolean {
  return (
    day.vehicles > 0 ||
    day.fuel.total > 0 ||
    day.other.total > 0 ||
    day.expense.total > 0 ||
    day.cashIn > 0 ||
    day.cashOut > 0 ||
    day.opening !== null ||
    day.closing !== null
  )
}

export interface FinanceTotals {
  /** Oraliqdagi kunlar soni */
  days: number
  /** Yozuvi bor kunlar */
  activeDays: number
  vehicles: number
  fuel: Split
  other: Split
  income: Split
  expense: Split
  net: number
  cashIn: number
  cashOut: number
  cashFlow: number
  /** Yozuvi bor kunlar bo'yicha o'rtacha natija */
  averageNet: number
  best: { key: string; net: number } | null
  worst: { key: string; net: number } | null
}

export function sumFinance(days: readonly FinanceDay[]): FinanceTotals {
  let fuel = emptySplit()
  let other = emptySplit()
  let expense = emptySplit()
  let vehicles = 0
  let cashIn = 0
  let cashOut = 0
  let activeDays = 0
  let best: FinanceTotals['best'] = null
  let worst: FinanceTotals['worst'] = null
  for (const day of days) {
    fuel = addSplit(fuel, day.fuel)
    other = addSplit(other, day.other)
    expense = addSplit(expense, day.expense)
    vehicles += day.vehicles
    cashIn += day.cashIn
    cashOut += day.cashOut
    if (!hasActivity(day)) continue
    activeDays += 1
    const net = netResult(day)
    if (!best || net > best.net) best = { key: day.key, net }
    if (!worst || net < worst.net) worst = { key: day.key, net }
  }
  const income = addSplit(fuel, other)
  const net = income.total - expense.total
  return {
    days: days.length,
    activeDays,
    vehicles,
    fuel,
    other,
    income,
    expense,
    net,
    cashIn,
    cashOut,
    cashFlow: income.cash - expense.cash + cashIn - cashOut,
    averageNet: activeDays > 0 ? net / activeDays : 0,
    best,
    worst,
  }
}

// ── Yopilgan kunlar ──────────────────────────────────────────────────────

/**
 * today   — bugungi (yoki kelajakdagi) kun, hali yopilmaydi
 * open    — o'tgan kun, hali yopilmagan
 * closed  — yopilgan va o'shandan beri o'zgarmagan
 * changed — yopilgandan keyin yozuvlar o'zgargan (tekshirish kerak)
 */
export type ClosingState = 'today' | 'open' | 'closed' | 'changed'

export function sameFigures(a: FinanceDay, b: FinanceDay): boolean {
  const same = (x: Split, y: Split) =>
    x.total === y.total && x.cash === y.cash && x.card === y.card && x.transfer === y.transfer
  return (
    a.vehicles === b.vehicles &&
    same(a.fuel, b.fuel) &&
    same(a.other, b.other) &&
    same(a.expense, b.expense) &&
    a.cashIn === b.cashIn &&
    a.cashOut === b.cashOut &&
    a.opening === b.opening &&
    a.closing === b.closing
  )
}

export function closingState(
  day: FinanceDay,
  closed: FinanceDay | undefined,
  todayKey: string,
): ClosingState {
  if (day.key >= todayKey) return 'today'
  if (!closed) return 'open'
  return sameFigures(day, closed) ? 'closed' : 'changed'
}

/** Toifalar bo'yicha yig'indi (katta → kichik) */
export function groupByCategory<T extends { categoryId: string; amount: number }>(
  records: readonly T[],
): { categoryId: string; amount: number; count: number }[] {
  const map = new Map<string, { amount: number; count: number }>()
  for (const record of records) {
    const entry = map.get(record.categoryId) ?? { amount: 0, count: 0 }
    entry.amount += record.amount
    entry.count += 1
    map.set(record.categoryId, entry)
  }
  return [...map.entries()]
    .map(([categoryId, entry]) => ({ categoryId, ...entry }))
    .sort((a, b) => b.amount - a.amount)
}
