import { useIsFetching, useQueryClient } from '@tanstack/react-query'
import {
  Eye,
  Fuel,
  LayoutDashboard,
  LoaderCircle,
  LogOut,
  MapPinned,
  PanelLeft,
  RefreshCw,
  Tags,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { Suspense, useEffect, useId, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { ADMIN_PATH, CUSTOMER_PATH } from '@/app/navigation'
import '@/features/admin/admin.css'
import { ThemeSeg } from '@/features/admin/AdminLayout'
import { Modal, Skel, ToastProvider } from '@/features/admin/kit'
import { setPref, useAdminPrefs } from '@/features/admin/prefs'
import { initial, useToast } from '@/features/admin/toast'
import '@/features/panels/panels.css'
import { useAuth, useCurrentCustomer } from '@/features/auth/useAuth'
import { useSignOut } from '@/features/auth/useSignOut'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { toAppError } from '@/lib/errors'
import { useResolvedTheme } from '@/lib/theme'
import { validatePhone, validateRequired } from '@/lib/validation'
import './customer.css'
import { CUSTOMER_KEYS, useUpdateMyProfile } from './queries'

interface CustomerNavItem {
  key: 'home' | 'prices' | 'locations'
  path: string
  icon: LucideIcon
}

/** Mijoz paneli — faqat 3 ta bo'lim */
const CUSTOMER_NAV: readonly CustomerNavItem[] = [
  { key: 'home', path: CUSTOMER_PATH, icon: LayoutDashboard },
  { key: 'prices', path: `${CUSTOMER_PATH}/narxlar`, icon: Tags },
  { key: 'locations', path: `${CUSTOMER_PATH}/manzillar`, icon: MapPinned },
]

function pageFromPath(pathname: string): CustomerNavItem {
  return (
    [...CUSTOMER_NAV].reverse().find((item) => pathname.startsWith(item.path)) ?? CUSTOMER_NAV[0]
  )
}

/** Mijozning ismi va telefoni (email Google/ro'yxatdan o'tishdan keladi, o'zgarmaydi) */
function ProfileModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const customer = useCurrentCustomer()
  const { refreshProfile } = useAuth()
  const { signOut, pending } = useSignOut()
  const save = useUpdateMyProfile(customer?.id ?? '')
  const [name, setName] = useState(customer?.fullName ?? '')
  const [phone, setPhone] = useState(customer?.phone ?? '')
  const [shown, setShown] = useState(false)
  const nameId = useId()
  const phoneId = useId()
  const nameError = validateRequired(name, 120)
  const phoneError = validatePhone(phone)

  async function submit() {
    setShown(true)
    if (nameError || phoneError || !customer) return
    try {
      await save.mutateAsync({ fullName: name, phone: phone.trim() || null })
      await refreshProfile()
      toast(t('customer.profile.saved'))
      onClose()
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('customer.profile.title')}
      sub={customer?.email ?? undefined}
      footer={
        <>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => void signOut()}
            disabled={pending}
            style={{ marginRight: 'auto' }}
          >
            {pending ? <LoaderCircle aria-hidden="true" /> : <LogOut aria-hidden="true" />}
            {t('auth.logout')}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void submit()}
            disabled={save.isPending || !customer}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div className="span2">
          <label className="lbl" htmlFor={nameId}>
            {t('customer.profile.name')}
            <span className="req">*</span>
          </label>
          <input
            id={nameId}
            className="field"
            maxLength={120}
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={shown && Boolean(nameError)}
            autoComplete="name"
            data-autofocus
          />
          {shown && nameError ? <div className="err">{t(`validation.${nameError}`)}</div> : null}
        </div>
        <div className="span2">
          <label className="lbl" htmlFor={phoneId}>
            {t('customer.profile.phone')}
          </label>
          <input
            id={phoneId}
            className="field"
            inputMode="tel"
            autoComplete="tel"
            placeholder="+998 90 123 45 67"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            aria-invalid={shown && Boolean(phoneError)}
          />
          {shown && phoneError ? (
            <div className="err">{t(`validation.${phoneError}`)}</div>
          ) : (
            <div className="hint">{t('customer.profile.phoneHint')}</div>
          )}
        </div>
      </div>
    </Modal>
  )
}

function LanguageSeg() {
  const { t, i18n } = useTranslation()
  const language = useLanguage()
  return (
    <div className="theme-seg" role="radiogroup" aria-label={t('language.label')}>
      {(['uz', 'ru'] as const).map((value) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={language === value}
          lang={value}
          title={t(`language.${value}`)}
          className={cn(language === value && 'on')}
          onClick={() => void i18n.changeLanguage(value)}
          style={{ width: 'auto', padding: '0 8px', fontSize: 12, fontWeight: 650 }}
        >
          {value.toUpperCase()}
        </button>
      ))}
    </div>
  )
}

/**
 * Mijoz paneli ko'rinishi: kompyuterda chapda menyu, telefonda pastda 3 ta tugma.
 * Xodim (masalan, admin) ochsa — "mijozlar shunday ko'radi" degan ogohlantirish chiqadi.
 */
export function CustomerLayout() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const { state } = useAuth()
  const customer = useCurrentCustomer()
  const { signOut, pending } = useSignOut()
  const prefs = useAdminPrefs()
  const theme = useResolvedTheme()
  const queryClient = useQueryClient()
  const fetching = useIsFetching({ queryKey: CUSTOMER_KEYS.all }) > 0
  const [menuOpen, setMenuOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [shownPath, setShownPath] = useState(pathname)
  if (shownPath !== pathname) {
    setShownPath(pathname)
    setMenuOpen(false)
  }
  const page = pageFromPath(pathname)
  const title = t(`customer.nav.${page.key}`)
  const name = customer?.fullName || customer?.email || ''
  const staff = state.status === 'signed-in' ? state.profile : null

  useEffect(() => {
    document.title = `${title} · Zapravka`
  }, [title])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  function toggleMenu() {
    if (window.matchMedia('(max-width: 900px)').matches) setMenuOpen((open) => !open)
    else setPref('sidebar', prefs.sidebar === 'collapsed' ? 'open' : 'collapsed')
  }

  return (
    <div
      className={cn(
        'adm',
        'panel',
        'cust',
        prefs.sidebar === 'collapsed' && 'side-collapsed',
        prefs.motion === 'reduced' && 'reduce-motion',
      )}
      data-theme={theme}
      style={{ '--side': '240px' } as CSSProperties}
    >
      <ToastProvider>
        <aside className={cn('adm-side', menuOpen && 'open')} aria-label={t('customer.navLabel')}>
          <Link className="adm-brand" to={CUSTOMER_PATH}>
            <span className="logo" aria-hidden="true">
              <Fuel />
            </span>
            <div>
              <strong>Zapravka</strong>
              <small>{t('customer.brandSub')}</small>
            </div>
          </Link>
          <nav className="adm-nav">
            {CUSTOMER_NAV.map((item) => (
              <NavLink
                key={item.key}
                to={item.path}
                end={item.path === CUSTOMER_PATH}
                onClick={() => setMenuOpen(false)}
                className={({ isActive }) => cn('nav-item', isActive && 'active')}
              >
                <item.icon aria-hidden="true" />
                <span className="fill">{t(`customer.nav.${item.key}`)}</span>
              </NavLink>
            ))}
            <div className="nav-label">{t('customer.account')}</div>
            {customer ? (
              <button type="button" className="nav-item" onClick={() => setProfileOpen(true)}>
                <UserRound aria-hidden="true" />
                <span className="fill">{t('customer.profile.title')}</span>
              </button>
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
        </aside>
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
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => void queryClient.invalidateQueries({ queryKey: CUSTOMER_KEYS.all })}
              disabled={fetching}
              title={t('customer.refresh')}
              aria-label={t('customer.refresh')}
            >
              <RefreshCw className={cn(fetching && 'animate-spin')} aria-hidden="true" />
              <span className="refresh-label">{t('admin.refresh')}</span>
            </button>
            <LanguageSeg />
            <ThemeSeg />
            {customer ? (
              <button
                type="button"
                className="admin-user"
                onClick={() => setProfileOpen(true)}
                style={{ border: 0, background: 'none', cursor: 'pointer', textAlign: 'left' }}
                aria-label={t('customer.profile.title')}
              >
                <div>
                  <strong>{name}</strong>
                  <div className="muted sm">{t('customer.role')}</div>
                </div>
                <div className="avatar" aria-hidden="true">
                  {initial(name)}
                </div>
              </button>
            ) : null}
          </header>
          {staff ? (
            <div className="cu-preview" role="note">
              <Eye aria-hidden="true" />
              <span>{t('customer.preview')}</span>
              <Link to={staff.role === 'admin' ? `${ADMIN_PATH}/branches` : '/'}>
                {staff.role === 'admin' ? t('customer.previewBack') : t('admin.backToApp')}
              </Link>
            </div>
          ) : null}
          <main className="page" id="customer-main">
            <Suspense fallback={<Skel height={320} />}>
              <Outlet />
            </Suspense>
          </main>
        </div>
        <nav className="cu-tabs" aria-label={t('customer.navLabel')}>
          {CUSTOMER_NAV.map((item) => (
            <NavLink
              key={item.key}
              to={item.path}
              end={item.path === CUSTOMER_PATH}
              className={({ isActive }) => cn(isActive && 'active')}
            >
              <item.icon aria-hidden="true" />
              {t(`customer.navShort.${item.key}`)}
            </NavLink>
          ))}
        </nav>
        {customer ? (
          <ProfileModal
            key={profileOpen ? 'open' : 'closed'}
            open={profileOpen}
            onClose={() => setProfileOpen(false)}
          />
        ) : null}
      </ToastProvider>
    </div>
  )
}
