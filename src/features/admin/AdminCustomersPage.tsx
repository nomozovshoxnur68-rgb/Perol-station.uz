import { CalendarPlus, Car, Search, UserCog, UsersRound, X } from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { useCustomerToStaff, useAdminCustomers, useRemovePlate } from '@/features/customer/queries'
import type { AdminCustomer, CustomerPlate } from '@/features/customer/types'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime, formatLongDate } from '@/lib/dates'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatPlate } from '@/lib/format'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { ConfirmModal } from './kit'
import { initial, useToast } from './toast'
import '@/features/customer/customer.css'

type Dialog =
  | { kind: 'staff'; customer: AdminCustomer }
  | { kind: 'plate'; customer: AdminCustomer; plate: CustomerPlate }

/**
 * Admin → Mijozlar: saytda ro'yxatdan o'tgan (yoki Google orqali kirgan) oddiy foydalanuvchilar.
 * Ularning mashinalari, necha marta kelgani. Begona raqamni olib tashlash, xodim bo'lishi kerak
 * bo'lgan akkauntni xodimga aylantirish (keyin Foydalanuvchilar bo'limida rol beriladi).
 */
export function AdminCustomersPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const customers = useAdminCustomers()
  const toStaff = useCustomerToStaff()
  const removePlate = useRemovePlate()
  const profile = useCurrentProfile()
  // Xodimga aylantirish — faqat admin; raqamni olib tashlash — "Mijozlar" bo'limida o'chirish huquqi
  const isAdmin = profile.role === 'admin'
  const canRemovePlate = can(profile, 'customers', 'delete')
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const demo = import.meta.env.DEV && isDemoMode()
  const list = useMemo(() => customers.data ?? [], [customers.data])

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase().replace(/\s+/g, '')
    if (!needle) return list
    return list.filter((customer) =>
      [
        customer.fullName,
        customer.email ?? '',
        customer.phone ?? '',
        ...customer.plates.map((p) => p.plate),
      ]
        .join(' ')
        .toLowerCase()
        .replace(/\s+/g, '')
        .includes(needle),
    )
  }, [list, query])

  // Sahifa ochilgan payt (render paytida Date.now() chaqirilmaydi)
  const [openedAt] = useState(() => Date.now())
  const weekAgo = openedAt - 7 * 24 * 60 * 60 * 1000
  const withPlates = list.filter((customer) => customer.plates.length > 0).length
  const newThisWeek = list.filter(
    (customer) => new Date(customer.createdAt).getTime() >= weekAgo,
  ).length

  async function confirm() {
    if (!dialog) return
    try {
      if (dialog.kind === 'staff') {
        await toStaff.mutateAsync(dialog.customer.id)
        toast(t('admin.customers.madeStaff'))
      } else {
        await removePlate.mutateAsync(dialog.plate.id)
        toast(t('admin.customers.plateRemoved'))
      }
      setDialog(null)
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    }
  }

  const stats: { label: string; value: number; icon: typeof UsersRound; color: string }[] = [
    { label: t('admin.customers.total'), value: list.length, icon: UsersRound, color: 'var(--c1)' },
    { label: t('admin.customers.withPlates'), value: withPlates, icon: Car, color: 'var(--c3)' },
    {
      label: t('admin.customers.newWeek'),
      value: newThisWeek,
      icon: CalendarPlus,
      color: 'var(--c2)',
    },
  ]

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head">
          <div className="res-ico" style={{ '--k': 'var(--c1)' } as CSSProperties}>
            <UsersRound aria-hidden="true" />
          </div>
          <div>
            <div className="eyebrow">{t('admin.title')}</div>
            <h1>{t('admin.pages.customers')}</h1>
            <p>{t('admin.customers.sub')}</p>
          </div>
        </div>
      </div>

      {demo ? <div className="alert warn">{t('admin.crud.demoNote')}</div> : null}

      <div
        className="ad-grid kpis"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))' }}
      >
        {stats.map((stat) => (
          <div key={stat.label} className="card kpi" style={{ '--k': stat.color } as CSSProperties}>
            <div className="kpi-top">
              <h2 className="stat-label">{stat.label}</h2>
              <div className="kpi-ico">
                <stat.icon aria-hidden="true" />
              </div>
            </div>
            <div className="kpi-val">
              <div className="stat-value num">
                {customers.data ? formatNumber(stat.value) : '…'}
              </div>
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="toolbar">
          <div className="cu-inline" style={{ flex: 1 }}>
            <Search aria-hidden="true" style={{ width: 16, height: 16, color: 'var(--muted)' }} />
            <input
              className="field wide"
              type="search"
              value={query}
              placeholder={t('admin.customers.search')}
              aria-label={t('admin.customers.search')}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
        </div>

        {customers.isError ? (
          <div className="alert">{t(`errors.${toAppError(customers.error).code}`)}</div>
        ) : customers.isPending ? (
          <div className="skeleton" style={{ height: 240 }} />
        ) : filtered.length === 0 ? (
          <div className="empty">
            {list.length === 0 ? t('admin.customers.empty') : t('admin.customers.notFound')}
          </div>
        ) : (
          <div className="table-wrap">
            <table className="tbl" style={{ minWidth: 900 }}>
              <thead>
                <tr>
                  <th>{t('admin.customers.customer')}</th>
                  <th>{t('admin.customers.phone')}</th>
                  <th>{t('admin.customers.plates')}</th>
                  <th className="right">{t('admin.customers.visits')}</th>
                  <th>{t('admin.customers.lastVisit')}</th>
                  <th>{t('admin.customers.joined')}</th>
                  <th className="right">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((customer) => (
                  <tr key={customer.id}>
                    <td>
                      <div className="cell-user">
                        <div className="avatar" aria-hidden="true">
                          {initial(customer.fullName || customer.email)}
                        </div>
                        <div>
                          <strong>{customer.fullName || '—'}</strong>
                          <div className="muted sm">{customer.email}</div>
                        </div>
                      </div>
                    </td>
                    <td className="nowrap">{customer.phone ?? <span className="muted">—</span>}</td>
                    <td>
                      {customer.plates.length === 0 ? (
                        <span className="muted sm">{t('admin.customers.noPlates')}</span>
                      ) : (
                        <div className="cu-plates">
                          {customer.plates.map((plate) => (
                            <span key={plate.id} className="cu-plate" style={{ fontSize: 12.5 }}>
                              {formatPlate(plate.plate)}
                              {plate.label ? <small>{plate.label}</small> : null}
                              {canRemovePlate ? (
                                <button
                                  type="button"
                                  onClick={() => setDialog({ kind: 'plate', customer, plate })}
                                  aria-label={t('admin.customers.removePlate', {
                                    plate: formatPlate(plate.plate),
                                  })}
                                  title={t('admin.customers.removePlate', {
                                    plate: formatPlate(plate.plate),
                                  })}
                                >
                                  <X aria-hidden="true" />
                                </button>
                              ) : null}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="right num">
                      <strong>{formatNumber(customer.visits)}</strong>
                    </td>
                    <td className="nowrap">
                      {customer.lastVisit ? (
                        formatDateTime(new Date(customer.lastVisit), language)
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td className="nowrap muted sm">
                      {formatLongDate(new Date(customer.createdAt), language)}
                    </td>
                    <td className="right">
                      {isAdmin ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setDialog({ kind: 'staff', customer })}
                          title={t('admin.customers.toStaffHint')}
                        >
                          <UserCog aria-hidden="true" />
                          {t('admin.customers.toStaff')}
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="alert info">{t('admin.customers.howVisits')}</div>

      <ConfirmModal
        open={dialog !== null}
        title={
          dialog?.kind === 'staff'
            ? t('admin.customers.toStaffTitle', {
                name: dialog.customer.fullName || dialog.customer.email,
              })
            : dialog?.kind === 'plate'
              ? t('admin.customers.removePlate', { plate: formatPlate(dialog.plate.plate) })
              : ''
        }
        body={
          dialog?.kind === 'staff'
            ? t('admin.customers.toStaffBody')
            : t('admin.customers.removePlateBody', {
                name: dialog?.kind === 'plate' ? dialog.customer.fullName : '',
              })
        }
        confirmLabel={dialog?.kind === 'staff' ? t('admin.customers.toStaff') : t('common.delete')}
        danger={dialog?.kind === 'plate'}
        pending={toStaff.isPending || removePlate.isPending}
        onConfirm={() => void confirm()}
        onClose={() => setDialog(null)}
      />
    </div>
  )
}
