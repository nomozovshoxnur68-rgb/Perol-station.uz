import { useIsFetching, useQueryClient } from '@tanstack/react-query'
import {
  ExternalLink,
  Banknote,
  Contact,
  Fuel,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  Monitor,
  Moon,
  PanelLeft,
  RefreshCw,
  Settings,
  Sun,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { Suspense, useEffect, useRef, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { getNavItem, PANEL_KEYS } from '@/app/navigation'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useSignOut } from '@/features/auth/useSignOut'
import { cn } from '@/lib/cn'
import './admin.css'
import {
  ADMIN_ITEMS,
  ADMIN_NAV,
  ADMIN_TWINS,
  adminItemsFor,
  adminPageFromPath,
  adminPath,
  type AdminGroupKey,
  type AdminNavItem,
} from './admin-nav'
import { Skel, ToastProvider } from './kit'
import { initial } from './toast'
import { setThemePref, useResolvedTheme, useThemePref, type ThemePref } from '@/lib/theme'
import { setPref, useAdminPrefs } from './prefs'
import { ADMIN_KEYS, useAdminUsers } from './queries'
import { LogoMark } from '@/components/brand/Logo'
import { BranchSwitcher } from '@/components/layout/BranchSwitcher'
import { NavRail } from '@/components/layout/NavRail'

/** Tor ustundagi guruh belgilari */
const GROUP_ICONS: Record<AdminGroupKey, LucideIcon> = {
  overview: LayoutDashboard,
  clients: Contact,
  people: Users,
  sales: Fuel,
  finance: Banknote,
  settings: Settings,
}

const THEMES: readonly { value: ThemePref; icon: typeof Sun }[] = [
  { value: 'light', icon: Sun },
  { value: 'dark', icon: Moon },
  { value: 'system', icon: Monitor },
]

/** Yorug' · qorong'i · qurilma bo'yicha — sayt sarlavhasidagi uchta kichik tugma */
export function ThemeSeg() {
  const { t } = useTranslation()
  const pref = useThemePref()
  return (
    <div className="theme-seg" role="radiogroup" aria-label={t('admin.theme.label')}>
      {THEMES.map(({ value, icon: Icon }) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={pref === value}
          aria-label={t(`admin.theme.${value}`)}
          title={t(`admin.theme.${value}`)}
          className={cn(pref === value && 'on')}
          onClick={() => setThemePref(value)}
        >
          <Icon aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}

/** Tasdiq kutayotgan akkauntlar soni (faqat adminning "Foydalanuvchilar" bandida) */
function PendingUsersPill() {
  const { t } = useTranslation()
  const users = useAdminUsers()
  const pendingUsers = users.data?.filter((user) => !user.isActive).length ?? 0
  if (pendingUsers === 0) return null
  return (
    <span className="pill" title={t('admin.kpi.pending')}>
      {pendingUsers}
    </span>
  )
}

function Sidebar({
  open,
  onNavigate,
  allowed,
  isAdmin,
}: {
  open: boolean
  onNavigate: () => void
  /** Shu odamga ochiq sahifalar (admin — hammasi) */
  allowed: readonly AdminNavItem[]
  isAdmin: boolean
}) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const { signOut, pending } = useSignOut()
  const current = adminPageFromPath(useLocation().pathname).key
  const groups = ADMIN_NAV.map((group) => ({
    ...group,
    items: group.items.filter((item) => allowed.includes(item)),
  })).filter((group) => group.items.length > 0)
  // Admin panelda o'z sahifasi bor bo'limlar pastda ikkinchi marta chiqmaydi
  const panels = PANEL_KEYS.filter((key) => {
    const twin = ADMIN_TWINS[key]
    return canAccess(profile, key) && !allowed.some((item) => item.key === twin)
  })

  return (
    <aside className={cn('adm-side', open && 'open')} aria-label={t('admin.navLabel')}>
      <Link
        className="adm-brand"
        to={adminPath(isAdmin ? '' : (allowed[0]?.segment ?? ''))}
        onClick={onNavigate}
      >
        <span className="logo" aria-hidden="true">
          <LogoMark className="size-6" />
        </span>
        <div>
          <strong>Zapravka Manager</strong>
          <small>{isAdmin ? t('admin.title') : t('admin.delegate.title')}</small>
        </div>
      </Link>
      <div className="adm-side-body">
        <NavRail
          decorative
          items={groups.map((group) => ({
            key: group.key,
            label: t(`admin.groups.${group.key}`),
            to: adminPath(group.items[0]!.segment),
            icon: GROUP_ICONS[group.key],
            active: group.items.some((item) => item.key === current),
          }))}
        />
        <nav className="adm-nav">
          {groups.map((group) => (
            <div key={group.key}>
              <div className="nav-label">{t(`admin.groups.${group.key}`)}</div>
              {group.items.map((item) => (
                <NavLink
                  key={item.key}
                  to={adminPath(item.segment)}
                  end={item.segment === ''}
                  onClick={onNavigate}
                  className={({ isActive }) => cn('nav-item', isActive && 'active')}
                >
                  <span className="fill">{t(`admin.pages.${item.key}`)}</span>
                  {item.key === 'users' ? <PendingUsersPill /> : null}
                </NavLink>
              ))}
            </div>
          ))}
          {panels.length > 0 ? <div className="nav-label">{t('nav.groups.panels')}</div> : null}
          {panels.map((key) => {
            const item = getNavItem(key)
            return (
              <Link key={key} className="nav-item" to={item.path} onClick={onNavigate}>
                <span className="fill">{t(`nav.${key}`)}</span>
              </Link>
            )
          })}
          <div className="nav-label" aria-hidden="true" />
          <Link className="nav-item" to="/" onClick={onNavigate}>
            <ExternalLink aria-hidden="true" />
            <span className="fill">{t('admin.backToApp')}</span>
          </Link>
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
      </div>
    </aside>
  )
}

/** Panel ochilganda tanlangan "boshlang'ich sahifa"ga o'tadi (faqat /admin manzilida, bir marta) */
function useStartPage(enabled: boolean) {
  const prefs = useAdminPrefs()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const done = useRef(false)
  useEffect(() => {
    if (done.current || !enabled) return
    done.current = true
    const target = ADMIN_ITEMS.find((item) => item.segment === prefs.start)
    if (target && target.segment && adminPageFromPath(pathname).segment === '') {
      navigate(
        { pathname: adminPath(target.segment), search: window.location.search },
        { replace: true },
      )
    }
  }, [prefs.start, pathname, navigate, enabled])
}

/** Xodimga berilmagan sahifa */
function AdminForbidden() {
  const { t } = useTranslation()
  return (
    <div className="view">
      <div className="alert warn">{t('admin.delegate.forbidden')}</div>
    </div>
  )
}

/**
 * Admin panel ko'rinishi: chapda belgilar ustuni va guruhlangan menyu,
 * tepada menyuni yig'ish tugmasi, sahifa nomi, "Yangilash", mavzu tugmalari, sozlamalar va foydalanuvchi.
 */
export function AdminLayout() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const profile = useCurrentProfile()
  const prefs = useAdminPrefs()
  const theme = useResolvedTheme()
  const queryClient = useQueryClient()
  const fetching = useIsFetching({ queryKey: ADMIN_KEYS.all }) > 0
  const [menuOpen, setMenuOpen] = useState(false)
  const [shownPath, setShownPath] = useState(pathname)
  // Boshqa sahifaga o'tilganda telefondagi menyu yopiladi
  if (shownPath !== pathname) {
    setShownPath(pathname)
    setMenuOpen(false)
  }
  const isAdmin = profile.role === 'admin'
  const allowed = adminItemsFor(profile)
  const page = adminPageFromPath(pathname)
  const pageAllowed = allowed.includes(page)
  const title = t(`admin.pages.${page.key}`)
  useStartPage(isAdmin)

  useEffect(() => {
    document.title = `${title} · ${t('admin.title')}`
  }, [title, t])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  // Raqamlarni avtomatik yangilash (Sozlamalar → "Raqamlarni yangilash")
  useEffect(() => {
    if (!prefs.refresh) return
    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      if (document.querySelector('.modal-backdrop, .drawer-backdrop')) return
      void queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.all })
    }, prefs.refresh * 1000)
    return () => window.clearInterval(timer)
  }, [prefs.refresh, queryClient])

  function toggleMenu() {
    if (window.matchMedia('(max-width: 900px)').matches) setMenuOpen((open) => !open)
    else setPref('sidebar', prefs.sidebar === 'collapsed' ? 'open' : 'collapsed')
  }

  return (
    <div
      className={cn(
        'adm',
        prefs.density === 'compact' && 'compact',
        prefs.text === 'large' && 'text-lg',
        prefs.sidebar === 'collapsed' && 'side-collapsed',
        !prefs.newBadges && 'no-new',
        prefs.motion === 'reduced' && 'reduce-motion',
      )}
      data-theme={theme}
      style={{ '--side': '232px' } as CSSProperties}
    >
      <ToastProvider>
        <Sidebar
          open={menuOpen}
          onNavigate={() => setMenuOpen(false)}
          allowed={allowed}
          isAdmin={isAdmin}
        />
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
              onClick={() => void queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.all })}
              disabled={fetching}
              title={t('admin.refreshHint')}
            >
              <RefreshCw className={cn(fetching && 'animate-spin')} aria-hidden="true" />
              <span className="refresh-label">{t('admin.refresh')}</span>
            </button>
            <ThemeSeg />
            {isAdmin ? (
              <Link
                className="icon-btn"
                to={adminPath('settings')}
                aria-label={t('admin.pages.settings')}
                title={t('admin.pages.settings')}
              >
                <Settings aria-hidden="true" />
              </Link>
            ) : null}
            <div className="admin-user">
              <div>
                <strong>{profile.fullName}</strong>
                <div className="muted sm">
                  {isAdmin
                    ? (profile.email ?? t('admin.fullAccess'))
                    : t('admin.delegate.who', { role: t(`roles.${profile.role}`) })}
                </div>
              </div>
              {isAdmin ? (
                <Link to={adminPath('settings')} title={t('admin.pages.settings')}>
                  <div className="avatar" aria-hidden="true">
                    {initial(profile.fullName)}
                  </div>
                </Link>
              ) : (
                <div className="avatar" aria-hidden="true">
                  {initial(profile.fullName)}
                </div>
              )}
            </div>
          </header>
          <main className="page" id="admin-main">
            <Suspense fallback={<Skel height={320} />}>
              {pageAllowed ? (
                <Outlet />
              ) : page.segment === '' && allowed[0] ? (
                <Navigate
                  to={{ pathname: adminPath(allowed[0].segment), search: window.location.search }}
                  replace
                />
              ) : (
                <AdminForbidden />
              )}
            </Suspense>
          </main>
        </div>
      </ToastProvider>
    </div>
  )
}
