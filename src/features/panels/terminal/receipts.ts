import type { SupabaseClient } from '@supabase/supabase-js'
import { runAiTask, type AiTaskResult } from '@/lib/ai-task'
import { requireClient, toNullableNumber } from '@/lib/api-client'
import { addDays, fromTashkentInputValue, toDateKey, toTashkentInputValue } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { openStored } from '@/lib/fayl-ombori'
import { decimalToInput, parseDecimal, validateDecimal } from '@/lib/validation'
import { isTerminalKind, type TerminalKind, type TerminalPayment } from '../types'
import type { Bank } from './banks'

/**
 * Terminal cheklari (X bosqich): rasmni AI o'qiydi, aniq o'qilgani o'zi yoziladi, shubhalisini odam
 * tekshiradi; har bir to'lovning cheki saqlanadi va ochiladi.
 * Baza: data.terminal_receipts va public.terminal_receipt*() — 20270101120000_cheklar.sql
 * Server: POST /api/ai?task=slip
 */

type Raw = Record<string, unknown>

function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

const obj = (value: unknown): Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Raw) : {}
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null

/** AI rasmdan o'qigani (tozalangan: api/ai.ts → cleanSlip) */
export interface Slip {
  /** payment — to'lov cheki, zreport — kun yakuni, other — boshqa qog'oz */
  document: 'payment' | 'zreport' | 'other'
  kind: TerminalKind | null
  amount: number | null
  isRefund: boolean
  /** false — terminal rad etgan to'lov */
  approved: boolean | null
  date: string | null
  time: string | null
  receiptNo: string | null
  rrn: string | null
  authCode: string | null
  cardLast4: string | null
  terminalNo: string | null
  merchant: string | null
  bankId: string | null
  confidence: number
}

/** Chekdagi raqamlar: AI o'qigan, odam biriktirgan yoki terminalning o'zi yuborgan */
export interface ReceiptInfo {
  paymentId: string
  hasImage: boolean
  rrn: string | null
  authCode: string | null
  terminalNo: string | null
  merchant: string | null
  cardLast4: string | null
  source: 'ai' | 'manual' | 'device'
  confidence: number | null
}

/** Chek tepasidagi yozuv: zapravka va shoxobcha */
export interface ReceiptHeader {
  station: string
  taxId: string | null
  branch: { uz: string; ru: string }
  address: { uz: string | null; ru: string | null }
  phone: string | null
}

/** Formadagi (tuzatsa bo'ladigan) qiymatlar */
export interface SlipDraft {
  kind: TerminalKind | null
  bankId: string | null
  amount: string
  /** datetime-local qiymati (Toshkent vaqti); bo'sh — tanlanmagan */
  at: string
  receiptNo: string
  isRefund: boolean
}

export const EMPTY_DRAFT: SlipDraft = {
  kind: null,
  bankId: null,
  amount: '',
  at: '',
  receiptNo: '',
  isRefund: false,
}

export interface AddReceiptInput {
  draft: SlipDraft
  slip: Slip | null
  image: string
  /** O'xshash to'lov bor deb ogohlantirilgan, odam "baribir qo'shish"ni bosgan */
  force?: boolean
}

export interface AddReceiptResult {
  status: 'saved' | 'attached' | 'duplicate'
  paymentId: string
  /** Aniq takror (RRN yoki chek raqami bir xil) — majburan ham yozilmaydi */
  exact: boolean
  paidAt: string
}

/** Nega o'zi yozilmadi — odam tekshirishi kerak bo'lgan joylar */
export type SlipProblem =
  | 'notPayment'
  | 'zreport'
  | 'declined'
  | 'amount'
  | 'bigAmount'
  | 'kind'
  | 'bank'
  | 'date'
  | 'time'
  | 'future'
  | 'oldDate'
  | 'tooOld'
  | 'unsure'

/** AI shundan past ishonsa — odam tekshiradi (foiz) */
export const SURE = 80
/** Bitta to'lov uchun shundan katta summa — ehtimol nol ortiqcha o'qilgan */
export const BIG_AMOUNT = 20_000_000
/** Shundan eski chek — ehtimol yil yoki oy noto'g'ri o'qilgan (kun) */
export const OLD_DAYS = 45

/** Kassir bugun yoki kechani kiritadi; ega va admin — istalgan o'tgan kunni (bazadagi qoida) */
export function earliestDay(now: Date, manager: boolean): string | null {
  return manager ? null : toDateKey(addDays(now, -1))
}

export function canEnterDay(day: string, now: Date, manager: boolean): boolean {
  const first = earliestDay(now, manager)
  return day <= toDateKey(now) && (first === null || day >= first)
}

/** Qaysi bank terminali: chekda yozilgani; bo'lmasa — shu kartani qabul qiladigan yagona bank */
export function pickBank(
  kind: TerminalKind | null,
  bankId: string | null,
  banks: readonly Bank[],
  usual: string | null,
): { id: string | null; sure: boolean } {
  const active = banks.filter((bank) => bank.isActive)
  if (active.length === 0) return { id: null, sure: true }
  const fits = active.filter((bank) => kind === null || bank.kinds.includes(kind))
  const printed = fits.find((bank) => bank.id === bankId)
  if (printed) return { id: printed.id, sure: true }
  if (fits.length === 1) return { id: fits[0]!.id, sure: true }
  return { id: fits.find((bank) => bank.id === usual)?.id ?? fits[0]?.id ?? null, sure: false }
}

/** AI o'qiganidan forma qiymatlari */
export function slipDraft(
  slip: Slip,
  banks: readonly Bank[],
  now: Date,
  usual: string | null = null,
): SlipDraft {
  const at =
    slip.date === null
      ? ''
      : slip.time
        ? `${slip.date}T${slip.time}`
        : slip.date === toDateKey(now)
          ? toTashkentInputValue(now)
          : `${slip.date}T12:00`
  return {
    kind: slip.kind,
    bankId: pickBank(slip.kind, slip.bankId, banks, usual).id,
    amount: slip.amount === null ? '' : decimalToInput(slip.amount, 2),
    at,
    receiptNo: slip.receiptNo ?? '',
    isRefund: slip.isRefund,
  }
}

/** Bo'sh ro'yxat — hammasi aniq, o'zi yozilsa bo'ladi */
export function slipProblems(
  slip: Slip,
  banks: readonly Bank[],
  now: Date,
  manager: boolean,
): SlipProblem[] {
  if (slip.document === 'zreport') return ['zreport']
  if (slip.document === 'other') return ['notPayment']
  const out: SlipProblem[] = []
  if (slip.approved === false) out.push('declined')
  if (slip.amount === null) out.push('amount')
  else if (slip.amount > BIG_AMOUNT) out.push('bigAmount')
  if (slip.kind === null) out.push('kind')
  else if (!pickBank(slip.kind, slip.bankId, banks, null).sure) out.push('bank')
  if (slip.date === null) out.push('date')
  else {
    const when = slip.time ? fromTashkentInputValue(`${slip.date}T${slip.time}`) : null
    if (!canEnterDay(slip.date, now, manager) && slip.date <= toDateKey(now)) out.push('tooOld')
    else if (slip.date < toDateKey(addDays(now, -OLD_DAYS))) out.push('oldDate')
    if (slip.time === null) out.push('time')
    else if (when && when.getTime() > now.getTime() + 5 * 60_000) out.push('future')
  }
  if (slip.confidence < SURE) out.push('unsure')
  return out
}

/** Formani saqlab bo'ladimi; null — bo'ladi */
export function draftError(
  draft: SlipDraft,
  now: Date,
  manager: boolean,
): 'kind' | 'amount' | 'date' | 'future' | 'tooOld' | null {
  if (draft.kind === null) return 'kind'
  if (validateDecimal(draft.amount, { positive: true, max: 1e12, decimals: 2 })) return 'amount'
  const when = fromTashkentInputValue(draft.at)
  if (!when) return 'date'
  if (when.getTime() > now.getTime() + 5 * 60_000) return 'future'
  return canEnterDay(toDateKey(when), now, manager) ? null : 'tooOld'
}

/** Cheklar omboridagi izlash: summa, chek raqami, RRN, karta oxiri, kim kiritgani */
export function matchesReceipt(
  payment: TerminalPayment,
  info: ReceiptInfo | null,
  query: string,
): boolean {
  const text = query.trim().toLowerCase()
  if (text === '') return true
  const fields = [
    payment.receiptNo,
    payment.createdByName,
    info?.rrn,
    info?.authCode,
    info?.cardLast4,
    info?.terminalNo,
  ]
  if (fields.some((value) => value?.toLowerCase().includes(text))) return true
  // «250 000» ham, «250000» ham topiladi
  const digits = text.replace(/[\s.,']/g, '')
  return /^\d+$/.test(digits) && String(Math.round(payment.amount)).includes(digits)
}

// ── Server ──────────────────────────────────────────────────────────────────

export function mapSlip(value: unknown): Slip {
  const row = obj(value)
  return {
    document:
      row.document === 'payment' || row.document === 'zreport' ? row.document : ('other' as const),
    kind: isTerminalKind(row.kind) ? row.kind : null,
    amount: toNullableNumber(row.amount),
    isRefund: row.is_refund === true,
    approved: typeof row.approved === 'boolean' ? row.approved : null,
    date: strOrNull(row.date),
    time: strOrNull(row.time),
    receiptNo: strOrNull(row.receipt_no),
    rrn: strOrNull(row.rrn),
    authCode: strOrNull(row.auth_code),
    cardLast4: strOrNull(row.card_last4),
    terminalNo: strOrNull(row.terminal_no),
    merchant: strOrNull(row.merchant),
    bankId: strOrNull(row.bank_id),
    confidence: toNullableNumber(row.confidence) ?? 0,
  }
}

/** AI chek rasmini o'qiydi (hech narsa saqlanmaydi) */
export async function readSlip(image: string): Promise<AiTaskResult<Slip>> {
  const result = await runAiTask<Raw>('slip', { image })
  return result.ok ? { ok: true, data: mapSlip(result.data.slip) } : result
}

const receiptValues = (slip: Slip | null): Raw =>
  slip
    ? {
        source: 'ai',
        rrn: slip.rrn,
        auth_code: slip.authCode,
        card_last4: slip.cardLast4,
        terminal_no: slip.terminalNo,
        merchant: slip.merchant,
        confidence: slip.confidence,
      }
    : { source: 'manual' }

/** Chekdan to'lov: to'lov va rasm bitta amalda yoziladi, takror chek qaytariladi */
export async function addReceipt(input: AddReceiptInput): Promise<AddReceiptResult> {
  const { draft, slip, image, force = false } = input
  const { data, error } = await untyped().rpc('terminal_receipt_add', {
    p_payment: {
      kind: draft.kind,
      bank_id: draft.bankId,
      amount: parseDecimal(draft.amount),
      is_refund: draft.isRefund,
      paid_at: fromTashkentInputValue(draft.at)?.toISOString() ?? null,
      receipt_no: draft.receiptNo.trim() || null,
    },
    p_receipt: receiptValues(slip),
    p_image: image,
    p_force: force,
  })
  if (error) throw toAppError(error)
  const row = obj(data)
  return {
    status: row.status === 'attached' || row.status === 'duplicate' ? row.status : 'saved',
    paymentId: str(row.id),
    exact: row.exact === true,
    paidAt: str(row.paid_at),
  }
}

/** Bor to'lovga chek rasmini biriktirish */
export async function attachReceipt(
  paymentId: string,
  image: string,
  slip: Slip | null,
): Promise<void> {
  const { error } = await untyped().rpc('terminal_receipt_save', {
    p_payment_id: paymentId,
    p_receipt: receiptValues(slip),
    p_image: image,
  })
  if (error) throw toAppError(error)
}

/** Davrdagi cheklar (rasmsiz): to'lov id → raqamlari. Davr — ko'pi bilan 92 kun */
export async function fetchReceipts(from: string, to: string): Promise<ReceiptInfo[]> {
  const { data, error } = await untyped().rpc('terminal_receipts', { p_from: from, p_to: to })
  if (error) throw toAppError(error)
  return list(data).map((row) => ({
    paymentId: str(row.payment_id),
    hasImage: row.has_image === true,
    rrn: strOrNull(row.rrn),
    authCode: strOrNull(row.auth_code),
    terminalNo: strOrNull(row.terminal_no),
    merchant: strOrNull(row.merchant),
    cardLast4: strOrNull(row.card_last4),
    source: row.source === 'ai' || row.source === 'device' ? row.source : 'manual',
    confidence: toNullableNumber(row.confidence),
  }))
}

export async function fetchReceiptImage(paymentId: string): Promise<string | null> {
  const stored = await openStored('terminal', paymentId)
  if (stored) return stored.dataUrl
  const { data, error } = await untyped().rpc('terminal_receipt_image', {
    p_payment_id: paymentId,
  })
  if (error) throw toAppError(error)
  return strOrNull(data)
}

export async function fetchReceiptHeader(): Promise<ReceiptHeader> {
  const { data, error } = await untyped().rpc('terminal_receipt_header')
  if (error) throw toAppError(error)
  const row = obj(data)
  return {
    station: str(row.station),
    taxId: strOrNull(row.tax_id),
    branch: { uz: str(row.branch_uz), ru: str(row.branch_ru) },
    address: { uz: strOrNull(row.address_uz), ru: strOrNull(row.address_ru) },
    phone: strOrNull(row.phone),
  }
}
