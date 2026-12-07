import { Check, KeyRound, Minus } from 'lucide-react'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { NAV_ITEMS } from '@/app/navigation'
import {
  canAccess,
  canDeleteFuelType,
  canEditRecords,
  canManageFuel,
  canManageUsers,
  canReceiveFuel,
  canRecordSales,
} from '@/features/auth/permissions'
import { APP_ROLES, type AppRole } from '@/features/auth/types'
import { useAdminUsers } from './queries'

type ActionKey =
  'recordSales' | 'editRecords' | 'receiveFuel' | 'manageFuel' | 'deleteFuelType' | 'manageUsers'

const ACTIONS: { key: ActionKey; allowed: (role: AppRole) => boolean }[] = [
  { key: 'recordSales', allowed: canRecordSales },
  { key: 'editRecords', allowed: canEditRecords },
  { key: 'receiveFuel', allowed: canReceiveFuel },
  { key: 'manageFuel', allowed: canManageFuel },
  { key: 'deleteFuelType', allowed: canDeleteFuelType },
  { key: 'manageUsers', allowed: canManageUsers },
]

function Mark({ allowed, label }: { allowed: boolean; label: string }) {
  return (
    <span className={allowed ? 'mark yes' : 'mark'}>
      {allowed ? <Check aria-hidden="true" /> : <Minus aria-hidden="true" />}
      <span className="sr-only">{label}</span>
    </span>
  )
}

function Matrix({
  rows,
  yes,
  no,
}: {
  rows: { key: string; label: string; allowed: (role: AppRole) => boolean }[]
  yes: string
  no: string
}) {
  const { t } = useTranslation()
  return (
    <div className="table-wrap">
      <table className="tbl" style={{ minWidth: 640 }}>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">{t('admin.roles.modules')}</span>
            </th>
            {APP_ROLES.map((role) => (
              <th key={role} scope="col" style={{ textAlign: 'center' }}>
                {t(`roles.${role}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row" style={{ fontWeight: 500, textAlign: 'left' }}>
                {row.label}
              </th>
              {APP_ROLES.map((role) => (
                <td key={role} style={{ textAlign: 'center' }}>
                  <Mark allowed={row.allowed(role)} label={row.allowed(role) ? yes : no} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Rollar va ruxsatlar: qaysi rol qaysi bo'limni ko'radi va nima qila oladi */
export function AdminRolesPage() {
  const { t } = useTranslation()
  const users = useAdminUsers()
  const yes = t('admin.roles.allowed')
  const no = t('admin.roles.denied')

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c5)' } as CSSProperties}>
          <div className="res-ico">
            <KeyRound aria-hidden="true" />
          </div>
          <div>
            <h1>{t('admin.pages.roles')}</h1>
            <p>{t('admin.roles.sub')}</p>
          </div>
        </div>
      </div>

      <div className="alert info">{t('admin.roles.note')}</div>

      <div className="ad-grid mini-stats five">
        {APP_ROLES.map((role) => (
          <div key={role} className="card">
            <div className="stat-label">{t(`roles.${role}`)}</div>
            <div className="stat-value">
              {users.data
                ? users.data.filter((user) => user.isActive && user.role === role).length
                : '—'}
            </div>
            <div className="stat-sub">{t('admin.roles.activeUsers')}</div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('admin.roles.modules')}</h2>
            <div className="muted sm">{t('admin.roles.modulesHint')}</div>
          </div>
        </div>
        <Matrix
          yes={yes}
          no={no}
          rows={NAV_ITEMS.map((item) => ({
            key: item.key,
            label: t(`nav.${item.key}`),
            allowed: (role: AppRole) => canAccess(role, item.key),
          }))}
        />
      </div>

      <div className="card">
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('admin.roles.actions')}</h2>
            <div className="muted sm">{t('admin.roles.actionsHint')}</div>
          </div>
        </div>
        <Matrix
          yes={yes}
          no={no}
          rows={ACTIONS.map((action) => ({ ...action, label: t(`admin.roles.can.${action.key}`) }))}
        />
      </div>
    </div>
  )
}
