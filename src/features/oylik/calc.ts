import type { PayRow } from '@/features/jamoa/types'

/** Oylikning sonli qismlari — bitta xodim yoki bir nechtasining yig'indisi */
export type PayTotals = Pick<
  PayRow,
  | 'shifts'
  | 'days'
  | 'hours'
  | 'late'
  | 'missed'
  | 'openShifts'
  | 'overtimeHours'
  | 'overtimePay'
  | 'monthNow'
  | 'monthFull'
  | 'shiftPay'
  | 'sales'
  | 'percent'
  | 'bonus'
  | 'allowance'
  | 'fine'
  | 'totalNow'
  | 'totalFull'
  | 'paid'
  | 'leftNow'
  | 'leftFull'
  | 'planShifts'
  | 'planHours'
  | 'planPay'
  | 'forecast'
>

const KEYS = [
  'shifts',
  'days',
  'hours',
  'late',
  'missed',
  'openShifts',
  'overtimeHours',
  'overtimePay',
  'monthNow',
  'monthFull',
  'shiftPay',
  'sales',
  'percent',
  'bonus',
  'allowance',
  'fine',
  'totalNow',
  'totalFull',
  'paid',
  'leftNow',
  'leftFull',
  'planShifts',
  'planHours',
  'planPay',
  'forecast',
] as const satisfies readonly (keyof PayTotals)[]

/** Bir nechta xodimning oyligini qo'shadi (jamoa bo'yicha sxema uchun) */
export function sumPay(rows: readonly PayTotals[]): PayTotals {
  const total = Object.fromEntries(KEYS.map((key) => [key, 0])) as PayTotals
  for (const row of rows) {
    for (const key of KEYS) total[key] += row[key]
  }
  // Kasr soatlar yig'ilganda 0,30000000004 bo'lib qolmasin
  total.hours = Math.round(total.hours * 100) / 100
  total.overtimeHours = Math.round(total.overtimeHours * 100) / 100
  total.planHours = Math.round(total.planHours * 100) / 100
  return total
}

export type PartKey = 'month' | 'shift' | 'overtime' | 'percent' | 'extra' | 'fine'

export interface PayPart {
  key: PartKey
  value: number
}

/**
 * Oylik qanday yig'ildi: oylik maosh ulushi + smena/soat puli + ustama + savdodan foiz +
 * mukofot va qo'shimcha − jarima. Nolga teng qismlar tushib qoladi. Joriy oyda oylik maosh —
 * bugungacha o'tgan kunlar ulushi, o'tgan oyda — to'liq.
 */
export function payParts(row: PayTotals, running: boolean): PayPart[] {
  const parts: PayPart[] = [
    { key: 'month', value: running ? row.monthNow : row.monthFull },
    { key: 'shift', value: row.shiftPay },
    { key: 'overtime', value: row.overtimePay },
    { key: 'percent', value: row.percent },
    { key: 'extra', value: row.bonus + row.allowance },
    { key: 'fine', value: -row.fine },
  ]
  return parts.filter((part) => part.value !== 0)
}

/** Rangli chiziq uchun: har musbat qismning ulushi (0–100), jarima alohida */
export function partShares(parts: readonly PayPart[]): { key: PartKey; share: number }[] {
  const plus = parts.filter((part) => part.value > 0)
  const gross = plus.reduce((total, part) => total + part.value, 0)
  if (gross <= 0) return []
  return plus.map((part) => ({ key: part.key, share: (part.value / gross) * 100 }))
}

/** To'langan qismi: 0–100 (ortiqcha berilganda ham 100) */
export function paidShare(paid: number, total: number): number {
  return total <= 0 ? (paid > 0 ? 100 : 0) : Math.min(100, Math.round((paid / total) * 100))
}
