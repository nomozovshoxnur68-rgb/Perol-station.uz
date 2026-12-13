import type { CashType } from '@/features/finance/api'
import type { FinanceDay, Method } from '@/features/finance/calc'
import type { Shift } from '@/features/jamoa/types'
import type { FuelUnit } from '@/lib/format'

/** Kirimlar, xarajatlar va kunlik hisobot (baza: 20261219120000_jamoa_moliya.sql) */

export type MoneyKind = 'income' | 'expense'

/** Yozuv qayerdan kelgan: odam yozdi yoki tizim o'zi qo'shdi */
export const MONEY_SOURCES = ['manual', 'service', 'rule', 'terminal', 'payroll'] as const
export type MoneySource = (typeof MONEY_SOURCES)[number]

export interface MoneyEntry {
  id: string
  kind: MoneyKind
  categoryId: string
  amount: number
  method: Method
  /** UTC ISO */
  at: string
  description: string | null
  source: MoneySource
  /** Oylik kimga berilgan (faqat xarajatda) */
  employee: string | null
  /** Kim yozgan (tizim yozgan bo'lsa — null) */
  author: string | null
  /** Xarajat: pul kimga berildi (odam yoki tashkilot) */
  recipient: string | null
  /** Xarajat: chek / o'tkazma rasmi saqlanganmi */
  hasReceipt: boolean
}

export interface MoneyInput {
  categoryId: string
  amount: number
  method: Method
  at: string
  description: string | null
  /** Faqat xarajatda: pul kimga berildi */
  recipient?: string | null
  /** Faqat xarajatda: undefined — rasmga tegilmaydi, null — o'chiriladi, matn — saqlanadi */
  receiptImage?: string | null
}

/** Saqlash natijasi: xarajat saqlandi, lekin rasmi saqlanmagan bo'lishi mumkin */
export interface MoneySaveResult {
  receiptFailed: boolean
}

export interface ServiceInput {
  name: string
  price: number
  categoryId: string
  sortOrder: number
  isActive: boolean
}
/** Narxi oldindan yozilgan xizmat: bitta bosishda kirim bo'ladi */
export interface Service extends ServiceInput {
  id: string
  soldToday: number
}

export const RULE_PERIODS = ['day', 'week', 'month'] as const
export type RulePeriod = (typeof RULE_PERIODS)[number]

export interface RuleInput {
  type: MoneyKind
  categoryId: string
  name: string
  amount: number
  method: Method
  every: RulePeriod
  /** 1 — dushanba … 7 — yakshanba (haftalikda) */
  weekDay: number | null
  /** 1–31 (oylikda; 31 — oyning oxirgi kuni) */
  monthDay: number | null
  startsOn: string
  endsOn: string | null
  /** true — o'zi yoziladi, false — odam summasini tasdiqlaydi */
  auto: boolean
  isActive: boolean
}
export interface MoneyRule extends RuleInput {
  id: string
}

export interface MoneyDraft {
  id: string
  day: string
  type: MoneyKind
  name: string
  categoryId: string
  amount: number
  method: Method
}

export interface TerminalIncomeSource {
  id: string
  name: string
  isActive: boolean
  incomeCategoryId: string | null
}

export interface MoneyPanel {
  services: Service[]
  rules: MoneyRule[]
  drafts: MoneyDraft[]
  sources: TerminalIncomeSource[]
}

/** AI chekdan o'qigani (hammasi taxmin — odam tekshiradi) */
export interface Receipt {
  amount: number | null
  date: string | null
  /** To'lov vaqti HH:MM */
  time: string | null
  /** Pul kimga borgani (do'kon, tashkilot yoki odam; karta oxiri) */
  recipient: string | null
  method: Method | null
  categoryId: string | null
  description: string | null
  confidence: number | null
}

// ── Kunlik hisobot ──────────────────────────────────────────────────────────

export const DAY_CHECKS = [
  'sales',
  'opening',
  'closing',
  'cash',
  'terminal',
  'shifts',
  'refills',
  'drafts',
] as const
export type DayCheckCode = (typeof DAY_CHECKS)[number]
export type CheckStatus = 'ok' | 'warn' | 'critical' | 'unknown'

export interface DayCheck {
  code: DayCheckCode
  status: CheckStatus
  params: Record<string, number | null>
}

export interface DayCategory {
  id: string
  name: { uz: string; ru: string }
  amount: number
  count: number
  /** Shundan nechtasini tizim o'zi yozgan */
  auto: number
}

export interface CashEntry {
  id: string
  type: CashType
  amount: number
  at: string
  description: string | null
  /** {"100000": 12} */
  banknotes: Record<string, number> | null
  by: string | null
}

export interface DayReport {
  day: string
  today: string
  /** Kassir: naqd bo'lmagan xarajatlar va foyda ko'rinmaydi */
  limited: boolean
  canClose: boolean
  data: FinanceDay
  cash: { flow: number; expected: number | null; gap: number | null }
  yesterday: { fuel: number; income: number; closing: number | null }
  lastWeek: { fuel: number; income: number }
  profit: number | null
  /** Hamma savdoning xarid narxi ma'lum (aks holda foyda shu qismsiz) */
  profitComplete: boolean
  fuels: {
    id: string
    name: { uz: string; ru: string }
    unit: FuelUnit
    colorSlot: number
    quantity: number
    amount: number
  }[]
  income: DayCategory[]
  /** null — ko'rishga ruxsat yo'q */
  expenses: DayCategory[] | null
  hours: { hour: number; amount: number; count: number }[]
  shifts: Shift[]
  cashRecords: CashEntry[] | null
  checks: DayCheck[]
  closing: {
    closedAt: string
    by: string | null
    auto: boolean
    note: string | null
    data: FinanceDay | null
  } | null
}

export interface CashInput {
  type: CashType
  amount: number
  at: string
  description: string | null
  banknotes: Record<string, number> | null
}
