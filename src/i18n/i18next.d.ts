/**
 * TypeScript'ga tarjima kalitlarini o'rgatamiz: t('app.nmae') kabi xato
 * yozilsa, kod ishga tushmasdan oldin qizil bilan ko'rsatiladi.
 */
import 'i18next'
import type uz from './locales/uz.json'

declare module 'i18next' {
  interface CustomTypeOptions {
    defaultNS: 'translation'
    resources: {
      translation: typeof uz
    }
  }
}
