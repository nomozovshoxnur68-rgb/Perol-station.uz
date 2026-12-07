import { fromTashkentInputValue, toTashkentInputValue } from '@/lib/dates'
import { decimalToInput, parseDecimal } from '@/lib/validation'
import type { FieldDef, FormValues } from './types'

/**
 * Forma maydonlari va bazadagi qiymatlar orasidagi o'girishlar.
 * Bazada: sana — "2026-12-07", vaqt — ISO; formada: "2026-12-07T14:30" (Toshkent vaqti).
 */

/** Bazadagi qiymat → forma maydoni */
export function toInput(field: FieldDef, value: unknown): string | boolean {
  if (field.type === 'switch') return value === true
  if (value === null || value === undefined) return ''
  switch (field.type) {
    case 'datetime': {
      const date = new Date(String(value))
      return Number.isNaN(date.getTime()) ? '' : toTashkentInputValue(date)
    }
    case 'date':
      return String(value).slice(0, 10)
    case 'number':
      return decimalToInput(typeof value === 'number' ? value : Number(value), field.decimals ?? 3)
    default:
      return String(value)
  }
}

/** Forma maydoni → bazaga yoziladigan qiymat (bo'sh — null) */
export function fromInput(field: FieldDef, value: string | boolean | undefined): unknown {
  if (field.type === 'switch') return value === true
  const text = typeof value === 'string' ? value.trim() : ''
  if (text === '') return null
  switch (field.type) {
    case 'number':
      return parseDecimal(text)
    case 'datetime':
      return fromTashkentInputValue(text)?.toISOString() ?? null
    default:
      return text
  }
}

/** Qatordan forma qiymatlari (maydon nomi = ustun nomi) */
export function rowToForm(
  fields: readonly FieldDef[],
  source: object | null,
  defaults: FormValues = {},
): FormValues {
  const row = source as Record<string, unknown> | null
  const values: FormValues = {}
  for (const field of fields) {
    values[field.name] = row
      ? toInput(field, row[field.name])
      : (defaults[field.name] ?? (field.type === 'switch' ? false : ''))
  }
  return values
}

/** Forma qiymatlaridan bazaga yuboriladigan ma'lumot (faqat ko'rinadigan maydonlar) */
export function formToPayload(
  fields: readonly FieldDef[],
  values: FormValues,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {}
  for (const field of fields) {
    if (field.visible && !field.visible(values)) {
      payload[field.name] = field.type === 'switch' ? false : null
      continue
    }
    payload[field.name] = fromInput(field, values[field.name])
  }
  return payload
}

export type FieldErrorCode =
  'required' | 'tooLong' | 'numberInvalid' | 'mustBePositive' | 'mustNotBeNegative' | 'dateInvalid'

/** Maydonlar bo'yicha oddiy tekshiruv: majburiy, uzunlik, son, sana */
export function validateFields(
  fields: readonly FieldDef[],
  values: FormValues,
): Record<string, FieldErrorCode> {
  const errors: Record<string, FieldErrorCode> = {}
  for (const field of fields) {
    if (field.type === 'switch') continue
    if (field.visible && !field.visible(values)) continue
    const raw = values[field.name]
    const text = typeof raw === 'string' ? raw.trim() : ''
    if (text === '') {
      if (field.required) errors[field.name] = 'required'
      continue
    }
    if (field.maxLength && text.length > field.maxLength) {
      errors[field.name] = 'tooLong'
    } else if (field.type === 'number') {
      const number = parseDecimal(text)
      if (number === null) errors[field.name] = 'numberInvalid'
      else if (field.positive && number <= 0) errors[field.name] = 'mustBePositive'
      else if (number < 0) errors[field.name] = 'mustNotBeNegative'
    } else if (field.type === 'datetime' && !fromTashkentInputValue(text)) {
      errors[field.name] = 'dateInvalid'
    } else if (field.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(text)) {
      errors[field.name] = 'dateInvalid'
    }
  }
  return errors
}

/** Hozirgi vaqt forma maydoni uchun */
export function nowInput(): string {
  return toTashkentInputValue(new Date())
}
