import type { NavKey } from '@/app/navigation'
import type { AuditCheck, AuditStatus, CalcAudit } from './types'

/**
 * Hisob markazidagi formulalar: bazadagi natija (o'ng tomonda) va uni tashkil qilgan qismlar.
 * Sahifa qismlarni o'zi qo'shib chiqadi va bazadagi natija bilan solishtiradi — har bir
 * formula "qo'shib chiqildi — mos" yoki "mos emas" belgisi bilan ko'rinadi.
 */

export type FormulaKey = 'revenue' | 'split' | 'kassa' | 'cash' | 'profit'

export type TermKey =
  | 'kassa'
  | 'device'
  | 'vehicles'
  | 'cash'
  | 'card'
  | 'transfer'
  | 'credit'
  | 'kassaSales'
  | 'terminalFuel'
  | 'creditGiven'
  | 'creditCash'
  | 'opening'
  | 'fuelCash'
  | 'incomeCash'
  | 'expenseCash'
  | 'cashIn'
  | 'cashOut'
  | 'revenue'
  | 'unknown'
  | 'cost'
  | 'income'
  | 'expense'
  | 'commission'

export interface FormulaTerm {
  /** Matn kaliti: hisob.term.<key> */
  key: TermKey
  sign: 1 | -1
  value: number
  /** Shu raqam kiritiladigan bo'lim */
  link?: NavKey
}

export interface Formula {
  key: FormulaKey
  terms: FormulaTerm[]
  /** Bazadagi natija (null — hisoblab bo'lmaydi, masalan kassa sanalmagan) */
  result: number | null
  /** Qismlar yig'indisi (sahifa o'zi qo'shdi) */
  sum: number
  /** Yig'indi bazadagi natijaga teng (yaxlitlash farqi hisobga olinadi) */
  ok: boolean
  /** Natija qaysi panellarda ko'rinadi */
  panels: NavKey[]
}

function make(
  key: FormulaKey,
  terms: FormulaTerm[],
  result: number | null,
  panels: NavKey[],
): Formula {
  const sum = terms.reduce((total, term) => total + term.sign * term.value, 0)
  // Har bir qism bazada alohida so'mgacha yaxlitlanadi — shuncha farqga yo'l qo'yiladi
  const tolerance = 0.5 * terms.length + 0.5
  return {
    key,
    terms,
    result,
    sum,
    ok: result === null || Math.abs(sum - result) <= tolerance,
    panels,
  }
}

export function auditFormulas(audit: CalcAudit): Formula[] {
  const { sources, totals, profit } = audit
  const opening = sources.cash.opening
  const term = (key: TermKey, sign: 1 | -1, value: number, link?: NavKey): FormulaTerm =>
    link ? { key, sign, value, link } : { key, sign, value }
  return [
    // 1. Savdo: kim qayerdan kiritgan bo'lsa ham — bitta jami
    make(
      'revenue',
      [
        term('kassa', 1, sources.kassa.amount, 'kassa'),
        term('device', 1, sources.device.amount, 'kolonka'),
        term('vehicles', 1, sources.vehicles.amount, 'sotuv'),
      ],
      totals.revenue,
      ['kunlik', 'rahbar', 'reports'],
    ),
    // 2. Savdo qanday to'langan: hammasi qo'shilsa — yana savdo jami
    make(
      'split',
      [
        term('cash', 1, totals.cash),
        term('card', 1, totals.card, 'terminal'),
        term('transfer', 1, totals.transfer),
        term('credit', 1, totals.credit, 'nasiya'),
      ],
      totals.revenue,
      ['kunlik', 'reports'],
    ),
    // 3. Kassir paneli: kolonka savdosidan kassada qancha naqd bo'lishi kerak
    make(
      'kassa',
      [
        term('kassaSales', 1, totals.kassaSales, 'kassa'),
        term('terminalFuel', -1, sources.terminal.fuel, 'terminal'),
        term('creditGiven', -1, sources.credit.given, 'nasiya'),
        term('creditCash', 1, sources.credit.backCash, 'nasiya'),
      ],
      totals.kassaExpected,
      ['kassa'],
    ),
    // 4. Kun oxirida kassada (seyfda) bo'lishi kerak bo'lgan naqd pul
    make(
      'cash',
      [
        ...(opening !== null ? [term('opening', 1, opening, 'cash')] : []),
        term('fuelCash', 1, totals.cash),
        term('incomeCash', 1, sources.income.cash, 'kirim'),
        term('expenseCash', -1, sources.expense.cash, 'chiqim'),
        term('cashIn', 1, sources.cash.in, 'cash'),
        term('cashOut', -1, sources.cash.out, 'cash'),
        term('creditCash', 1, sources.credit.backCash, 'nasiya'),
      ],
      opening !== null ? totals.cashExpected : totals.cashFlow,
      ['kunlik'],
    ),
    // 5. Sof foyda: tannarx FIFO bo'yicha (birinchi kelgan partiya birinchi sotiladi)
    make(
      'profit',
      [
        term('revenue', 1, profit.revenue),
        ...(profit.unknownRevenue !== 0 ? [term('unknown', -1, profit.unknownRevenue)] : []),
        term('cost', -1, profit.cost, 'qabul'),
        term('income', 1, profit.income, 'kirim'),
        term('expense', -1, profit.expense, 'chiqim'),
        term('commission', -1, profit.commission, 'terminal'),
      ],
      profit.profit,
      ['rahbar', 'kunlik'],
    ),
  ]
}

const WEIGHT: Record<AuditStatus, number> = { ok: 0, unknown: 1, warn: 2, fail: 3 }

export interface AuditSummary {
  total: number
  ok: number
  warn: number
  fail: number
  unknown: number
  /** Eng og'ir holat (umumiy belgi uchun) */
  worst: AuditStatus
}

export function auditSummary(checks: readonly AuditCheck[], formulas: readonly Formula[] = []) {
  const summary: AuditSummary = { total: 0, ok: 0, warn: 0, fail: 0, unknown: 0, worst: 'ok' }
  const add = (status: AuditStatus) => {
    summary.total += 1
    summary[status] += 1
    if (WEIGHT[status] > WEIGHT[summary.worst]) summary.worst = status
  }
  for (const check of checks) add(check.status)
  for (const formula of formulas) add(formula.ok ? 'ok' : 'fail')
  return summary
}
