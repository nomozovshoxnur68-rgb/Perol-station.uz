import type { AppRole, Profile } from '@/features/auth/types'

/**
 * Admin panel ma'lumotlari.
 * source: database — haqiqiy; demo — faqat ishlab chiqishda (?demo=1) dizaynni ko'rish uchun.
 */
export type AdminSource = 'database' | 'demo'

export interface AdminActivityDay {
  /** "2026-12-06" */
  key: string
  vehicles: number
  revenue: number
  /** Shu kuni bazadagi o'zgarishlar soni (audit jurnali) */
  changes: number
}

export interface AdminOverview {
  source: AdminSource
  today: string
  users: {
    total: number
    active: number
    pending: number
    /** Faol foydalanuvchilar rol bo'yicha */
    byRole: Partial<Record<AppRole, number>>
  }
  activity: AdminActivityDay[]
  /** Jadvallardagi yozuvlar soni */
  tables: Record<string, number>
  lastChangeAt: string | null
}

export interface AdminUser extends Profile {
  createdAt: string
  /** Ishlaydigan zapravkasi (admin va hali biriktirilmagan xodimda — null) */
  stationId: string | null
}

export type AuditAction = 'insert' | 'update' | 'delete'

export interface AuditEntry {
  id: number
  occurredAt: string
  actorId: string | null
  actorRole: AppRole | null
  action: AuditAction
  table: string
  recordId: string | null
  oldData: Record<string, unknown> | null
  newData: Record<string, unknown> | null
}

export interface AuditFilters {
  table: string | null
  action: AuditAction | null
  /** Faqat shu foydalanuvchi qilgan o'zgarishlar */
  actorId?: string | null
  /** Faqat shu zapravkaning (va umumiy sozlamalarning) o'zgarishlari; berilmasa — hammasi */
  stationId?: string | null
  page: number
  pageSize: number
}

export interface AuditPage {
  rows: AuditEntry[]
  total: number
}

/** Audit jurnalidagi jadvallar (filtr uchun) */
export const AUDIT_TABLES = [
  'profiles',
  'stations',
  'branches',
  'branch_fuels',
  'branch_staff',
  'fuel_categories',
  'fuel_deliveries',
  'fuel_stock_counts',
  'vehicles',
  'fuel_transactions',
  'finance_categories',
  'income',
  'expenses',
  'cash_records',
  'employees',
  'employee_private',
  'pay_rates',
  'pay_items',
  'shifts',
  'shift_templates',
  'work_logs',
  'services',
  'money_rules',
  'camera_events',
  'reports',
  'role_permissions',
  'user_permissions',
  'daily_closings',
  'security_settings',
] as const
