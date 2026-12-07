import type { Language } from './language'

/**
 * Raqamlarni o'zbek/rus uslubida chiqarish:
 *   25000000   -> "25 000 000"
 *   1250.5     -> "1 250,5"   (kasr qismi vergul bilan)
 *
 * Bo'shliq sifatida "uzilmaydigan bo'shliq" (NBSP) ishlatiladi,
 * shunda raqam ikki qatorga bo'linib ketmaydi.
 */
const NBSP = ' '

/** Butun qismni 3 xonadan bo'ladi: "25000000" -> "25 000 000" */
function groupThousands(integerDigits: string): string {
  return integerDigits.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)
}

export function formatNumber(value: number, maxFractionDigits = 0): string {
  if (!Number.isFinite(value)) return '—'

  const fixed = Math.abs(value).toFixed(maxFractionDigits)
  const [integerDigits, rawFraction = ''] = fixed.split('.')
  const fraction = rawFraction.replace(/0+$/, '') // oxiridagi nollarni olib tashlaymiz

  const body = groupThousands(integerDigits) + (fraction ? `,${fraction}` : '')
  // -0.2 yaxlitlanganda "0" bo'ladi — "-0" deb chiqmasligi uchun tekshiramiz
  const roundsToZero = Number(fixed) === 0
  return value < 0 && !roundsToZero ? `-${body}` : body
}

const CURRENCY_LABEL: Record<Language, string> = {
  uz: 'soʻm',
  ru: 'сум',
}

/** Pul summasi: formatUZS(25000000, 'uz') -> "25 000 000 so'm" */
export function formatUZS(amount: number, language: Language): string {
  return `${formatNumber(amount, 0)}${NBSP}${CURRENCY_LABEL[language]}`
}

/** O'sish/kamayishni belgisi bilan: +1 250 000 so'm / -350 000 so'm */
export function formatSignedUZS(amount: number, language: Language): string {
  const formatted = formatUZS(amount, language)
  return amount > 0 ? `+${formatted}` : formatted
}

/** Yoqilg'i o'lchov birliklari */
export type FuelUnit = 'l' | 'm3' | 'kg'

const UNIT_LABEL: Record<Language, Record<FuelUnit, string>> = {
  uz: { l: 'L', m3: 'm³', kg: 'kg' },
  ru: { l: 'л', m3: 'м³', kg: 'кг' },
}

/** Yoqilg'i miqdori: formatQuantity(1250.5, 'l', 'uz') -> "1 250,5 L" */
export function formatQuantity(value: number, unit: FuelUnit, language: Language): string {
  return `${formatNumber(value, 3)}${NBSP}${UNIT_LABEL[language][unit]}`
}

const COMPACT_UNITS: Record<Language, { billion: string; million: string; thousand: string }> = {
  uz: { billion: 'mlrd', million: 'mln', thousand: 'ming' },
  ru: { billion: 'млрд', million: 'млн', thousand: 'тыс.' },
}

/**
 * Katta sonlarni qisqa yozish (grafik o'qlari uchun):
 *   18 500 000 -> "18,5 mln" / "18,5 млн"
 *   250 000    -> "250 ming" / "250 тыс."
 */
export function formatCompactNumber(value: number, language: Language): string {
  if (!Number.isFinite(value)) return '—'
  const units = COMPACT_UNITS[language]
  const abs = Math.abs(value)
  if (abs >= 1e9) return `${formatNumber(value / 1e9, 1)}${NBSP}${units.billion}`
  if (abs >= 1e6) return `${formatNumber(value / 1e6, 1)}${NBSP}${units.million}`
  if (abs >= 1e4) return `${formatNumber(value / 1e3, 0)}${NBSP}${units.thousand}`
  return formatNumber(value, 0)
}

/** Foiz (belgisiz): 12.345 -> "12,3%" */
export function formatPercent(value: number): string {
  return `${formatNumber(Math.abs(value), 1)}%`
}

/**
 * Davlat raqamini o'qishga qulay qiladi (bazada bo'sh joysiz saqlanadi):
 *   "01A123BC" -> "01 A 123 BC",  "01123ABC" -> "01 123 ABC"
 */
export function formatPlate(plate: string): string {
  return (
    plate
      // Yuridik shaxs raqami: viloyat kodi (2 raqam) + 3 raqam + 3 harf
      .replace(/^(\d{2})(?=\d{3}\D)/, '$1 ')
      .replace(/(\d)(?=[^\d])/g, '$1 ')
      .replace(/([^\d])(?=\d)/g, '$1 ')
      .replace(/\s+/g, ' ')
      .trim()
  )
}

/** Birlik belgisi: "L", "m³", "kg" (rus tilida "л", "м³", "кг") */
export function formatUnit(unit: FuelUnit, language: Language): string {
  return UNIT_LABEL[language][unit]
}
