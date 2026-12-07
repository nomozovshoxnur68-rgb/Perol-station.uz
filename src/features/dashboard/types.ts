/**
 * Dashboard ko'rsatadigan ma'lumotlarning "shakli".
 * 3–4-bosqichlarda Supabase'dan kelgan javob shu turlarga aylantiriladi,
 * shuning uchun komponentlar bazaga bog'liq emas.
 */
import type { FuelUnit } from '@/lib/format'

/** Ikki tildagi matn (masalan, yoqilg'i nomi bazada ikki tilda saqlanadi) */
export interface LocalizedText {
  uz: string
  ru: string
}

export type PaymentMethod = 'cash' | 'card' | 'transfer'

export type FuelKind = 'petrol' | 'diesel' | 'methane' | 'propane'

/** Bitta ko'rsatkich: bugun, kecha va so'nggi kunlar tendensiyasi */
export interface KpiBlock {
  today: number
  yesterday: number
  /** So'nggi 7 kun (eng oxirgisi — bugun). Bo'sh bo'lishi mumkin. */
  trend: number[]
}

export interface DashboardKpis {
  revenue: KpiBlock
  expenses: KpiBlock
  vehicles: KpiBlock
}

export interface FuelStockItem {
  id: string
  name: LocalizedText
  kind: FuelKind
  unit: FuelUnit
  /** Grafik rangi tartib raqami (1..8) — toifaga doimiy bog'langan */
  colorSlot: number
  /** Hozirgi qoldiq */
  stock: number
  /** Rezervuar sig'imi; metan quvurdan kelsa — null */
  capacity: number | null
  soldToday: number
}

export type SalesPeriod = 'day' | 'week' | 'month'

/** Grafikdagi bitta nuqta. key: kun "2026-12-06", hafta boshi yoki oy "2026-12-01" */
export interface SalesPoint {
  key: string
  revenue: number
}

export type SalesSeries = Record<SalesPeriod, SalesPoint[]>

export type OperationKind = 'fuel_sale' | 'fuel_delivery' | 'income' | 'expense' | 'salary'

export interface RecentOperation {
  id: string
  kind: OperationKind
  /** Har doim musbat; kirim yoki chiqim ekani kind'dan aniqlanadi */
  amount: number
  occurredAt: string
  fuelName?: LocalizedText
  /** Kirim/xarajat turkumi (masalan, "Avtomoyka", "Elektr energiyasi") */
  categoryName?: LocalizedText
  description?: string | null
  /** Yoqilg'i qabulida: miqdor va birlik (narxi yozilmagan bo'lsa shu ko'rsatiladi) */
  quantity?: number | null
  unit?: FuelUnit | null
}

export type CashBreakdown = Record<PaymentMethod, number>

export interface CurrentShift {
  id: string
  employeeName: string
  startedAt: string
}

/**
 * source:
 *  - database      — haqiqiy ma'lumot (3–4-bosqichdan keyin)
 *  - not-connected — baza hali ulanmagan, hamma narsa bo'sh
 *  - demo          — faqat ishlab chiqishda dizaynni ko'rish uchun namuna
 */
export type DashboardSource = 'database' | 'not-connected' | 'demo'

export interface DashboardData {
  source: DashboardSource
  kpis: DashboardKpis
  fuel: FuelStockItem[]
  sales: SalesSeries
  recent: RecentOperation[]
  cash: CashBreakdown
  shift: CurrentShift | null
}
