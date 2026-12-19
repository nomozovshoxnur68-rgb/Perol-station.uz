import type { PriceItem } from './types'

/** Shu paytda amalda bo'lgan narx (tarixda bo'lmasa — null) */
export function priceAt(
  items: readonly PriceItem[],
  fuelId: string,
  at: Date | string,
): number | null {
  const time = new Date(at).getTime()
  if (!Number.isFinite(time)) return null
  let best: PriceItem | null = null
  for (const item of items) {
    if (item.fuelId !== fuelId || item.cancelledAt !== null) continue
    const starts = new Date(item.startsAt).getTime()
    if (starts <= time && (!best || starts >= new Date(best.startsAt).getTime())) best = item
  }
  return best?.price ?? null
}

/** Hozir amaldagi narx yozuvi */
export function currentItem(items: readonly PriceItem[], fuelId: string): PriceItem | null {
  return items.find((item) => item.fuelId === fuelId && item.isLast) ?? null
}

/** Narx necha foizga o'zgardi: 4 000 → 4 300 = +7.5 */
export function changePercent(oldPrice: number | null, price: number): number | null {
  if (oldPrice === null || oldPrice <= 0) return null
  return Math.round(((price - oldPrice) / oldPrice) * 1000) / 10
}
