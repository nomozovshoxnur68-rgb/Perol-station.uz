/**
 * Forma maydonlarini tekshirish. Har bir funksiya xato kodini qaytaradi
 * (matni tarjima faylida: validation.<kod>) yoki hammasi to'g'ri bo'lsa — null.
 */

import { fromTashkentInputValue } from './dates'

export type ValidationCode =
  | 'required'
  | 'emailInvalid'
  | 'tooLong'
  | 'phoneInvalid'
  | 'taxIdInvalid'
  | 'passwordTooShort'
  | 'passwordWeak'
  | 'passwordMismatch'
  | 'numberInvalid'
  | 'mustBePositive'
  | 'mustNotBeNegative'
  | 'numberTooLarge'
  | 'tooManyDecimals'
  | 'dateInvalid'
  | 'dateInFuture'
  | 'plateInvalid'

/** Parol: kamida 10 ta belgi, ichida lotin harfi ham, raqam ham bo'lsin */
export const PASSWORD_MIN_LENGTH = 10

/** Parol yetarlicha kuchlimi (server funksiyasi admin-users ham xuddi shunday tekshiradi) */
export function validatePassword(value: string): 'passwordTooShort' | 'passwordWeak' | null {
  if (value.length < PASSWORD_MIN_LENGTH) return 'passwordTooShort'
  // Supabase Auth ("Letters and digits") faqat lotin harfini harf deb hisoblaydi:
  // kirillcha harfli parol shu yerda o'tib, serverda rad etilmasin
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return 'passwordWeak'
  return null
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function validateEmail(value: string): ValidationCode | null {
  const email = value.trim()
  if (!email) return 'required'
  return EMAIL_PATTERN.test(email) ? null : 'emailInvalid'
}

export function validateRequired(value: string, maxLength: number): ValidationCode | null {
  const text = value.trim()
  if (!text) return 'required'
  return text.length > maxLength ? 'tooLong' : null
}

export function validateOptional(value: string, maxLength: number): ValidationCode | null {
  return value.trim().length > maxLength ? 'tooLong' : null
}

/**
 * Telefon ixtiyoriy: bo'sh bo'lsa ham to'g'ri.
 * "+998 90 123-45-67", "(90) 123 45 67" kabi yozuvlar qabul qilinadi: bo'sh joy, qavs
 * va chiziqchalar olib tashlangach, boshida "+" bo'lishi mumkin bo'lgan 7–15 ta raqam qolishi kerak.
 */
export function validatePhone(value: string): ValidationCode | null {
  const phone = value.trim()
  if (!phone) return null
  if (phone.length > 30) return 'tooLong'
  return /^\+?[0-9]{7,15}$/.test(phone.replace(/[\s()-]/g, '')) ? null : 'phoneInvalid'
}

/** STIR — 9 ta raqam, ixtiyoriy */
export function validateTaxId(value: string): ValidationCode | null {
  const taxId = value.trim()
  if (!taxId) return null
  return /^[0-9]{9}$/.test(taxId) ? null : 'taxIdInvalid'
}

export function validateNewPassword(password: string, confirmation: string) {
  return {
    password: validatePassword(password),
    confirmation: confirmation !== password ? ('passwordMismatch' as const) : null,
  }
}

/** Bo'sh matnni null ga aylantiradi (bazaga bo'sh satr emas, NULL yoziladi) */
export function emptyToNull(value: string): string | null {
  const text = value.trim()
  return text ? text : null
}

// ── Sonlar (miqdor, narx, summa) ─────────────────────────────────────────

/**
 * Foydalanuvchi yozgan sonni o'qiydi: "1 250,5", "1250.5", "1 250" → 1250.5.
 * Bo'sh yoki noto'g'ri bo'lsa — null.
 */
export function parseDecimal(value: string): number | null {
  const text = value.replace(/[\s ]/g, '').replace(',', '.')
  if (!/^-?\d+(\.\d+)?$/.test(text)) return null
  const number = Number(text)
  return Number.isFinite(number) ? number : null
}

interface NumberRules {
  /** Bo'sh qoldirish mumkinmi */
  required?: boolean
  /** true — faqat 0 dan katta; false — 0 ham mumkin */
  positive?: boolean
  max?: number
  /** Verguldan keyin nechta raqam ruxsat */
  decimals?: number
}

/** Son maydonini tekshiradi; to'g'ri bo'lsa null */
export function validateDecimal(
  value: string,
  { required = true, positive = false, max = 1e12, decimals = 0 }: NumberRules = {},
): ValidationCode | null {
  if (!value.trim()) return required ? 'required' : null
  const number = parseDecimal(value)
  if (number === null) return 'numberInvalid'
  if (positive && number <= 0) return 'mustBePositive'
  if (number < 0) return 'mustNotBeNegative'
  if (number > max) return 'numberTooLarge'
  const fraction = value.replace(',', '.').split('.')[1]?.replace(/\s/g, '') ?? ''
  if (fraction.length > decimals) return 'tooManyDecimals'
  return null
}

/** Sonni forma maydoniga yozish uchun: 1250.5 → "1250,5" (bo'shliqsiz, oson tahrirlanadi) */
export function decimalToInput(value: number | null | undefined, decimals = 3): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return ''
  return String(Number(value.toFixed(decimals))).replace('.', ',')
}

/** Yaxlitlash: roundTo(12.3456, 3) → 12.346 */
export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals
  return Math.round((value + Number.EPSILON) * factor) / factor
}

// ── Davlat raqami ────────────────────────────────────────────────────────

/**
 * Davlat raqamini bazadagidek bir xil ko'rinishga keltiradi:
 * "01 a 123 bc" → "01A123BC". Bo'sh bo'lsa — null.
 * (Bazadagi private.normalize_plate bilan bir xil qoida.)
 */
export function normalizePlate(value: string): string | null {
  const plate = value.replace(/[^0-9A-Za-zА-Яа-яЁё]/g, '').toUpperCase()
  return plate || null
}

/** Raqam ixtiyoriy; yozilsa 2–15 ta harf/raqam bo'lishi kerak */
export function validatePlate(value: string): ValidationCode | null {
  if (!value.trim()) return null
  const plate = normalizePlate(value)
  return plate && plate.length >= 2 && plate.length <= 15 ? null : 'plateInvalid'
}

// ── Sana va vaqt ─────────────────────────────────────────────────────────

/** Kelajak uchun ruxsat etilgan chetlanish (qurilma soati biroz oldinda bo'lishi mumkin) */
const FUTURE_TOLERANCE_MS = 5 * 60 * 1000

/** <input type="datetime-local"> qiymatini tekshiradi (Toshkent vaqti) */
export function validateDateTimeInput(
  value: string,
  now: Date = new Date(),
): ValidationCode | null {
  const date = fromTashkentInputValue(value)
  if (!date) return 'dateInvalid'
  return date.getTime() > now.getTime() + FUTURE_TOLERANCE_MS ? 'dateInFuture' : null
}
