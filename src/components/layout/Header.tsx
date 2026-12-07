import { ChevronLeft, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router'
import { NAV_ITEMS } from '@/app/navigation'
import { LogoMark } from '@/components/brand/Logo'
import { UserMenu } from '@/features/auth/UserMenu'
import { GlobalSearch } from './GlobalSearch'
import { LanguageSwitcher } from './LanguageSwitcher'
import { NotificationsMenu } from './NotificationsMenu'

interface HeaderProps {
  sidebarCollapsed: boolean
  onToggleSidebar: () => void
}

/** Ochiq sahifaning menyudagi bandi ("/vehicles/..." → Avtomobillar) */
function useCurrentSection() {
  const { pathname } = useLocation()
  if (pathname === '/') return null
  return NAV_ITEMS.find((item) => item.path !== '/' && pathname.startsWith(item.path)) ?? null
}

/**
 * Yuqori panel.
 *  - kompyuterda: menyuni yig'ish, qidiruv, bildirishnomalar, til
 *  - telefonda: bosh sahifada logo, boshqa sahifada "orqaga" va bo'lim nomi
 */
export function Header({ sidebarCollapsed, onToggleSidebar }: HeaderProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const section = useCurrentSection()
  const ToggleIcon = sidebarCollapsed ? PanelLeftOpen : PanelLeftClose

  return (
    <header className="sticky top-0 z-30 print:hidden">
      <div className="flex h-16 items-center gap-2 border-b border-glass-line bg-app/70 px-4 backdrop-blur-xl sm:gap-3 sm:px-6 lg:h-[4.75rem] lg:border-none lg:bg-transparent lg:px-6 lg:backdrop-blur-none">
        {/* Kompyuterda: sidebar'ni yig'ish/yoyish */}
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarCollapsed ? t('header.expandSidebar') : t('header.collapseSidebar')}
          aria-pressed={sidebarCollapsed}
          className="hidden size-11 place-items-center rounded-full text-ink-muted glass transition-colors hover:text-ink lg:grid"
        >
          <ToggleIcon className="size-5" aria-hidden="true" />
        </button>

        {/* Telefon va planshetda: logo yoki "orqaga" + bo'lim nomi */}
        <div className="flex min-w-0 items-center gap-2 lg:hidden">
          {section ? (
            <>
              <button
                type="button"
                onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
                aria-label={t('header.back')}
                className="grid size-10 shrink-0 place-items-center rounded-full text-ink hover:bg-white/5"
              >
                <ChevronLeft className="size-6" aria-hidden="true" />
              </button>
              <span className="truncate text-lg font-bold text-ink">{t(`nav.${section.key}`)}</span>
            </>
          ) : (
            <Link to="/" aria-label={t('app.name')} className="flex items-center gap-2">
              <LogoMark className="size-9" />
              <span className="text-base leading-[1.05] font-extrabold">
                <span className="block text-white">Zapravka</span>
                <span className="block text-accent">Manager</span>
              </span>
            </Link>
          )}
        </div>

        <div className="ml-auto flex items-center gap-2 md:ml-0 md:flex-1">
          <GlobalSearch />
          <div className="flex items-center gap-2 md:ml-auto">
            <NotificationsMenu />
            <div className="hidden sm:block">
              <LanguageSwitcher />
            </div>
            {/* Kompyuterda foydalanuvchi kartasi sidebar pastida, planshetda — shu yerda */}
            <div className="hidden sm:block lg:hidden">
              <UserMenu />
            </div>
          </div>
        </div>
      </div>
    </header>
  )
}
