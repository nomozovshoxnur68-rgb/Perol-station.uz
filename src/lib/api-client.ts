import { isDemoMode } from './demo'
import { AppError } from './errors'
import { getSupabaseClient, type AppSupabaseClient } from './supabase'

/**
 * Server bilan ishlaydigan funksiyalar uchun umumiy yordamchilar.
 * Ruxsatlarni ma'lumotlar bazasidagi RLS qoidalari tekshiradi; bu yerdagi
 * tekshiruvlar faqat foydalanuvchiga tushunarli xato chiqarish uchun.
 */

/** Supabase mijozi. Namuna rejimida yoki sozlanmagan bo'lsa — tushunarli xato */
export function requireClient(): AppSupabaseClient {
  if (import.meta.env.DEV && isDemoMode()) throw new AppError('demo')
  const client = getSupabaseClient()
  if (!client) throw new AppError('notConfigured')
  return client
}

/** O'zgartirish yoki o'chirish 0 ta qatorga ta'sir qilsa — demak RLS ruxsat bermagan */
export function ensureAffected(rows: unknown[] | null): void {
  if (!rows || rows.length === 0) throw new AppError('forbidden')
}

/** Bazadan kelgan numeric qiymat (son yoki matn bo'lishi mumkin) → son */
export function toNumber(value: unknown): number {
  if (typeof value === 'number') return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : 0
  }
  return 0
}

/** null bo'lishi mumkin bo'lgan numeric qiymat */
export function toNullableNumber(value: unknown): number | null {
  return value === null || value === undefined ? null : toNumber(value)
}
