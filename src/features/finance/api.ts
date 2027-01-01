import type { SupabaseClient } from '@supabase/supabase-js'
import { ensureAffected, requireClient, toNumber } from '@/lib/api-client'
import { dateFromKey, getTashkentDayRange, splitSpan } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { type VoidTable, voidRecord } from '@/lib/void'
import type { FinanceDayJson } from '@/types/database'
import { mapFinanceDay, type FinanceDay, type Method } from './calc'

/**
 * Kirim-chiqim bilan server orqali ishlash.
 * Kim nimani ko'rishi va o'zgartirishi bazadagi ruxsatlar (RLS) bilan hal qilinadi:
 * masalan, kassir faqat o'zi kiritgan chiqimlarni ko'radi va ularni o'zgartira olmaydi.
 */

export type RecordKind = 'income' | 'expense' | 'cash'
export type CashType = 'opening' | 'closing' | 'cash_in' | 'cash_out'
export const CASH_TYPES: readonly CashType[] = ['opening', 'closing', 'cash_in', 'cash_out']

export interface MoneyRecord {
  id: string
  kind: RecordKind
  /** Kirim/chiqim toifasi (kassa yozuvida — bo'sh) */
  categoryId: string
  /** Kassa yozuvi turi (kirim/chiqimda — null) */
  cashType: CashType | null
  amount: number
  /** Kassa yozuvida — doim naqd */
  method: Method
  /** UTC ISO */
  at: string
  employeeId: string | null
  description: string | null
  createdBy: string | null
}

export interface FinanceCategory {
  id: string
  /** Tizim toifasining doimiy kodi ("salary"); odam qo'shganida — null */
  code: string | null
  type: 'income' | 'expense'
  nameUz: string
  nameRu: string
  sortOrder: number
  isActive: boolean
}

export interface DayClosing {
  key: string
  data: FinanceDay
  closedBy: string | null
  closedAt: string
}

/** Jadvallar nomi satr bo'lgani uchun mijoz turlanmagan holda ishlatiladi */
function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

const TABLE: Record<RecordKind, { table: string; time: string; columns: string }> = {
  income: {
    table: 'income',
    time: 'received_at',
    columns:
      'id, category_id, amount, payment_method, received_at, employee_id, description, created_by',
  },
  expense: {
    table: 'expenses',
    time: 'spent_at',
    columns:
      'id, category_id, amount, payment_method, spent_at, employee_id, description, created_by',
  },
  cash: {
    table: 'cash_records',
    time: 'recorded_at',
    columns: 'id, record_type, amount, recorded_at, employee_id, description, created_by',
  },
}

/** Toshkent kunlari oralig'i (ikkala chet ham kiradi) → UTC vaqt oralig'i */
export function spanToTimes(from: string, to: string): { start: string; end: string } {
  return {
    start: getTashkentDayRange(dateFromKey(from)).start,
    end: getTashkentDayRange(dateFromKey(to)).end,
  }
}

/** daily_finance bitta so'rovda ko'pi bilan shuncha kun qaytaradi */
const FINANCE_DAYS_MAX = 400

export async function fetchDailyFinance(from: string, to: string): Promise<FinanceDay[]> {
  const parts = await Promise.all(
    splitSpan(from, to, FINANCE_DAYS_MAX).map(async (span) => {
      const { data, error } = await requireClient().rpc('daily_finance', {
        p_from: span.from,
        p_to: span.to,
      })
      if (error) throw toAppError(error)
      return (data?.days ?? []).map(mapFinanceDay)
    }),
  )
  return parts.flat()
}

export async function fetchClosings(from: string, to: string): Promise<DayClosing[]> {
  const { data, error } = await requireClient()
    .from('daily_closings')
    .select('id, day, data, closed_by, closed_at')
    .gte('day', from)
    .lte('day', to)
    .order('day')
  if (error) throw toAppError(error)
  return data.map((row) => ({
    key: row.day,
    data: mapFinanceDay(row.data as FinanceDayJson),
    closedBy: row.closed_by,
    closedAt: row.closed_at,
  }))
}

/** note: undefined — eski izoh qoladi, '' — o'chiriladi */
export async function closeDay(day: string, note?: string): Promise<void> {
  const { error } = await requireClient().rpc('close_day', {
    p_day: day,
    ...(note === undefined ? {} : { p_note: note }),
  })
  if (error) throw toAppError(error)
}

export async function fetchRecords(
  kind: RecordKind,
  from: string,
  to: string,
): Promise<MoneyRecord[]> {
  const spec = TABLE[kind]
  const { start, end } = spanToTimes(from, to)
  const { data, error } = await untyped()
    .from(spec.table)
    .select(spec.columns)
    .gte(spec.time, start)
    .lt(spec.time, end)
    .order(spec.time, { ascending: false })
    .limit(1000)
  if (error) throw toAppError(error)
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    kind,
    categoryId: (row.category_id as string | undefined) ?? '',
    cashType: kind === 'cash' ? (row.record_type as CashType) : null,
    amount: toNumber(row.amount),
    method: kind === 'cash' ? 'cash' : (row.payment_method as Method),
    at: String(row[spec.time]),
    employeeId: (row.employee_id as string | null) ?? null,
    description: (row.description as string | null) ?? null,
    createdBy: (row.created_by as string | null) ?? null,
  }))
}

export async function fetchFinanceCategories(): Promise<FinanceCategory[]> {
  const { data, error } = await untyped()
    .from('finance_categories')
    .select('id, code, type, name_uz, name_ru, sort_order, is_active')
    .order('sort_order')
  if (error) throw toAppError(error)
  return ((data ?? []) as unknown as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    code: (row.code as string | null) ?? null,
    type: row.type as FinanceCategory['type'],
    nameUz: String(row.name_uz),
    nameRu: String(row.name_ru),
    sortOrder: toNumber(row.sort_order),
    isActive: Boolean(row.is_active),
  }))
}

export interface RecordInput {
  kind: RecordKind
  categoryId: string
  cashType: CashType | null
  amount: number
  method: Method
  /** UTC ISO */
  at: string
  description: string | null
}

function toPayload(input: RecordInput): Record<string, unknown> {
  const spec = TABLE[input.kind]
  if (input.kind === 'cash') {
    return {
      record_type: input.cashType ?? 'cash_in',
      amount: input.amount,
      [spec.time]: input.at,
      description: input.description,
    }
  }
  return {
    category_id: input.categoryId,
    amount: input.amount,
    payment_method: input.method,
    [spec.time]: input.at,
    description: input.description,
  }
}

export async function saveRecord(id: string | null, input: RecordInput): Promise<void> {
  const table = TABLE[input.kind].table
  const payload = toPayload(input)
  const query = id
    ? untyped().from(table).update(payload).eq('id', id).select('id')
    : untyped().from(table).insert(payload).select('id')
  const { data, error } = await query
  if (error) throw toAppError(error)
  ensureAffected(data)
}

/** Yozuv o'chirilmaydi — sabab bilan bekor qilinadi (izi qoladi) */
export async function deleteRecord(kind: RecordKind, id: string, reason: string): Promise<void> {
  await voidRecord(TABLE[kind].table as VoidTable, id, reason)
}
