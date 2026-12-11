import { describe, expect, it } from 'vitest'
import { NAV_ITEMS } from '@/app/navigation'
import {
  ADMIN_MODULES,
  applyOverrides,
  can,
  canAccess,
  canDeleteFuelType,
  canEditRecords,
  canManageFuel,
  canManageUsers,
  canReceiveFuel,
  canRecordSales,
  cellAllowed,
  defaultPermissions,
  parsePermissions,
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  ROLE_DEFAULTS,
} from './permissions'
import { APP_ROLES } from './types'

describe('rollar boʻyicha boshlangʻich ruxsatlar', () => {
  it('admin hamma boʻlimni ochadi va hamma amalni bajaradi', () => {
    for (const item of NAV_ITEMS) expect(canAccess('admin', item.key)).toBe(true)
    for (const module of PERMISSION_MODULES)
      for (const action of PERMISSION_ACTIONS) expect(can('admin', module, action)).toBe(true)
  })

  it('bosh sahifa va sozlamalar hamma uchun ochiq', () => {
    for (const role of APP_ROLES) {
      expect(canAccess(role, 'dashboard')).toBe(true)
      expect(canAccess(role, 'settings')).toBe(true)
    }
  })

  it('koʻra olmaydigan narsaga boshqa amal berilmagan', () => {
    for (const perms of Object.values(ROLE_DEFAULTS))
      for (const module of PERMISSION_MODULES) {
        const flags = perms[module]
        if (flags.create || flags.edit || flags.delete) expect(flags.view).toBe(true)
      }
  })

  it('operator moliya va hisobotlarni koʻrmaydi, kamerani koʻradi', () => {
    expect(canAccess('operator', 'chiqim')).toBe(false)
    expect(canAccess('operator', 'kirim')).toBe(false)
    expect(canAccess('operator', 'cash')).toBe(false)
    expect(canAccess('operator', 'reports')).toBe(false)
    expect(canAccess('operator', 'cameras')).toBe(true)
  })

  it('kassir kiritadi, lekin keyin oʻzgartira yoki oʻchira olmaydi', () => {
    for (const module of ['vehicles', 'finance', 'cash'] as const) {
      expect(can('cashier', module, 'create')).toBe(true)
      expect(can('cashier', module, 'edit')).toBe(false)
      expect(can('cashier', module, 'delete')).toBe(false)
    }
    expect(canAccess('cashier', 'cameras')).toBe(false)
  })

  it('ega hamma narsani koʻradi va tuzatadi, lekin foydalanuvchilarni admin boshqaradi', () => {
    for (const item of NAV_ITEMS) expect(canAccess('owner', item.key)).toBe(true)
    expect(can('owner', 'finance', 'edit')).toBe(true)
    expect(can('owner', 'audit', 'view')).toBe(true)
    expect(APP_ROLES.filter(canManageUsers)).toEqual(['admin'])
  })

  it('mashina va yoqilgʻi amallari bazadagi boshlangʻich ruxsatlar bilan bir xil', () => {
    // Nazorat: boshqaruvchi pul bo'limlarini (sotuvlar ham) ko'rmaydi
    expect(APP_ROLES.filter(canRecordSales)).toEqual(['admin', 'owner', 'cashier', 'operator'])
    expect(APP_ROLES.filter(canEditRecords)).toEqual(['admin', 'owner'])
    expect(APP_ROLES.filter(canReceiveFuel)).toEqual([
      'admin',
      'owner',
      'manager',
      'cashier',
      'operator',
    ])
    expect(APP_ROLES.filter(canManageFuel)).toEqual(['admin', 'owner', 'manager'])
    expect(APP_ROLES.filter(canDeleteFuelType)).toEqual(['admin', 'owner', 'manager'])
  })
})

describe('alohida odam uchun ruxsatlar', () => {
  it('istisno rol ruxsatini ustidan yozadi, null — rol boʻyicha qoladi', () => {
    const base = defaultPermissions('cashier')
    const result = applyOverrides(base, {
      finance: { view: null, create: null, edit: true, delete: null, admin: true, all: null },
      cash: { view: false, create: false, edit: null, delete: null, admin: null, all: null },
    })
    expect(result.finance).toEqual({
      view: true,
      create: true,
      edit: true,
      delete: false,
      admin: true,
      all: false,
    })
    expect(result.cash.view).toBe(false)
    expect(result.vehicles).toEqual(base.vehicles)
  })

  it('profil oʻz ruxsatlari bilan tekshiriladi', () => {
    const permissions = applyOverrides(defaultPermissions('operator'), {
      reports: { view: true, create: null, edit: null, delete: null, admin: null, all: null },
    })
    expect(canAccess({ role: 'operator', permissions }, 'reports')).toBe(true)
    expect(canAccess('operator', 'reports')).toBe(false)
  })

  it('my_permissions() javobi oʻqiladi, yetishmagani rol boʻyicha toʻldiriladi', () => {
    const parsed = parsePermissions({ finance: { view: false } }, 'accountant')
    expect(parsed.finance.view).toBe(false)
    expect(parsed.finance.create).toBe(true)
    expect(parsed.reports).toEqual(defaultPermissions('accountant').reports)
    expect(parsePermissions(null, 'cashier')).toEqual(defaultPermissions('cashier'))
    expect(parsePermissions({ customers: { admin: true } }, 'accountant').customers.admin).toBe(
      true,
    )
  })
})

describe("admin bo'limlarini berish", () => {
  it("'Admin panelda' faqat admin panelda sahifasi bor bo'limlarda; panel cheklovi ham amal qiladi", () => {
    expect(cellAllowed('cashier', 'finance', 'admin')).toBe(true)
    expect(cellAllowed('cashier', 'kassa', 'admin')).toBe(false)
    expect(cellAllowed('cashier', 'dashboard', 'admin')).toBe(false)
    expect(cellAllowed('manager', 'kolonka', 'view')).toBe(false)
    expect(cellAllowed('operator', 'kolonka', 'view')).toBe(true)
    expect(cellAllowed('accountant', 'terminal', 'view')).toBe(true)
  })

  it("boshlang'ich holatda hech kimda admin panel bo'limi yo'q", () => {
    for (const role of ['owner', 'manager', 'cashier', 'operator', 'accountant'] as const) {
      const permissions = defaultPermissions(role)
      expect(ADMIN_MODULES.some((module) => can({ role, permissions }, module, 'admin'))).toBe(
        false,
      )
    }
  })
})
