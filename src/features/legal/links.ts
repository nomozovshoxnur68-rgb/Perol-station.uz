/**
 * Huquqiy sahifalarning manzili va nomi. To'liq matn (texts.ts) alohida: u faqat sahifaning o'zi
 * ochilganda yuklanadi, havola esa kirish sahifasida ham kerak.
 */
export type LegalKind = 'privacy' | 'terms'
export type LegalLang = 'uz' | 'ru'

/** Hammaga ochiq manzillar (Google OAuth sozlamasiga shular yoziladi) */
export const PRIVACY_PATH = '/maxfiylik'
export const TERMS_PATH = '/shartlar'

export const LEGAL_TITLES: Record<LegalKind, Record<LegalLang, string>> = {
  privacy: { uz: 'Maxfiylik siyosati', ru: 'Политика конфиденциальности' },
  terms: { uz: 'Foydalanish shartlari', ru: 'Условия использования' },
}
