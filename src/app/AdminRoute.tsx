import { LoaderCircle } from 'lucide-react'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { BackgroundGlow } from '@/components/layout/BackgroundGlow'
import { canManageUsers } from '@/features/auth/permissions'
import { ForbiddenPage } from '@/features/auth/RequireModule'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useResolvedTheme } from '@/lib/theme'
import { AdminLayout } from './lazyPages'

/** Panel yuklanayotganda — admin mavzusi rangidagi bo'sh sahifa (asosiy ilova ko'rinishi "miltillamasin") */
function AdminLoading() {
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
 * /admin — faqat administrator uchun. Boshqalarga "Ruxsat yo'q" sahifasi.
 * Haqiqiy himoya bazada: admin_overview() va audit_logs boshqa rollarga hech narsa bermaydi.
 */
export function AdminRoute() {
  const profile = useCurrentProfile()

  if (!canManageUsers(profile.role)) {
    return (
      <div className="relative isolate min-h-dvh px-4">
        <BackgroundGlow />
        <ForbiddenPage />
      </div>
    )
  }

  return (
    <Suspense fallback={<AdminLoading />}>
      <AdminLayout />
    </Suspense>
  )
}
