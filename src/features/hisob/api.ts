import type { SupabaseClient } from '@supabase/supabase-js'
import { requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import type { FuelUnit } from '@/lib/format'
import type {
  AuditCheck,
  AuditCode,
  AuditFuel,
  AuditFuelLine,
  AuditStatus,
  CalcAudit,
  SourceSum,
} from './types'

/** Hisob markazi: bazadagi public.calc_audit(kun) (supabase/migrations/20261224120000_hisob.sql) */

type Raw = Record<string, unknown>
const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const obj = (value: unknown): Raw =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {}
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const pick = <T extends string>(options: readonly T[], value: unknown, fallback: T): T =>
  options.find((option) => option === value) ?? fallback
const bool = (value: unknown): boolean | null => (typeof value === 'boolean' ? value : null)

const STATUSES: readonly AuditStatus[] = ['ok', 'warn', 'fail', 'unknown']
export const AUDIT_CODES: readonly AuditCode[] = [
  'revenue_link',
  'split',
  'terminal_sales',
  'credit_sales',
  'cash',
  'stock_negative',
  'stock_tanks',
  'fifo',
  'unknown_cost',
  'meters',
  'closing',
]
const UNITS: readonly FuelUnit[] = ['l', 'm3', 'kg']

function sum(raw: unknown): SourceSum {
  const row = obj(raw)
  return {
    amount: toNumber(row.amount),
    quantity: toNumber(row.quantity),
    count: toNumber(row.count),
  }
}

function fuelLine(row: Raw): AuditFuelLine {
  return {
    nameUz: str(row.name_uz),
    nameRu: str(row.name_ru) || str(row.name_uz),
    unit: pick(UNITS, row.unit, 'l'),
    book: toNullableNumber(row.book),
    tanks: toNullableNumber(row.tanks),
    fifo: toNullableNumber(row.fifo),
    credit: toNullableNumber(row.credit),
    sold: toNullableNumber(row.sold),
    diff: toNullableNumber(row.diff),
    ok: bool(row.ok),
  }
}

export function mapCheck(row: Raw): AuditCheck | null {
  const code = AUDIT_CODES.find((item) => item === row.code)
  if (!code) return null
  const params = obj(row.params)
  const values: Record<string, number | null> = {}
  for (const [name, value] of Object.entries(params)) {
    if (name !== 'fuels') values[name] = toNullableNumber(value)
  }
  return {
    code,
    status: pick(STATUSES, row.status, 'unknown'),
    values,
    fuels: list(params.fuels).map(fuelLine),
  }
}

function mapFuel(row: Raw): AuditFuel {
  return {
    id: str(row.id),
    nameUz: str(row.name_uz),
    nameRu: str(row.name_ru) || str(row.name_uz),
    unit: pick(UNITS, row.unit, 'l'),
    colorSlot: toNumber(row.color_slot ?? 1) || 1,
    sold: toNumber(row.sold),
    came: toNumber(row.came),
    credit: toNumber(row.credit),
    book: toNumber(row.book),
    hasBook: row.has_book === true,
    hasCounts: row.has_counts === true,
    fifo: toNumber(row.fifo),
    tanks: toNumber(row.tanks),
    tanksCapacity: toNullableNumber(row.tanks_capacity),
    tanksLive: toNullableNumber(row.tanks_live),
    tanksReading: bool(row.tanks_reading),
  }
}

export function mapCalcAudit(value: unknown): CalcAudit {
  const row = obj(value)
  const sources = obj(row.sources)
  const terminal = obj(sources.terminal)
  const credit = obj(sources.credit)
  const income = obj(sources.income)
  const expense = obj(sources.expense)
  const deliveries = obj(sources.deliveries)
  const cash = obj(sources.cash)
  const totals = obj(row.totals)
  const profit = obj(row.profit)
  return {
    day: str(row.day),
    today: str(row.today),
    sources: {
      kassa: sum(sources.kassa),
      device: sum(sources.device),
      vehicles: sum(sources.vehicles),
      terminal: {
        paid: toNumber(terminal.paid),
        refunded: toNumber(terminal.refunded),
        fuel: toNumber(terminal.fuel),
      },
      credit: {
        given: toNumber(credit.given),
        backCash: toNumber(credit.back_cash),
        backCard: toNumber(credit.back_card),
        backTransfer: toNumber(credit.back_transfer),
      },
      income: { total: toNumber(income.total), cash: toNumber(income.cash) },
      expense: {
        total: toNumber(expense.total),
        cash: toNumber(expense.cash),
        fuelPurchase: toNumber(expense.fuel_purchase),
      },
      deliveries: {
        quantity: toNumber(deliveries.quantity),
        cost: toNumber(deliveries.cost),
        count: toNumber(deliveries.count),
      },
      cash: {
        opening: toNullableNumber(cash.opening),
        closing: toNullableNumber(cash.closing),
        in: toNumber(cash.in),
        out: toNumber(cash.out),
      },
    },
    totals: {
      revenue: toNumber(totals.revenue),
      cash: toNumber(totals.cash),
      card: toNumber(totals.card),
      transfer: toNumber(totals.transfer),
      credit: toNumber(totals.credit),
      kassaSales: toNumber(totals.kassa_sales),
      kassaExpected: toNumber(totals.kassa_expected),
      cashFlow: toNumber(totals.cash_flow),
      cashExpected: toNullableNumber(totals.cash_expected),
      cashGap: toNullableNumber(totals.cash_gap),
    },
    profit: {
      revenue: toNumber(profit.revenue),
      unknownRevenue: toNumber(profit.unknown_revenue),
      cost: toNumber(profit.cost),
      gross: toNumber(profit.gross),
      income: toNumber(profit.income),
      expense: toNumber(profit.expense),
      fuelPurchase: toNumber(profit.fuel_purchase),
      commission: toNumber(profit.commission),
      profit: toNumber(profit.profit),
      complete: profit.complete !== false,
    },
    fuels: list(row.fuels).map(mapFuel),
    checks: list(row.checks)
      .map(mapCheck)
      .filter((check): check is AuditCheck => check !== null),
  }
}

export async function fetchCalcAudit(day: string): Promise<CalcAudit> {
  const client = requireClient() as unknown as SupabaseClient
  const { data, error } = await client.rpc('calc_audit', { p_day: day })
  if (error) throw toAppError(error)
  return mapCalcAudit(data)
}
