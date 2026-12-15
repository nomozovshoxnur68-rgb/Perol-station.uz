import type { SupabaseClient } from '@supabase/supabase-js'
import type { KassaShift, ShiftState } from '@/features/panels/types'
import { requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import { COINS, NOTES } from './calc'
import type {
  CashCount,
  CountEdit,
  Counts,
  ExpectedCash,
  LockSource,
  NaqdDay,
  NaqdEditInput,
  NaqdSaveInput,
  RecentCount,
} from './types'

/**
 * Naqd pul paneli: bazadagi naqd_pul / naqd_pul_save / naqd_pul_edit funksiyalari
 * (supabase/migrations/20261229120000_naqd_pul.sql). Jadvalga to'g'ridan-to'g'ri kirish yo'q.
 */

type Raw = Record<string, unknown>

function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null
const obj = (value: unknown): Raw =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {}
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const numbers = (value: unknown, fallback: readonly number[]): number[] => {
  const items = Array.isArray(value) ? value.map(toNumber).filter((item) => item > 0) : []
  return items.length > 0 ? items : [...fallback]
}

const SHIFT_STATES: readonly ShiftState[] = ['open', 'scheduled', 'none', 'manager']
const LOCK_SOURCES: readonly LockSource[] = ['manual', 'shift_end', 'day_end']
const lockSource = (value: unknown): LockSource | null =>
  LOCK_SOURCES.find((item) => item === value) ?? null

function mapCounts(value: unknown): Counts {
  return Object.fromEntries(
    Object.entries(obj(value))
      .map(([note, pieces]) => [note, toNumber(pieces)] as const)
      .filter(([, pieces]) => pieces > 0),
  )
}

function mapEdit(raw: Raw): CountEdit {
  return {
    at: str(raw.at),
    by: strOrNull(raw.by),
    reason: str(raw.reason),
    before: toNumber(raw.before),
    after: toNumber(raw.after),
    notes: mapCounts(raw.notes),
    coins: mapCounts(raw.coins),
  }
}

export function mapCount(raw: Raw): CashCount {
  return {
    id: str(raw.id),
    day: str(raw.day),
    status: raw.status === 'locked' ? 'locked' : 'draft',
    hidden: raw.hidden === true,
    notes: mapCounts(raw.notes),
    coins: mapCounts(raw.coins),
    total: toNumber(raw.total),
    note: strOrNull(raw.note),
    countedBy: strOrNull(raw.counted_by),
    employee: strOrNull(raw.employee),
    createdAt: strOrNull(raw.created_at),
    updatedAt: strOrNull(raw.updated_at),
    lockedAt: strOrNull(raw.locked_at),
    lockedBy: strOrNull(raw.locked_by),
    lockSource: lockSource(raw.lock_source),
    editedAt: strOrNull(raw.edited_at),
    editedBy: strOrNull(raw.edited_by),
    editReason: strOrNull(raw.edit_reason),
    editCount: toNumber(raw.edit_count),
    history: list(raw.history).map(mapEdit),
    mine: raw.mine === true,
  }
}

function mapExpected(raw: Raw): ExpectedCash {
  return {
    opening: toNullableNumber(raw.opening),
    fuelCash: toNumber(raw.fuel_cash),
    incomeCash: toNumber(raw.income_cash),
    expenseCash: toNumber(raw.expense_cash),
    cashIn: toNumber(raw.cash_in),
    cashOut: toNumber(raw.cash_out),
    creditCash: toNumber(raw.credit_cash),
    flow: toNumber(raw.flow),
    expected: toNumber(raw.expected),
    gap: toNullableNumber(raw.gap),
  }
}

function mapRecent(raw: Raw): RecentCount {
  return {
    id: str(raw.id),
    day: str(raw.day),
    status: raw.status === 'locked' ? 'locked' : 'draft',
    total: toNumber(raw.total),
    countedBy: strOrNull(raw.counted_by),
    lockedAt: strOrNull(raw.locked_at),
    lockSource: lockSource(raw.lock_source),
    editCount: toNumber(raw.edit_count),
    expected: toNullableNumber(raw.expected),
  }
}

export function mapNaqdDay(raw: Raw): NaqdDay {
  const shift = obj(raw.shift)
  const denominations = obj(raw.denominations)
  const kassaShift: KassaShift = {
    state: SHIFT_STATES.find((item) => item === shift.state) ?? 'none',
    id: strOrNull(shift.id),
    employeeName: strOrNull(shift.employee_name),
    scheduledStart: strOrNull(shift.scheduled_start),
    scheduledEnd: strOrNull(shift.scheduled_end),
    openedAt: strOrNull(shift.opened_at),
    nextStart: strOrNull(shift.next_start),
  }
  return {
    day: str(raw.day),
    today: str(raw.today),
    notes: numbers(denominations.notes, NOTES),
    coins: numbers(denominations.coins, COINS),
    count: raw.count ? mapCount(obj(raw.count)) : null,
    manager: raw.manager === true,
    admin: raw.admin === true,
    seeAll: raw.see_all === true,
    canCreate: raw.can_create === true,
    canEnter: raw.can_enter === true,
    canEdit: raw.can_edit === true,
    shift: kassaShift,
    expected: raw.expected ? mapExpected(obj(raw.expected)) : null,
    recent: list(raw.recent).map(mapRecent),
  }
}

/** Bir kunning sanog'i va holati (day = null — bugun). Kuni o'tgan qoralamalarni server o'zi qulflaydi */
export async function fetchNaqdPul(day: string | null): Promise<NaqdDay> {
  const { data, error } = await untyped().rpc('naqd_pul', { p_day: day })
  if (error) throw toAppError(error)
  return mapNaqdDay(obj(data))
}

/** Qoralamani saqlash (avtomatik) yoki saqlab qulflash */
export async function saveNaqdPul(input: NaqdSaveInput): Promise<CashCount> {
  const { data, error } = await untyped().rpc('naqd_pul_save', {
    p_notes: input.notes,
    p_coins: input.coins,
    p_note: input.note,
    p_lock: input.lock,
    p_day: input.day,
  })
  if (error) throw toAppError(error)
  return mapCount(obj(data))
}

/** Administrator: qulflangan sanoqni sabab bilan o'zgartirish */
export async function editNaqdPul(input: NaqdEditInput): Promise<CashCount> {
  const { data, error } = await untyped().rpc('naqd_pul_edit', {
    p_id: input.id,
    p_notes: input.notes,
    p_coins: input.coins,
    p_reason: input.reason,
    p_note: input.note,
  })
  if (error) throw toAppError(error)
  return mapCount(obj(data))
}
