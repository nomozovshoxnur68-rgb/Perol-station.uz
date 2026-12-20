import type { SupabaseClient } from '@supabase/supabase-js'
import { requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import type { FuelUnit } from '@/lib/format'
import type { LocalizedText } from '@/features/dashboard/types'
import { isTerminalKind, TERMINAL_KINDS, type TerminalKind } from '../types'

/**
 * Kunma-kun karta to'lovlari: har kunning jami, karta turi va terminal bo'yicha hisobi va shu
 * kunning har bir to'lovi. Savdo kuni bankdagi sanadan farq qilishi mumkin (terminal internetsiz
 * qolganda) — baza: supabase/migrations/20270104120000_har_tolov.sql
 */

type Raw = Record<string, unknown>

const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const kindOf = (value: unknown): TerminalKind => (isTerminalKind(value) ? value : 'other')

export interface KindSum {
  kind: TerminalKind
  count: number
  net: number
}

export interface TerminalSum {
  /** Terminal raqami (TID); null — bank fayli yoki qurilma aytmagan */
  no: string | null
  count: number
  net: number
}

/** Shu kuni sotilgan yagona yoqilg'i: to'lov taxminan necha litrligini hisoblash uchun */
export interface FlowFuel {
  name: LocalizedText
  unit: FuelUnit
  price: number
}

export interface FlowDay {
  day: string
  count: number
  paid: number
  refunds: number
  refunded: number
  /** Bankda boshqa sana bilan o'tgan, shu kunga ko'chirilgan to'lovlar */
  moved: number
  kinds: KindSum[]
  terminals: TerminalSum[]
  /** Saytga kiritilgan terminal puli (kassa hisobiga kiradigan); null — kiritilmagan */
  entered: number | null
  enteredCount: number
  enteredKinds: KindSum[]
  /** Shu kungi yoqilg'i savdosi; null — kiritilmagan */
  sale: number | null
  fuel: FlowFuel | null
}

export interface FlowItem {
  id: string
  origin: 'device' | 'bank_file'
  kind: TerminalKind
  direction: 'in' | 'out'
  amount: number
  /** Bankda o'tgan vaqti */
  at: string
  moved: boolean
  terminalNo: string | null
  terminal: string | null
  card: string | null
  reference: string | null
  description: string | null
  file: string | null
}

/** Karta turlari hamma joyda bir xil tartibda: kunlarni bir-biriga solishtirish oson */
const inOrder = (kinds: Iterable<KindSum>): KindSum[] =>
  [...kinds].sort((a, b) => TERMINAL_KINDS.indexOf(a.kind) - TERMINAL_KINDS.indexOf(b.kind))

const mapKinds = (value: unknown): KindSum[] =>
  inOrder(
    list(value).map((row) => ({
      kind: kindOf(row.kind),
      count: toNumber(row.count),
      net: toNumber(row.net),
    })),
  )

const UNITS: readonly FuelUnit[] = ['l', 'm3', 'kg']

export function mapFlowDay(row: Raw): FlowDay {
  const fuel = (row.fuel ?? null) as Raw | null
  const unit = UNITS.find((item) => item === fuel?.unit)
  const price = toNumber(fuel?.price)
  return {
    day: str(row.day).slice(0, 10),
    count: toNumber(row.count),
    paid: toNumber(row.paid),
    refunds: toNumber(row.refunds),
    refunded: toNumber(row.refunded),
    moved: toNumber(row.moved),
    kinds: mapKinds(row.kinds),
    terminals: list(row.terminals).map((item) => ({
      no: strOrNull(item.no),
      count: toNumber(item.count),
      net: toNumber(item.net),
    })),
    entered: toNullableNumber(row.entered),
    enteredCount: toNumber(row.entered_count),
    enteredKinds: mapKinds(row.entered_kinds),
    sale: toNullableNumber(row.sale),
    fuel:
      fuel && unit && price > 0
        ? { name: { uz: str(fuel.name_uz), ru: str(fuel.name_ru) }, unit, price }
        : null,
  }
}

export function mapFlowItem(row: Raw): FlowItem {
  return {
    id: str(row.id),
    origin: row.origin === 'device' ? 'device' : 'bank_file',
    kind: kindOf(row.kind),
    direction: row.direction === 'out' ? 'out' : 'in',
    amount: toNumber(row.amount),
    at: str(row.at),
    moved: row.moved === true,
    terminalNo: strOrNull(row.terminal_no),
    terminal: strOrNull(row.terminal),
    card: strOrNull(row.card),
    reference: strOrNull(row.reference),
    description: strOrNull(row.description),
    file: strOrNull(row.file),
  }
}

async function call(name: string, params: Raw): Promise<unknown> {
  const client = requireClient() as unknown as SupabaseClient
  const { data, error } = await client.rpc(name, params)
  if (error) throw toAppError(error)
  return data
}

export async function fetchFlow(from: string, to: string): Promise<FlowDay[]> {
  return list(await call('terminal_flow', { p_from: from, p_to: to })).map(mapFlowDay)
}

export async function fetchFlowDay(day: string): Promise<FlowItem[]> {
  return list(await call('terminal_flow_day', { p_day: day })).map(mapFlowItem)
}

/** day = null — bankdagi kuniga qaytarish. Qaytaradi: nechta to'lov ko'chdi */
export async function moveFlow(input: {
  ids: string[]
  day: string | null
  reason: string
}): Promise<number> {
  return toNumber(
    await call('terminal_flow_move', {
      p_ids: input.ids,
      p_day: input.day,
      p_reason: input.reason,
    }),
  )
}

// ── Hisoblash ───────────────────────────────────────────────────────────────

/** Farq shu summadan kichik bo'lsa — "mos" (yaxlitlash, tiyinlar) */
export const FLOW_TOLERANCE = 1000

export const dayNet = (day: FlowDay): number => day.paid - day.refunded

/** Kun holati: kiritilgan pul bank to'lovlariga tengmi */
export type FlowState = 'match' | 'gap' | 'notEntered' | 'noBank'

export function flowState(day: FlowDay): FlowState {
  if (day.count === 0 && day.refunds === 0) return 'noBank'
  if (day.entered === null) return 'notEntered'
  return Math.abs(dayNet(day) - day.entered) < FLOW_TOLERANCE ? 'match' : 'gap'
}

/** Summa taxminan necha litr: shu kungi narx bo'yicha */
export function toVolume(amount: number, fuel: FlowFuel | null): number | null {
  return fuel ? Math.round((amount / fuel.price) * 10) / 10 : null
}

export interface FlowTotals {
  count: number
  net: number
  refunds: number
  refunded: number
  kinds: KindSum[]
  /** Eng katta to'lov */
  top: number
}

const signed = (item: FlowItem) => (item.direction === 'out' ? -item.amount : item.amount)

export function sumItems(items: readonly FlowItem[]): FlowTotals {
  const kinds = new Map<TerminalKind, KindSum>()
  const totals: FlowTotals = { count: 0, net: 0, refunds: 0, refunded: 0, kinds: [], top: 0 }
  for (const item of items) {
    const own = kinds.get(item.kind) ?? { kind: item.kind, count: 0, net: 0 }
    own.net += signed(item)
    totals.net += signed(item)
    if (item.direction === 'in') {
      own.count += 1
      totals.count += 1
      totals.top = Math.max(totals.top, item.amount)
    } else {
      totals.refunds += 1
      totals.refunded += item.amount
    }
    kinds.set(item.kind, own)
  }
  totals.kinds = inOrder(kinds.values())
  return totals
}

/** Bir necha kunning karta turi bo'yicha jami */
export function sumKinds(days: readonly FlowDay[]): KindSum[] {
  const kinds = new Map<TerminalKind, KindSum>()
  for (const { kind, count, net } of days.flatMap((day) => day.kinds)) {
    const own = kinds.get(kind) ?? { kind, count: 0, net: 0 }
    kinds.set(kind, { kind, count: own.count + count, net: own.net + net })
  }
  return inOrder(kinds.values())
}

const TASHKENT_MS = 5 * 3_600_000
/** Bankdagi soat (Toshkent): 0 … 23 */
export const hourOf = (at: string): number => new Date(Date.parse(at) + TASHKENT_MS).getUTCHours()
/** Bankdagi vaqt "HH:MM" (Toshkent) — oraliq bo'yicha tanlash uchun */
export const clockOf = (at: string): string =>
  new Date(Date.parse(at) + TASHKENT_MS).toISOString().slice(11, 16)

/**
 * Soatlar bo'yicha tushum (24 ta son). Ko'chirilgan to'lovlar kirmaydi: bank ularni keyinroq
 * yozgan, haqiqiy soati noma'lum.
 */
export function byHour(items: readonly FlowItem[]): { net: number; count: number }[] {
  const hours = Array.from({ length: 24 }, () => ({ net: 0, count: 0 }))
  for (const item of items) {
    const hour = hours[hourOf(item.at)]
    if (!hour || item.moved) continue
    hour.net += signed(item)
    if (item.direction === 'in') hour.count += 1
  }
  return hours
}

/** To'lovi qaytarilganlar: to'lov va qaytarish bankda bir xil RRN bilan keladi */
export function cancelledIds(items: readonly FlowItem[]): Set<string> {
  const refunds = new Set(
    items.flatMap((item) =>
      item.direction === 'out' && item.reference ? [`${item.kind}:${item.reference}`] : [],
    ),
  )
  return new Set(
    items.flatMap((item) =>
      item.direction === 'in' && item.reference && refunds.has(`${item.kind}:${item.reference}`)
        ? [item.id]
        : [],
    ),
  )
}

export interface FlowFilter {
  kind: TerminalKind | null
  /** undefined — hamma terminal, null — raqami noma'lumlari */
  terminal: string | null | undefined
  query: string
}

/** Qidiruv: summa, karta oxirgi raqamlari yoki RRN (bo'sh joy va tinish belgilarisiz) */
export function filterItems(items: readonly FlowItem[], filter: FlowFilter): FlowItem[] {
  const query = filter.query.replace(/[^0-9A-Za-z]/g, '').toLowerCase()
  return items.filter(
    (item) =>
      (filter.kind === null || item.kind === filter.kind) &&
      (filter.terminal === undefined || item.terminalNo === filter.terminal) &&
      (query === '' ||
        String(Math.round(item.amount)).includes(query) ||
        (item.card ?? '').replace(/\D/g, '').includes(query) ||
        (item.reference ?? '').toLowerCase().includes(query)),
  )
}

/**
 * Ko'chirish uchun: bank sanasi shu kun bo'lgan (hali ko'chirilmagan) to'lovlardan berilgan
 * terminal va soat oralig'idagilar. Oxirgi daqiqa to'liq kiradi (17:04 → 17:04:59 gacha).
 */
export function pickRange(
  items: readonly FlowItem[],
  day: string,
  terminal: string | null | undefined,
  from: string,
  to: string,
): FlowItem[] {
  return items.filter((item) => {
    const clock = clockOf(item.at)
    return (
      !item.moved &&
      toDateKey(new Date(item.at)) === day &&
      (terminal === undefined || item.terminalNo === terminal) &&
      clock >= from &&
      clock <= to
    )
  })
}
