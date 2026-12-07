import { CircleUserRound, LoaderCircle, LogOut, Plus, ShieldCheck } from 'lucide-react'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, useLocation } from 'react-router'
import { ADMIN_PATH, getNavItem, type NavItem } from '@/app/navigation'
import { useNavItems } from '@/app/useNavItems'
import { Alert } from '@/components/ui/Alert'
import { Sheet } from '@/components/ui/Sheet'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { UserAvatar } from '@/features/auth/UserAvatar'
import { useSignOut } from '@/features/auth/useSignOut'
import { useQuickActions } from '@/features/dashboard/quick-actions'
import { cn } from '@/lib/cn'
import { LanguageSwitcher } from './LanguageSwitcher'

function itemClass(active: boolean) {
  return cn(
    'relative flex h-full flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors',
    active ? 'text-white' : 'text-ink-muted hover:text-ink',
  )
}

function ActiveGlow() {
  return (
    <span
      aria-hidden="true"
      className="absolute top-1.5 left-1/2 -z-10 size-9 -translate-x-1/2 rounded-full bg-brand/30 blur-md"
    />
  )
}

function NavSlot({ item }: { item: NavItem }) {
  const { t } = useTranslation()
  const Icon = item.icon
  return (
    <li>
      <NavLink
        to={item.path}
        end={item.path === '/'}
        className={({ isActive }) => itemClass(isActive)}
      >
        {({ isActive }) => (
          <>
            {isActive && <ActiveGlow />}
            <Icon className={cn('size-5', isActive && 'text-accent')} aria-hidden="true" />
            <span className="max-w-full truncate">{t(`navShort.${item.key}`)}</span>
          </>
        )}
      </NavLink>
    </li>
  )
}

/**
 * Telefon va planshetdagi pastki menyu:
 *   [bo'lim] [bo'lim] (+) [bo'lim] [Profil]
 * "+" — tezkor amallar (yangi yozuv, yoqilg'i qabuli...), "Profil" — qolgan bo'limlar,
 * til, admin panel va chiqish.
 */
export function BottomNav() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [quickOpen, setQuickOpen] = useState(false)
  const closeMenu = useCallback(() => setMenuOpen(false), [])
  const closeQuick = useCallback(() => setQuickOpen(false), [])
  // Faqat foydalanuvchi roliga ruxsat berilgan bo'limlar
  const { items, primary, more, isAdmin } = useNavItems()
  const quickActions = useQuickActions()
  const profile = useCurrentProfile()
  const { signOut, pending, error } = useSignOut()

  const left = primary.slice(0, 2)
  const right = primary.slice(2)
  const menuActive = more.some((item) => pathname.startsWith(item.path))
  const LogoutIcon = pending ? LoaderCircle : LogOut

  return (
    <>
      <nav
        aria-label={t('nav.label')}
        className="fixed inset-x-0 bottom-0 z-40 px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] lg:hidden print:hidden"
      >
        <ul className="relative isolate mx-auto grid h-16 max-w-xl grid-cols-5 rounded-3xl glass">
          {left.map((item) => (
            <NavSlot key={item.key} item={item} />
          ))}
          {/* Bo'lim yetishmasa ham "+" o'rtada qolsin */}
          {Array.from({ length: 2 - left.length }, (_, index) => (
            <li key={`left-${index}`} aria-hidden="true" />
          ))}
          <li className="flex items-center justify-center">
            <button
              type="button"
              onClick={() => setQuickOpen(true)}
              aria-haspopup="dialog"
              aria-label={t('dashboard.quick.title')}
              disabled={quickActions.length === 0}
              className="-mt-7 grid size-14 place-items-center rounded-full bg-brand-gradient text-white shadow-[0_0_0_6px_rgba(3,8,23,0.9),0_10px_30px_-4px_rgba(47,107,255,0.95)] transition-transform hover:scale-105 disabled:opacity-50"
            >
              <Plus className="size-7" aria-hidden="true" />
            </button>
          </li>
          {right.map((item) => (
            <NavSlot key={item.key} item={item} />
          ))}
          {Array.from({ length: 1 - right.length }, (_, index) => (
            <li key={`right-${index}`} aria-hidden="true" />
          ))}
          <li>
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-haspopup="dialog"
              className={cn('w-full', itemClass(menuActive))}
            >
              {menuActive && <ActiveGlow />}
              <CircleUserRound
                className={cn('size-5', menuActive && 'text-accent')}
                aria-hidden="true"
              />
              <span>{t('nav.profile')}</span>
            </button>
          </li>
        </ul>
      </nav>

      {/* "+" — tezkor amallar */}
      <Sheet open={quickOpen} onClose={closeQuick} title={t('dashboard.quick.title')}>
        <ul className="grid grid-cols-3 gap-3 pt-2">
          {quickActions.map((action) => {
            const Icon = action.icon
            return (
              <li key={action.key}>
                <Link
                  to={action.to}
                  onClick={closeQuick}
                  className="flex h-24 flex-col items-center justify-center gap-2 rounded-2xl px-2 text-center text-xs font-semibold text-ink glass-inset hover:bg-panel-3"
                >
                  <span
                    className={cn(
                      'grid size-10 place-items-center rounded-xl bg-linear-to-br text-white',
                      action.tint,
                    )}
                  >
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  {t(`dashboard.quick.${action.key}`)}
                </Link>
              </li>
            )
          })}
        </ul>
      </Sheet>

      {/* "Profil" — foydalanuvchi, qolgan bo'limlar, til va chiqish */}
      <Sheet open={menuOpen} onClose={closeMenu} title={t('nav.profile')}>
        <div className="space-y-4 pt-1">
          <Link
            to={getNavItem('settings').path}
            onClick={closeMenu}
            className="flex items-center gap-3 rounded-2xl p-3 glass-inset"
          >
            <UserAvatar profile={profile} className="size-12" />
            <span className="min-w-0 leading-tight">
              <span className="block truncate font-semibold text-ink">
                {profile.fullName || profile.email}
              </span>
              <span className="mt-0.5 flex items-center gap-1.5 text-xs text-ink-muted">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-400" />
                {t(`roles.${profile.role}`)}
              </span>
            </span>
          </Link>

          {isAdmin && (
            <Link
              to={ADMIN_PATH}
              onClick={closeMenu}
              className="flex items-center gap-3 rounded-2xl border border-violet-400/30 bg-linear-to-r from-violet-600/25 to-blue-600/20 px-4 py-3 text-sm font-semibold text-violet-100"
            >
              <ShieldCheck className="size-5 text-violet-300" aria-hidden="true" />
              {t('admin.title')}
            </Link>
          )}

          <ul className="grid grid-cols-3 gap-3">
            {items.map((item) => {
              const Icon = item.icon
              return (
                <li key={item.key}>
                  <NavLink
                    to={item.path}
                    end={item.path === '/'}
                    onClick={closeMenu}
                    className={({ isActive }) =>
                      cn(
                        'flex h-24 flex-col items-center justify-center gap-2 rounded-2xl border px-2 text-center text-xs font-medium transition-colors',
                        isActive
                          ? 'border-brand bg-brand/20 text-ink shadow-glow-sm'
                          : 'border-glass-line bg-panel-2/60 text-ink-muted hover:text-ink',
                      )
                    }
                  >
                    <Icon className="size-6" aria-hidden="true" />
                    {t(`nav.${item.key}`)}
                  </NavLink>
                </li>
              )
            })}
          </ul>

          <div className="flex items-center justify-between gap-3">
            <LanguageSwitcher />
            <button
              type="button"
              onClick={() => void signOut()}
              disabled={pending}
              className="flex items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-rose-200 hover:bg-rose-500/10 disabled:opacity-60"
            >
              <LogoutIcon className={cn('size-5', pending && 'animate-spin')} aria-hidden="true" />
              {t('auth.logout')}
            </button>
          </div>
          {error && (
            <Alert tone="error" className="text-xs">
              {t(`errors.${error}`)}
            </Alert>
          )}
        </div>
      </Sheet>
    </>
  )
}
