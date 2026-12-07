import { toNullableNumber, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import { getSupabaseClient } from '@/lib/supabase'
import type { DashboardSummaryJson } from '@/types/database'
import type { DashboardData, KpiBlock } from './types'

const EMPTY_KPI: KpiBlock = { today: 0, yesterday: 0, trend: [] }

/** Baza ulanmaganda ko'rsatiladigan bo'sh natija (soxta raqamlar yo'q) */
export const EMPTY_DASHBOARD: DashboardData = {
  source: 'not-connected',
  kpis: { revenue: EMPTY_KPI, expenses: EMPTY_KPI, vehicles: EMPTY_KPI },
  fuel: [],
  sales: { day: [], week: [], month: [] },
  recent: [],
  cash: { cash: 0, card: 0, transfer: 0 },
  shift: null,
}

/**
 * Bazadan kelgan javobni dashboard ko'rinishiga aylantiradi.
 * Kunlar eskidan yangiga tartiblangan, oxirgisi — bugun (Toshkent vaqti).
 */
export function mapDashboardSummary(raw: DashboardSummaryJson): DashboardData {
  const daily = raw.daily ?? []

  function kpi(pick: (day: (typeof daily)[number]) => unknown): KpiBlock {
    const trend = daily.map((day) => toNumber(pick(day)))
    return { today: trend.at(-1) ?? 0, yesterday: trend.at(-2) ?? 0, trend }
  }

  return {
    source: 'database',
    kpis: {
      revenue: kpi((day) => day.revenue),
      expenses: kpi((day) => day.expenses),
      vehicles: kpi((day) => day.vehicles),
    },
    fuel: (raw.fuel ?? []).map((item) => ({
      id: item.id,
      name: { uz: item.name_uz, ru: item.name_ru },
      kind: item.kind,
      unit: item.unit,
      colorSlot: item.color_slot,
      stock: toNumber(item.stock),
      capacity: toNullableNumber(item.capacity),
      soldToday: toNumber(item.sold_today),
    })),
    sales: {
      day: daily.map((day) => ({ key: day.day, revenue: toNumber(day.revenue) })),
      week: (raw.weekly ?? []).map((week) => ({
        key: week.start,
        revenue: toNumber(week.revenue),
      })),
      month: (raw.monthly ?? []).map((month) => ({
        key: month.start,
        revenue: toNumber(month.revenue),
      })),
    },
    recent: (raw.recent ?? []).map((item) => {
      const name =
        item.name_uz !== null && item.name_ru !== null
          ? { uz: item.name_uz, ru: item.name_ru }
          : undefined
      const isFuel = item.kind === 'fuel_sale' || item.kind === 'fuel_delivery'
      return {
        id: item.id,
        kind: item.kind,
        amount: toNumber(item.amount),
        occurredAt: item.occurred_at,
        fuelName: isFuel ? name : undefined,
        categoryName: isFuel ? undefined : name,
        description: item.description,
        quantity: toNullableNumber(item.quantity),
        unit: item.unit,
      }
    }),
    cash: {
      cash: toNumber(raw.cash?.cash),
      card: toNumber(raw.cash?.card),
      transfer: toNumber(raw.cash?.transfer),
    },
    shift: raw.shift
      ? { id: raw.shift.id, employeeName: raw.shift.employee_name, startedAt: raw.shift.opened_at }
      : null,
  }
}

/**
 * Dashboard ma'lumotlarini bitta so'rov bilan oladi (dashboard_summary funksiyasi).
 * Har bir raqam foydalanuvchining o'z ruxsatlari doirasida hisoblanadi:
 * masalan, operator xarajatlarni ko'ra olmaydi — unda xarajat 0 bo'lib chiqadi.
 * Supabase ulanmagan bo'lsa — bo'sh natija ("baza ulanmagan" yozuvi bilan).
 */
export async function fetchDashboard(): Promise<DashboardData> {
  const client = getSupabaseClient()
  if (!client) return EMPTY_DASHBOARD
  const { data, error } = await client.rpc('dashboard_summary')
  if (error) throw toAppError(error)
  return mapDashboardSummary(data)
}
