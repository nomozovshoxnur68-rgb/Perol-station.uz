import { useIsFetching, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, CircleHelp, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router'
import { getNavItem, navItemFromPath } from '@/app/navigation'
import { Logo, LogoMark } from '@/components/brand/Logo'
import { StatusPill } from '@/components/ui/PageHeader'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { UserMenu } from '@/features/auth/UserMenu'
import { refreshPanelData } from '@/features/panels/queries'
import { cn } from '@/lib/cn'
import { BranchSwitcher } from './BranchSwitcher'
import { GlobalSearch } from './GlobalSearch'
import { LanguageSwitcher } from './LanguageSwitcher'
import { NotificationsMenu } from './NotificationsMenu'
import { ThemeToggle } from './ThemeToggle'

/** Ochiq sahifaning menyudagi bandi ("/kassa/..." → Kassir paneli); bosh sahifada — yo'q */
function useCurrentSection() {
  const { pathname } = useLocation()
  if (pathname === '/') return null
  return navItemFromPath(pathname) ?? null
}

/** Hamma raqamlarni qayta o'qish (sahifalar har daqiqada o'zi ham yangilanadi) */
function RefreshButton() {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const fetching = useIsFetching() > 0
  return (
    <button
      type="button"
      onClick={() =>
        void Promise.all([
          refreshPanelData(queryClient),
          queryClient.invalidateQueries({ queryKey: ['ish'] }),
          queryClient.invalidateQueries({ queryKey: ['report'] }),
        ])
      }
      disabled={fetching}
      aria-label={t('admin.refresh')}
      title={t('admin.refreshHint')}
      className="hidden size-8 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-panel-3 hover:text-ink disabled:opacity-60 sm:grid"
    >
      <RefreshCw className={cn('size-4', fetching && 'animate-spin')} aria-hidden="true" />
    </button>
  )
}

/**
 * Yuqori panel (48 px, butun kenglikda):
 *  - kompyuterda: logotip, zapravka / shoxobcha, rol, "Onlayn", qidiruv, yordam, bildirishnomalar, profil
 *  - telefonda: bosh sahifada logo, boshqa sahifada "orqaga" va bo'lim nomi
 */
export function Header() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const section = useCurrentSection()
  const profile = useCurrentProfile()
  const title = section ? t(`nav.${section.key}`) : t('nav.dashboard')

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-sidebar/95 backdrop-blur-md print:hidden">
      <div className="flex h-12 items-center gap-2 px-3 sm:px-4 lg:pl-0">
        {/* Kompyuterda: belgi menyuning tor ustuni ustida turadi, yonida shoxobcha va holat */}
        <Link
          to="/"
          aria-label={t('app.name')}
          className="hidden h-12 w-11 shrink-0 place-items-center border-r border-line lg:grid"
        >
          <LogoMark className="size-6" />
        </Link>
        <div className="hidden min-w-0 items-center gap-2 pl-1 lg:flex">
          <BranchSwitcher bare />
          <span className="shrink-0 rounded-full border border-line-strong px-2 py-px text-[11px] font-medium text-ink-muted">
            {t(`roles.${profile.role}`)}
          </span>
          {/* Aloqa uzilsa NetworkGuard butun sahifani yopadi — panel ko'rinib turgan bo'lsa, aloqa bor */}
          <StatusPill tone="success" className="shrink-0">
            {t('header.online')}
          </StatusPill>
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
              <span className="truncate text-[15px] font-semibold text-ink">{title}</span>
            </>
          ) : (
            <Link to="/" aria-label={t('app.name')}>
              <Logo size="sm" />
            </Link>
          )}
        </div>

        <div className="ml-auto flex items-center gap-2 md:flex-1 md:justify-end">
          <BranchSwitcher className="shrink-0 lg:hidden" compact={Boolean(section)} />
          <GlobalSearch />
          <RefreshButton />
          <ThemeToggle className="hidden sm:inline-flex" />
          <div className="hidden sm:block">
            <LanguageSwitcher />
          </div>
          <Link
            to={getNavItem('yordam').path}
            aria-label={t('header.help')}
            title={t('header.help')}
            className="hidden size-8 shrink-0 place-items-center rounded-lg text-ink-muted transition-colors hover:bg-panel-3 hover:text-ink sm:grid"
          >
            <CircleHelp className="size-4" aria-hidden="true" />
          </Link>
          <NotificationsMenu />
          {/* Profil, sozlamalar va chiqish (telefonda — pastdagi "Menyu"da) */}
          <div className="hidden sm:block">
            <UserMenu />
          </div>
        </div>
      </div>
    </header>
  )
}
