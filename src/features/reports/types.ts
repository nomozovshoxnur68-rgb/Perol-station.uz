import type { FuelKind, LocalizedText } from '@/features/dashboard/types'
import type { FuelUnit } from '@/lib/format'

/** Bitta kun (yoki oy) bo'yicha raqamlar */
export interface ReportDay {
  /** "2026-12-06" (oylik guruhda — oyning 1-kuni) */
  key: string
  vehicles: number
  fuelRevenue: number
  otherIncome: number
  /** Kirim = yoqilg'i savdosi + boshqa kirimlar */
  revenue: number
  expenses: number
  /** Natija = kirim − chiqim */
  net: number
}

/** Yoqilg'i turi va uning davr bo'yicha jami sotuvi */
export interface ReportFuel {
  id: string
  name: LocalizedText
  kind: FuelKind
  unit: FuelUnit
  colorSlot: number
  quantity: number
  amount: number
}

export interface ReportFuelDay {
  key: string
  fuelId: string
  quantity: number
  amount: number
}

export interface ReportExpenseCategory {
  id: string
  name: LocalizedText
  amount: number
}

/**
 * source:
 *  - database      — haqiqiy ma'lumot
 *  - not-connected — baza ulanmagan (hamma narsa bo'sh)
 *  - demo          — faqat ishlab chiqishda dizaynni ko'rish uchun namuna
 */
export interface ReportData {
  source: 'database' | 'not-connected' | 'demo'
  from: string
  to: string
  days: ReportDay[]
  fuelDaily: ReportFuelDay[]
  fuel: ReportFuel[]
  expenseCategories: ReportExpenseCategory[]
}

export interface ReportTotals {
  vehicles: number
  revenue: number
  fuelRevenue: number
  otherIncome: number
  expenses: number
  net: number
}
