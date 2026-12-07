import { useTranslation } from 'react-i18next'
import { DEFAULT_LANGUAGE, isLanguage, type Language } from '@/lib/language'

/**
 * Hozirgi tilni qaytaradi va til almashganda komponentni qayta chizadi.
 * Misol: const language = useLanguage(); formatUZS(1000, language)
 */
export function useLanguage(): Language {
  const { i18n } = useTranslation()
  return isLanguage(i18n.language) ? i18n.language : DEFAULT_LANGUAGE
}
