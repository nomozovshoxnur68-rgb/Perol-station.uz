import type { SupabaseClient } from '@supabase/supabase-js'
import { CASH_TYPES, spanToTimes } from '@/features/finance/api'
import { mapFinanceDay, METHODS, type Method } from '@/features/finance/calc'
import { mapShift } from '@/features/jamoa/api'
import { runAiTask, type AiTaskResult } from '@/lib/ai-task'
import { ensureAffected, requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import { openStored } from '@/lib/fayl-ombori'
import { voidRecord } from '@/lib/void'
import type { FuelUnit } from '@/lib/format'
import type { FinanceDayJson } from '@/types/database'
import {
  DAY_CHECKS,
  MONEY_SOURCES,
  RULE_PERIODS,
  type CashInput,
  type DayCategory,
  type DayReport,
  type MoneyEntry,
  type MoneyInput,
  type MoneyKind,
  type MoneyPanel,
  type MoneySaveResult,
  type Receipt,
  type RuleInput,
  type ServiceInput,
} from './types'

/**
 * Kirimlar, xarajatlar va kunlik hisobot — server bilan ishlash.
 *
 * Xizmat narxi, takrorlanadigan yozuvlar va terminaldan kelgan pul bazada hisoblanadi
 * (supabase/migrations/20261219120000_jamoa_moliya.sql) — brauzer ularni "qo'lbola" yoza olmaydi.
 */

function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

type Raw = Record<string, unknown>
const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const obj = (value: unknown): Raw =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {}
const pick = <T extends string>(options: readonly T[], value: unknown, fallback: T): T =>
  options.find((option) => option === value) ?? fallback
const method = (value: unknown): Method => pick(METHODS, value, 'cash')

const TABLE = {
  income: { table: 'income', time: 'received_at', person: '' },
  expense: { table: 'expenses', time: 'spent_at', person: ', employee_id, recipient' },
} as const

// ── Yozuvlar ────────────────────────────────────────────────────────────────

/** Oraliqdagi yozuvlar, yangisi birinchi (kassir faqat o'zi yozgan xarajatlarni ko'radi) */
export async function fetchMoney(kind: MoneyKind, from: string, to: string): Promise<MoneyEntry[]> {
  const { table, time, person } = TABLE[kind]
  const { start, end } = spanToTimes(from, to)
  const [rows, people] = await Promise.all([
    untyped()
      .from(table)
      .select(
        `id, category_id, amount, payment_method, ${time}, description, source${person}, creator:profiles!${table}_created_by_fkey(full_name)`,
      )
      .gte(time, start)
      .lt(time, end)
      .order(time, { ascending: false })
      .limit(2000),
    kind === 'expense'
      ? untyped().from('employees').select('id, full_name')
      : Promise.resolve({ data: [], error: null }),
  ])
  if (rows.error) throw toAppError(rows.error)
  const names = new Map(list(people.data).map((row) => [str(row.id), str(row.full_name)]))
  const withReceipt =
    kind === 'expense'
      ? await receiptIds(list(rows.data).map((row) => str(row.id)))
      : new Set<string>()
  return list(rows.data).map((row) => ({
    id: str(row.id),
    kind,
    categoryId: str(row.category_id),
    amount: toNumber(row.amount),
    method: method(row.payment_method),
    at: str(row[time]),
    description: strOrNull(row.description),
    source: pick(MONEY_SOURCES, row.source, 'manual'),
    employee: names.get(str(row.employee_id)) ?? null,
    author: strOrNull(obj(row.creator).full_name),
    recipient: strOrNull(row.recipient),
    hasReceipt: withReceipt.has(str(row.id)),
  }))
}

/** Qaysi xarajatlarning chek rasmi bor (belgi uchun; xato bo'lsa — ro'yxat baribir ochiladi) */
async function receiptIds(ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set()
  const { data, error } = await untyped().rpc('expense_receipt_ids', { p_ids: ids })
  if (error) return new Set()
  return new Set((Array.isArray(data) ? data : []).map((id: unknown) => str(id)))
}

/** Bitta xarajatning chek rasmi (data URL); yo'q bo'lsa — null */
export async function fetchExpenseReceipt(id: string): Promise<string | null> {
  const stored = await openStored('expense', id)
  if (stored) return stored.dataUrl
  const { data, error } = await untyped().rpc('expense_receipt', { p_expense_id: id })
  if (error) throw toAppError(error)
  return typeof data === 'string' && data !== '' ? data : null
}

export async function saveMoney(
  kind: MoneyKind,
  id: string | null,
  input: MoneyInput,
): Promise<MoneySaveResult> {
  const { table, time } = TABLE[kind]
  const values = {
    category_id: input.categoryId,
    amount: input.amount,
    payment_method: input.method,
    [time]: input.at,
    description: input.description,
    ...(kind === 'expense' && input.recipient !== undefined ? { recipient: input.recipient } : {}),
  }
  const image = kind === 'expense' ? input.receiptImage : undefined
  let savedId = id
  if (id === null) {
    if (image === undefined || image === null) {
      // Kassir boshqa xodim yozgan xarajatni o'qiy olmaydi — javobda qator so'ralmaydi
      const { error } = await untyped().from(table).insert(values)
      if (error) throw toAppError(error)
      return { receiptFailed: false }
    }
    // Rasm bor: yangi yozuvning id si kerak (o'zi yozganini kassir ham ko'radi)
    const { data, error } = await untyped().from(table).insert(values).select('id').single()
    if (error) throw toAppError(error)
    savedId = str(obj(data).id)
  } else {
    const { data, error } = await untyped().from(table).update(values).eq('id', id).select('id')
    if (error) throw toAppError(error)
    ensureAffected(data)
  }
  if (image === undefined || savedId === null || savedId === '') return { receiptFailed: false }
  // Xarajat saqlandi; rasm saqlanmasa — qayta yozilmaydi (ikki marta yozilib qolmasin), xabar beriladi
  const { error } = await untyped().rpc('expense_receipt_save', {
    p_expense_id: savedId,
    p_image: image ?? '',
  })
  return { receiptFailed: Boolean(error) }
}

async function removeRow(table: string, id: string): Promise<void> {
  const { data, error } = await untyped().from(table).delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

/** Kirim/chiqim o'chirilmaydi — sabab bilan bekor qilinadi (izi qoladi) */
export const deleteMoney = (kind: MoneyKind, id: string, reason: string) =>
  voidRecord(TABLE[kind].table, id, reason)

/** AI chek rasmidan summani, sanani, vaqtni, kimga to'langanini va toifani o'qiydi */
export async function readReceipt(kind: MoneyKind, image: string): Promise<AiTaskResult<Receipt>> {
  const result = await runAiTask<Raw>('receipt', { type: kind, image })
  if (!result.ok) return result
  const row = obj(result.data.receipt)
  return {
    ok: true,
    data: {
      amount: toNullableNumber(row.amount),
      date: strOrNull(row.date),
      time: strOrNull(row.time),
      recipient: strOrNull(row.recipient),
      method: METHODS.find((item) => item === row.method) ?? null,
      categoryId: strOrNull(row.category_id),
      description: strOrNull(row.description),
      confidence: toNullableNumber(row.confidence),
    },
  }
}

// ── Avtomatlashtirish ───────────────────────────────────────────────────────

export async function fetchMoneyPanel(): Promise<MoneyPanel> {
  const { data, error } = await untyped().rpc('money_panel')
  if (error) throw toAppError(error)
  const row = obj(data)
  const kind = (value: unknown): MoneyKind => (value === 'income' ? 'income' : 'expense')
  return {
    services: list(row.services).map((item) => ({
      id: str(item.id),
      name: str(item.name),
      price: toNumber(item.price),
      categoryId: str(item.category_id),
      sortOrder: toNumber(item.sort_order),
      isActive: item.is_active === true,
      soldToday: toNumber(item.sold_today),
    })),
    rules: list(row.rules).map((item) => ({
      id: str(item.id),
      type: kind(item.type),
      categoryId: str(item.category_id),
      name: str(item.name),
      amount: toNumber(item.amount),
      method: method(item.payment_method),
      every: pick(RULE_PERIODS, item.every, 'month'),
      weekDay: toNullableNumber(item.week_day),
      monthDay: toNullableNumber(item.month_day),
      startsOn: str(item.starts_on),
      endsOn: strOrNull(item.ends_on),
      auto: item.auto === true,
      isActive: item.is_active === true,
    })),
    drafts: list(row.drafts).map((item) => ({
      id: str(item.id),
      day: str(item.day),
      type: kind(item.type),
      name: str(item.name),
      categoryId: str(item.category_id),
      amount: toNumber(item.amount),
      method: method(item.payment_method),
    })),
    sources: list(row.sources).map((item) => ({
      id: str(item.id),
      name: str(item.name),
      isActive: item.is_active === true,
      incomeCategoryId: strOrNull(item.income_category_id),
    })),
  }
}

/** Narxni baza o'zi oladi; qaytadi — yozilgan summa */
export async function sellService(input: {
  id: string
  quantity: number
  method: Method
  note: string | null
}): Promise<number> {
  const { data, error } = await untyped().rpc('service_sell', {
    p_service: input.id,
    p_quantity: input.quantity,
    p_method: input.method,
    p_note: input.note,
  })
  if (error) throw toAppError(error)
  return toNumber(obj(data).amount)
}

async function saveRow(table: string, id: string | null, values: Raw): Promise<void> {
  if (id === null) {
    const { error } = await untyped().from(table).insert(values)
    if (error) throw toAppError(error)
    return
  }
  const { data, error } = await untyped().from(table).update(values).eq('id', id).select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export const saveService = (id: string | null, input: ServiceInput) =>
  saveRow('services', id, {
    name: input.name,
    price: input.price,
    category_id: input.categoryId,
    sort_order: input.sortOrder,
    is_active: input.isActive,
  })
export const deleteService = (id: string) => removeRow('services', id)

export const saveRule = (id: string | null, input: RuleInput) =>
  saveRow('money_rules', id, {
    type: input.type,
    category_id: input.categoryId,
    name: input.name,
    amount: input.amount,
    payment_method: input.method,
    every: input.every,
    week_day: input.every === 'week' ? input.weekDay : null,
    month_day: input.every === 'month' ? input.monthDay : null,
    starts_on: input.startsOn,
    ends_on: input.endsOn,
    auto: input.auto,
    is_active: input.isActive,
  })
export const deleteRule = (id: string) => removeRow('money_rules', id)

export async function resolveDraft(input: {
  id: string
  save: boolean
  amount: number | null
  method: Method | null
}): Promise<void> {
  const { error } = await untyped().rpc('money_draft_resolve', {
    p_id: input.id,
    p_save: input.save,
    p_amount: input.amount,
    p_method: input.method,
  })
  if (error) throw toAppError(error)
}

/** Terminal manbasiga toifa biriktirilsa, unga kelgan pul o'zi kirim bo'lib yoziladi */
export const saveSourceCategory = (input: { id: string; categoryId: string | null }) =>
  saveRow('terminal_sources', input.id, { income_category_id: input.categoryId })

// ── Kunlik hisobot ──────────────────────────────────────────────────────────

const category = (row: Raw): DayCategory => ({
  id: str(row.id),
  name: { uz: str(row.name_uz), ru: str(row.name_ru) },
  amount: toNumber(row.amount),
  count: toNumber(row.count),
  auto: toNumber(row.auto),
})

export async function fetchDayReport(day: string): Promise<DayReport> {
  const { data, error } = await untyped().rpc('day_report', { p_day: day })
  if (error) throw toAppError(error)
  const row = obj(data)
  const cash = obj(row.cash)
  const yesterday = obj(row.yesterday)
  const lastWeek = obj(row.last_week)
  const closing = row.closing ? obj(row.closing) : null
  return {
    day: str(row.day),
    today: str(row.today),
    limited: row.limited === true,
    canClose: row.can_close === true,
    data: mapFinanceDay(row.data as FinanceDayJson),
    cash: {
      flow: toNumber(cash.flow),
      expected: toNullableNumber(cash.expected),
      gap: toNullableNumber(cash.gap),
    },
    yesterday: {
      fuel: toNumber(yesterday.fuel_total),
      income: toNumber(yesterday.income_total),
      closing: toNullableNumber(yesterday.closing),
    },
    lastWeek: { fuel: toNumber(lastWeek.fuel_total), income: toNumber(lastWeek.income_total) },
    profit: toNullableNumber(obj(row.profit).profit),
    profitComplete: obj(row.profit).complete !== false,
    fuels: list(row.fuels).map((item) => ({
      id: str(item.id),
      name: { uz: str(item.name_uz), ru: str(item.name_ru) },
      unit: pick(['l', 'm3', 'kg'] as const satisfies readonly FuelUnit[], item.unit, 'l'),
      colorSlot: toNumber(item.color_slot),
      quantity: toNumber(item.quantity),
      amount: toNumber(item.amount),
    })),
    income: list(row.income).map(category),
    expenses: Array.isArray(row.expenses) ? list(row.expenses).map(category) : null,
    hours: list(row.hours).map((item) => ({
      hour: toNumber(item.hour),
      amount: toNumber(item.amount),
      count: toNumber(item.count),
    })),
    shifts: list(row.shifts).map((item) => mapShift(item)),
    cashRecords: Array.isArray(row.cash_records)
      ? list(row.cash_records).map((item) => ({
          id: str(item.id),
          type: pick(CASH_TYPES, item.type, 'cash_in'),
          amount: toNumber(item.amount),
          at: str(item.at),
          description: strOrNull(item.description),
          banknotes: item.banknotes
            ? Object.fromEntries(
                Object.entries(obj(item.banknotes)).map(([note, count]) => [note, toNumber(count)]),
              )
            : null,
          by: strOrNull(item.by),
        }))
      : null,
    checks: list(row.checks).flatMap((item) => {
      const code = DAY_CHECKS.find((value) => value === item.code)
      // Baza yangiroq bo'lsa, ilova bilmaydigan tekshiruv tashlab ketiladi
      return code
        ? [
            {
              code,
              status: pick(['ok', 'warn', 'critical', 'unknown'] as const, item.status, 'unknown'),
              params: Object.fromEntries(
                Object.entries(obj(item.params)).map(([name, value]) => [
                  name,
                  toNullableNumber(value),
                ]),
              ),
            },
          ]
        : []
    }),
    closing: closing && {
      closedAt: str(closing.closed_at),
      by: strOrNull(closing.by),
      auto: closing.auto === true,
      note: strOrNull(closing.note),
      data: closing.data ? mapFinanceDay(closing.data as FinanceDayJson) : null,
    },
  }
}

export async function addCash(input: CashInput): Promise<void> {
  const { error } = await untyped().from('cash_records').insert({
    record_type: input.type,
    amount: input.amount,
    recorded_at: input.at,
    description: input.description,
    banknotes: input.banknotes,
  })
  if (error) throw toAppError(error)
}
export const deleteCash = (id: string, reason: string) => voidRecord('cash_records', id, reason)
