import type { SupabaseClient } from '@supabase/supabase-js'
import { ensureAffected, requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import { isTerminalKind, TERMINAL_KINDS, type TerminalKind } from '../types'

/**
 * Terminal banklari (M bosqich): har bir bank qaysi kartalarni qabul qiladi, har bir karta
 * turi uchun komissiya foizi va puli necha kunda tushadi. Har kun × bank × karta turi bo'yicha:
 * kiritilgan, qurilmadan kelgan, Z-hisobot, komissiya, kutilgan va bankdan tushgan pul.
 * Baza: public.banks, public.terminal_banks() — 20261221120000_nazorat.sql
 */

export const BANK_COLORS = [
  'blue',
  'green',
  'red',
  'orange',
  'purple',
  'teal',
  'navy',
  'gray',
] as const
export type BankColor = (typeof BANK_COLORS)[number]

export function isBankColor(value: unknown): value is BankColor {
  return typeof value === 'string' && (BANK_COLORS as readonly string[]).includes(value)
}

export interface Bank {
  id: string
  name: string
  shortName: string | null
  color: BankColor
  /** Qabul qiladigan karta turlari */
  kinds: TerminalKind[]
  /** Karta turi → komissiya foizi (0–10) */
  rates: Partial<Record<TerminalKind, number>>
  /** Pul necha kunda tushadi (0 — shu kuni) */
  arrivalDays: number
  note: string | null
  sortOrder: number
  isActive: boolean
}

export interface BankInput {
  name: string
  shortName: string | null
  color: BankColor
  kinds: TerminalKind[]
  rates: Partial<Record<TerminalKind, number>>
  arrivalDays: number
  note: string | null
  isActive: boolean
}

/** Bitta kun × bank × karta turi */
export interface BankLine {
  day: string
  /** null — bank tanlanmagan to'lovlar */
  bankId: string | null
  kind: TerminalKind
  payCount: number
  paid: number
  refunded: number
  /** Kiritilgan: tushgan − qaytarilgan */
  net: number
  /** Qurilmadan (bankdan) kelgan sof summa; ulanmagan bo'lsa null */
  autoNet: number | null
  autoCount: number
  zTotal: number | null
  zCount: number | null
  zId: string | null
  arrived: number | null
  arrivedOn: string | null
  arrivalId: string | null
  /** Komissiya foizi */
  rate: number
  commission: number
  /** Bankdan kutiladigan: sof − komissiya */
  expected: number
  arrivalDays: number
}

export interface TerminalBanks {
  today: string
  /** Butun shoxobchani ko'radimi (aks holda — faqat o'zi kiritgani) */
  all: boolean
  banks: Bank[]
  lines: BankLine[]
}

type Raw = Record<string, unknown>

function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const record = (value: unknown): Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Raw) : {}
const kindOf = (value: unknown): TerminalKind => (isTerminalKind(value) ? value : 'other')

function mapRates(value: unknown): Partial<Record<TerminalKind, number>> {
  const raw = record(value)
  const out: Partial<Record<TerminalKind, number>> = {}
  for (const kind of TERMINAL_KINDS) {
    if (raw[kind] !== undefined && raw[kind] !== null) out[kind] = toNumber(raw[kind])
  }
  return out
}

export function mapBank(row: Raw): Bank {
  const kinds = Array.isArray(row.kinds) ? (row.kinds as unknown[]).filter(isTerminalKind) : []
  return {
    id: str(row.id),
    name: str(row.name),
    shortName: strOrNull(row.short_name),
    color: isBankColor(row.color) ? row.color : 'blue',
    kinds,
    rates: mapRates(row.rates),
    arrivalDays: toNumber(row.arrival_days ?? 1),
    note: strOrNull(row.note),
    sortOrder: toNumber(row.sort_order ?? 0),
    isActive: row.is_active !== false,
  }
}

export function mapBankLine(row: Raw): BankLine {
  return {
    day: str(row.day).slice(0, 10),
    bankId: strOrNull(row.bank_id),
    kind: kindOf(row.kind),
    payCount: toNumber(row.pay_count ?? 0),
    paid: toNumber(row.paid ?? 0),
    refunded: toNumber(row.refunded ?? 0),
    net: toNumber(row.net ?? 0),
    autoNet: toNullableNumber(row.auto_net),
    autoCount: toNumber(row.auto_count ?? 0),
    zTotal: toNullableNumber(row.z_total),
    zCount: toNullableNumber(row.z_count),
    zId: strOrNull(row.z_id),
    arrived: toNullableNumber(row.arrived),
    arrivedOn: strOrNull(row.arrived_on)?.slice(0, 10) ?? null,
    arrivalId: strOrNull(row.arrival_id),
    rate: toNumber(row.rate ?? 0),
    commission: toNumber(row.commission ?? 0),
    expected: toNumber(row.expected ?? 0),
    arrivalDays: toNumber(row.arrival_days ?? 1),
  }
}

export function mapTerminalBanks(value: unknown): TerminalBanks {
  const raw = record(value)
  return {
    today: str(raw.today).slice(0, 10),
    all: raw.all === true,
    banks: list(raw.banks).map(mapBank),
    lines: list(raw.lines).map(mapBankLine),
  }
}

/** Kunlar oralig'ida (ko'pi bilan 92 kun) bank va karta turi bo'yicha hisob */
export async function fetchTerminalBanks(from: string, to: string): Promise<TerminalBanks> {
  const { data, error } = await untyped().rpc('terminal_banks', { p_from: from, p_to: to })
  if (error) throw toAppError(error)
  return mapTerminalBanks(data)
}

function bankValues(input: BankInput) {
  // Faqat qabul qilinadigan kartalarning foizi saqlanadi
  const rates: Record<string, number> = {}
  for (const kind of input.kinds) {
    const rate = input.rates[kind]
    if (rate !== undefined && rate > 0) rates[kind] = rate
  }
  return {
    name: input.name.trim(),
    short_name: input.shortName?.trim() || null,
    color: input.color,
    kinds: input.kinds,
    rates,
    arrival_days: input.arrivalDays,
    note: input.note?.trim() || null,
    is_active: input.isActive,
  }
}

export async function saveBank(id: string | null, input: BankInput): Promise<string> {
  if (id === null) {
    const { data, error } = await untyped()
      .from('banks')
      .insert(bankValues(input))
      .select('id')
      .single()
    if (error) throw toAppError(error)
    return str((data as Raw).id)
  }
  const { data, error } = await untyped()
    .from('banks')
    .update(bankValues(input))
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
  return id
}

/** To'lovi bor bankni o'chirib bo'lmaydi (xato: inUse) — faolsizlantiriladi */
export async function deleteBank(id: string): Promise<void> {
  const { data, error } = await untyped().from('banks').delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

// ── Hisob: bank kartasi uchun yig'indilar ──────────────────────────────────

export interface BankKindTotal {
  kind: TerminalKind
  payCount: number
  net: number
  autoNet: number | null
  zTotal: number | null
  commission: number
  expected: number
  arrived: number | null
  rate: number
}

export interface BankTotals {
  bankId: string | null
  net: number
  autoNet: number | null
  commission: number
  expected: number
  arrived: number
  /** Kutilgan, lekin muddati o'tgan va tushmagan */
  late: number
  /** Kutilgan, hali muddati bor */
  waiting: number
  /** Z-hisobot − kiritilgan (faqat Z kiritilgan qatorlar) */
  zGap: number
  kinds: BankKindTotal[]
}

/** Kun + n kun (YYYY-MM-DD, kalendar bo'yicha) */
export function addDayKey(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Bir bankning qatorlarini karta turi bo'yicha yig'adi */
export function bankTotals(
  bankId: string | null,
  lines: readonly BankLine[],
  today: string,
): BankTotals {
  const own = lines.filter((line) => line.bankId === bankId)
  const kinds = new Map<TerminalKind, BankKindTotal>()
  let late = 0
  let waiting = 0
  let zGap = 0
  for (const line of own) {
    const item = kinds.get(line.kind) ?? {
      kind: line.kind,
      payCount: 0,
      net: 0,
      autoNet: null,
      zTotal: null,
      commission: 0,
      expected: 0,
      arrived: null,
      rate: line.rate,
    }
    item.payCount += line.payCount
    item.net += line.net
    if (line.autoNet !== null) item.autoNet = (item.autoNet ?? 0) + line.autoNet
    if (line.zTotal !== null) item.zTotal = (item.zTotal ?? 0) + line.zTotal
    item.commission += line.commission
    item.expected += line.expected
    if (line.arrived !== null) item.arrived = (item.arrived ?? 0) + line.arrived
    kinds.set(line.kind, item)

    if (line.zTotal !== null) zGap += line.zTotal - line.net
    if (line.arrived === null && line.expected > 0) {
      if (addDayKey(line.day, line.arrivalDays) < today) late += line.expected
      else waiting += line.expected
    }
  }
  const list = [...kinds.values()].sort(
    (a, b) => TERMINAL_KINDS.indexOf(a.kind) - TERMINAL_KINDS.indexOf(b.kind),
  )
  const sum = (pick: (item: BankKindTotal) => number) =>
    list.reduce((total, item) => total + pick(item), 0)
  const autos = list.filter((item) => item.autoNet !== null)
  return {
    bankId,
    net: sum((item) => item.net),
    autoNet:
      autos.length > 0 ? autos.reduce((total, item) => total + (item.autoNet ?? 0), 0) : null,
    commission: sum((item) => item.commission),
    expected: sum((item) => item.expected),
    arrived: sum((item) => item.arrived ?? 0),
    late,
    waiting,
    zGap,
    kinds: list,
  }
}
