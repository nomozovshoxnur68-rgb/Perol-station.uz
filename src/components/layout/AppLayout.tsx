import { useQueryClient } from '@tanstack/react-query'
import { Suspense, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Outlet, useLocation } from 'react-router'
import type { NavKey } from '@/app/navigation'
import { preloadWhenIdle } from '@/app/preload'
import { useNavItems } from '@/app/useNavItems'
import { Skeleton } from '@/components/ui/Skeleton'
import { AiChatLauncher } from '@/features/ai/AiChatLauncher'
import { PANEL_KEYS as QUERY_KEYS } from '@/features/panels/queries'
import { usePersistentBoolean } from '@/lib/usePersistentBoolean'
import { BottomNav } from './BottomNav'
import { Header } from './Header'
import { Sidebar } from './Sidebar'

/** Sahifa kodi yuklanayotganda ko'rinadigan oddiy "skelet" */
export function PageLoader() {
  return (
    <div className="space-y-4" aria-busy="true">
      <Skeleton className="h-36 w-full rounded-2xl" />
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-32 rounded-2xl" />
        ))}
      </div>
    </div>
  )
}

/**
 * Ilovaning umumiy ko'rinishi (admin paneldagidek oq/qora, ko'k urg'u):
 *  - kompyuterda: chapda guruhlangan menyu, tepada qidiruv paneli
 *  - telefon/planshetda: tepada sarlavha, pastda "+" tugmali menyu
 * Har bir sahifa <Outlet /> o'rniga chiziladi.
 */
export function AppLayout() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const [collapsed, setCollapsed] = usePersistentBoolean('zapravka.sidebarCollapsed', false)
  const queryClient = useQueryClient()

  // Raqamlar har daqiqada yangilanadi (kassir, operator va ega bir vaqtda ishlaganda ham bir xil
  // ko'rsin). Oyna yopiq yoki forma ochiq bo'lsa — kutadi.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      if (document.querySelector('.modal-backdrop, .drawer-backdrop, [role="dialog"]')) return
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all })
      void queryClient.invalidateQueries({ queryKey: ['ish'] })
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [queryClient])

  // Shu xodim har kuni ochadigan sahifalar (menyuning birinchi guruhi) bo'sh paytda tayyorlanadi
  const { groups } = useNavItems()
  const workPages = (groups[0]?.items ?? []).map((item) => item.key).join(' ')
  useEffect(() => preloadWhenIdle(workPages.split(' ') as NavKey[]), [workPages])

  // Boshqa sahifaga o'tilganda tepadan boshlansin
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  return (
    <div className="relative isolate flex min-h-dvh bg-app">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-brand px-4 py-2 text-white focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        {t('common.skipToContent')}
      </a>

      <Sidebar collapsed={collapsed} />

      <div className="flex min-w-0 flex-1 flex-col">
        <Header sidebarCollapsed={collapsed} onToggleSidebar={() => setCollapsed(!collapsed)} />
        <main
          id="main"
          className="@container mx-auto w-full max-w-[1600px] min-w-0 flex-1 px-4 pt-3 pb-[calc(9.5rem+env(safe-area-inset-bottom))] sm:px-5 lg:px-6 lg:pt-4 lg:pb-24 print:p-0"
        >
          <Suspense fallback={<PageLoader />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      <BottomNav />
      <AiChatLauncher />
    </div>
  )
}
