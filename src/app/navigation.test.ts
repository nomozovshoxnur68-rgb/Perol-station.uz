import { describe, expect, it } from 'vitest'
import { canAccess } from '@/features/auth/permissions'
import { MOBILE_SLOTS, NAV_ITEMS, pickMobilePrimary } from './navigation'

describe('menyu', () => {
  it('kalit va manzillar takrorlanmaydi', () => {
    const keys = NAV_ITEMS.map((item) => item.key)
    const paths = NAV_ITEMS.map((item) => item.path)
    expect(new Set(keys).size).toBe(keys.length)
    expect(new Set(paths).size).toBe(paths.length)
  })

  it('barcha manzillar "/" bilan boshlanadi', () => {
    for (const item of NAV_ITEMS) expect(item.path.startsWith('/')).toBe(true)
  })

  it('telefon menyusi: ruxsat berilganlardan ustuvorlik tartibida 3 tasi', () => {
    const forRole = (role: Parameters<typeof canAccess>[0]) =>
      pickMobilePrimary(NAV_ITEMS.filter((item) => canAccess(role, item.key))).map(
        (item) => item.key,
      )

    expect(forRole('admin')).toEqual(['dashboard', 'reports', 'cameras'])
    // Kassir hisobot va kamerani ko'rmaydi — unga Kassa paneli chiqadi
    expect(forRole('cashier')).toEqual(['dashboard', 'kassa', 'vehicles'])
    expect(forRole('operator')).toEqual(['dashboard', 'cameras', 'vehicles'])
    for (const role of ['admin', 'manager', 'cashier', 'operator', 'accountant'] as const) {
      expect(forRole(role).length).toBeLessThanOrEqual(MOBILE_SLOTS)
    }
  })
})
