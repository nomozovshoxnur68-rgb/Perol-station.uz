import { LoaderCircle } from 'lucide-react'
import { Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { ForbiddenPage } from '@/features/auth/RequireModule'
import { canOpenAdmin } from '@/features/admin/admin-nav'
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
      style={{ background: dark ? '#121212' : '#f7f8f7', color: dark ? '#a9a9a9' : '#4f5752' }}
      aria-busy="true"
    >
      <LoaderCircle className="size-6 animate-spin" aria-label={t('common.loading')} />
    </div>
  )
}

/**
 * /admin — administrator uchun; boshqa xodim faqat admin unga "Admin panelda" belgisi bilan
 * bergan bo'limlarni ko'radi (AdminLayout menyuni va sahifalarni shunga qarab cheklaydi).
 * Boshqalarga "Ruxsat yo'q" sahifasi. Haqiqiy himoya bazada: RLS va private.can().
 */
export function AdminRoute() {
  const profile = useCurrentProfile()

  if (!canOpenAdmin(profile)) {
    return (
      <div className="min-h-dvh bg-app px-4">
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
