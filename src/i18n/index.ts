/**
 * Tillar (i18n) sozlamasi.
 *
 * Matnlar src/i18n/locales/uz.json va ru.json fayllarida turadi.
 * Komponent ichida:  const { t } = useTranslation();  t('app.name')
 * Tanlangan til brauzer xotirasida (localStorage) saqlanadi.
 */
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import { DEFAULT_LANGUAGE, isLanguage, SUPPORTED_LANGUAGES, type Language } from '@/lib/language'
import ru from './locales/ru.json'
import uz from './locales/uz.json'

const STORAGE_KEY = 'zapravka.language'

function readSavedLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return isLanguage(saved) ? saved : DEFAULT_LANGUAGE
  } catch {
    // Ba'zi rejimlarda (masalan, maxfiy oyna) localStorage ishlamasligi mumkin
    return DEFAULT_LANGUAGE
  }
}

void i18n.use(initReactI18next).init({
  resources: {
    uz: { translation: uz },
    ru: { translation: ru },
  },
  lng: readSavedLanguage(),
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: [...SUPPORTED_LANGUAGES],
  initAsync: false, // matnlar loyiha ichida — birinchi chizishdayoq tayyor bo'lsin
  interpolation: {
    escapeValue: false, // React o'zi XSS dan himoya qiladi
  },
})

function applyLanguage(language: string) {
  document.documentElement.lang = language
  try {
    localStorage.setItem(STORAGE_KEY, language)
  } catch {
    // saqlab bo'lmasa ham ilova ishlashda davom etadi
  }
}

applyLanguage(i18n.language)
i18n.on('languageChanged', applyLanguage)

export default i18n
