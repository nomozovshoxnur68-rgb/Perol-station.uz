import type { SupabaseClient } from '@supabase/supabase-js'
import { isTerminalKind } from '@/features/panels/types'
import { requireClient, toNumber } from '@/lib/api-client'
import { addDays, dateFromKey, splitSpan, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { getSupabaseClient } from '@/lib/supabase'
import type { ReportSummaryJson } from '@/types/database'
import { sumKinds, type KindTotal } from './money'
import type { ReportData, ReportDay } from './types'

/** Bo'sh kunlar ro'yxati (baza ulanmaganda) — grafiklar o'qlari baribir chiziladi */
function emptyDays(from: string, to: string): ReportDay[] {
  const days: ReportDay[] = []
  for (let date = dateFromKey(from); toDateKey(date) <= to; date = addDays(date, 1)) {
    days.push({
      key: toDateKey(date),
      vehicles: 0,
      fuelRevenue: 0,
      otherIncome: 0,
      revenue: 0,
      expenses: 0,
      net: 0,
    })
  }
  return days
}

/** Baza ulanmaganda: soxta raqamsiz bo'sh hisobot */
export function emptyReport(from: string, to: string): ReportData {
  return {
    source: 'not-connected',
    from,
    to,
    days: emptyDays(from, to),
    fuelDaily: [],
    fuel: [],
    expenseCategories: [],
  }
}

/** Bazadan kelgan javobni ilova ko'rinishiga aylantiradi */
export function mapReportSummary(raw: ReportSummaryJson): ReportData {
  return {
    source: 'database',
    from: raw.from,
    to: raw.to,
    days: (raw.days ?? []).map((day) => {
      const fuelRevenue = toNumber(day.fuel_revenue)
      const otherIncome = toNumber(day.other_income)
      const expenses = toNumber(day.expenses)
      const revenue = fuelRevenue + otherIncome
      return {
        key: day.day,
        vehicles: toNumber(day.vehicles),
        fuelRevenue,
        otherIncome,
        revenue,
        expenses,
        net: revenue - expenses,
      }
    }),
    fuelDaily: (raw.fuel_daily ?? []).map((item) => ({
      key: item.day,
      fuelId: item.fuel_category_id,
      quantity: toNumber(item.quantity),
      amount: toNumber(item.amount),
    })),
    fuel: (raw.fuel ?? []).map((item) => ({
      id: item.id,
      name: { uz: item.name_uz, ru: item.name_ru },
      kind: item.kind,
      unit: item.unit,
      colorSlot: item.color_slot,
      quantity: toNumber(item.quantity),
      amount: toNumber(item.amount),
    })),
    expenseCategories: (raw.expense_categories ?? []).map((item) => ({
      id: item.id,
      name: { uz: item.name_uz, ru: item.name_ru },
      amount: toNumber(item.amount),
    })),
  }
}

/**
 * Hisobot: berilgan kunlar oralig'i (Toshkent sanasi, ikkala chet ham kiradi).
 * Raqamlar foydalanuvchining o'z ruxsatlari doirasida hisoblanadi.
 */
export async function fetchReport(from: string, to: string): Promise<ReportData> {
  const client = getSupabaseClient()
  if (!client) return emptyReport(from, to)
  const { data, error } = await client.rpc('report_summary', { p_from: from, p_to: to })
  if (error) throw toAppError(error)
  return mapReportSummary(data)
}

/** terminal_days bitta so'rovda ko'pi bilan shuncha kun qaytaradi */
const TERMINAL_DAYS_MAX = 400

/** Davrda terminal orqali tushgan pul karta turlari bo'yicha (kassaga kiritilgani) */
export async function fetchTerminalKinds(from: string, to: string): Promise<KindTotal[]> {
  const client = requireClient() as unknown as SupabaseClient
  const parts = await Promise.all(
    splitSpan(from, to, TERMINAL_DAYS_MAX).map(async (span) => {
      const { data, error } = await client.rpc('terminal_days', {
        p_from: span.from,
        p_to: span.to,
      })
      if (error) throw toAppError(error)
      return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
        kind: isTerminalKind(row.kind) ? row.kind : ('other' as const),
        count: toNumber(row.count),
        net: toNumber(row.net),
      }))
    }),
  )
  return sumKinds(parts.flat())
}
