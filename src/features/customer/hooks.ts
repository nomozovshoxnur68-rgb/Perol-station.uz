import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime } from '@/lib/dates'
import { useNow } from '@/lib/useNow'
import { branchOpenState, closesSoon, type OpenState } from './hours'
import type { Branch } from './types'

/** Filial nomi va manzili joriy tilda */
export function useBranchText() {
  const language = useLanguage()
  return {
    language,
    name: (branch: Branch) => branch.name[language] || branch.name.uz,
    /** Zapravka nomi — shoxobcha nomi bilan bir xil bo'lsa, takrorlanmaydi (null) */
    station: (branch: Branch) =>
      branch.stationName && ![branch.name.uz, branch.name.ru].includes(branch.stationName)
        ? branch.stationName
        : null,
    address: (branch: Branch) =>
      (language === 'ru' ? branch.address.ru : branch.address.uz) ??
      branch.address.uz ??
      branch.address.ru,
  }
}

/** "5 daqiqa oldin", "2 soat oldin", eski bo'lsa — sana */
export function useTimeAgo() {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow(60_000)
  return (iso: string | null): string => {
    if (!iso) return '—'
    const date = new Date(iso)
    const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000)
    if (minutes < 1) return t('customer.ago.now')
    if (minutes < 60) return t('customer.ago.minutes', { n: minutes })
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return t('customer.ago.hours', { n: hours })
    return formatDateTime(date, language, now)
  }
}

/** Filialning hozirgi holati (har daqiqada qayta hisoblanadi) */
export function useOpenState(branch: Branch): { state: OpenState; soon: boolean } {
  const now = useNow(30_000)
  const state = branchOpenState(branch, now)
  return { state, soon: closesSoon(state, now) }
}
