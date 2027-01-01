import type { LocalizedText } from '@/features/dashboard/types'
import {
  cashFlow,
  cashGap,
  hasActivity,
  incomeSplit,
  netResult,
  totalIncome,
  type FinanceDay,
  type FinanceTotals,
} from '@/features/finance/calc'
import { TERMINAL_KINDS, type TerminalKind } from '@/features/panels/types'
import type { FuelUnit } from '@/lib/format'
import { fuelTotals, type DateSpan } from './calc'
import type { ReportDay, ReportFuel, ReportFuelDay } from './types'

/**
 * Hisobotdagi pul hisobi (sof funksiyalar — testlanadi):
 *
 *   1. Savdo    = har bir yoqilg'i: miqdor × narx; + boshqa kirim = umumiy tushum
 *   2. To'lov   = umumiy tushum − terminal − o'tkazma − nasiya = naqd tushum
 *   3. Naqd pul = naqd tushum + qaytgan qarz + kassaga qo'yilgan − naqd xarajat − olingan
 *   4. Natija   = umumiy tushum − hamma xarajat
 *
 * Terminal — kassaga kiritilgan pul (Terminal paneli bilan bir xil), bank fayli emas.
 * Kunma-kun raqamlar bazadagi daily_finance dan keladi.
 */

/** Yaxlitlash (tiyinlar) uchun ruxsat etilgan farq, so'm */
const TOLERANCE = 1
const differs = (a: number, b: number) => Math.abs(a - b) > TOLERANCE

// ── Yoqilg'i ────────────────────────────────────────────────────────────────

/** Davrda sotilgan yoqilg'i turi: miqdor × o'rtacha narx = summa */
export interface SoldFuel {
  id: string
  name: LocalizedText
  unit: FuelUnit
  colorSlot: number
  quantity: number
  amount: number
  /** O'rtacha sotuv narxi; miqdor yo'q bo'lsa — null */
  price: number | null
}

/** Davrda sotilgan turlar (ko'p pul keltirgani birinchi) */
export function soldFuels(
  fuels: readonly ReportFuel[],
  fuelDaily: readonly ReportFuelDay[],
  span: DateSpan,
): SoldFuel[] {
  const totals = fuelTotals(fuelDaily, span)
  return fuels
    .map((fuel) => {
      const { quantity, amount } = totals.get(fuel.id) ?? { quantity: 0, amount: 0 }
      return {
        id: fuel.id,
        name: fuel.name,
        unit: fuel.unit,
        colorSlot: fuel.colorSlot,
        quantity,
        amount,
        price: quantity > 0 ? amount / quantity : null,
      }
    })
    .filter((fuel) => fuel.quantity !== 0 || fuel.amount !== 0)
    .sort((a, b) => b.amount - a.amount)
}

export interface UnitTotal {
  unit: FuelUnit
  quantity: number
  amount: number
}

/** Litr va m³ qo'shilmaydi: har bir birlik alohida jamlanadi (ko'p pul keltirgani birinchi) */
export function unitTotals(fuels: readonly SoldFuel[]): UnitTotal[] {
  const units = new Map<FuelUnit, UnitTotal>()
  for (const fuel of fuels) {
    const own = units.get(fuel.unit) ?? { unit: fuel.unit, quantity: 0, amount: 0 }
    own.quantity += fuel.quantity
    own.amount += fuel.amount
    units.set(fuel.unit, own)
  }
  return [...units.values()].sort((a, b) => b.amount - a.amount)
}

// ── Kunma-kun jadval ────────────────────────────────────────────────────────

/** Jadvalning bitta qatori (kun yoki oy) */
export interface MoneyRow {
  key: string
  vehicles: number
  /** Sotilgan miqdor, birlik bo'yicha */
  volume: Partial<Record<FuelUnit, number>>
  income: number
  card: number
  cash: number
  transfer: number
  credit: number
  expense: number
  /** Naqd pul harakati: naqd tushum − naqd xarajat va kassaga qo'yilgan/olingan pul */
  cashLeft: number
  net: number
}

const emptyRow = (key: string): MoneyRow => ({
  key,
  vehicles: 0,
  volume: {},
  income: 0,
  card: 0,
  cash: 0,
  transfer: 0,
  credit: 0,
  expense: 0,
  cashLeft: 0,
  net: 0,
})

function volumesByDay(
  fuels: readonly ReportFuel[],
  fuelDaily: readonly ReportFuelDay[],
): Map<string, MoneyRow['volume']> {
  const units = new Map(fuels.map((fuel) => [fuel.id, fuel.unit]))
  const days = new Map<string, MoneyRow['volume']>()
  for (const item of fuelDaily) {
    const unit = units.get(item.fuelId)
    if (!unit) continue
    const day = days.get(item.key) ?? {}
    day[unit] = (day[unit] ?? 0) + item.quantity
    days.set(item.key, day)
  }
  return days
}

export function moneyRows(
  days: readonly FinanceDay[],
  fuels: readonly ReportFuel[],
  fuelDaily: readonly ReportFuelDay[],
): MoneyRow[] {
  const volumes = volumesByDay(fuels, fuelDaily)
  return days.map((day) => {
    const split = incomeSplit(day)
    return {
      key: day.key,
      vehicles: day.vehicles,
      volume: volumes.get(day.key) ?? {},
      income: totalIncome(day),
      card: split.card,
      cash: split.cash,
      transfer: split.transfer,
      credit: day.credit.given,
      expense: day.expense.total,
      cashLeft: cashFlow(day),
      net: netResult(day),
    }
  })
}

/** To'lov turini ko'rishga ruxsat bo'lmasa: faqat kirim va chiqim */
export function plainRows(
  days: readonly ReportDay[],
  fuels: readonly ReportFuel[],
  fuelDaily: readonly ReportFuelDay[],
): MoneyRow[] {
  const volumes = volumesByDay(fuels, fuelDaily)
  return days.map((day) => ({
    ...emptyRow(day.key),
    vehicles: day.vehicles,
    volume: volumes.get(day.key) ?? {},
    income: day.revenue,
    expense: day.expenses,
    net: day.net,
  }))
}

function addRow(a: MoneyRow, b: MoneyRow): MoneyRow {
  const volume = { ...a.volume }
  for (const [unit, quantity] of Object.entries(b.volume) as [FuelUnit, number][]) {
    volume[unit] = (volume[unit] ?? 0) + quantity
  }
  return {
    key: a.key,
    vehicles: a.vehicles + b.vehicles,
    volume,
    income: a.income + b.income,
    card: a.card + b.card,
    cash: a.cash + b.cash,
    transfer: a.transfer + b.transfer,
    credit: a.credit + b.credit,
    expense: a.expense + b.expense,
    cashLeft: a.cashLeft + b.cashLeft,
    net: a.net + b.net,
  }
}

export function sumRows(rows: readonly MoneyRow[]): MoneyRow {
  return rows.reduce(addRow, emptyRow('total'))
}

/**
 * Mashinalar soni ma'noli bo'lsagina ko'rsatiladi: savdo kunlik jami bo'lib yozilsa, mashina
 * sanalmaydi va "1 ta mashina" degan yozuv chalg'itadi (kuniga kamida bitta mashina kerak).
 */
export function countsCars(rows: readonly MoneyRow[]): boolean {
  const withSales = rows.filter((row) => row.income > 0)
  return withSales.length > 0 && withSales.every((row) => row.vehicles > 0)
}

/** Kunlarni oylarga yig'adi; kalit — oyning 1-kuni */
export function rowsByMonth(rows: readonly MoneyRow[]): MoneyRow[] {
  const months = new Map<string, MoneyRow>()
  for (const row of rows) {
    const key = `${row.key.slice(0, 7)}-01`
    months.set(key, addRow(months.get(key) ?? emptyRow(key), row))
  }
  return [...months.values()].sort((a, b) => a.key.localeCompare(b.key))
}

// ── To'lov turlari ──────────────────────────────────────────────────────────

export const PAY_KEYS = ['cash', 'card', 'transfer', 'credit'] as const
export type PayKey = (typeof PAY_KEYS)[number]

/** Ko'rsatiladigan to'lov turlari: naqd va terminal — doim, qolgani — bo'lsa */
export function usedPayKeys(rows: readonly MoneyRow[]): PayKey[] {
  return PAY_KEYS.filter(
    (key) => key === 'cash' || key === 'card' || rows.some((row) => row[key] !== 0),
  )
}

/** Tushumdagi ulushi, %; tushum bo'lmasa — null */
export function shareOf(value: number, total: number): number | null {
  return total > 0 ? (value / total) * 100 : null
}

/** Karta turi bo'yicha terminal puli (qaytarilgani ayrilgan) */
export interface KindTotal {
  kind: TerminalKind
  count: number
  net: number
}

export function sumKinds(rows: readonly KindTotal[]): KindTotal[] {
  const kinds = new Map<TerminalKind, KindTotal>()
  for (const row of rows) {
    const own = kinds.get(row.kind) ?? { kind: row.kind, count: 0, net: 0 }
    own.count += row.count
    own.net += row.net
    kinds.set(row.kind, own)
  }
  return [...kinds.values()]
    .filter((item) => item.count > 0 || item.net !== 0)
    .sort(
      (a, b) => b.net - a.net || TERMINAL_KINDS.indexOf(a.kind) - TERMINAL_KINDS.indexOf(b.kind),
    )
}

export type CardExtraKey = 'cardSales' | 'creditCard' | 'otherCard'

/**
 * Terminal panelidagi jami bilan hisobotdagi terminal summasi orasidagi bog'lovchi qatorlar
 * (odatda bo'sh): kinds yig'indisi + shu qatorlar = hisobotdagi terminal.
 *   cardSales  — mashina bo'yicha karta deb yozilgan sotuvlar;
 *   creditCard — terminal orqali qaytgan qarz: pul tushgan, lekin bu davrning savdosi emas;
 *   otherCard  — boshqa kirim, karta bilan.
 */
export function cardExtras(
  totals: FinanceTotals,
  kinds: readonly KindTotal[],
): { key: CardExtraKey; value: number }[] {
  const terminal = kinds.reduce((sum, item) => sum + item.net, 0)
  const back = totals.credit.backCard
  return [
    { key: 'cardSales' as const, value: totals.fuel.card + back - terminal },
    { key: 'creditCard' as const, value: -back },
    { key: 'otherCard' as const, value: totals.other.card },
  ].filter((item) => differs(item.value, 0))
}

// ── Hisoblash sxemasi ───────────────────────────────────────────────────────

export type SchemeLineKey =
  | 'fuel'
  | 'income'
  | 'other'
  | 'card'
  | 'transfer'
  | 'credit'
  | 'cash'
  | 'backCash'
  | 'cashIn'
  | 'expenseCash'
  | 'cashOut'
  | 'cashLeft'
  | 'expense'
  | 'net'

/** Qator ichidagi bo'linish (masalan, terminal — karta turlari bo'yicha) */
export type SchemePart =
  | { type: 'kind'; key: TerminalKind; value: number }
  | { type: 'extra'; key: CardExtraKey; value: number }
  | { type: 'method'; key: 'cash' | 'card' | 'transfer'; value: number }

export interface SchemeLine {
  key: SchemeLineKey
  sign: 1 | -1
  value: number
  /** key = 'fuel' bo'lsa — qaysi yoqilg'i */
  fuel?: SoldFuel
  parts?: SchemePart[]
}

export type SchemeStepKey = 'sales' | 'paid' | 'cash' | 'result'

export interface SchemeStep {
  key: SchemeStepKey
  lines: SchemeLine[]
  total: SchemeLineKey
  /** Bazadagi natija */
  value: number
  /** Qatorlar yig'indisi (sahifa o'zi qo'shib chiqdi) */
  sum: number
  /** Qatorlar qo'shib chiqilganda natija bilan teng */
  ok: boolean
}

const line = (key: SchemeLineKey, sign: 1 | -1, value: number, parts?: SchemePart[]) => ({
  key,
  sign,
  value,
  ...(parts && parts.length > 0 ? { parts } : {}),
})

function step(
  key: SchemeStepKey,
  lines: SchemeLine[],
  total: SchemeLineKey,
  value: number,
): SchemeStep {
  const sum = lines.reduce((result, item) => result + item.sign * item.value, 0)
  // Har bir qator alohida yaxlitlanadi
  const ok = Math.abs(sum - value) <= TOLERANCE + lines.length * 0.5
  return { key, lines, total, value, sum, ok }
}

/** Savdodan qo'lda qolgan naqd pulgacha: har qadamning natijasi keyingisining birinchi qatori */
export function moneyScheme(
  totals: FinanceTotals,
  fuels: readonly SoldFuel[],
  kinds: readonly KindTotal[],
): SchemeStep[] {
  const { income, expense, credit } = totals
  const optional = (item: SchemeLine) => (item.value !== 0 ? [item] : [])
  const cardParts: SchemePart[] =
    kinds.length > 0
      ? [
          ...kinds.map((item) => ({ type: 'kind' as const, key: item.kind, value: item.net })),
          ...cardExtras(totals, kinds).map((item) => ({ type: 'extra' as const, ...item })),
        ]
      : []
  const methods = (['cash', 'card', 'transfer'] as const)
    .filter((method) => expense[method] !== 0)
    .map((method) => ({ type: 'method' as const, key: method, value: expense[method] }))

  return [
    step(
      'sales',
      [
        ...fuels.map((fuel) => ({
          key: 'fuel' as const,
          sign: 1 as const,
          value: fuel.amount,
          fuel,
        })),
        ...optional(line('other', 1, totals.other.total)),
      ],
      'income',
      income.total,
    ),
    step(
      'paid',
      [
        line('income', 1, income.total),
        line('card', -1, income.card, cardParts),
        ...optional(line('transfer', -1, income.transfer)),
        ...optional(line('credit', -1, credit.given)),
      ],
      'cash',
      income.cash,
    ),
    step(
      'cash',
      [
        line('cash', 1, income.cash),
        ...optional(line('backCash', 1, credit.backCash)),
        ...optional(line('cashIn', 1, totals.cashIn)),
        line('expenseCash', -1, expense.cash),
        ...optional(line('cashOut', -1, totals.cashOut)),
      ],
      'cashLeft',
      totals.cashFlow,
    ),
    step(
      'result',
      [
        line('income', 1, income.total),
        line('expense', -1, expense.total, methods.length > 1 ? methods : undefined),
      ],
      'net',
      totals.net,
    ),
  ]
}

// ── Tekshiruv ───────────────────────────────────────────────────────────────

export type IssueKey = 'mismatch' | 'noSale' | 'negativeCash' | 'noTerminal' | 'cashGap'

export interface MoneyIssue {
  key: IssueKey
  /** Qaysi kunlar (eskisidan yangisiga); umumiy muammoda — bo'sh */
  days: string[]
  /** Muammodagi summa (farq); bo'lmasa — null */
  amount: number | null
}

/**
 * Raqamni noto'g'ri ko'rsatadigan kamchiliklar. Bugungi kun tekshirilmaydi: u hali tugamagan.
 * Hisob boshlanmagan (birinchi yozuvgacha bo'lgan) kunlar ham xato emas.
 */
export function moneyIssues(
  days: readonly FinanceDay[],
  steps: readonly SchemeStep[],
  today: string,
): MoneyIssue[] {
  const issues: MoneyIssue[] = []
  const broken = steps.find((item) => !item.ok)
  if (broken) issues.push({ key: 'mismatch', days: [], amount: broken.sum - broken.value })

  const first = days.findIndex(hasActivity)
  const past = first < 0 ? [] : days.slice(first).filter((day) => day.key < today)
  const pick = (key: IssueKey, test: (day: FinanceDay) => boolean) => {
    const found = past.filter(test).map((day) => day.key)
    if (found.length > 0) issues.push({ key, days: found, amount: null })
  }
  const sells = past.some((day) => day.fuel.total > 0)
  const usesTerminal = past.some((day) => incomeSplit(day).card > 0)
  pick('noSale', (day) => day.fuel.total === 0 && (sells || incomeSplit(day).card !== 0))
  pick('negativeCash', (day) => day.fuel.total > 0 && incomeSplit(day).cash < -TOLERANCE)
  pick('noTerminal', (day) => usesTerminal && day.fuel.total > 0 && incomeSplit(day).card === 0)

  const gaps = past.filter((day) => differs(cashGap(day) ?? 0, 0))
  if (gaps.length > 0) {
    issues.push({
      key: 'cashGap',
      days: gaps.map((day) => day.key),
      amount: gaps.reduce((sum, day) => sum + (cashGap(day) ?? 0), 0),
    })
  }
  return issues
}

/** Kunlik o'rtacha va eng ko'p/kam savdo kuni (savdosi bor kunlar ichida, bugundan tashqari) */
export interface DayStats {
  days: number
  average: number
  best: MoneyRow
  worst: MoneyRow
}

export function dayStats(rows: readonly MoneyRow[], today: string): DayStats | null {
  const active = rows.filter((row) => row.income > 0 && row.key < today)
  if (active.length === 0) return null
  const sorted = [...active].sort((a, b) => b.income - a.income)
  return {
    days: active.length,
    average: active.reduce((sum, row) => sum + row.income, 0) / active.length,
    best: sorted[0],
    worst: sorted[sorted.length - 1],
  }
}
