import {
  Eye,
  House,
  LoaderCircle,
  LogOut,
  MapPin,
  MapPinned,
  Phone,
  Tags,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import { Suspense, useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LogoMark } from '@/components/brand/Logo'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { ADMIN_PATH, CUSTOMER_PATH } from '@/app/navigation'
import '@/features/admin/admin.css'
import { ThemeSeg } from '@/features/admin/AdminLayout'
import { Modal, Skel, ToastProvider } from '@/features/admin/kit'
import { useAdminPrefs } from '@/features/admin/prefs'
import { initial, useToast } from '@/features/admin/toast'
import '@/features/panels/panels.css'
import { useAuth, useCurrentCustomer } from '@/features/auth/useAuth'
import { LegalLinks } from '@/features/legal/LegalLinks'
import { AppDownloadLink } from '@/features/app-download/AppDownloadLink'
import { useSignOut } from '@/features/auth/useSignOut'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { toAppError } from '@/lib/errors'
import { useResolvedTheme } from '@/lib/theme'
import { useNow } from '@/lib/useNow'
import { validatePhone, validateRequired } from '@/lib/validation'
import './customer.css'
import { useBranchText } from './hooks'
import { useBranches, useUpdateMyProfile } from './queries'

interface CustomerNavItem {
  key: 'home' | 'prices' | 'locations'
  path: string
  icon: LucideIcon
}

/** Mijozlar sayti — faqat 3 ta bo'lim */
const CUSTOMER_NAV: readonly CustomerNavItem[] = [
  { key: 'home', path: CUSTOMER_PATH, icon: House },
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

/** Asosiy filialning manzili va telefoni — sayt pastida */
function FooterContact() {
  const { t } = useTranslation()
  const branches = useBranches()
  const text = useBranchText()
  const branch = branches.data?.find((item) => item.isMain) ?? branches.data?.[0]
  if (!branch) return null
  const address = text.address(branch)
  return (
    <div className="cu-foot-col">
      <h2>{t('customer.site.contact')}</h2>
      <p className="cu-foot-strong">{text.name(branch)}</p>
      {address ? (
        <p>
          <MapPin aria-hidden="true" />
          {address}
        </p>
      ) : null}
      {branch.phone ? (
        <p>
          <Phone aria-hidden="true" />
          <a href={`tel:${branch.phone.replace(/[^\d+]/g, '')}`}>{branch.phone}</a>
        </p>
      ) : null}
    </div>
  )
}

/**
 * Mijozlar uchun sayt: tepada logotip va menyu, oʻrtada sahifa, pastda sayt "oyogʻi".
 * Telefonda menyu pastdagi 3 ta tugmaga oʻtadi. Admin panel koʻrinishi (chap menyu) yoʻq.
 * Xodim (masalan, admin) ochsa — "mijozlar shunday koʻradi" degan ogohlantirish chiqadi.
 */
export function CustomerLayout() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const { state } = useAuth()
  const customer = useCurrentCustomer()
  const { signOut, pending } = useSignOut()
  const prefs = useAdminPrefs()
  const theme = useResolvedTheme()
  const [profileOpen, setProfileOpen] = useState(false)
  const page = pageFromPath(pathname)
  const title = t(`customer.nav.${page.key}`)
  const name = customer?.fullName || customer?.email || ''
  const firstName = (customer?.fullName || '').split(/\s+/)[0] || name
  const staff = state.status === 'signed-in' ? state.profile : null
  const year = useNow(60 * 60_000).getFullYear()

  useEffect(() => {
    document.title = `${title} · Zapravka`
  }, [title])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])

  const links = (className?: string) =>
    CUSTOMER_NAV.map((item) => (
      <NavLink
        key={item.key}
        to={item.path}
        end={item.path === CUSTOMER_PATH}
        className={({ isActive }) => cn(className, isActive && 'active')}
      >
        {t(`customer.nav.${item.key}`)}
      </NavLink>
    ))

  return (
    <div
      className={cn('adm', 'cust', prefs.motion === 'reduced' && 'reduce-motion')}
      data-theme={theme}
    >
      <ToastProvider>
        <a className="cu-skip" href="#customer-main">
          {t('common.skipToContent')}
        </a>
        <header className="cu-head">
          <div className="cu-wrap cu-head-in">
            <Link className="cu-logo" to={CUSTOMER_PATH}>
              <span className="cu-logo-mark" aria-hidden="true">
                <LogoMark className="size-6" />
              </span>
              <span>
                <strong>Zapravka</strong>
                <small>{t('customer.site.tagline')}</small>
              </span>
            </Link>
            <nav className="cu-nav" aria-label={t('customer.navLabel')}>
              {links('cu-nav-link')}
            </nav>
            <div className="cu-tools">
              <span className="cu-tools-prefs">
                <LanguageSeg />
                <ThemeSeg />
              </span>
              {customer ? (
                <button
                  type="button"
                  className="cu-account"
                  onClick={() => setProfileOpen(true)}
                  aria-label={t('customer.profile.title')}
                  title={name}
                >
                  <span className="avatar" aria-hidden="true">
                    {initial(name)}
                  </span>
                  <span className="cu-account-name">{firstName}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void signOut()}
                  disabled={pending}
                >
                  {pending ? <LoaderCircle aria-hidden="true" /> : <LogOut aria-hidden="true" />}
                  {t('auth.logout')}
                </button>
              )}
            </div>
          </div>
        </header>

        {staff ? (
          <div className="cu-preview" role="note">
            <div className="cu-wrap cu-preview-in">
              <Eye aria-hidden="true" />
              <span>{t('customer.preview')}</span>
              <Link to={staff.role === 'admin' ? `${ADMIN_PATH}/branches` : '/'}>
                {staff.role === 'admin' ? t('customer.previewBack') : t('admin.backToApp')}
              </Link>
            </div>
          </div>
        ) : null}

        <main className="cu-main" id="customer-main" tabIndex={-1}>
          <div className="cu-wrap">
            <Suspense fallback={<Skel height={320} />}>
              <Outlet />
            </Suspense>
          </div>
        </main>

        <footer className="cu-foot">
          <div className="cu-wrap cu-foot-in">
            <div className="cu-foot-col cu-foot-brand">
              <Link className="cu-logo" to={CUSTOMER_PATH}>
                <span className="cu-logo-mark" aria-hidden="true">
                  <LogoMark className="size-6" />
                </span>
                <span>
                  <strong>Zapravka</strong>
                  <small>{t('customer.site.tagline')}</small>
                </span>
              </Link>
              <p>{t('customer.site.about')}</p>
            </div>
            <div className="cu-foot-col">
              <h2>{t('customer.site.sections')}</h2>
              <nav aria-label={t('customer.site.footerNav')} className="cu-foot-links">
                {links()}
              </nav>
            </div>
            <FooterContact />
            <div className="cu-foot-col">
              <h2>{t('customer.account')}</h2>
              <div className="cu-foot-prefs">
                <LanguageSeg />
                <ThemeSeg />
              </div>
              <div className="cu-foot-actions">
                {customer ? (
                  <button type="button" className="cu-link" onClick={() => setProfileOpen(true)}>
                    <UserRound aria-hidden="true" />
                    {t('customer.profile.title')}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="cu-link"
                  onClick={() => void signOut()}
                  disabled={pending}
                >
                  {pending ? <LoaderCircle aria-hidden="true" /> : <LogOut aria-hidden="true" />}
                  {t('auth.logout')}
                </button>
              </div>
            </div>
          </div>
          <div className="cu-wrap cu-copy">
            © {year} Zapravka · {t('customer.site.rights')} · <LegalLinks /> · <AppDownloadLink />
          </div>
        </footer>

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
