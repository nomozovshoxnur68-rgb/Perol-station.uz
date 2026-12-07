/**
 * Dashboard hisob-kitoblari. Komponentlardan alohida turadi — shunda
 * testlar bilan oson tekshiriladi.
 */
import type { DashboardData, FuelStockItem, KpiBlock, OperationKind } from './types'

/**
 * Kechaga nisbatan o'zgarish foizi.
 * Kecha 0 bo'lsa foizni hisoblab bo'lmaydi — null qaytadi (kartada ko'rsatilmaydi).
 */
export function percentChange(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null
  return ((current - previous) / previous) * 100
}

/** Sof natija = kirim − chiqim (bugun, kecha va har bir kun uchun) */
export function netKpi(revenue: KpiBlock, expenses: KpiBlock): KpiBlock {
  const length = Math.min(revenue.trend.length, expenses.trend.length)
  return {
    today: revenue.today - expenses.today,
    yesterday: revenue.yesterday - expenses.yesterday,
    trend: Array.from({ length }, (_, index) => revenue.trend[index] - expenses.trend[index]),
  }
}

export type StockLevel = 'ok' | 'low' | 'critical'

/** Qoldiq sig'imning necha foizi bo'lsa "kam" / "juda kam" deb hisoblanadi */
export const LOW_STOCK_RATIO = 0.25
export const CRITICAL_STOCK_RATIO = 0.1

export interface StockStatus {
  /** 0..1 oralig'ida to'lganlik; sig'im noma'lum bo'lsa null */
  ratio: number | null
  level: StockLevel
}

export function stockStatus(item: Pick<FuelStockItem, 'stock' | 'capacity'>): StockStatus {
  if (item.capacity === null || item.capacity <= 0) return { ratio: null, level: 'ok' }
  const ratio = Math.min(Math.max(item.stock / item.capacity, 0), 1)
  const level: StockLevel =
    ratio < CRITICAL_STOCK_RATIO ? 'critical' : ratio < LOW_STOCK_RATIO ? 'low' : 'ok'
  return { ratio, level }
}

/** Kirim turidagi operatsiyalar (qolganlari — chiqim) */
const INCOMING: ReadonlySet<OperationKind> = new Set(['fuel_sale', 'income'])

export function isIncoming(kind: OperationKind): boolean {
  return INCOMING.has(kind)
}

/** Grafikda ko'rsatishga arziydigan ma'lumot bormi */
export function hasAnyValue(values: readonly number[]): boolean {
  return values.some((value) => value !== 0)
}

export interface LowStockNotification {
  id: string
  type: 'low_stock'
  level: Exclude<StockLevel, 'ok'>
  item: FuelStockItem
}

export type DashboardNotification = LowStockNotification

/** Bildirishnomalar: hozircha kam qolgan yoqilg'i (eng xavflisi birinchi) */
export function buildNotifications(data: DashboardData | undefined): DashboardNotification[] {
  if (!data) return []
  return data.fuel
    .map((item) => ({ item, status: stockStatus(item) }))
    .filter(({ status }) => status.level !== 'ok')
    .sort((a, b) => (a.status.ratio ?? 1) - (b.status.ratio ?? 1))
    .map(({ item, status }) => ({
      id: `low_stock:${item.id}`,
      type: 'low_stock' as const,
      level: status.level as Exclude<StockLevel, 'ok'>,
      item,
    }))
}
