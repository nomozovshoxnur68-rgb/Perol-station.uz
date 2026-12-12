import type { CashType } from '@/features/finance/api'
import { expectedCash, type FinanceDay } from '@/features/finance/calc'
import { addDays, dateFromKey, getTashkentDayRange, toDateKey } from '@/lib/dates'
import type { MoneyEntry, RuleInput } from './types'

/** Kirim-xarajat va kunlik hisobot uchun hisob-kitoblar (sof funksiyalar — testlanadi) */

/** O'zbekistonda muomaladagi qog'oz pullar, kattasidan */
export const BANKNOTES = [200_000, 100_000, 50_000, 20_000, 10_000, 5_000, 2_000, 1_000] as const

/** Sanalgan kupyuralar: {"100000": 12} → 1 200 000; noto'g'ri yozilgani hisobga olinmaydi */
export function sumBanknotes(counts: Readonly<Record<string, number>>): number {
  return Object.entries(counts).reduce((sum, [note, count]) => {
    const value = Number(note)
    return Number.isFinite(value) && Number.isInteger(count) && count > 0
      ? sum + value * count
      : sum
  }, 0)
}

/** Nolga teng yoki bo'sh kupyuralarsiz; hammasi bo'sh bo'lsa — null */
export function cleanBanknotes(
  counts: Readonly<Record<string, number>>,
): Record<string, number> | null {
  const entries = Object.entries(counts).filter(([, count]) => Number.isInteger(count) && count > 0)
  return entries.length > 0 ? Object.fromEntries(entries) : null
}

/** O'sish foizi; solishtirish uchun asos bo'lmasa — null */
export function changePercent(value: number, base: number): number | null {
  return base > 0 ? ((value - base) / base) * 100 : null
}

/** Kassa yozuvining vaqti: bugun — hozir; o'tgan kunda sanoq kun boshiga yoki oxiriga yoziladi */
export function cashTime(day: string, type: CashType, now: Date): string {
  if (day === toDateKey(now)) return now.toISOString()
  const { start, end } = getTashkentDayRange(dateFromKey(day))
  return type === 'opening'
    ? new Date(new Date(start).getTime() + 60_000).toISOString()
    : new Date(new Date(end).getTime() - 60_000).toISOString()
}

export interface CashStep {
  code: 'opening' | 'fuel' | 'income' | 'credit' | 'cashIn' | 'expense' | 'cashOut' | 'expected'
  value: number
  /** Ustun qayerdan qayergacha (kassadagi pul miqdori) */
  from: number
  to: number
}

/**
 * Kassa sxemasi: kun boshidagi pul → naqd savdo, kirim, qaytgan qarz, xarajat … → kun oxirida
 * bo'lishi kerak (bazadagi private.cash_state bilan bir xil).
 * Nol bo'lgan bosqichlar tashlanadi. Kun boshi sanalmagan bo'lsa, noldan boshlanadi.
 */
export function cashSteps(day: FinanceDay): CashStep[] {
  const opening = day.opening ?? 0
  const steps: CashStep[] = [{ code: 'opening', value: opening, from: 0, to: opening }]
  let level = opening
  const moves: [CashStep['code'], number][] = [
    ['fuel', day.fuel.cash],
    ['income', day.other.cash],
    ['credit', day.credit.backCash],
    ['cashIn', day.cashIn],
    ['expense', -day.expense.cash],
    ['cashOut', -day.cashOut],
  ]
  for (const [code, value] of moves) {
    if (value === 0) continue
    steps.push({ code, value, from: level, to: level + value })
    level += value
  }
  const expected = expectedCash(day) ?? level
  steps.push({ code: 'expected', value: expected, from: 0, to: expected })
  return steps
}

/** Nechta yozuvni tizim o'zi qo'shgan (0–100) */
export function autoShare(entries: readonly Pick<MoneyEntry, 'source'>[]): number {
  if (entries.length === 0) return 0
  const auto = entries.filter((entry) => entry.source !== 'manual').length
  return Math.round((auto / entries.length) * 100)
}

/** Takrorlanadigan yozuv keyingi safar qaysi kuni bo'ladi (bugun ham kiradi); tugagan bo'lsa — null */
export function nextRuleDay(
  rule: Pick<RuleInput, 'every' | 'weekDay' | 'monthDay' | 'startsOn' | 'endsOn' | 'isActive'>,
  today: string,
): string | null {
  if (!rule.isActive) return null
  const from = rule.startsOn > today ? rule.startsOn : today
  // Eng uzun oraliq — bir oy; zaxira bilan qaraymiz
  for (let step = 0; step <= 62; step += 1) {
    const day = toDateKey(addDays(dateFromKey(from), step))
    if (rule.endsOn && day > rule.endsOn) return null
    const [year = 0, month = 1, date = 1] = day.split('-').map(Number)
    const weekday = dateFromKey(day).getUTCDay() || 7
    const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate()
    const due =
      rule.every === 'day' ||
      (rule.every === 'week' && weekday === rule.weekDay) ||
      (rule.every === 'month' && date === Math.min(rule.monthDay ?? 1, lastDay))
    if (due) return day
  }
  return null
}
