/**
 * Tillar (i18n) sozlamasi.
 *
 * Matnlar src/i18n/locales/uz.json va ru.json fayllarida turadi.
 * Komponent ichida:  const { t } = useTranslation();  t('app.name')
 * Tanlangan til brauzer xotirasida (localStorage) saqlanadi.
 *
 * O'zbekcha matnlar ilova bilan birga keladi (zaxira til ham shu). Ruscha matnlar katta fayl:
 * faqat rus tili tanlangan bo'lsa yuklanadi — qolganlar uni bekorga kutmaydi.
 */
import i18n, { type BackendModule } from 'i18next'
import { initReactI18next } from 'react-i18next'
import { DEFAULT_LANGUAGE, isLanguage, SUPPORTED_LANGUAGES, type Language } from '@/lib/language'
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

/** Alohida fayldagi tillar; yuklanmasa — o'zbekcha matn ko'rinib turadi */
const lazyTexts: BackendModule = {
  type: 'backend',
  init: () => undefined,
  read: (language, _namespace, done) => {
    if (language !== 'ru') {
      done(null, {})
      return
    }
    import('./locales/ru.json').then(
      (module) => done(null, module.default),
      // true — i18next yana bir necha marta urinib ko'radi
      (error: unknown) => done(error instanceof Error ? error : String(error), true),
    )
  },
}

/** Tanlangan til matnlari tayyor bo'lganda tugaydi (o'zbekcha — darhol) */
export const i18nReady: Promise<unknown> = i18n
  .use(lazyTexts)
  .use(initReactI18next)
  .init({
    resources: { uz: { translation: uz } },
    partialBundledLanguages: true,
    lng: readSavedLanguage(),
    fallbackLng: DEFAULT_LANGUAGE,
    supportedLngs: [...SUPPORTED_LANGUAGES],
    initAsync: false, // o'zbekcha matnlar birinchi chizishdayoq tayyor bo'lsin
    interpolation: {
      escapeValue: false, // React o'zi XSS dan himoya qiladi
    },
    // "loaded" — kechikib kelgan ruscha matnlar ham ekranda o'zi almashadi
    react: { useSuspense: false, bindI18n: 'languageChanged loaded' },
  })

function applyLanguage(language: string) {
  document.documentElement.lang = language
  try {
    localStorage.setItem(STORAGE_KEY, language)
  } catch {
    // saqlab bo'lmasa ham ilova ishlashda davom etadi
  }
}

applyLanguage(readSavedLanguage())
i18n.on('languageChanged', applyLanguage)

export default i18n
