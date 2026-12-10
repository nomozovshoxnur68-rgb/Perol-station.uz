import { useIsFetching, useQueryClient } from '@tanstack/react-query'
import {
  ExternalLink,
  Fuel,
  LoaderCircle,
  LogOut,
  PanelLeft,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'
import { Fragment, Suspense, useEffect, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { ADMIN_PATH, getNavItem, PANEL_GROUPS, PANEL_KEYS, type PanelKey } from '@/app/navigation'
import '@/features/admin/admin.css'
import { ThemeSeg } from '@/features/admin/AdminLayout'
import { Skel, ToastProvider } from '@/features/admin/kit'
import { setPref, useAdminPrefs } from '@/features/admin/prefs'
import { initial } from '@/features/admin/toast'
import { canOpenAdmin } from '@/features/admin/admin-nav'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useSignOut } from '@/features/auth/useSignOut'
import { cn } from '@/lib/cn'
import { useResolvedTheme } from '@/lib/theme'
import './panels.css'
import { PANEL_KEYS as QUERY_KEYS, refreshPanelData } from './queries'
import { BranchSwitcher } from '@/components/layout/BranchSwitcher'

function panelFromPath(pathname: string): PanelKey {
  return PANEL_KEYS.find((key) => pathname.startsWith(getNavItem(key).path)) ?? 'kassa'
}

function Sidebar({ open, onNavigate }: { open: boolean; onNavigate: () => void }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const { signOut, pending } = useSignOut()
  const panels = PANEL_KEYS.filter((key) => canAccess(profile, key))

  return (
    <aside className={cn('adm-side', open && 'open')} aria-label={t('panels.navLabel')}>
      <Link className="adm-brand" to={getNavItem(panels[0] ?? 'kassa').path} onClick={onNavigate}>
        <span className="logo" aria-hidden="true">
          <Fuel />
        </span>
        <div>
          <strong>Zapravka Manager</strong>
          <small>{t('panels.title')}</small>
        </div>
      </Link>
      <nav className="adm-nav">
        {PANEL_GROUPS.map((group) => {
          const items = group.items.filter((key) => panels.includes(key))
          if (items.length === 0) return null
          return (
            <Fragment key={group.key}>
              <div className="nav-label">{t(`panels.groups.${group.key}`)}</div>
              {items.map((key) => {
                const item = getNavItem(key)
                return (
                  <NavLink
                    key={key}
                    to={item.path}
                    onClick={onNavigate}
                    className={({ isActive }) => cn('nav-item', isActive && 'active')}
                  >
                    <item.icon aria-hidden="true" />
                    <span className="fill">{t(`nav.${key}`)}</span>
                  </NavLink>
                )
              })}
            </Fragment>
          )
        })}
        <div className="nav-label">{t('panels.groups.other')}</div>
        <Link className="nav-item" to="/" onClick={onNavigate}>
          <ExternalLink aria-hidden="true" />
          <span className="fill">{t('admin.backToApp')}</span>
        </Link>
        {canOpenAdmin(profile) ? (
          <Link className="nav-item" to={ADMIN_PATH} onClick={onNavigate}>
            <ShieldCheck aria-hidden="true" />
            <span className="fill">{t('panels.adminPanel')}</span>
          </Link>
        ) : null}
        <button
          type="button"
          className="nav-item"
          onClick={() => void signOut()}
          disabled={pending}
        >
          {pending ? <LoaderCircle aria-hidden="true" /> : <LogOut aria-hidden="true" />}
          <span className="fill">{t('auth.logout')}</span>
        </button>
      </nav>
      <div className="panel-secure">
        <ShieldCheck aria-hidden="true" />
        <span>{t('panels.secureNote')}</span>
      </div>
    </aside>
  )
}

/**
 * Kassa / Terminal / Rahbar panellari ko'rinishi — admin panel bilan bir xil uslub:
 * chapda menyu, tepada sahifa nomi, "Yangilash", mavzu tugmalari va foydalanuvchi.
 */
export function PanelLayout() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const profile = useCurrentProfile()
  const prefs = useAdminPrefs()
  const theme = useResolvedTheme()
  const queryClient = useQueryClient()
  const fetching = useIsFetching({ queryKey: QUERY_KEYS.all }) > 0
  const [menuOpen, setMenuOpen] = useState(false)
  const [shownPath, setShownPath] = useState(pathname)
  if (shownPath !== pathname) {
    setShownPath(pathname)
    setMenuOpen(false)
  }
  const panel = panelFromPath(pathname)
  const title = t(`nav.${panel}`)

  useEffect(() => {
    document.title = `${title} · Zapravka Manager`
  }, [title])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  // Raqamlar har daqiqada yangilanadi (kassir va ega bir vaqtda ishlaganda ham bir xil ko'rsin)
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      if (document.querySelector('.modal-backdrop, .drawer-backdrop')) return
      void queryClient.invalidateQueries({ queryKey: QUERY_KEYS.all })
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [queryClient])

  function toggleMenu() {
    if (window.matchMedia('(max-width: 900px)').matches) setMenuOpen((open) => !open)
    else setPref('sidebar', prefs.sidebar === 'collapsed' ? 'open' : 'collapsed')
  }

  return (
    <div
      className={cn(
        'adm',
        'panel',
        prefs.density === 'compact' && 'compact',
        prefs.text === 'large' && 'text-lg',
        prefs.sidebar === 'collapsed' && 'side-collapsed',
        prefs.motion === 'reduced' && 'reduce-motion',
      )}
      data-theme={theme}
      style={{ '--side': '256px' } as CSSProperties}
    >
      <ToastProvider>
        <Sidebar open={menuOpen} onNavigate={() => setMenuOpen(false)} />
        <button
          type="button"
          className={cn('scrim', menuOpen && 'open')}
          aria-label={t('common.close')}
          tabIndex={-1}
          onClick={() => setMenuOpen(false)}
        />
        <div className="adm-main">
          <header className="topbar">
            <button
              type="button"
              className="menu-btn"
              onClick={toggleMenu}
              aria-label={t('admin.toggleMenu')}
              title={t('admin.toggleMenu')}
            >
              <PanelLeft aria-hidden="true" />
            </button>
            <span className="topbar-sep" aria-hidden="true" />
            <div className="topbar-title">{title}</div>
            <BranchSwitcher size="sm" className="min-w-0" />
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void refreshPanelData(queryClient)}
              disabled={fetching}
              title={t('admin.refreshHint')}
            >
              <RefreshCw className={cn(fetching && 'animate-spin')} aria-hidden="true" />
              <span className="refresh-label">{t('admin.refresh')}</span>
            </button>
            <ThemeSeg />
            <div className="admin-user">
              <div>
                <strong>{profile.fullName}</strong>
                <div className="muted sm">{t(`roles.${profile.role}`)}</div>
              </div>
              <div className="avatar" aria-hidden="true">
                {initial(profile.fullName)}
              </div>
            </div>
          </header>
          <main className="page" id="panel-main">
            <Suspense fallback={<Skel height={320} />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
      </ToastProvider>
    </div>
  )
}
