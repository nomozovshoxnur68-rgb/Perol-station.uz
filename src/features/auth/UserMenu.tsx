import { LoaderCircle, LogOut, Settings, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ADMIN_PATH, getNavItem } from '@/app/navigation'
import { Alert } from '@/components/ui/Alert'
import { Popover } from '@/components/ui/Popover'
import { cn } from '@/lib/cn'
import { canOpenAdmin } from '@/features/admin/admin-nav'
import { useCurrentProfile } from './useAuth'
import { UserAvatar } from './UserAvatar'
import { useSignOut } from './useSignOut'

/**
 * Kompyuterdagi sidebar pastidagi foydalanuvchi kartasi va "Chiqish" tugmasi.
 * Menyu yig'ilganda faqat bosh harflar va chiqish belgisi qoladi.
 */
export function SidebarUserCard({ collapsed }: { collapsed: boolean }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const { signOut, pending, error } = useSignOut()
  const name = profile.fullName || profile.email || ''
  const LogoutIcon = pending ? LoaderCircle : LogOut

  return (
    <div className={cn('space-y-1', collapsed && 'flex flex-col items-center')}>
      <Link
        to={getNavItem('settings').path}
        title={collapsed ? `${name} — ${t(`roles.${profile.role}`)}` : undefined}
        className={cn(
          'flex items-center gap-3 rounded-lg transition-colors hover:bg-panel-3',
          collapsed ? 'justify-center p-1' : 'p-2',
        )}
      >
        <span className="relative shrink-0">
          <UserAvatar profile={profile} className="size-9" />
          <span
            aria-hidden="true"
            className="absolute right-0 bottom-0 size-2.5 rounded-full bg-success ring-2 ring-sidebar"
          />
        </span>
        <span className={cn('min-w-0 leading-tight', collapsed && 'sr-only')}>
          <span className="block truncate text-sm font-semibold text-ink">{name}</span>
          <span className="block truncate text-xs text-ink-muted">
            {t(`roles.${profile.role}`)}
          </span>
        </span>
      </Link>

      <button
        type="button"
        onClick={() => void signOut()}
        disabled={pending}
        title={collapsed ? t('auth.logout') : undefined}
        className={cn(
          'flex h-9 items-center gap-3 rounded-lg text-sm font-medium text-ink-muted transition-colors hover:bg-danger/10 hover:text-danger-ink disabled:opacity-60',
          collapsed ? 'justify-center px-2.5' : 'w-full px-3',
        )}
      >
        <LogoutIcon
          className={cn('size-[18px] shrink-0', pending && 'animate-spin')}
          aria-hidden="true"
        />
        <span className={cn(collapsed && 'sr-only')}>{t('auth.logout')}</span>
      </button>

      {error && !collapsed && (
        <Alert tone="error" className="text-xs">
          {t(`errors.${error}`)}
        </Alert>
      )}
    </div>
  )
}

/** Telefon va planshetda sarlavhadagi foydalanuvchi menyusi */
export function UserMenu() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const { signOut, pending, error } = useSignOut()
  const name = profile.fullName || profile.email || ''

  return (
    <Popover
      label={t('auth.userMenu')}
      triggerClassName="grid size-9 place-items-center rounded-full ring-1 ring-line transition-shadow hover:ring-brand/40"
      trigger={<UserAvatar profile={profile} className="size-9" />}
      panelClassName="w-64"
    >
      {(close) => (
        <div>
          <div className="flex items-center gap-3 border-b border-line px-2 pt-1.5 pb-3">
            <UserAvatar profile={profile} />
            <div className="min-w-0 leading-tight">
              <p className="truncate text-sm font-semibold text-ink">{name}</p>
              <p className="truncate text-xs text-ink-muted">{t(`roles.${profile.role}`)}</p>
            </div>
          </div>
          <div className="pt-1.5">
            {canOpenAdmin(profile) && (
              <Link
                to={ADMIN_PATH}
                onClick={close}
                className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium text-ink hover:bg-panel-3"
              >
                <ShieldCheck className="size-4 text-brand dark:text-accent" aria-hidden="true" />
                {t('admin.title')}
              </Link>
            )}
            <Link
              to={getNavItem('settings').path}
              onClick={close}
              className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm text-ink-muted hover:bg-panel-3 hover:text-ink"
            >
              <Settings className="size-4" aria-hidden="true" />
              {t('nav.settings')}
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              disabled={pending}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm text-danger-ink hover:bg-danger/10 disabled:opacity-60"
            >
              <LogOut className="size-4" aria-hidden="true" />
              {t('auth.logout')}
            </button>
            {error && (
              <Alert tone="error" className="mt-1.5 text-xs">
                {t(`errors.${error}`)}
              </Alert>
            )}
          </div>
        </div>
      )}
    </Popover>
  )
}
