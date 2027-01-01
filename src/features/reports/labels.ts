import {
  dateFromKey,
  formatDayMonth,
  formatLongDate,
  formatShortMonth,
  getTashkentDateParts,
} from '@/lib/dates'
import type { Language } from '@/lib/language'

/** Sana yozuvi: kun bo'yicha "6-dek", oy bo'yicha "Dek 2026" */
export function rowLabel(key: string, byMonth: boolean, language: Language) {
  const date = dateFromKey(key)
  if (byMonth) {
    const label = `${formatShortMonth(date, language)} ${getTashkentDateParts(date).year}`
    return { short: formatShortMonth(date, language), full: label }
  }
  return { short: formatDayMonth(date, language), full: formatLongDate(date, language) }
}

/** "06.12.2026" ko'rinishi (jadval va eksport uchun) */
export function dotted(key: string): string {
  const [year, month, day] = key.split('-')
  return `${day}.${month}.${year}`
}
