import { useTranslation } from 'react-i18next'
import type { Scope } from './scope'

/** Karta nomi: «Umumiy», «Humo» … "Boshqa" bank fayllarida — QR orqali to'lov */
export function useScopeName(): (scope: Scope) => string {
  const { t } = useTranslation()
  return (scope) =>
    scope === null
      ? t('panels.terminal.rail.all')
      : scope === 'other'
        ? t('panels.terminal.flow.qr')
        : t(`panels.kinds.${scope}`)
}
