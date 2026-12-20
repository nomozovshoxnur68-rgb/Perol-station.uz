/**
 * Karta raqami: brauzerdan faqat oxirgi 4 raqami chiqadi, bosh qismi (8600 12** …) ham emas.
 * Bazada ikkinchi himoya bor: private.card_mask() to'liq raqamni o'zi yashiradi.
 */
export function maskCard(value: string): string | null {
  const digits = value.replace(/\D/g, '')
  if (digits.length > 10 || /\d{4}\s*$/.test(value)) return `**** ${digits.slice(-4)}`
  const card = value
    .replace(/[^0-9*xX ]/g, '*')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 24)
  return card.length >= 4 ? card : null
}

/** Izohdagi 13 va undan uzun raqamlar (karta, hisob raqami) yashiriladi */
export function hideLongNumbers(value: string): string {
  return value.replace(/\d{13,}/g, '***')
}
