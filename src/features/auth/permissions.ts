import type { NavKey } from '@/app/navigation'
import type { AppRole } from './types'

const ALL: readonly AppRole[] = ['admin', 'manager', 'cashier', 'operator', 'accountant']

/**
 * Qaysi rol qaysi bo'limni ocha oladi.
 *
 * Bu faqat menyu va sahifalar uchun. Haqiqiy himoya — ma'lumotlar bazasidagi
 * RLS qoidalarida (supabase/migrations): brauzerdagi kodni o'zgartirgan odam ham
 * ruxsat berilmagan ma'lumotni ololmaydi.
 */
export const MODULE_ACCESS: Record<NavKey, readonly AppRole[]> = {
  dashboard: ALL,
  vehicles: ALL,
  fuel: ALL,
  finance: ['admin', 'manager', 'cashier', 'accountant'],
  cash: ['admin', 'manager', 'cashier', 'accountant'],
  employees: ['admin', 'manager', 'accountant'],
  shifts: ['admin', 'manager', 'accountant'],
  reports: ['admin', 'manager', 'accountant'],
  excel: ['admin', 'manager', 'accountant'],
  cameras: ['admin', 'manager', 'operator'],
  settings: ALL,
}

export function canAccess(role: AppRole, module: NavKey): boolean {
  return MODULE_ACCESS[module].includes(role)
}

/** Foydalanuvchilarni boshqarish va shoxobcha sozlamalari — faqat admin */
export function canManageUsers(role: AppRole): boolean {
  return role === 'admin'
}

// Quyidagilar bazadagi RLS qoidalari bilan bir xil (supabase/migrations).
// Ekranda faqat bajarib bo'ladigan tugmalarni ko'rsatish uchun ishlatiladi.

/** Mashina va sotuv kiritish */
export function canRecordSales(role: AppRole): boolean {
  return role === 'admin' || role === 'manager' || role === 'cashier' || role === 'operator'
}

/** Kiritilgan mashina/sotuv/qabul yozuvini o'zgartirish yoki o'chirish */
export function canEditRecords(role: AppRole): boolean {
  return role === 'admin' || role === 'manager'
}

/** Yoqilg'i qabul qilishni yozish */
export function canReceiveFuel(role: AppRole): boolean {
  return role === 'admin' || role === 'manager' || role === 'operator'
}

/** Yoqilg'i turlari, narxlar va rezervuar o'lchovlari */
export function canManageFuel(role: AppRole): boolean {
  return role === 'admin' || role === 'manager'
}

/** Yoqilg'i turini butunlay o'chirish */
export function canDeleteFuelType(role: AppRole): boolean {
  return role === 'admin'
}
