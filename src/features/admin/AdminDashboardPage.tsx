import {
  ArrowDownLeft,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Car,
  Check,
  Contact,
  ExternalLink,
  Fuel,
  Gauge,
  History,
  Settings,
  TriangleAlert,
  UserCheck,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useCurrentStationId } from '@/components/layout/branch'
import { APP_ROLES } from '@/features/auth/types'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { stockStatus } from '@/features/dashboard/calc'
import { useDashboard } from '@/features/dashboard/useDashboard'
import { useLanguage } from '@/i18n/useLanguage'
import { toAppError } from '@/lib/errors'
import {
  dateFromKey,
  formatDateTime,
  formatDayMonth,
  formatLongDate,
  formatWeekday,
} from '@/lib/dates'
import { formatNumber, formatPercent, formatQuantity } from '@/lib/format'
import { isDemoMode } from '@/lib/demo'
import { adminPath } from './admin-nav'
import { actorName } from './audit'
import { Donut, LineChart, Spark } from './components/LineChart'
import { Seg, Skel } from './kit'
import { initial } from './toast'
import { useAdminOverview, useAdminUsers, useAuditLogs } from './queries'

type Series = 'both' | 'vehicles' | 'changes'

const ROLE_COLORS = ['var(--c2)', 'var(--c1)', 'var(--c4)', 'var(--c3)', 'var(--c5)']

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)

/** So'nggi 7 kun oldingi 7 kun bilan solishtiriladi */
function Delta({ now, before }: { now: number; before: number }) {
  const { t } = useTranslation()
  if (!before && !now) return <span className="delta">{t('admin.dash.noChange')}</span>
  if (!before)
    return (
      <span className="delta up" title={t('admin.dash.deltaHint')}>
        <ArrowUp aria-hidden="true" />
        {t('admin.dash.new')}
      </span>
    )
  const pct = Math.round(((now - before) / before) * 100)
  const dir = pct > 0 ? 'up' : pct < 0 ? 'down' : ''
  return (
    <span className={`delta ${dir}`} title={t('admin.dash.deltaHint')}>
      {dir === 'up' ? (
        <ArrowUp aria-hidden="true" />
      ) : dir === 'down' ? (
        <ArrowDown aria-hidden="true" />
      ) : null}
      {pct > 0 ? '+' : ''}
      {pct}%
    </span>
  )
}

function Kpi({
  label,
  value,
  icon: Icon,
  color,
  sub,
  extra,
  delta,
}: {
  label: string
  value: ReactNode
  icon: LucideIcon
  color: string
  sub: string
  extra?: ReactNode
  delta?: ReactNode
}) {
  return (
    <div className="card kpi" style={{ '--k': color } as CSSProperties}>
      <div className="kpi-top">
        <h2 className="stat-label">{label}</h2>
        <div className="kpi-ico">
          <Icon aria-hidden="true" />
        </div>
      </div>
      <div className="kpi-val">
        <div className="stat-value">{value}</div>
        {delta}
      </div>
      <div className="kpi-foot">
        <div className="stat-sub">{sub}</div>
        {extra}
      </div>
    </div>
  )
}

function greetingKey(hour: number) {
  return hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
}

/** Admin panel bosh sahifasi — ielts-x.uz/admin "Dashboard" bilan bir xil tuzilish */
export function AdminDashboardPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const overview = useAdminOverview()
  const stationId = useCurrentStationId()
  const users = useAdminUsers()
  const audit = useAuditLogs({ table: null, action: null, stationId, page: 0, pageSize: 6 })
  // Tanlangan zapravka xodimlari va hali hech qayerga biriktirilmaganlar (yangi akkauntlar)
  const staff = users.data?.filter(
    (user) => stationId === null || user.stationId === null || user.stationId === stationId,
  )
  const dashboard = useDashboard()
  const [series, setSeries] = useState<Series>('both')
  const demo = import.meta.env.DEV && isDemoMode()

  const [now] = useState(() => new Date())
  const first = profile.fullName.trim().split(/\s+/)[0] || profile.fullName

  if (overview.isError) {
    return (
      <div className="view">
        <div className="alert">{t(`errors.${toAppError(overview.error).code}`)}</div>
      </div>
    )
  }

  const data = overview.data
  const activity = data?.activity ?? []
  const days = activity.map((day) => day.key)
  const vehicles = activity.map((day) => day.vehicles)
  const revenue = activity.map((day) => day.revenue)
  const changes = activity.map((day) => day.changes)
  const last7 = (values: number[]) => sum(values.slice(-7))
  const prev7 = (values: number[]) => sum(values.slice(-14, -7))
  const pending = (staff ?? []).filter((user) => !user.isActive)
  const activeShare =
    data && data.users.total ? Math.round((data.users.active / data.users.total) * 100) : 0
  const money = (value: number) => (
    <>
      {formatNumber(value)}
      <small>{t('common.currency')}</small>
    </>
  )

  const lowStock = (dashboard.data?.fuel ?? [])
    .map((item) => ({ item, status: stockStatus(item) }))
    .filter(({ status }) => status.level !== 'ok')

  const allSeries = [
    { key: 'vehicles', name: t('admin.dash.seriesVehicles'), color: 'var(--c1)', values: vehicles },
    { key: 'changes', name: t('admin.dash.seriesChanges'), color: 'var(--c2)', values: changes },
  ] as const
  const shown = allSeries.filter((item) => series === 'both' || item.key === series)

  const roleParts = APP_ROLES.map((role, index) => ({
    key: role,
    name: t(`roles.${role}`),
    value: data?.users.byRole[role] ?? 0,
    color: ROLE_COLORS[index],
  }))

  const quick: { to: string; icon: LucideIcon; title: string; sub: string }[] = [
    {
      to: adminPath('sales'),
      icon: Car,
      title: t('admin.pages.sales'),
      sub: t('admin.quick.sales'),
    },
    {
      to: adminPath('employees'),
      icon: Contact,
      title: t('admin.pages.employees'),
      sub: t('admin.quick.employees'),
    },
    {
      to: adminPath('income'),
      icon: ArrowDownLeft,
      title: t('admin.pages.income'),
      sub: t('admin.quick.income'),
    },
    {
      to: adminPath('expenses'),
      icon: ArrowUpRight,
      title: t('admin.pages.expenses'),
      sub: t('admin.quick.expenses'),
    },
    {
      to: adminPath('fuel'),
      icon: Fuel,
      title: t('admin.pages.fuelTypes'),
      sub: t('admin.quick.fuel'),
    },
    {
      to: adminPath('settings'),
      icon: Settings,
      title: t('admin.pages.settings'),
      sub: t('admin.quick.settings'),
    },
  ]

  return (
    <div className="view">
      <div className="dash-hero">
        <div>
          <div className="eyebrow">
            {formatWeekday(now, language)}, {formatLongDate(now, language)}
          </div>
          <h1>{t(`admin.dash.greeting.${greetingKey(now.getHours())}`, { name: first })}</h1>
          <p>
            {data
              ? t('admin.dash.summary', { vehicles: last7(vehicles), changes: last7(changes) }) +
                (pending.length
                  ? ` · ${t('admin.dash.waiting', { n: pending.length })}`
                  : ` · ${t('admin.dash.nothingWaiting')}`)
              : t('common.loading')}
          </p>
        </div>
        <div className="btn-row">
          <Link className="btn" to={adminPath('sales')}>
            <Car aria-hidden="true" />
            {t('admin.pages.sales')}
          </Link>
          <Link className="btn" to={adminPath('users')}>
            <Users aria-hidden="true" />
            {t('admin.pages.users')}
          </Link>
          <Link className="btn btn-primary" to={demo ? '/?demo=1' : '/'}>
            <ExternalLink aria-hidden="true" />
            {t('admin.backToApp')}
          </Link>
        </div>
      </div>

      {demo ? <div className="alert warn">{t('admin.crud.demoNote')}</div> : null}

      <div className="ad-grid kpis">
        {!data ? (
          Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="card kpi">
              <Skel height={96} />
            </div>
          ))
        ) : (
          <>
            <Kpi
              label={t('admin.dash.kpiVehicles')}
              value={formatNumber(last7(vehicles))}
              icon={Car}
              color="var(--c1)"
              sub={t('admin.dash.kpiVehiclesSub', {
                today: vehicles.at(-1) ?? 0,
                total: sum(vehicles),
              })}
              extra={<Spark values={vehicles} />}
              delta={<Delta now={last7(vehicles)} before={prev7(vehicles)} />}
            />
            <Kpi
              label={t('admin.dash.kpiRevenue')}
              value={money(last7(revenue))}
              icon={Wallet}
              color="var(--c3)"
              sub={t('admin.dash.kpiRevenueSub', { today: formatNumber(revenue.at(-1) ?? 0) })}
              extra={<Spark values={revenue} />}
              delta={<Delta now={last7(revenue)} before={prev7(revenue)} />}
            />
            <Kpi
              label={t('admin.kpi.users')}
              value={formatNumber(data.users.total)}
              icon={Users}
              color="var(--c2)"
              sub={t('admin.dash.kpiUsersSub', {
                active: data.users.active,
                pending: data.users.pending,
              })}
              extra={
                <div style={{ width: 96 }}>
                  <div className="hbar" title={formatPercent(activeShare)}>
                    <i style={{ width: `${activeShare}%`, background: 'var(--c2)' }} />
                  </div>
                </div>
              }
              delta={
                data.users.pending ? (
                  <Link
                    className="badge badge-warn"
                    to={`${adminPath('users')}?status=pending`}
                    style={{ textDecoration: 'none' }}
                  >
                    {t('admin.dash.pendingBadge', { n: data.users.pending })}
                  </Link>
                ) : undefined
              }
            />
            <Kpi
              label={t('admin.dash.kpiChanges')}
              value={formatNumber(last7(changes))}
              icon={History}
              color="var(--c4)"
              sub={t('admin.dash.kpiChangesSub', { today: changes.at(-1) ?? 0 })}
              extra={<Spark values={changes} />}
              delta={<Delta now={last7(changes)} before={prev7(changes)} />}
            />
          </>
        )}
      </div>

      <div className="dash-row r-main">
        <div className="card">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('admin.dash.activity')}</h2>
              <div className="muted sm">{t('admin.dash.activitySub')}</div>
            </div>
            <Seg<Series>
              label={t('admin.dash.activity')}
              value={series}
              onChange={setSeries}
              options={[
                { value: 'both', label: t('admin.dash.both') },
                { value: 'vehicles', label: t('admin.dash.seriesVehicles') },
                { value: 'changes', label: t('admin.dash.seriesChanges') },
              ]}
            />
          </div>
          {data ? (
            <>
              <LineChart
                days={days}
                series={shown}
                label={shown.map((item) => `${item.name}: ${sum(item.values)}`).join(', ')}
                dayLabel={(key) => formatDayMonth(dateFromKey(key), language)}
                dayTitle={(key) =>
                  `${formatWeekday(dateFromKey(key), language)}, ${formatDayMonth(dateFromKey(key), language)}`
                }
              />
              <div className="lc-legend">
                {allSeries.map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    style={{ opacity: series === 'both' || series === item.key ? 1 : 0.45 }}
                    onClick={() => setSeries(series === item.key ? 'both' : item.key)}
                  >
                    <i style={{ background: item.color }} />
                    {item.name} <strong>{sum(item.values)}</strong>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <Skel height={240} />
          )}
        </div>
        <div className="card">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('admin.dash.team')}</h2>
              <div className="muted sm">{t('admin.dash.teamSub')}</div>
            </div>
          </div>
          {data ? (
            <>
              <div className="donut-wrap">
                <Donut
                  parts={roleParts}
                  total={data.users.active}
                  label={t('admin.dash.activeUsers')}
                />
                <div className="donut-legend">
                  {roleParts.map((part) => (
                    <div key={part.key}>
                      <i style={{ background: part.color }} />
                      <span>{part.name}</span>
                      <b>{part.value}</b>
                    </div>
                  ))}
                </div>
              </div>
              <div className="mini-kv">
                <div>
                  <small>{t('admin.dash.activeShare')}</small>
                  <b>{formatPercent(activeShare)}</b>
                </div>
                <div>
                  <small>{t('admin.kpi.pending')}</small>
                  <b>{data.users.pending}</b>
                </div>
                <div>
                  <small>{t('admin.pages.employees')}</small>
                  <b>{formatNumber(data.tables.employees ?? 0)}</b>
                </div>
                <div>
                  <small>{t('admin.pages.fuelTypes')}</small>
                  <b>{formatNumber(data.tables.fuel_categories ?? 0)}</b>
                </div>
              </div>
            </>
          ) : (
            <Skel height={150} />
          )}
        </div>
      </div>

      <div className="dash-row r-3">
        <div className="card">
          <div className="section-head">
            <h2 className="section-title">{t('admin.attention.title')}</h2>
          </div>
          {pending.length === 0 && lowStock.length === 0 ? (
            <div className="all-good">
              <div className="todo-ico ok">
                <Check aria-hidden="true" />
              </div>
              <strong>{t('admin.dash.allClear')}</strong>
              <span className="sm">{t('admin.attention.none')}</span>
            </div>
          ) : (
            <div>
              {pending.length ? (
                <div className="todo">
                  <div className="todo-ico warn">
                    <UserCheck aria-hidden="true" />
                  </div>
                  <div className="main">
                    <strong>{t('admin.dash.pendingTitle', { n: pending.length })}</strong>
                    <div className="muted sm">
                      {pending
                        .slice(0, 3)
                        .map((user) => user.fullName || user.email)
                        .join(', ')}
                      {pending.length > 3 ? '…' : ''}
                    </div>
                  </div>
                  <Link
                    className="btn btn-sm btn-primary"
                    to={`${adminPath('users')}?status=pending`}
                  >
                    {t('admin.dash.review')}
                  </Link>
                </div>
              ) : null}
              {lowStock.map(({ item, status }) => (
                <div key={item.id} className="todo">
                  <div className={status.level === 'critical' ? 'todo-ico bad' : 'todo-ico warn'}>
                    <TriangleAlert aria-hidden="true" />
                  </div>
                  <div className="main">
                    <strong>{t('admin.attention.lowStock', { name: item.name[language] })}</strong>
                    <div className="muted sm">
                      {formatQuantity(item.stock, item.unit, language)} ·{' '}
                      {formatPercent((status.ratio ?? 0) * 100)}
                    </div>
                  </div>
                  <Link className="btn btn-sm" to={adminPath('deliveries')}>
                    {t('admin.dash.receive')}
                  </Link>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('admin.dash.tanks')}</h2>
              <div className="muted sm">{t('admin.dash.tanksSub')}</div>
            </div>
          </div>
          <div className="hbars">
            {dashboard.isPending ? (
              <Skel height={120} />
            ) : (dashboard.data?.fuel ?? []).length === 0 ? (
              <div className="empty">{t('admin.res.fuelTypes.empty')}</div>
            ) : (
              (dashboard.data?.fuel ?? []).map((item, index) => {
                const status = stockStatus(item)
                const pct = status.ratio === null ? null : Math.round(status.ratio * 100)
                return (
                  <div
                    key={item.id}
                    style={{ '--k': `var(--c${(index % 5) + 1})` } as CSSProperties}
                  >
                    <div className="hbar-top">
                      <span>
                        <Gauge aria-hidden="true" />
                        {item.name[language]}
                      </span>
                      <span>
                        <b>{formatQuantity(item.stock, item.unit, language)}</b>
                        <em>{pct === null ? t('admin.dash.noTank') : `${pct}%`}</em>
                      </span>
                    </div>
                    <div className="hbar">
                      <i style={{ width: `${pct === null ? 0 : Math.max(2, pct)}%` }} />
                    </div>
                  </div>
                )
              })
            )}
          </div>
        </div>

        <div className="card">
          <div className="section-head">
            <h2 className="section-title">{t('admin.dash.quick')}</h2>
          </div>
          <div className="quick">
            {quick.map((item) => (
              <Link key={item.to} to={item.to}>
                <span className="todo-ico">
                  <item.icon aria-hidden="true" />
                </span>
                <span>
                  <strong>{item.title}</strong>
                  <span>{item.sub}</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </div>

      <div className="dash-row r-2">
        <div className="card">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('admin.newest.title')}</h2>
              <div className="muted sm">{t('admin.dash.newestSub')}</div>
            </div>
            <Link className="btn btn-sm" to={adminPath('users')}>
              {t('admin.dash.allUsers')}
            </Link>
          </div>
          <div className="dash-list">
            {(staff ?? []).slice(0, 6).map((user) => (
              <div key={user.id} className="row">
                <div className="avatar">{initial(user.fullName || user.email)}</div>
                <div className="main">
                  <strong>{user.fullName || '—'}</strong>
                  <span>{user.email ?? user.phone ?? '—'}</span>
                </div>
                <div className="meta">
                  <span className={user.isActive ? 'badge' : 'badge badge-warn'}>
                    {user.isActive ? t(`roles.${user.role}`) : t('admin.users.pendingBadge')}
                  </span>
                  <div style={{ marginTop: 3 }}>
                    {formatDateTime(new Date(user.createdAt), language)}
                  </div>
                </div>
                <Link className="btn btn-sm" to={`${adminPath('users')}?open=${user.id}`}>
                  {t('admin.users.open')}
                </Link>
              </div>
            ))}
            {staff && staff.length === 0 ? (
              <div className="empty">{t('admin.users.empty')}</div>
            ) : null}
          </div>
        </div>
        <div className="card">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('admin.latest.title')}</h2>
              <div className="muted sm">{t('admin.dash.latestSub')}</div>
            </div>
            <Link className="btn btn-sm" to={adminPath('activity')}>
              {t('admin.dash.allActivity')}
            </Link>
          </div>
          <div className="dash-list">
            {(audit.data?.rows ?? []).map((entry) => (
              <div key={entry.id} className="row">
                <span
                  className={
                    entry.action === 'insert'
                      ? 'badge badge-ok'
                      : entry.action === 'delete'
                        ? 'badge badge-bad'
                        : 'badge badge-info'
                  }
                >
                  {t(`admin.log.actions.${entry.action}`)}
                </span>
                <div className="main">
                  <strong>
                    {t(`admin.tables.${entry.table as 'profiles'}`, { defaultValue: entry.table })}
                  </strong>
                  <span>{actorName(entry.actorId, users.data, t)}</span>
                </div>
                <div className="meta">{formatDateTime(new Date(entry.occurredAt), language)}</div>
              </div>
            ))}
            {audit.data && audit.data.rows.length === 0 ? (
              <div className="empty">{t('admin.log.empty')}</div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}
