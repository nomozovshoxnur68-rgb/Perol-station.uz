import {
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Container,
  Cpu,
  Info,
  LoaderCircle,
  Pencil,
  Plus,
  Ruler,
  ScanSearch,
  Sparkles,
  Trash2,
  TriangleAlert,
  Truck,
} from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { adminItemsFor, adminPath } from '@/features/admin/admin-nav'
import { ConfirmModal, Seg, SectionHead, Skel, Tabs } from '@/features/admin/kit'
import { ReasonModal } from '@/features/panels/components/shared'
import { useToast } from '@/features/admin/toast'
import '@/features/ai/ai.css'
import { useAlertText } from '@/features/ai/alertText'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useTimeAgo } from '@/features/customer/hooks'
import { useLanguage } from '@/i18n/useLanguage'
import { seriesColor } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import { formatDateTime } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatQuantity, formatUnit } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { healthScore, levelFromFraction, worstStatus } from './geometry'
import {
  useDeleteTank,
  useDeleteTankReading,
  useDismissRefill,
  useRunTankAi,
  useRunTankChecks,
  useTankHistory,
  useTankOverview,
  useTankReadings,
} from './queries'
import { refillPrefill, tankPrefill } from './prefill'
import './rezervuar.css'
import { Tank3D } from './Tank3D'
import { TankChart } from './TankChart'
import { ReadingModal, TankModal } from './TankForms'
import { TankScheme } from './TankScheme'
import type {
  CheckStatus,
  Tank,
  TankAlert,
  TankCheck,
  TankFuel,
  TankMetric,
  TankOverview,
  TankReading,
  TankRefill,
} from './types'

type Period = 'day' | 'week' | 'month'
const HOURS: Record<Period, number> = { day: 24, week: 7 * 24, month: 30 * 24 }

const STATUS_ICON = {
  ok: CircleCheck,
  warn: TriangleAlert,
  critical: CircleAlert,
  unknown: CircleHelp,
} as const

const num = (value: unknown): number | null => (typeof value === 'number' ? value : null)

// ── Rezervuar tanlash ───────────────────────────────────────────────────────

function TankCard({
  tank,
  fuel,
  selected,
  onSelect,
}: {
  tank: Tank
  fuel: TankFuel | undefined
  selected: boolean
  onSelect: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const status = worstStatus(tank.checks)
  const Icon = STATUS_ICON[status]
  const { state } = tank
  const height = (fraction: number) => levelFromFraction(tank.shape, fraction)
  return (
    <button
      type="button"
      className={cn('card tk-card', status, selected && 'on', !tank.isActive && 'off')}
      aria-pressed={selected}
      onClick={onSelect}
    >
      <TankScheme
        shape={tank.shape}
        level={height((state.volume ?? 0) / tank.capacity)}
        water={(state.water ?? 0) / (tank.heightMm ?? 2000)}
        min={height(tank.minPercent / 100)}
        color={seriesColor(fuel?.colorSlot ?? 1)}
        label=""
      />
      <span className="tk-card-main">
        <span className="tk-card-name">
          <strong>{tank.name}</strong>
          <Icon className="tk-status" aria-label={t(`tank.status.${status}`)} />
        </span>
        <span className="muted sm">
          {tank.isActive ? fuel?.name[language] : t('tank.inactive')}
        </span>
        <span className="tk-card-value">
          {state.percent === null ? '—' : `${formatNumber(state.percent, 1)}%`}
          <small>
            {state.volume !== null && fuel
              ? formatQuantity(state.volume, fuel.unit, language)
              : t('tank.notMeasured')}
          </small>
        </span>
      </span>
    </button>
  )
}

// ── Tekshiruvlar ────────────────────────────────────────────────────────────

/** Tekshiruv natijasi bitta qisqa gapda */
function useCheckText(fuel: TankFuel | undefined) {
  const { t } = useTranslation()
  const ago = useTimeAgo()
  const language = useLanguage()
  const unit = fuel ? formatUnit(fuel.unit, language) : ''
  const signed = (value: number) =>
    `${value < 0 ? '−' : '+'}${formatNumber(Math.abs(value))} ${unit}`
  return ({ code, status, params: p }: TankCheck): string => {
    if (status === 'unknown') return t(`tank.check.${code}.unknown`)
    const value = (key: string) => formatNumber(num(p[key]) ?? 0, 1)
    switch (code) {
      case 'data':
        return t(p.mode === 'device' ? 'tank.check.data.device' : 'tank.check.data.manual', {
          ago: ago(typeof p.since === 'string' ? p.since : null),
        })
      case 'level':
        return t('tank.check.level.text', {
          percent: value('percent'),
          min: value('min'),
          max: value('max'),
        })
      case 'pressure':
        return t('tank.check.pressure.text', {
          pressure: value('pressure'),
          min: num(p.min) === null ? '0' : value('min'),
          max: num(p.max) === null ? '…' : value('max'),
        })
      case 'temperature':
        return t('tank.check.temperature.text', { temperature: value('temperature') })
      case 'water':
        return t('tank.check.water.text', { water: value('water') })
      case 'balance':
        return t('tank.check.balance.text', { diff: signed(num(p.diff) ?? 0) })
      case 'book':
        return t('tank.check.book.text', { diff: signed(num(p.diff) ?? 0) })
      case 'refill':
        return num(p.count)
          ? t('tank.check.refill.text', { count: num(p.count) ?? 0 })
          : t('tank.check.refill.none')
      case 'inspection':
        return (num(p.days) ?? 0) < 0
          ? t('tank.check.inspection.late', { days: Math.abs(num(p.days) ?? 0) })
          : t('tank.check.inspection.text', { days: num(p.days) ?? 0 })
    }
  }
}

function Checks({ tank, fuel }: { tank: Tank; fuel: TankFuel | undefined }) {
  const { t } = useTranslation()
  const text = useCheckText(fuel)
  return (
    <ul className="tk-checks">
      {tank.checks.map((check) => {
        const Icon = STATUS_ICON[check.status]
        return (
          <li key={check.code} className={check.status}>
            <Icon aria-label={t(`tank.status.${check.status}`)} />
            <span>
              <strong>{t(`tank.check.${check.code}.name`)}</strong>
              <span className="muted sm">{text(check)}</span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

function Health({ checks }: { checks: readonly TankCheck[] }) {
  const { t } = useTranslation()
  const score = healthScore(checks)
  const status: CheckStatus = worstStatus(checks)
  const tone = score === null ? 'unknown' : status
  return (
    <div className={cn('tk-health', tone)}>
      <svg viewBox="0 0 80 80" role="img" aria-label={t('tank.health.label', { n: score ?? '—' })}>
        <circle cx="40" cy="40" r="34" className="track" />
        <circle
          cx="40"
          cy="40"
          r="34"
          className="value"
          pathLength={100}
          strokeDasharray={`${score ?? 0} 100`}
        />
        <text x="40" y="46" textAnchor="middle">
          {score ?? '—'}
        </text>
      </svg>
      <div>
        <strong>{t(`tank.health.${tone}`)}</strong>
        <p className="muted sm">{t('tank.health.sub')}</p>
      </div>
    </div>
  )
}

// ── Ma'lumotlar ─────────────────────────────────────────────────────────────

function Facts({ tank, fuel }: { tank: Tank; fuel: TankFuel | undefined }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const ago = useTimeAgo()
  const { state } = tank
  const qty = (value: number | null) =>
    value === null ? '—' : fuel ? formatQuantity(value, fuel.unit, language) : formatNumber(value)
  // Necha soatga yetadi: sensor bo'lsa — hozirgi sarf bo'yicha
  const hours =
    state.volume !== null && state.ratePerHour && state.ratePerHour > 0
      ? state.volume / state.ratePerHour
      : null
  const room =
    state.volume === null
      ? null
      : Math.max(0, (tank.capacity * tank.maxPercent) / 100 - state.volume)
  const shared = (fuel?.tanks ?? 0) > 1
  const rows: [string, string, string?][] = [
    [
      t('tank.facts.volume'),
      qty(state.volume),
      state.liveBase === 'book'
        ? t('tank.facts.fromBook')
        : state.soldSince !== null
          ? t('tank.facts.liveHint')
          : state.volumeAt
            ? ago(state.volumeAt)
            : undefined,
    ],
    [
      t('tank.facts.measured'),
      qty(state.measured),
      state.volumeAt ? ago(state.volumeAt) : t('tank.facts.neverMeasured'),
    ],
    ...(state.soldSince !== null
      ? ([
          [
            t('tank.facts.sinceMeasure'),
            `−${qty(state.soldSince)}`,
            (state.cameSince ?? 0) > 0
              ? t('tank.facts.sinceCame', { value: qty(state.cameSince) })
              : t('tank.facts.sinceSold'),
          ],
        ] satisfies [string, string, string?][])
      : []),
    [t('tank.facts.capacity'), qty(tank.capacity)],
    [t('tank.facts.room'), qty(room), t('tank.facts.roomHint')],
    [
      t('tank.facts.rate'),
      state.ratePerHour === null
        ? '—'
        : t('tank.perHour', {
            value: formatNumber(state.ratePerHour),
            unit: fuel ? formatUnit(fuel.unit, language) : '',
          }),
      hours !== null ? t('tank.facts.hours', { n: formatNumber(hours) }) : undefined,
    ],
    [
      t('tank.facts.daysLeft'),
      fuel?.daysLeft == null ? '—' : t('tank.facts.days', { n: formatNumber(fuel.daysLeft, 1) }),
      fuel ? t('tank.facts.perDay', { value: qty(fuel.perDay) }) : undefined,
    ],
    [
      t('tank.facts.soldToday'),
      qty(fuel?.soldToday ?? null),
      shared ? t('tank.facts.allTanks') : undefined,
    ],
    [
      t('tank.facts.cameToday'),
      qty(fuel?.cameToday ?? null),
      shared ? t('tank.facts.allTanks') : undefined,
    ],
    [t('tank.facts.book'), qty(fuel?.book ?? null), shared ? t('tank.facts.allTanks') : undefined],
  ]
  return (
    <>
      {state.liveShort ? (
        <div className="alert" style={{ marginBottom: 10 }}>
          {t('tank.facts.short')}
        </div>
      ) : null}
      <dl className="tk-facts">
        {rows.map(([name, value, hint]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>
              {value}
              {hint ? <small>{hint}</small> : null}
            </dd>
          </div>
        ))}
      </dl>
    </>
  )
}

function Sensor({ tank, canConnect }: { tank: Tank; canConnect: boolean }) {
  const { t } = useTranslation()
  const ago = useTimeAgo()
  const status = tank.checks.find((check) => check.code === 'data')?.status ?? 'unknown'
  const { hasDevice, deviceLastSeenAt } = tank.state
  return (
    <div className={cn('tk-sensor', hasDevice ? status : 'unknown')}>
      <Cpu aria-hidden="true" />
      <span>
        {!hasDevice
          ? t('tank.sensor.none')
          : deviceLastSeenAt
            ? t(status === 'ok' ? 'tank.sensor.online' : 'tank.sensor.silent', {
                ago: ago(deviceLastSeenAt),
              })
            : t('tank.sensor.waiting')}
      </span>
      {canConnect && !hasDevice ? (
        <Link className="link-btn" to={`${adminPath('devices')}?tab=tanks`}>
          {t('tank.sensor.connect')}
        </Link>
      ) : null}
    </div>
  )
}

// ── Grafik va o'lchovlar ────────────────────────────────────────────────────

function History({
  tank,
  fuel,
  metric,
  onMetric,
}: {
  tank: Tank
  fuel: TankFuel | undefined
  metric: TankMetric
  onMetric: (metric: TankMetric) => void
}) {
  const { t } = useTranslation()
  const [period, setPeriod] = useState<Period>('day')
  const now = useNow(5 * 60_000)
  const range = useMemo(
    () => ({
      start: new Date(now.getTime() - HOURS[period] * 3_600_000).toISOString(),
      end: new Date(now.getTime() + 5 * 60_000).toISOString(),
    }),
    [now, period],
  )
  const history = useTankHistory(tank.id, range)
  const metrics: TankMetric[] =
    tank.shape === 'cascade'
      ? ['volume', 'pressure', 'temperature']
      : ['volume', 'pressure', 'temperature', 'water']
  const shown = metrics.includes(metric) ? metric : 'volume'
  return (
    <section className="card">
      <SectionHead
        title={t('tank.chart.title')}
        sub={tank.name}
        actions={
          <Seg<Period>
            label={t('tank.chart.period')}
            value={period}
            onChange={setPeriod}
            options={[
              { value: 'day', label: t('tank.chart.day') },
              { value: 'week', label: t('tank.chart.week') },
              { value: 'month', label: t('tank.chart.month') },
            ]}
          />
        }
      />
      <Tabs<TankMetric>
        label={t('tank.chart.title')}
        value={shown}
        onChange={onMetric}
        options={metrics.map((value) => ({ value, label: t(`tank.metric.${value}`) }))}
      />
      {history.isPending ? (
        <Skel height={260} />
      ) : history.isError ? (
        <div className="alert">{t(`errors.${toAppError(history.error).code}`)}</div>
      ) : (
        <TankChart tank={tank} fuel={fuel} metric={shown} points={history.data} range={range} />
      )}
    </section>
  )
}

function Readings({ tank, fuel }: { tank: Tank; fuel: TankFuel | undefined }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const profile = useCurrentProfile()
  const now = useNow(60_000)
  const [source, setSource] = useState<'manual' | 'device'>(
    tank.state.volumeSource === 'device' ? 'device' : 'manual',
  )
  const [limit, setLimit] = useState(10)
  const [deleting, setDeleting] = useState<TankReading | null>(null)
  const readings = useTankReadings(tank.id, source)
  const remove = useDeleteTankReading()
  const rows = readings.data ?? []
  /** Bazadagi qoida bilan bir xil: o'zinikini bir soat ichida, "o'zgartirish" ruxsati bilan — doim */
  const canDelete = (row: TankReading) =>
    profile.role === 'admin' ||
    (row.source === 'manual' &&
      (can(profile, 'fuel', 'edit') ||
        (row.createdBy === profile.id &&
          now.getTime() - new Date(row.createdAt).getTime() < 3_600_000)))
  const cell = (value: number | null, unit: string, digits = 1) =>
    value === null ? '—' : `${formatNumber(value, digits)} ${unit}`

  return (
    <section className="card">
      <SectionHead
        title={t('tank.readings.title')}
        sub={t('tank.readings.sub')}
        actions={
          <Seg<'manual' | 'device'>
            label={t('tank.readings.source')}
            value={source}
            onChange={setSource}
            options={[
              { value: 'manual', label: t('tank.readings.manual') },
              { value: 'device', label: t('tank.readings.device') },
            ]}
          />
        }
      />
      {readings.isPending ? (
        <Skel height={160} />
      ) : readings.isError ? (
        <div className="alert">{t(`errors.${toAppError(readings.error).code}`)}</div>
      ) : rows.length === 0 ? (
        <p className="muted">{t(`tank.readings.empty.${source}`)}</p>
      ) : (
        <div className="table-wrap">
          <table className="tbl" style={{ minWidth: 760 }}>
            <thead>
              <tr>
                <th>{t('admin.f.when')}</th>
                <th className="right">{t('tank.metric.volume')}</th>
                <th className="right">{t('tank.readings.level')}</th>
                <th className="right">{t('tank.metric.pressure')}</th>
                <th className="right">{t('tank.metric.temperature')}</th>
                <th className="right">{t('tank.metric.water')}</th>
                <th>{source === 'manual' ? t('tank.readings.who') : t('tank.form.note')}</th>
                <th aria-label={t('common.actions')} />
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((row) => (
                <tr key={row.id}>
                  <td className="nowrap">{formatDateTime(new Date(row.recordedAt), language)}</td>
                  <td className="right num nowrap">
                    <strong>
                      {row.volume !== null && fuel
                        ? formatQuantity(row.volume, fuel.unit, language)
                        : '—'}
                    </strong>
                  </td>
                  <td className="right num nowrap">{cell(row.levelMm, t('tank.mm'), 0)}</td>
                  <td className="right num nowrap">
                    {cell(row.pressure, t('kolonka.unit.pressure'))}
                  </td>
                  <td className="right num nowrap">{cell(row.temperature, '°C')}</td>
                  <td className="right num nowrap">{cell(row.waterMm, t('tank.mm'))}</td>
                  <td>
                    {row.createdByName ?? (source === 'manual' ? '—' : null)}
                    {row.note ? <div className="muted sm">{row.note}</div> : null}
                  </td>
                  <td className="right">
                    {canDelete(row) ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-danger btn-icon"
                        onClick={() => setDeleting(row)}
                        aria-label={t('common.delete')}
                      >
                        <Trash2 aria-hidden="true" />
                      </button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > limit ? (
        <button type="button" className="btn btn-sm tk-more" onClick={() => setLimit(limit + 30)}>
          {t('tank.readings.more', { n: rows.length - limit })}
        </button>
      ) : null}
      <ReasonModal
        open={deleting !== null}
        title={t('tank.readings.deleteTitle')}
        sub={t('tank.readings.deleteBody')}
        confirmLabel={t('void.confirm')}
        danger
        pending={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={(reason) =>
          deleting &&
          remove.mutate(
            { id: deleting.id, reason },
            {
              onSuccess: () => {
                setDeleting(null)
                toast(t('void.done'))
              },
              onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
            },
          )
        }
      />
    </section>
  )
}

// ── Sensor topgan qabul ─────────────────────────────────────────────────────

function RefillBanner({
  refill,
  tank,
  fuel,
  deliveriesPath,
  canRecord,
}: {
  refill: TankRefill
  tank: Tank | undefined
  fuel: TankFuel | undefined
  deliveriesPath: string
  canRecord: boolean
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const ago = useTimeAgo()
  const dismiss = useDismissRefill()
  const [confirm, setConfirm] = useState(false)
  const quantity = fuel
    ? formatQuantity(refill.quantity, fuel.unit, language)
    : formatNumber(refill.quantity)
  const filling = refill.status === 'filling'
  return (
    <div className={cn('alert tk-refill', filling ? 'info' : 'warn')}>
      <Truck aria-hidden="true" />
      <div>
        <strong>
          {t(filling ? 'tank.refill.filling' : 'tank.refill.pending', {
            tank: tank?.name ?? '',
            quantity,
          })}
        </strong>
        <div className="sm">
          {t('tank.refill.detail', {
            before: formatNumber(refill.volumeBefore),
            after: formatNumber(refill.volumeAfter),
            ago: ago(refill.finishedAt),
          })}
        </div>
      </div>
      {!filling && canRecord ? (
        <div className="btn-row">
          <Link
            className="btn btn-primary btn-sm"
            to={deliveriesPath}
            state={{ prefill: refillPrefill(refill, tank) }}
          >
            {t('tank.refill.accept')}
          </Link>
          <button type="button" className="btn btn-sm" onClick={() => setConfirm(true)}>
            {t('tank.refill.dismiss')}
          </button>
        </div>
      ) : null}
      <ConfirmModal
        open={confirm}
        title={t('tank.refill.dismissTitle')}
        body={t('tank.refill.dismissBody', { quantity })}
        confirmLabel={t('tank.refill.dismiss')}
        pending={dismiss.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={() =>
          dismiss.mutate(refill.id, {
            onSuccess: () => {
              setConfirm(false)
              toast(t('tank.refill.dismissed'))
            },
            onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
          })
        }
      />
    </div>
  )
}

// ── AI ──────────────────────────────────────────────────────────────────────

/** Kalit, pul yoki model xatosi — AI sahifasidagi matn bilan */
const ENGINE_ERRORS = ['AI_KEY_INVALID', 'AI_NO_CREDIT', 'AI_MODEL_INVALID'] as const
const AI_ERRORS = [
  'AI_NOT_CONFIGURED',
  'AI_TANK_LIMIT',
  'TANKS_EMPTY',
  'AI_BUSY',
  'AI_FAILED',
  'AI_REFUSED',
] as const

function AlertRow({ alert }: { alert: TankAlert }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const ago = useTimeAgo()
  const { title, body } = useAlertText()(alert)
  const Icon =
    alert.severity === 'critical' ? CircleAlert : alert.severity === 'warn' ? TriangleAlert : Info
  return (
    <li className={`ai-alert ${alert.severity}`}>
      <span className="ai-alert-ico" aria-hidden="true">
        <Icon />
      </span>
      <div className="ai-alert-main">
        <div className="ai-alert-head">
          <strong>{title}</strong>
        </div>
        <p className="ai-alert-body">{body}</p>
        {alert.explanation ? (
          <div className="ai-explain">
            <Sparkles aria-hidden="true" />
            <p>{alert.explanation[language]}</p>
          </div>
        ) : null}
        <div className="ai-alert-foot muted sm">
          {t('ai.since', { ago: ago(alert.firstSeenAt) })}
        </div>
      </div>
    </li>
  )
}

function AiControl({ data }: { data: TankOverview }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const ago = useTimeAgo()
  const ai = useRunTankAi()
  const { report, alerts } = data
  const text = report?.[language]

  function run() {
    ai.mutate(undefined, {
      onSuccess: (result) => {
        if (result.ok) return toast(t('tank.ai.done'))
        const engine = ENGINE_ERRORS.find((item) => item === result.error)
        if (engine) return toast(t(`ai.analyze.${engine}`), true)
        const code = AI_ERRORS.find((item) => item === result.error) ?? 'AI_FAILED'
        toast(t(`tank.ai.errors.${code}`), true)
      },
      onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
    })
  }

  return (
    <section className="card tk-ai">
      <SectionHead
        title={
          <>
            <Sparkles aria-hidden="true" /> {t('tank.ai.title')}
          </>
        }
        sub={t('tank.ai.sub')}
        actions={
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={run}
            disabled={ai.isPending}
          >
            {ai.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles aria-hidden="true" />
            )}
            {t(ai.isPending ? 'tank.ai.running' : 'tank.ai.run')}
          </button>
        }
      />
      <div className="tk-ai-grid">
        <div>
          <h3>{t('tank.ai.alerts', { n: alerts.length })}</h3>
          {alerts.length === 0 ? (
            <p className="tk-ai-clean">
              <CircleCheck aria-hidden="true" />
              {t('tank.ai.noAlerts')}
            </p>
          ) : (
            <ul className="ai-alerts">
              {alerts.map((alert) => (
                <AlertRow key={alert.id} alert={alert} />
              ))}
            </ul>
          )}
        </div>
        <div>
          <h3>{t('tank.ai.report')}</h3>
          {report && text ? (
            <article className={cn('tk-report', report.status)}>
              <strong>{text.title}</strong>
              <p>{text.summary}</p>
              <ul className="tk-checks">
                {text.findings.map((finding) => {
                  const Icon = STATUS_ICON[finding.status]
                  return (
                    <li key={finding.title + finding.text} className={finding.status}>
                      <Icon aria-label={t(`tank.status.${finding.status}`)} />
                      <span>
                        <strong>{finding.title}</strong>
                        <span className="sm">{finding.text}</span>
                      </span>
                    </li>
                  )
                })}
              </ul>
              {text.actions.length > 0 ? (
                <>
                  <strong>{t('tank.ai.actions')}</strong>
                  <ol>
                    {text.actions.map((action) => (
                      <li key={action}>{action}</li>
                    ))}
                  </ol>
                </>
              ) : null}
              <p className="muted sm">
                {t('tank.ai.written', { ago: ago(report.createdAt) })}
                {report.createdByName ? ` · ${report.createdByName}` : ''}
              </p>
            </article>
          ) : (
            <p className="muted">{t('tank.ai.noReport')}</p>
          )}
        </div>
      </div>
    </section>
  )
}

// ── Sahifa ──────────────────────────────────────────────────────────────────

/**
 * Rezervuar paneli: kassir, ega, boshqa yoqilg'i xodimlari va admin uchun bitta sahifa.
 * Tugmalar ruxsatga qarab: o'lchov — "qo'shish", sozlash — "o'zgartirish", o'chirish — "o'chirish".
 */
export function RezervuarPage({ admin = false }: { admin?: boolean }) {
  const { t } = useTranslation()
  const toast = useToast()
  const profile = useCurrentProfile()
  const overview = useTankOverview()
  const checks = useRunTankChecks()
  const remove = useDeleteTank()
  const asked = (useLocation().state as { tank?: string } | null)?.tank ?? null
  const [selected, setSelected] = useState<string | null>(asked)
  const [metric, setMetric] = useState<TankMetric>('volume')
  const [form, setForm] = useState<{ tank: Tank | null } | null>(null)
  const [measuring, setMeasuring] = useState(false)
  const [deleting, setDeleting] = useState<Tank | null>(null)

  const data = overview.data
  const tanks = data?.tanks ?? []
  const fuels = data?.fuels ?? []
  const tank = tanks.find((item) => item.id === selected) ?? tanks[0]
  const fuel = fuels.find((item) => item.id === tank?.fuelId)
  const canRecord = can(profile, 'fuel', 'create')
  const canSetup = can(profile, 'fuel', 'edit')
  const canRemove = can(profile, 'fuel', 'delete')
  const canConnect =
    profile.role === 'admin' && adminItemsFor(profile).some((item) => item.key === 'devices')
  const deliveriesPath = admin ? adminPath('deliveries') : getNavItem('qabul').path
  const active = tanks.filter((item) => item.isActive)

  const fail = (error: unknown) => toast(t(`errors.${toAppError(error).code}`), true)

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c5)' } as CSSProperties}>
          <div className="res-ico">
            <Container aria-hidden="true" />
          </div>
          <div>
            {admin ? <div className="eyebrow">{t('admin.title')}</div> : null}
            <h1>{t('nav.rezervuar')}</h1>
            <p>{t('tank.sub')}</p>
          </div>
        </div>
        <div className="btn-row">
          {active.length > 0 ? (
            <button
              type="button"
              className="btn"
              disabled={checks.isPending}
              onClick={() =>
                checks.mutate(undefined, {
                  onSuccess: () => toast(t('tank.checked')),
                  onError: fail,
                })
              }
            >
              {checks.isPending ? (
                <LoaderCircle className="animate-spin" aria-hidden="true" />
              ) : (
                <ScanSearch aria-hidden="true" />
              )}
              {t('tank.checkNow')}
            </button>
          ) : null}
          {canSetup ? (
            <button
              type="button"
              className="btn"
              onClick={() => setForm({ tank: null })}
              disabled={fuels.length === 0}
            >
              <Plus aria-hidden="true" />
              {t('tank.add')}
            </button>
          ) : null}
          {canRecord && tank?.isActive ? (
            <Link className="btn" to={deliveriesPath} state={{ prefill: tankPrefill(tank) }}>
              <Truck aria-hidden="true" />
              {t('tank.receive')}
            </Link>
          ) : null}
          {canRecord && active.length > 0 ? (
            <button type="button" className="btn btn-primary" onClick={() => setMeasuring(true)}>
              <Ruler aria-hidden="true" />
              {t('tank.measure')}
            </button>
          ) : null}
        </div>
      </div>

      {overview.isPending ? (
        <Skel height={420} />
      ) : overview.isError ? (
        <div className="alert">{t(`errors.${toAppError(overview.error).code}`)}</div>
      ) : !tank || !data ? (
        <div className="card empty-state">
          <Container aria-hidden="true" />
          <h2>{t('tank.empty.title')}</h2>
          <p className="muted">
            {t(
              fuels.length === 0
                ? 'tank.empty.noFuel'
                : canSetup
                  ? 'tank.empty.add'
                  : 'tank.empty.ask',
            )}
          </p>
        </div>
      ) : (
        <>
          {data.refills.map((refill) => {
            const own = tanks.find((item) => item.id === refill.tankId)
            return (
              <RefillBanner
                key={refill.id}
                refill={refill}
                tank={own}
                fuel={fuels.find((item) => item.id === own?.fuelId)}
                deliveriesPath={deliveriesPath}
                canRecord={canRecord}
              />
            )
          })}

          <div className="tk-cards">
            {tanks.map((item) => (
              <TankCard
                key={item.id}
                tank={item}
                fuel={fuels.find((row) => row.id === item.fuelId)}
                selected={item.id === tank.id}
                onSelect={() => setSelected(item.id)}
              />
            ))}
          </div>

          <div className="tk-main">
            <section className="card tk-stage">
              <SectionHead
                title={tank.name}
                sub={`${t(`tank.shape.${tank.shape}`)} · ${t(`tank.placement.${tank.placement}`)}`}
                actions={
                  canSetup || canRemove ? (
                    <div className="actions">
                      {canSetup ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setForm({ tank })}
                        >
                          <Pencil aria-hidden="true" />
                          {t('tank.setup')}
                        </button>
                      ) : null}
                      {canRemove ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-danger btn-icon"
                          onClick={() => setDeleting(tank)}
                          aria-label={`${t('common.delete')}: ${tank.name}`}
                        >
                          <Trash2 aria-hidden="true" />
                        </button>
                      ) : null}
                    </div>
                  ) : undefined
                }
              />
              <Tank3D
                tank={tank}
                fuel={fuel}
                filling={data.refills.some(
                  (refill) => refill.tankId === tank.id && refill.status === 'filling',
                )}
                metric={metric}
                onMetric={setMetric}
              />
              <Sensor tank={tank} canConnect={canConnect} />
            </section>
            <section className="card tk-info">
              <Health checks={tank.checks} />
              <Facts tank={tank} fuel={fuel} />
            </section>
          </div>

          <div className="tk-main">
            <History tank={tank} fuel={fuel} metric={metric} onMetric={setMetric} />
            <section className="card">
              <SectionHead title={t('tank.check.title')} sub={t('tank.check.sub')} />
              <Checks tank={tank} fuel={fuel} />
            </section>
          </div>

          <AiControl data={data} />
          <Readings key={tank.id} tank={tank} fuel={fuel} />
        </>
      )}

      {form ? <TankModal tank={form.tank} fuels={fuels} onClose={() => setForm(null)} /> : null}
      {measuring && tank ? (
        <ReadingModal
          tanks={active}
          fuels={fuels}
          tankId={tank.id}
          onClose={() => setMeasuring(false)}
        />
      ) : null}
      <ConfirmModal
        open={deleting !== null}
        title={t('tank.deleteTitle')}
        body={t('tank.deleteBody', { name: deleting?.name ?? '' })}
        confirmLabel={t('common.delete')}
        danger
        pending={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() =>
          deleting &&
          remove.mutate(deleting.id, {
            onSuccess: () => {
              setDeleting(null)
              setSelected(null)
              toast(t('admin.crud.deleted'))
            },
            onError: fail,
          })
        }
      />
    </div>
  )
}
