import { describe, expect, it } from 'vitest'
import { changePercent, currentItem, priceAt } from './calc'
import type { PriceItem } from './types'

const item = (over: Partial<PriceItem>): PriceItem => ({
  id: 'a',
  fuelId: 'metan',
  oldPrice: null,
  price: 4000,
  startsAt: '2026-12-01T00:00:00+05:00',
  createdAt: '2026-12-01T00:00:00+05:00',
  note: null,
  byName: null,
  cancelledAt: null,
  cancelReason: null,
  isLast: false,
  ...over,
})

const items = [
  item({ id: 'd', price: 9999, startsAt: '2026-12-18T16:00:00+05:00', cancelledAt: 'x' }),
  item({ id: 'c', price: 4500, startsAt: '2026-12-18T14:30:00+05:00', isLast: true }),
  item({ id: 'b', price: 4300, startsAt: '2026-12-18T09:00:00+05:00' }),
  item({}),
]

describe('narx tarixi', () => {
  it('shu paytda amalda bo‘lgan narxni topadi, bekor qilinganini hisobga olmaydi', () => {
    expect(priceAt(items, 'metan', '2026-12-18T08:59:00+05:00')).toBe(4000)
    expect(priceAt(items, 'metan', '2026-12-18T09:00:00+05:00')).toBe(4300)
    expect(priceAt(items, 'metan', '2026-12-18T14:29:59+05:00')).toBe(4300)
    expect(priceAt(items, 'metan', '2026-12-18T18:00:00+05:00')).toBe(4500)
    expect(priceAt(items, 'metan', '2026-11-01T00:00:00+05:00')).toBeNull()
    expect(priceAt(items, 'propan', '2026-12-18T18:00:00+05:00')).toBeNull()
    expect(priceAt(items, 'metan', 'xato')).toBeNull()
  })

  it('amaldagi narx va necha foizga o‘zgargani', () => {
    expect(currentItem(items, 'metan')?.id).toBe('c')
    expect(changePercent(4000, 4300)).toBe(7.5)
    expect(changePercent(4500, 4300)).toBe(-4.4)
    expect(changePercent(null, 4300)).toBeNull()
  })
})
