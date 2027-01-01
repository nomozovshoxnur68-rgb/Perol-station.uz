import type { SupabaseClient } from '@supabase/supabase-js'
import { requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'

/**
 * Ega paneli — foyda va zarar (bazadagi public.profit_report, migratsiya 20261223120000_foyda.sql).
 *   Tushum − tannarx + boshqa kirim − xarajat − bank komissiyasi = sof foyda.
 * Hamma hisob bazada; bu yerda faqat JSON → turlar va ko'rsatish uchun nisbatlar (marja, o'zgarish).
 */

export interface ProfitDay {
  day: string
  revenue: number
  /** Xarid narxi kiritilmagan yoqilg'i savdosi — foydaga qo'shilmagan */
  unknownRevenue: number
  cost: number
  income: number
  expense: number
  commission: number
  profit: number
}

export interface ProfitFuel {
  fuelId: string
  quantity: number
  revenue: number
  /** null — xarid narxi kiritilmagan */
  cost: number | null
  profit: number | null
}

export interface ProfitCategory {
  id: string
  code: string | null
  name: { uz: string; ru: string }
  amount: number
  count: number
  /** "Yoqilg'i xaridi" — false: tannarxda hisoblangan, foydadan ikkinchi marta ayirilmaydi */
  inProfit: boolean
}

export interface ProfitSpan {
  from: string
  to: string
  revenue: number
  unknownRevenue: number
  cost: number
  gross: number
  income: number
  expense: number
  fuelPurchase: number
  commission: number
  profit: number
  complete: boolean
  activeDays: number
  lossDays: number
  days: ProfitDay[]
  fuels: ProfitFuel[]
  expenses: ProfitCategory[]
  incomeCategories: ProfitCategory[]
}

export interface ProfitReport {
  from: string
  to: string
  current: ProfitSpan
  previous: ProfitSpan
  /** Nasiyada turgan (hali qaytmagan) pul — foydada bor, kassada yo'q */
  creditBalance: number
}

type Raw = Record<string, unknown>
const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const obj = (value: unknown): Raw =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {}

function mapCategory(raw: Raw, inProfitDefault: boolean): ProfitCategory {
  const name = str(raw.name_uz) || str(raw.code) || '—'
  return {
    id: str(raw.category_id),
    code: str(raw.code) || null,
    name: { uz: name, ru: str(raw.name_ru) || name },
    amount: toNumber(raw.amount),
    count: toNumber(raw.count),
    inProfit: typeof raw.in_profit === 'boolean' ? raw.in_profit : inProfitDefault,
  }
}

export function mapProfitSpan(value: unknown): ProfitSpan {
  const raw = obj(value)
  return {
    from: str(raw.from).slice(0, 10),
    to: str(raw.to).slice(0, 10),
    revenue: toNumber(raw.revenue),
    unknownRevenue: toNumber(raw.unknown_revenue),
    cost: toNumber(raw.cost),
    gross: toNumber(raw.gross),
    income: toNumber(raw.income),
    expense: toNumber(raw.expense),
    fuelPurchase: toNumber(raw.fuel_purchase),
    commission: toNumber(raw.commission),
    profit: toNumber(raw.profit),
    complete: raw.complete !== false,
    activeDays: toNumber(raw.active_days),
    lossDays: toNumber(raw.loss_days),
    days: list(raw.days).map((day) => ({
      day: str(day.day).slice(0, 10),
      revenue: toNumber(day.revenue),
      unknownRevenue: toNumber(day.unknown_revenue),
      cost: toNumber(day.cost),
      income: toNumber(day.income),
      expense: toNumber(day.expense),
      commission: toNumber(day.commission),
      profit: toNumber(day.profit),
    })),
    fuels: list(raw.fuels).map((fuel) => ({
      fuelId: str(fuel.fuel_category_id),
      quantity: toNumber(fuel.quantity),
      revenue: toNumber(fuel.revenue),
      cost: toNullableNumber(fuel.cost),
      profit: toNullableNumber(fuel.profit),
    })),
    expenses: list(raw.expenses).map((row) => mapCategory(row, true)),
    incomeCategories: list(raw.income_categories).map((row) => mapCategory(row, true)),
  }
}

export function mapProfitReport(value: unknown): ProfitReport {
  const raw = obj(value)
  return {
    from: str(raw.from).slice(0, 10),
    to: str(raw.to).slice(0, 10),
    current: mapProfitSpan(raw.current),
    previous: mapProfitSpan(raw.previous),
    creditBalance: toNumber(raw.credit_balance),
  }
}

export async function fetchProfitReport(from: string, to: string): Promise<ProfitReport> {
  const client = requireClient() as unknown as SupabaseClient
  const { data, error } = await client.rpc('profit_report', { p_from: from, p_to: to })
  if (error) throw toAppError(error)
  return mapProfitReport(data)
}

// ── Ko'rsatish uchun hisoblar ───────────────────────────────────────────────

/** Foyda hisoblangan tushum: yoqilg'i (xarid narxi ma'lumi) + boshqa kirimlar */
export function countedRevenue(span: ProfitSpan): number {
  return span.revenue - span.unknownRevenue + span.income
}

/**
 * Foydani hisoblab bo'ladimi:
 *   known   — hamma savdoning xarid narxi ma'lum;
 *   partial — savdoning bir qismi hisobga kirmagan: xarajat esa to'liq ayirilgan,
 *             shuning uchun raqam haqiqiydan past chiqadi;
 *   unknown — birorta savdoning xarid narxi yo'q: «foyda» faqat xarajatning o'zi bo'lib qoladi.
 */
export type ProfitState = 'known' | 'partial' | 'unknown'

export function profitState(span: ProfitSpan): ProfitState {
  if (span.complete || span.unknownRevenue <= 0) return 'known'
  return span.revenue - span.unknownRevenue < 1 ? 'unknown' : 'partial'
}

/** Hamma chiqim: tannarx + xarajatlar + bank komissiyasi */
export function totalCosts(span: ProfitSpan): number {
  return span.cost + span.expense + span.commission
}

/** Sof foyda marjasi, %: har 100 so'm tushumdan qancha foyda qoladi. Tushum yo'q — null */
export function profitMargin(span: ProfitSpan): number | null {
  const base = countedRevenue(span)
  return base > 0 ? (span.profit / base) * 100 : null
}

/** Yoqilg'i bo'yicha marja, % (xarid narxi noma'lum — null) */
export function fuelMargin(fuel: ProfitFuel): number | null {
  return fuel.profit === null || fuel.revenue <= 0 ? null : (fuel.profit / fuel.revenue) * 100
}

/**
 * Oldingi davrga nisbatan o'zgarish, %. Oldingi qiymat 0 bo'lsa — solishtirib bo'lmaydi (null).
 * Manfiy asosda ham yo'nalish to'g'ri chiqadi: zarar −100 dan −50 ga kamaysa — +50%.
 */
export function changePercent(current: number, previous: number): number | null {
  if (previous === 0 || !Number.isFinite(previous) || !Number.isFinite(current)) return null
  return ((current - previous) / Math.abs(previous)) * 100
}

/** Foyda tarkibi (pastga tushuvchi zinapoya): har qadam va undan keyingi oraliq jami */
export interface BridgeStep {
  key: 'revenue' | 'cost' | 'gross' | 'income' | 'expense' | 'commission' | 'profit'
  /** Ishorali qiymat: kirim +, chiqim − ; jami qatorlarda — oraliq natija */
  value: number
  total: boolean
}

export function profitBridge(span: ProfitSpan): BridgeStep[] {
  return [
    { key: 'revenue', value: span.revenue - span.unknownRevenue, total: false },
    { key: 'cost', value: -span.cost, total: false },
    { key: 'gross', value: span.gross, total: true },
    { key: 'income', value: span.income, total: false },
    { key: 'expense', value: -span.expense, total: false },
    { key: 'commission', value: -span.commission, total: false },
    { key: 'profit', value: span.profit, total: true },
  ]
}

/** Kunlar bo'yicha yig'ilib boruvchi foyda (davr boshidan) */
export function cumulative(days: readonly ProfitDay[]): number[] {
  let sum = 0
  return days.map((day) => (sum += day.profit))
}
