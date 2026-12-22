import { describe, expect, it } from 'vitest'
import { averageCheck, soldByUnit } from './fuelSold'
import type { FuelStockItem } from './types'

const fuel = (unit: 'm3' | 'l', soldToday: number) => ({ unit, soldToday }) as FuelStockItem

describe('oʻrtacha chek', () => {
  it('savdo ÷ sotuvlar soni', () => expect(averageCheck(600_000, 4)).toBe(150_000))
  it('sotuv boʻlmasa — null (nolga boʻlinmaydi)', () => expect(averageCheck(0, 0)).toBeNull())
})

describe('sotilgan yoqilgʻi', () => {
  it('m³ va litr qoʻshilmaydi', () => {
    const sold = soldByUnit([fuel('m3', 100), fuel('l', 30), fuel('l', 20)])
    expect(sold.primary).toBe(100)
    expect(sold.others).toEqual([['l', 50]])
  })
})
