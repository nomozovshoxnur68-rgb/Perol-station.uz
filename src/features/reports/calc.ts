import { addDays, dateFromKey, monthStartKey, toDateKey } from '@/lib/dates'
import type { ReportData, ReportDay, ReportFuelDay, ReportTotals } from './types'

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

/** Bir nechta oraliqni qamraydigan bitta so'rov oralig'i */
export function coveringSpan(...spans: DateSpan[]): DateSpan {
  return {
    from: spans.reduce((min, span) => (span.from < min ? span.from : min), spans[0].from),
    to: spans.reduce((max, span) => (span.to > max ? span.to : max), spans[0].to),
  }
}

export function daysIn(days: readonly ReportDay[], span: DateSpan): ReportDay[] {
  return days.filter((day) => day.key >= span.from && day.key <= span.to)
}

export function sumDays(days: readonly ReportDay[]): ReportTotals {
  return days.reduce<ReportTotals>(
    (sum, day) => ({
      vehicles: sum.vehicles + day.vehicles,
      revenue: sum.revenue + day.revenue,
      fuelRevenue: sum.fuelRevenue + day.fuelRevenue,
      otherIncome: sum.otherIncome + day.otherIncome,
      expenses: sum.expenses + day.expenses,
      net: sum.net + day.net,
    }),
    { vehicles: 0, revenue: 0, fuelRevenue: 0, otherIncome: 0, expenses: 0, net: 0 },
  )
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

export function hasReportData(report: ReportData): boolean {
  return report.days.some((day) => day.vehicles > 0 || day.revenue > 0 || day.expenses > 0)
}
