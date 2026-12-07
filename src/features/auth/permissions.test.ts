import { describe, expect, it } from 'vitest'
import { NAV_ITEMS } from '@/app/navigation'
import {
  canAccess,
  canDeleteFuelType,
  canEditRecords,
  canManageFuel,
  canManageUsers,
  canReceiveFuel,
  canRecordSales,
  MODULE_ACCESS,
} from './permissions'
import { APP_ROLES } from './types'

describe('rollar boʻyicha ruxsatlar', () => {
  it('har bir menyu boʻlimi uchun ruxsat yozilgan', () => {
    for (const item of NAV_ITEMS) {
      expect(MODULE_ACCESS[item.key].length).toBeGreaterThan(0)
    }
  })

  it('admin hamma boʻlimni ochadi', () => {
    for (const item of NAV_ITEMS) expect(canAccess('admin', item.key)).toBe(true)
  })

  it('bosh sahifa va sozlamalar hamma uchun ochiq', () => {
    for (const role of APP_ROLES) {
      expect(canAccess(role, 'dashboard')).toBe(true)
      expect(canAccess(role, 'settings')).toBe(true)
    }
  })

  it('operator moliya va hisobotlarni koʻrmaydi, kamerani koʻradi', () => {
    expect(canAccess('operator', 'finance')).toBe(false)
    expect(canAccess('operator', 'cash')).toBe(false)
    expect(canAccess('operator', 'reports')).toBe(false)
    expect(canAccess('operator', 'cameras')).toBe(true)
  })

  it('kassir va buxgalter kamerani koʻrmaydi', () => {
    expect(canAccess('cashier', 'cameras')).toBe(false)
    expect(canAccess('accountant', 'cameras')).toBe(false)
  })

  it('foydalanuvchilarni faqat admin boshqaradi', () => {
    expect(APP_ROLES.filter(canManageUsers)).toEqual(['admin'])
  })

  it('mashina va yoqilgʻi amallari bazadagi RLS bilan bir xil', () => {
    expect(APP_ROLES.filter(canRecordSales)).toEqual(['admin', 'manager', 'cashier', 'operator'])
    expect(APP_ROLES.filter(canEditRecords)).toEqual(['admin', 'manager'])
    expect(APP_ROLES.filter(canReceiveFuel)).toEqual(['admin', 'manager', 'operator'])
    expect(APP_ROLES.filter(canManageFuel)).toEqual(['admin', 'manager'])
    expect(APP_ROLES.filter(canDeleteFuelType)).toEqual(['admin'])
  })
})
