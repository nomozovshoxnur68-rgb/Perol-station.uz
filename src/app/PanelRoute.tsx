import { LoaderCircle } from 'lucide-react'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { PanelLayout } from './lazyPages'

function PanelLoading() {
  const { t } = useTranslation()
  return (
    <div className="grid min-h-[50dvh] place-items-center text-ink-muted" aria-busy="true">
      <LoaderCircle className="size-6 animate-spin" aria-label={t('common.loading')} />
    </div>
  )
}

/**
 * Admin panel uslubidagi sahifalar umumiy ko'rinish (AppLayout) ichida.
 * Har bir sahifaga kirish RequirePanel da tekshiriladi; haqiqiy himoya bazada —
 * private.can() ruxsati yo'q rolga bu ma'lumotlarni umuman bermaydi.
 */
export function PanelRoute() {
  return (
    <Suspense fallback={<PanelLoading />}>
      <PanelLayout />
    </Suspense>
  )
}
