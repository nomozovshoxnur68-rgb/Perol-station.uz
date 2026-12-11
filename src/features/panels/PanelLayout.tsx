import { Suspense, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Outlet, useLocation } from 'react-router'
import { navItemFromPath } from '@/app/navigation'
import '@/features/admin/admin.css'
import { Skel, ToastProvider } from '@/features/admin/kit'
import { useAdminPrefs } from '@/features/admin/prefs'
import { cn } from '@/lib/cn'
import { useResolvedTheme } from '@/lib/theme'
import './panels.css'

/**
 * Kassa, kolonkalar, rezervuar, pul va jamoa sahifalari — admin panel uslubidagi (.adm) bloklar.
 * Menyu, sarlavha va "Yangilash" tugmasi umumiy ko'rinishda (AppLayout) — bu yerda faqat
 * uslub, mavzu (oq/qora) va xabarlar (toast). Shu bilan butun sayt bitta menyuda ishlaydi.
 */
export function PanelLayout() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const prefs = useAdminPrefs()
  const theme = useResolvedTheme()
  const item = navItemFromPath(pathname)
  const title = item ? t(`nav.${item.key}`) : t('app.name')

  useEffect(() => {
    document.title = `${title} · Zapravka Manager`
  }, [title])

  return (
    <div
      className={cn(
        'adm',
        'panel',
        'in-app',
        prefs.density === 'compact' && 'compact',
        prefs.text === 'large' && 'text-lg',
        prefs.motion === 'reduced' && 'reduce-motion',
      )}
      data-theme={theme}
    >
      <ToastProvider>
        <div id="panel-main">
          <Suspense fallback={<Skel height={320} />}>
            <Outlet />
          </Suspense>
        </div>
      </ToastProvider>
    </div>
  )
}
