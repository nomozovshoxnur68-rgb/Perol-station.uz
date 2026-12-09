import { ChevronLeft, PanelLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router'
import { NAV_ITEMS } from '@/app/navigation'
import { Logo } from '@/components/brand/Logo'
import { UserMenu } from '@/features/auth/UserMenu'
import { BranchSwitcher } from './BranchSwitcher'
import { GlobalSearch } from './GlobalSearch'
import { LanguageSwitcher } from './LanguageSwitcher'
import { NotificationsMenu } from './NotificationsMenu'
import { ThemeToggle } from './ThemeToggle'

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
 * Yuqori panel (admin paneldagidek, 56 px):
 *  - kompyuterda: menyuni yig'ish, bo'lim nomi, qidiruv, mavzu, til, bildirishnomalar
 *  - telefonda: bosh sahifada logo, boshqa sahifada "orqaga" va bo'lim nomi
 */
export function Header({ sidebarCollapsed, onToggleSidebar }: HeaderProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const section = useCurrentSection()
  const title = section ? t(`nav.${section.key}`) : t('nav.dashboard')

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-app/85 backdrop-blur-md print:hidden">
      <div className="flex h-14 items-center gap-2 px-3 sm:gap-3 sm:px-5">
        {/* Kompyuterda: sidebar'ni yig'ish/yoyish va bo'lim nomi */}
        <button
          type="button"
          onClick={onToggleSidebar}
          aria-label={sidebarCollapsed ? t('header.expandSidebar') : t('header.collapseSidebar')}
          aria-pressed={sidebarCollapsed}
          className="hidden size-9 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-panel-3 hover:text-ink lg:grid"
        >
          <PanelLeft className="size-[18px]" aria-hidden="true" />
        </button>
        <span aria-hidden="true" className="hidden h-5 w-px bg-line lg:block" />
        <div className="hidden min-w-0 truncate text-sm font-semibold text-ink lg:block">
          {title}
        </div>

        {/* Telefon va planshetda: logo yoki "orqaga" + bo'lim nomi */}
        <div className="flex min-w-0 items-center gap-1.5 lg:hidden">
          {section ? (
            <>
              <button
                type="button"
                onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
                aria-label={t('header.back')}
                className="-ml-1 grid size-9 shrink-0 place-items-center rounded-lg text-ink hover:bg-panel-3"
              >
                <ChevronLeft className="size-6" aria-hidden="true" />
              </button>
              <span className="truncate text-base font-bold text-ink">{title}</span>
            </>
          ) : (
            <Link to="/" aria-label={t('app.name')}>
              <Logo size="sm" />
            </Link>
          )}
        </div>

        <div className="ml-auto flex items-center gap-2 md:flex-1 md:justify-end">
          <BranchSwitcher className="shrink-0" />
          <GlobalSearch />
          <ThemeToggle className="hidden sm:inline-flex" />
          <div className="hidden sm:block">
            <LanguageSwitcher />
          </div>
          <NotificationsMenu />
          {/* Kompyuterda foydalanuvchi kartasi sidebar pastida, planshetda — shu yerda */}
          <div className="hidden sm:block lg:hidden">
            <UserMenu />
          </div>
        </div>
      </div>
    </header>
  )
}
