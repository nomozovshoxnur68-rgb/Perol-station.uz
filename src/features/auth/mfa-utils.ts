/** Faqat raqamlar, ko'pi bilan 6 ta (bo'sh joy va chiziqchalar olib tashlanadi) */
export function cleanTotpCode(value: string): string {
  return value.replace(/\D/g, '').slice(0, 6)
}

/** Kalitni o'qish oson bo'lishi uchun 4 tadan guruhlab ko'rsatadi */
export function groupSecret(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim()
}
