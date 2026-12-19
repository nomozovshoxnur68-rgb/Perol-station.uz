import { parseDecimal, roundTo, validateDecimal } from '@/lib/validation'
import type { DailyLine, DailyMode, KunlikDay, LinePriceChange, MarkSource } from '../types'

/**
 * Kunlik sotuv formulalari — bazadagi public.daily_sale_save bilan BIR XIL yaxlitlash:
 *   sotilgan_litr  = hozirgi_korsatkich − oldingi_korsatkich        (3 xona)
 *   sotuv_summasi  = sotilgan_litr × birlik_narxi                    (2 xona)
 *   summa bilan    : litr = summa ÷ narx (3 xona), summa aynan qoladi
 *   narx o'zgargan : har narx uchun alohida (o'sha paytdagi ko'rsatkichgacha — eski narxda)
 *   kassadagi_naqd = jami_sotuv − terminal − naqd_xarajat (− nasiya + naqd qaytgan qarz)
 * Sahifa faqat oldindan ko'rsatadi; saqlangan qiymatni server hisoblaydi.
 */

/** Sahifadagi kiritish maydoni (saqlanmagan) */
export interface Draft {
  value: string
  mode: DailyMode
  /** Rahbar: hammasiga bitta narx (bo'sh — o'sha paytdagi narxlar) */
  price: string
  /** Narx o'zgargan paytdagi ko'rsatkichlar: o'zgarish id → yozilgan raqam */
  marks: Record<string, MarkDraft>
  /** Qulfi ochilgan yozuv: ko'rsatkich hozirgi (keyingi narx o'zgarishlari ham kiradi) */
  untilNow: boolean
}

export interface MarkDraft {
  value: string
  mode: DailyMode
  source: MarkSource
}

export const EMPTY_DRAFT: Draft = {
  value: '',
  mode: 'quantity',
  price: '',
  marks: {},
  untilNow: false,
}

/** Bitta narxdagi qism (oldindan ko'rish) */
export interface PreviewPart {
  price: number
  quantity: number
  amount: number
  estimate: boolean
}

export interface DailyPreview {
  quantity: number
  amount: number
  parts: PreviewPart[]
}

export type DailyInputError = 'meterBelowPrev' | 'noPrice' | 'markRequired' | 'markRange'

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
    return single(quantity, roundTo(quantity * price, 2), price)
  }
  if (mode === 'amount') {
    const amount = roundTo(value, 2)
    return single(roundTo(amount / price, 3), amount, price)
  }
  const quantity = roundTo(value, 3)
  return single(quantity, roundTo(quantity * price, 2), price)
}

const single = (quantity: number, amount: number, price: number): DailyPreview => ({
  quantity,
  amount,
  parts: [{ price, quantity, amount, estimate: false }],
})

/** Hozirgi ko'rsatkich o'zgarsa, undan hisoblangan taxminlar eskiradi — qaytadan bosiladi */
export function withoutEstimates(marks: Draft['marks']): Draft['marks'] {
  return Object.fromEntries(Object.entries(marks).filter(([, mark]) => mark.source !== 'estimate'))
}

/** Shu yozuvga kiradigan narx o'zgarishlari (saqlangandan keyingisi — faqat "hozirgi" tanlansa) */
export function activeChanges(line: DailyLine, untilNow: boolean): LinePriceChange[] {
  const changes = line.prices?.changes ?? []
  return line.row && !untilNow ? changes.filter((change) => !change.later) : changes
}

/** Maydonda ko'rinadigan ko'rsatkich: hozir yozilgani yoki avval saqlangani */
export interface MarkField {
  change: LinePriceChange
  /** Maydondagi matn (yozilmagan bo'lsa — saqlangan qiymat) */
  text: string
  mode: DailyMode
  source: MarkSource
  /** Hozir shu sahifada yozilgan (hali saqlanmagan) */
  dirty: boolean
  /** Matn noto'g'ri son */
  invalid: boolean
  /** Boshqa odam yozgan — faqat rahbar o'zgartiradi */
  readOnly: boolean
  value: number | null
}

export function markField(
  change: LinePriceChange,
  mode: DailyMode,
  draft: Draft,
  manager: boolean,
): MarkField {
  // Kolonka turi o'zgargan bo'lsa (hisoblagichli / hisoblagichsiz) eski raqam yaramaydi
  const saved =
    change.mark && (change.mark.mode === 'meter') === (mode === 'meter') ? change.mark : null
  const typed = draft.marks[change.id]
  const own = typed ? typed.mode : (saved?.mode ?? mode)
  const text = typed ? typed.value.trim() : saved ? String(saved.value) : ''
  const invalid =
    text !== '' && validateDecimal(text, { max: 1e11, decimals: own === 'amount' ? 2 : 3 }) !== null
  return {
    change,
    text: typed ? typed.value : text.replace('.', ','),
    mode: own,
    source: typed?.source ?? saved?.source ?? 'manual',
    dirty: typed !== undefined,
    invalid,
    readOnly: saved !== null && !saved.mine && !manager,
    value: text === '' || invalid ? null : parseDecimal(text),
  }
}

/** Bitta narx o'zgarishi va o'sha paytdagi ko'rsatkich (yozilmagan bo'lsa — null) */
export interface PriceStep {
  change: Pick<LinePriceChange, 'id' | 'price'>
  mark: { value: number; mode: DailyMode; source: MarkSource } | null
}

export const stepOf = (field: MarkField): PriceStep => ({
  change: field.change,
  mark:
    field.value === null ? null : { value: field.value, mode: field.mode, source: field.source },
})

/** Kolonka ishlamagan (0 sotildi): o'sha paytda ham ko'rsatkich shu edi — so'ralmaydi */
function fillIdle(
  mode: DailyMode,
  value: number | null,
  prev: number | null,
  steps: readonly PriceStep[],
): readonly PriceStep[] {
  if (mode !== 'meter' || value === null || prev === null || roundTo(value, 3) !== prev) {
    return steps
  }
  return steps.map((step) =>
    step.mark ? step : { ...step, mark: { value: prev, mode: 'meter', source: 'manual' } },
  )
}

/**
 * Narx o'zgargan kun: har qism o'z narxida. Hisoblagichda — chegaralar orasidagi farq,
 * hisoblagichsizda — har qismda shu narxda sotilgani.
 */
export function previewSteps(
  mode: DailyMode,
  value: number | null,
  prev: number | null,
  basePrice: number,
  steps: readonly PriceStep[],
): DailyPreview | null {
  if (steps.length === 0) return previewDaily(mode, value, prev, basePrice)
  if (value === null || (mode === 'meter' && prev === null)) return null
  const prices = [basePrice, ...steps.map((step) => step.change.price)]
  const ends = [
    ...fillIdle(mode, value, prev, steps).map((step) => step.mark),
    { value, mode, source: 'manual' as const },
  ]
  const parts: PreviewPart[] = []
  let start = prev
  for (const [index, end] of ends.entries()) {
    if (!end) return null
    const part = previewDaily(end.mode, end.value, start, prices[index] ?? 0)
    if (!part) return null
    if (end.mode === 'meter') start = roundTo(end.value, 3)
    parts.push({
      price: prices[index] ?? 0,
      quantity: part.quantity,
      amount: part.amount,
      estimate: end.source === 'estimate',
    })
  }
  return {
    quantity: roundTo(
      parts.reduce((sum, part) => sum + part.quantity, 0),
      3,
    ),
    amount: roundTo(
      parts.reduce((sum, part) => sum + part.amount, 0),
      2,
    ),
    parts,
  }
}

/** Narx o'zgargan paytdagi ko'rsatkich: yozilmagan yoki oraliqdan tashqarida bo'lsa — qaysi biri */
export function markProblem(
  mode: DailyMode,
  value: number | null,
  prev: number | null,
  steps: readonly PriceStep[],
): { id: string; error: 'markRequired' | 'markRange' } | null {
  let low = prev ?? 0
  for (const step of fillIdle(mode, value, prev, steps)) {
    if (!step.mark) return { id: step.change.id, error: 'markRequired' }
    if (mode !== 'meter') continue
    if (step.mark.value < low || (value !== null && step.mark.value > value)) {
      return { id: step.change.id, error: 'markRange' }
    }
    low = step.mark.value
  }
  return null
}

/**
 * Taxminiy ko'rsatkich: sotuv kun davomida bir tekis bo'lgan deb, vaqtga mutanosib.
 * Faqat kassir / rahbar o'zi tanlasa qo'yiladi va yozuvda "taxminiy" deb belgilanadi.
 */
export function estimateMark(
  prev: number,
  current: number,
  times: { prevAt: string; changeAt: string; until: string },
): number | null {
  const from = new Date(times.prevAt).getTime()
  const to = new Date(times.until).getTime()
  const at = new Date(times.changeAt).getTime()
  if (!(to > from) || current < prev || !Number.isFinite(at)) return null
  const share = Math.min(1, Math.max(0, (at - from) / (to - from)))
  return Math.min(current, Math.max(prev, roundTo(prev + (current - prev) * share, 2)))
}

/**
 * Bitta o'zgarish uchun taxminiy ko'rsatkich: eng yaqin ma'lum raqamlar orasida (boshqa narx
 * o'zgarishida aniq raqam yozilgan bo'lsa — undan foydalanadi).
 */
export function estimateStep(
  fields: readonly MarkField[],
  id: string,
  prev: number | null,
  value: number | null,
  times: { prevAt: string; until: string },
): number | null {
  const index = fields.findIndex((field) => field.change.id === id)
  const target = fields[index]
  if (!target || prev === null || value === null) return null
  const known = (field: MarkField) => field.value !== null && field.source !== 'estimate'
  const before = fields.slice(0, index).findLast(known)
  const after = fields.slice(index + 1).find(known)
  return estimateMark(before?.value ?? prev, after?.value ?? value, {
    prevAt: before?.change.startsAt ?? times.prevAt,
    changeAt: target.change.startsAt,
    until: after?.change.startsAt ?? times.until,
  })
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
