/** Ilova qo'llab-quvvatlaydigan tillar: o'zbek (lotin) va rus */
export const SUPPORTED_LANGUAGES = ['uz', 'ru'] as const

export type Language = (typeof SUPPORTED_LANGUAGES)[number]

export const DEFAULT_LANGUAGE: Language = 'uz'

export function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && (SUPPORTED_LANGUAGES as readonly string[]).includes(value)
}
