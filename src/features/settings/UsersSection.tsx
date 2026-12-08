import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { LoaderCircle, ShieldCheck, UserPlus, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { ADMIN_PATH } from '@/app/navigation'
import { Alert } from '@/components/ui/Alert'
import { buttonClasses } from '@/components/ui/button-styles'
import { Card, CardHeader } from '@/components/ui/Card'
import { ErrorState } from '@/components/ui/ErrorState'
import { INPUT_CLASSES } from '@/components/ui/input-styles'
import { Skeleton } from '@/components/ui/Skeleton'
import { Switch } from '@/components/ui/Switch'
import { canManageUsers, canToggleActive } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { UserAvatar } from '@/features/auth/UserAvatar'
import { APP_ROLES, ASSIGNABLE_ROLES, type AppRole, type Profile } from '@/features/auth/types'
import { cn } from '@/lib/cn'
import { canRetry, toAppError } from '@/lib/errors'
import { fetchProfiles, updateUserAccess } from './api'

const PROFILES_QUERY_KEY = ['settings', 'profiles'] as const

interface AccessChange {
  userId: string
  role?: AppRole
  isActive?: boolean
}

function UserRow({
  user,
  isSelf,
  pending,
  canChangeRole,
  canToggle,
  onChange,
}: {
  user: Profile
  isSelf: boolean
  pending: boolean
  /** Rolni faqat admin o'zgartiradi */
  canChangeRole: boolean
  /** Faollashtirish: admin — hammani, ega — oddiy xodimlarni */
  canToggle: boolean
  onChange: (change: AccessChange) => void
}) {
  const { t } = useTranslation()
  const name = user.fullName || user.email || '—'

  return (
    <li
      className={cn(
        'flex flex-col gap-3 rounded-xl border p-3.5 sm:flex-row sm:items-center',
        user.isActive ? 'border-line bg-panel-2' : 'border-warning/40 bg-warning/5',
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <UserAvatar profile={user} className={cn(!user.isActive && 'opacity-50')} />
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
            <span className="truncate">{name}</span>
            {isSelf && (
              <span className="rounded-full bg-brand/20 px-2 py-0.5 text-[11px] font-semibold text-accent">
                {t('settings.users.you')}
              </span>
            )}
            {!user.isActive && (
              <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning">
                {t('settings.users.pending')}
              </span>
            )}
          </p>
          <p className="truncate text-sm text-ink-muted">{user.email}</p>
        </div>
      </div>

      <div className="flex items-center gap-3 sm:shrink-0">
        <select
          aria-label={t('settings.users.roleFor', { name })}
          value={user.role}
          disabled={isSelf || pending || !canChangeRole}
          title={canChangeRole ? undefined : t('settings.users.roleAdminOnly')}
          onChange={(event) => onChange({ userId: user.id, role: event.target.value as AppRole })}
          className={cn(INPUT_CLASSES, 'h-10 flex-1 sm:w-44 sm:flex-none')}
        >
          {(user.role === 'admin' ? APP_ROLES : ASSIGNABLE_ROLES).map((role) => (
            <option key={role} value={role}>
              {t(`roles.${role}`)}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <Switch
            checked={user.isActive}
            label={t('settings.users.activeFor', { name })}
            disabled={isSelf || pending || !canToggle}
            onChange={(isActive) => onChange({ userId: user.id, isActive })}
          />
          <span className="w-16 text-xs text-ink-muted">
            {pending ? (
              <LoaderCircle className="size-4 animate-spin" aria-label={t('settings.saving')} />
            ) : user.isActive ? (
              t('settings.users.active')
            ) : (
              t('settings.users.inactive')
            )}
          </span>
        </div>
      </div>
    </li>
  )
}

/** Foydalanuvchilar: admin — rol va holat; ega — faqat xodimlarni faollashtirish/to'xtatish */
export function UsersSection() {
  const { t } = useTranslation()
  const me = useCurrentProfile()
  const queryClient = useQueryClient()
  const query = useQuery({ queryKey: PROFILES_QUERY_KEY, queryFn: fetchProfiles })

  const mutation = useMutation({
    mutationFn: ({ userId, role, isActive }: AccessChange) =>
      updateUserAccess(userId, { role, isActive }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: PROFILES_QUERY_KEY }),
  })

  const pendingCount = query.data?.filter((user) => !user.isActive).length ?? 0
  const isAdmin = canManageUsers(me.role)

  return (
    <div className="space-y-4 sm:space-y-6">
      <Card>
        <CardHeader
          icon={<Users className="size-5" aria-hidden="true" />}
          title={t('settings.users.title')}
          description={t('settings.users.description')}
        />

        {mutation.isError && (
          <Alert tone="error" className="mb-4">
            {t(`errors.${toAppError(mutation.error).code}`)}
          </Alert>
        )}
        {!isAdmin && (
          <Alert tone="info" className="mb-4">
            {t('settings.users.ownerNote')}
          </Alert>
        )}
        {pendingCount > 0 && (
          <Alert tone="warning" className="mb-4">
            {t('settings.users.pendingNotice', { n: pendingCount })}
          </Alert>
        )}

        {query.isPending ? (
          <div className="space-y-3" aria-busy="true">
            {Array.from({ length: 3 }, (_, index) => (
              <Skeleton key={index} className="h-20 rounded-xl" />
            ))}
          </div>
        ) : query.isError ? (
          <ErrorState
            title={t(`errors.${toAppError(query.error).code}`)}
            onRetry={canRetry(toAppError(query.error)) ? () => void query.refetch() : undefined}
          />
        ) : (
          <ul className="space-y-3">
            {query.data.map((user) => (
              <UserRow
                key={user.id}
                user={user}
                isSelf={user.id === me.id}
                pending={mutation.isPending && mutation.variables.userId === user.id}
                canChangeRole={isAdmin}
                canToggle={canToggleActive(me.role, user.role)}
                onChange={(change) => mutation.mutate(change)}
              />
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardHeader
          icon={<UserPlus className="size-5" aria-hidden="true" />}
          title={t('settings.users.addTitle')}
        />
        {isAdmin ? (
          <>
            <p className="text-sm text-ink-muted">{t('settings.users.addInAdmin')}</p>
            <Link
              to={`${ADMIN_PATH}/users`}
              className={cn(buttonClasses({ variant: 'primary' }), 'mt-3')}
            >
              <ShieldCheck className="size-4" aria-hidden="true" />
              {t('settings.users.openAdmin')}
            </Link>
          </>
        ) : (
          <p className="text-sm text-ink-muted">{t('settings.users.addByAdmin')}</p>
        )}
      </Card>
    </div>
  )
}
