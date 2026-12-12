import { ChevronRight, LayoutGrid, LoaderCircle, LogOut, Plus, ShieldCheck } from 'lucide-react'
import { useCallback, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, NavLink, useLocation } from 'react-router'
import { ADMIN_PATH, getNavItem, type NavItem } from '@/app/navigation'
import { useNavItems } from '@/app/useNavItems'
import { Alert } from '@/components/ui/Alert'
import { Sheet } from '@/components/ui/Sheet'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { UserAvatar } from '@/features/auth/UserAvatar'
import { AppDownloadLink } from '@/features/app-download/AppDownloadLink'
import { useSignOut } from '@/features/auth/useSignOut'
import { useQuickActions } from '@/features/dashboard/quick-actions'
import { cn } from '@/lib/cn'
import { LanguageSwitcher } from './LanguageSwitcher'
import { ThemeToggle } from './ThemeToggle'

/** Pastki menyu bandi: belgi ustida yumshoq "tabletka", ostida qisqa nom */
function SlotContent({ active, icon, label }: { active: boolean; icon: ReactNode; label: string }) {
  return (
    <>
      <span
        className={cn(
          'grid h-7 w-12 place-items-center rounded-full transition-colors',
          active && 'bg-brand/10 dark:bg-brand/20',
        )}
      >
        {icon}
      </span>
      <span className="max-w-full truncate">{label}</span>
    </>
  )
}

function slotClass(active: boolean) {
  return cn(
    'flex h-full w-full flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] transition-colors',
    active
      ? 'font-semibold text-brand dark:text-accent'
      : 'font-medium text-ink-muted hover:text-ink',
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
        className={({ isActive }) => slotClass(isActive)}
      >
        {({ isActive }) => (
          <SlotContent
            active={isActive}
            icon={<Icon className="size-5" aria-hidden="true" />}
            label={t(`navShort.${item.key}`)}
          />
        )}
      </NavLink>
    </li>
  )
}

/** Menyu oynasidagi kichik sarlavha (admin paneldagidek) */
function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <p className="px-1 pb-2 text-[11px] font-medium tracking-wide text-ink-faint uppercase">
      {children}
    </p>
  )
}

/**
 * Telefon va planshetdagi pastki menyu (ekran eniga to'liq, admin paneldagidek oq/qora):
 *   [bo'lim] [bo'lim] (+) [bo'lim] [Menyu]
 * "+" — tezkor amallar; "Menyu" — barcha bo'limlar guruhlab, mavzu, til, admin panel va chiqish.
 */
export function BottomNav() {
  const { t } = useTranslation()
  const { pathname } = useLocation()
  const [menuOpen, setMenuOpen] = useState(false)
  const [quickOpen, setQuickOpen] = useState(false)
  const closeMenu = useCallback(() => setMenuOpen(false), [])
  const closeQuick = useCallback(() => setQuickOpen(false), [])
  // Faqat foydalanuvchi roliga ruxsat berilgan bo'limlar
  const { groups, primary, more, showAdmin } = useNavItems()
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
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden print:hidden"
      >
        <ul className="mx-auto grid h-16 max-w-xl grid-cols-5">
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
              className="grid size-12 place-items-center rounded-2xl bg-brand text-white shadow-[0_6px_16px_-4px_rgb(37_99_235/0.55)] transition-[transform,background-color] hover:bg-brand-hover active:scale-95 disabled:opacity-50"
            >
              <Plus className="size-6" aria-hidden="true" />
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
              className={slotClass(menuActive)}
            >
              <SlotContent
                active={menuActive}
                icon={<LayoutGrid className="size-5" aria-hidden="true" />}
                label={t('nav.menu')}
              />
            </button>
          </li>
        </ul>
      </nav>

      {/* "+" — tezkor amallar */}
      <Sheet open={quickOpen} onClose={closeQuick} title={t('dashboard.quick.title')}>
        <ul className="grid grid-cols-3 gap-2.5 pt-1">
          {quickActions.map((action) => {
            const Icon = action.icon
            return (
              <li key={action.key}>
                <Link
                  to={action.to}
                  onClick={closeQuick}
                  className="flex h-24 flex-col items-center justify-center gap-2 rounded-xl border border-line bg-card px-2 text-center text-xs font-semibold text-ink transition-colors hover:bg-panel-3"
                >
                  <span className={cn('grid size-10 place-items-center rounded-lg', action.tint)}>
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  {t(`dashboard.quick.${action.key}`)}
                </Link>
              </li>
            )
          })}
        </ul>
      </Sheet>

      {/* "Menyu" — foydalanuvchi, barcha bo'limlar, mavzu, til va chiqish */}
      <Sheet open={menuOpen} onClose={closeMenu} title={t('nav.menu')}>
        <div className="space-y-5 pt-1">
          <Link
            to={getNavItem('settings').path}
            onClick={closeMenu}
            className="flex items-center gap-3 rounded-xl border border-line bg-panel-2 p-3 transition-colors hover:bg-panel-3"
          >
            <UserAvatar profile={profile} className="size-11" />
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate font-semibold text-ink">
                {profile.fullName || profile.email}
              </span>
              <span className="mt-1 flex items-center gap-1.5 text-xs text-ink-muted">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />
                {t(`roles.${profile.role}`)}
              </span>
            </span>
            <ChevronRight className="size-4 shrink-0 text-ink-faint" aria-hidden="true" />
          </Link>

          {showAdmin && (
            <Link
              to={ADMIN_PATH}
              onClick={closeMenu}
              className="flex items-center gap-3 rounded-xl border border-line bg-card px-3 py-3 text-sm font-semibold text-ink transition-colors hover:border-brand/40 hover:bg-brand/5"
            >
              <span className="grid size-8 place-items-center rounded-lg bg-brand/10 text-brand dark:bg-brand/20 dark:text-accent">
                <ShieldCheck className="size-[18px]" aria-hidden="true" />
              </span>
              <span className="flex-1">{t('admin.title')}</span>
              <ChevronRight className="size-4 text-ink-faint" aria-hidden="true" />
            </Link>
          )}

          {groups.map((group) => (
            <section key={group.key}>
              <SectionLabel>{t(`nav.groups.${group.key}`)}</SectionLabel>
              <ul className="grid grid-cols-3 gap-2">
                {group.items.map((item) => {
                  const Icon = item.icon
                  return (
                    <li key={item.key}>
                      <NavLink
                        to={item.path}
                        end={item.path === '/'}
                        onClick={closeMenu}
                        className={({ isActive }) =>
                          cn(
                            'flex h-20 flex-col items-center justify-center gap-1.5 rounded-xl border px-1.5 text-center text-xs leading-tight transition-colors',
                            isActive
                              ? 'border-brand/40 bg-brand/10 font-semibold text-brand dark:bg-brand/20 dark:text-accent'
                              : 'border-line bg-card font-medium text-ink-muted hover:bg-panel-3 hover:text-ink',
                          )
                        }
                      >
                        <Icon className="size-5" aria-hidden="true" />
                        {t(`nav.${item.key}`)}
                      </NavLink>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}

          <AppDownloadLink variant="menu" onClick={closeMenu} />

          <section>
            <SectionLabel>{t('theme.label')}</SectionLabel>
            <ThemeToggle compact={false} />
          </section>

          <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
            <LanguageSwitcher />
            <button
              type="button"
              onClick={() => void signOut()}
              disabled={pending}
              className="flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-medium text-danger-ink transition-colors hover:bg-danger/10 disabled:opacity-60"
            >
              <LogoutIcon
                className={cn('size-[18px]', pending && 'animate-spin')}
                aria-hidden="true"
              />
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
