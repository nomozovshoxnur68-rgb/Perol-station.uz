import { describe, expect, it } from 'vitest'
import { canAccess } from '@/features/auth/permissions'
import type { AppRole } from '@/types/database'
import {
  MOBILE_SLOTS,
  NAV_ITEMS,
  menuGroups,
  navItemFromPath,
  pickMobilePrimary,
  ROLE_WORK,
} from './navigation'

const ROLES: readonly AppRole[] = ['admin', 'owner', 'manager', 'cashier', 'operator', 'accountant']
const allowed = (role: AppRole) => NAV_ITEMS.filter((item) => canAccess(role, item.key))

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

  it('har bir rolning "Mening ishim" sahifalari unga ochiq', () => {
    for (const role of ROLES) {
      for (const key of ROLE_WORK[role]) expect(canAccess(role, key), `${role} → ${key}`).toBe(true)
    }
  })

  it('telefon menyusi: rolning ish tartibida 3 tasi, birinchisi — Mening ishim', () => {
    const forRole = (role: AppRole) =>
      pickMobilePrimary(role, allowed(role)).map((item) => item.key)
    expect(forRole('cashier')).toEqual(['dashboard', 'kassa', 'kolonka'])
    expect(forRole('operator')).toEqual(['dashboard', 'kolonka', 'rezervuar'])
    expect(forRole('accountant')).toEqual(['dashboard', 'kunlik', 'kirim'])
    for (const role of ROLES) {
      expect(forRole(role).length).toBeLessThanOrEqual(MOBILE_SLOTS)
      expect(forRole(role)[0]).toBe('dashboard')
    }
  })

  it("menyu guruhlari: avval rolning ishi, har bo'lim bir marta, ochiq bo'limlarning hammasi bor", () => {
    for (const role of ROLES) {
      const groups = menuGroups(role, allowed(role))
      expect(groups[0]?.key).toBe('work')
      const keys = groups.flatMap((group) => group.items.map((item) => item.key))
      expect(new Set(keys).size).toBe(keys.length)
      expect(new Set(keys)).toEqual(new Set(allowed(role).map((item) => item.key)))
      for (const group of groups) expect(group.items.length).toBeGreaterThan(0)
    }
  })

  it("kassir rahbar, avtomatika va sozlamalarni ko'rmaydi", () => {
    const keys = allowed('cashier').map((item) => item.key)
    expect(keys).not.toContain('rahbar')
    expect(keys).not.toContain('avto')
    expect(keys).toContain('nasiya')
  })

  it('ochiq sahifaning menyu bandi', () => {
    expect(navItemFromPath('/')?.key).toBe('dashboard')
    expect(navItemFromPath('/kassa')?.key).toBe('kassa')
    expect(navItemFromPath('/nasiya')?.key).toBe('nasiya')
    expect(navItemFromPath('/admin')).toBeUndefined()
  })
})
