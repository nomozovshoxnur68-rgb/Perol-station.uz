import type { FuelUnit } from '@/lib/format'
import type { FuelStockItem } from './types'

/**
 * Sotilgan yoqilg'i birliklar bo'yicha: m³ va litrni qo'shib bo'lmaydi.
 * Asosiy birlik — ro'yxatdagi birinchi turning birligi (odatda metan, m³).
 */
export function soldByUnit(fuel: readonly FuelStockItem[]) {
  const totals = new Map<FuelUnit, number>()
  for (const item of fuel) totals.set(item.unit, (totals.get(item.unit) ?? 0) + item.soldToday)
  const primaryUnit: FuelUnit = fuel[0]?.unit ?? 'm3'
  return {
    primaryUnit,
    primary: totals.get(primaryUnit) ?? 0,
    others: [...totals.entries()].filter(([unit, value]) => unit !== primaryUnit && value > 0),
  }
}

/** O'rtacha chek: bugungi savdo ÷ sotuvlar soni (sotuv bo'lmasa — null) */
export function averageCheck(totalAmount: number, sales: number): number | null {
  return sales > 0 ? totalAmount / sales : null
}
