import { roundTo } from '@/lib/validation'
import type { DailyLine, DailyMode, KunlikDay } from '../types'

/**
 * Kunlik sotuv formulalari — bazadagi public.daily_sale_save bilan BIR XIL yaxlitlash:
 *   sotilgan_litr  = hozirgi_korsatkich − oldingi_korsatkich        (3 xona)
 *   sotuv_summasi  = sotilgan_litr × birlik_narxi                    (2 xona)
 *   summa bilan    : litr = summa ÷ narx (3 xona), summa aynan qoladi
 *   kassadagi_naqd = jami_sotuv − terminal − naqd_xarajat (− nasiya + naqd qaytgan qarz)
 * Sahifa faqat oldindan ko'rsatadi; saqlangan qiymatni server hisoblaydi.
 */

/** Sahifadagi kiritish maydoni (saqlanmagan) */
export interface Draft {
  value: string
  mode: DailyMode
  /** Rahbar: o'tgan kunga boshqa narx (bo'sh — joriy narx) */
  price: string
}

export const EMPTY_DRAFT: Draft = { value: '', mode: 'quantity', price: '' }

export interface DailyPreview {
  quantity: number
  amount: number
}

export type DailyInputError = 'meterBelowPrev' | 'noPrice'

/** Kiritilgan qiymat bo'yicha: qancha sotildi va necha so'm (noto'g'ri bo'lsa — null) */
export function previewDaily(
  mode: DailyMode,
  value: number | null,
  prev: number | null,
  price: number,
): DailyPreview | null {
  if (value === null || !Number.isFinite(value) || value < 0 || price <= 0) return null
  if (mode === 'meter') {
    if (prev === null) return null
    const quantity = roundTo(roundTo(value, 3) - prev, 3)
    if (quantity < 0) return null
    return { quantity, amount: roundTo(quantity * price, 2) }
  }
  if (mode === 'amount') {
    const amount = roundTo(value, 2)
    return { quantity: roundTo(amount / price, 3), amount }
  }
  const quantity = roundTo(value, 3)
  return { quantity, amount: roundTo(quantity * price, 2) }
}

/** Kiritishdagi mantiqiy xato: hozirgi ko'rsatkich oldingisidan kichik yoki narx yo'q */
export function dailyInputError(
  mode: DailyMode,
  value: number | null,
  prev: number | null,
  price: number,
): DailyInputError | null {
  if (price <= 0) return 'noPrice'
  if (mode === 'meter' && value !== null && prev !== null && roundTo(value, 3) < prev) {
    return 'meterBelowPrev'
  }
  return null
}

export interface CashLine {
  key: 'sales' | 'terminal' | 'expenses' | 'creditGiven' | 'creditBackCash'
  sign: 1 | -1
  value: number
}

/** Kassa hisobi qatorlari va natijasi (null — ko'r sanoq: kassir kutilgan summani ko'rmaydi) */
export function cashBreakdown(day: KunlikDay): { lines: CashLine[]; cash: number | null } {
  const lines: CashLine[] = [
    { key: 'sales', sign: 1, value: day.salesTotal },
    { key: 'terminal', sign: -1, value: day.terminalFuel },
    { key: 'expenses', sign: -1, value: day.expenses.cash },
  ]
  if (day.credit.given > 0) lines.push({ key: 'creditGiven', sign: -1, value: day.credit.given })
  if (day.credit.backCash > 0) {
    lines.push({ key: 'creditBackCash', sign: 1, value: day.credit.backCash })
  }
  return { lines, cash: day.cashInTill }
}

/** Sahifadagi formula serverdagi natija bilan mosmi (Hisob markazidagi kabi o'z-o'zini tekshirish) */
export function cashMatches(day: KunlikDay): boolean {
  if (day.cashInTill === null) return true
  const { lines } = cashBreakdown(day)
  const sum = lines.reduce((total, line) => total + line.sign * line.value, 0)
  return Math.abs(roundTo(sum, 2) - day.cashInTill) < 0.01
}

export type DayState = 'empty' | 'open' | 'locked'

/**
 * Kun holati: hamma faol qatorlar kiritilib qulflangan bo'lsa — "locked";
 * biror qator kiritilmagan yoki qulfi ochilgan bo'lsa — "open"; qator yo'q — "empty".
 */
export function dayState(lines: readonly DailyLine[]): {
  state: DayState
  done: number
  total: number
  reopened: number
} {
  const relevant = lines.filter((line) => line.isActive || line.row !== null)
  const done = relevant.filter((line) => line.row?.isLocked === true).length
  const reopened = relevant.filter((line) => line.row !== null && !line.row.isLocked).length
  const total = relevant.length
  return {
    state: total === 0 ? 'empty' : done === total ? 'locked' : 'open',
    done,
    total,
    reopened,
  }
}

/** Qatorni kiritish mumkinmi: yozuvi yo'q yoki qulfi ochilgan (va keyingi kun undan boshlanmagan) */
export function lineEditable(line: DailyLine, day: KunlikDay): boolean {
  if (!day.canEnter || line.hasLater) return false
  if (!line.row) return line.isActive
  if (line.row.isLocked) return false
  // Ochilgan yozuvni faqat o'sha smena xodimi yoki rahbar qayta kiritadi
  return day.manager || line.row.mine
}
