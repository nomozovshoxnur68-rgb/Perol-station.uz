import { LoaderCircle } from 'lucide-react'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { canAccess } from '@/features/auth/permissions'
import { ForbiddenPage } from '@/features/auth/RequireModule'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useResolvedTheme } from '@/lib/theme'
import { PanelLayout } from './lazyPages'
import { PANEL_KEYS } from './navigation'

function PanelLoading() {
  const { t } = useTranslation()
  const dark = useResolvedTheme() === 'dark'
  return (
    <div
      className="grid min-h-dvh place-items-center"
      style={{ background: dark ? '#212121' : '#ffffff', color: dark ? '#a3a3a3' : '#64748b' }}
      aria-busy="true"
    >
      <LoaderCircle className="size-6 animate-spin" aria-label={t('common.loading')} />
    </div>
  )
}

/**
 * Kassa, Terminal va Rahbar panellari — alohida ko'rinish (admin panel uslubida).
 * Faqat kassir, ega va admin kiradi (Rahbar — ega va admin). Boshqalarga "Ruxsat yo'q".
 * Haqiqiy himoya bazada: private.can() boshqa rollarga bu ma'lumotlarni umuman bermaydi.
 */
export function PanelRoute() {
  const profile = useCurrentProfile()

  if (!PANEL_KEYS.some((key) => canAccess(profile, key))) {
    return (
      <div className="min-h-dvh bg-app px-4">
        <ForbiddenPage />
      </div>
    )
  }

  return (
    <Suspense fallback={<PanelLoading />}>
      <PanelLayout />
    </Suspense>
  )
}
