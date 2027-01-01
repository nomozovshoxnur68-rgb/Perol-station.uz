import { addDays, dateFromKey, monthStartKey, toDateKey } from '@/lib/dates'
import type { ReportDay, ReportFuelDay } from './types'

/** Hisobot davrlari: Bugun | Hafta (7 kun) | Oy (30 kun) | Yil (12 oy) | tanlangan oraliq */
export type ReportPeriod = 'today' | 'week' | 'month' | 'year' | 'custom'

export interface DateSpan {
  from: string
  to: string
}

/** Oraliqdagi kunlar soni (ikkala chet ham kiradi) */
export function spanLength({ from, to }: DateSpan): number {
  return Math.round((dateFromKey(to).getTime() - dateFromKey(from).getTime()) / 86_400_000) + 1
}

/** Davr bo'yicha sana oralig'i (Toshkent sanasi), oxiri — bugun */
export function periodSpan(period: Exclude<ReportPeriod, 'custom'>, now: Date): DateSpan {
  const to = toDateKey(now)
  if (period === 'today') return { from: to, to }
  if (period === 'week') return { from: toDateKey(addDays(now, -6)), to }
  if (period === 'month') return { from: toDateKey(addDays(now, -29)), to }
  // Yil: joriy oy bilan birga so'nggi 12 oy
  return { from: monthStartKey(now, 11), to }
}

/** Xuddi shunday uzunlikdagi oldingi davr (solishtirish uchun) */
export function previousSpan(span: DateSpan): DateSpan {
  const length = spanLength(span)
  const start = dateFromKey(span.from)
  return { from: toDateKey(addDays(start, -length)), to: toDateKey(addDays(start, -1)) }
}

/** Sanani oraliq bo'ylab ishlatish (grafik bitta kun bo'lsa — so'nggi 7 kun) */
export function chartSpan(span: DateSpan): DateSpan {
  if (span.from !== span.to) return span
  return { from: toDateKey(addDays(dateFromKey(span.to), -6)), to: span.to }
}

export function daysIn(days: readonly ReportDay[], span: DateSpan): ReportDay[] {
  return days.filter((day) => day.key >= span.from && day.key <= span.to)
}

/** Kunlarni oylarga yig'adi (yillik ko'rinish uchun); kalit — oyning 1-kuni */
export function groupByMonth(days: readonly ReportDay[]): ReportDay[] {
  const months = new Map<string, ReportDay>()
  for (const day of days) {
    const key = `${day.key.slice(0, 7)}-01`
    const current = months.get(key)
    months.set(
      key,
      current
        ? {
            key,
            vehicles: current.vehicles + day.vehicles,
            fuelRevenue: current.fuelRevenue + day.fuelRevenue,
            otherIncome: current.otherIncome + day.otherIncome,
            revenue: current.revenue + day.revenue,
            expenses: current.expenses + day.expenses,
            net: current.net + day.net,
          }
        : { ...day, key },
    )
  }
  return [...months.values()].sort((a, b) => a.key.localeCompare(b.key))
}

/** Yoqilg'i bo'yicha sotuv: { key, [fuelId]: qiymat } qatorlari (grafik uchun) */
export function fuelSeries(
  fuelDaily: readonly ReportFuelDay[],
  keys: readonly string[],
  measure: 'quantity' | 'amount',
  byMonth = false,
): Record<string, number | string>[] {
  const rows = new Map<string, Record<string, number | string>>(keys.map((key) => [key, { key }]))
  for (const item of fuelDaily) {
    const key = byMonth ? `${item.key.slice(0, 7)}-01` : item.key
    const row = rows.get(key)
    if (!row) continue
    const previous = typeof row[item.fuelId] === 'number' ? (row[item.fuelId] as number) : 0
    row[item.fuelId] = previous + item[measure]
  }
  return [...rows.values()]
}

/** Davrdagi yoqilg'i jami (tur bo'yicha) */
export function fuelTotals(
  fuelDaily: readonly ReportFuelDay[],
  span: DateSpan,
): Map<string, { quantity: number; amount: number }> {
  const totals = new Map<string, { quantity: number; amount: number }>()
  for (const item of fuelDaily) {
    if (item.key < span.from || item.key > span.to) continue
    const current = totals.get(item.fuelId) ?? { quantity: 0, amount: 0 }
    totals.set(item.fuelId, {
      quantity: current.quantity + item.quantity,
      amount: current.amount + item.amount,
    })
  }
  return totals
}

/** Grafik/jadval uchun: davr uzun bo'lsa (60 kundan ko'p) — oylarga yig'iladi */
export function shouldGroupByMonth(span: DateSpan): boolean {
  return spanLength(span) > 62
}
