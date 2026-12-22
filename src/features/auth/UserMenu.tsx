import { LogOut, Settings, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ADMIN_PATH, getNavItem } from '@/app/navigation'
import { Alert } from '@/components/ui/Alert'
import { Popover } from '@/components/ui/Popover'
import { canOpenAdmin } from '@/features/admin/admin-nav'
import { useCurrentProfile } from './useAuth'
import { UserAvatar } from './UserAvatar'
import { useSignOut } from './useSignOut'

/** Yuqori paneldagi foydalanuvchi menyusi: admin panel, sozlamalar, chiqish */
export function UserMenu() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const { signOut, pending, error } = useSignOut()
  const name = profile.fullName || profile.email || ''

  return (
    <Popover
      label={t('auth.userMenu')}
      triggerClassName="grid size-8 place-items-center rounded-full ring-1 ring-line transition-shadow hover:ring-brand/40"
      trigger={<UserAvatar profile={profile} className="size-8 text-xs" />}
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
