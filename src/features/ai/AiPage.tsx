import {
  BellRing,
  Bot,
  Car,
  CheckCheck,
  CircleAlert,
  CircleCheck,
  CircleGauge,
  Info,
  LoaderCircle,
  PlugZap,
  ScanSearch,
  Search,
  Settings2,
  Sparkles,
  Thermometer,
  TriangleAlert,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'
import { useId, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { adminItemsFor, adminPath } from '@/features/admin/admin-nav'
import { Seg, Skel, Tabs } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useTimeAgo } from '@/features/customer/hooks'
import { KindBadge, Money } from '@/features/panels/components/shared'
import { useLanguage } from '@/i18n/useLanguage'
import { AiChat } from './AiChat'
import {
  formatDateTime,
  formatTime,
  getTashkentDayRange,
  getTashkentLastDaysRange,
} from '@/lib/dates'
import { AI_TASK_ERRORS } from '@/lib/ai-task'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatPlate } from '@/lib/format'
import { useDebouncedValue } from '@/lib/useDebouncedValue'
import { useNow } from '@/lib/useNow'
import './ai.css'
import { useAlertText } from './alertText'
import {
  useAcknowledgeAlert,
  useAiAlerts,
  useAiEngines,
  useAiSnapshot,
  useAiSummary,
  useAnalyzeNow,
  useCameraVisits,
  useRunChecks,
  useTestAiEngines,
} from './queries'
import {
  type AiAlert,
  type AiEngineInfo,
  type AiSnapshot,
  type AlertSeverity,
  type DayProfit,
} from './types'

type Tab = 'overview' | 'ask' | 'cars'
type AlertFilter = 'active' | 'resolved'
type Range = 'today' | 'week' | 'month'

const SEVERITY_ORDER: Record<AlertSeverity, number> = { critical: 0, warn: 1, info: 2 }

const SEVERITY_ICON = {
  critical: CircleAlert,
  warn: TriangleAlert,
  info: Info,
} as const

function AlertItem({ alert, canAck }: { alert: AiAlert; canAck: boolean }) {
  const { t } = useTranslation()
  const toast = useToast()
  const language = useLanguage()
  const ago = useTimeAgo()
  const text = useAlertText()
  const ack = useAcknowledgeAlert()
  const { title, body } = text(alert)
  const Icon = alert.resolvedAt ? CircleCheck : SEVERITY_ICON[alert.severity]
  return (
    <li className={`ai-alert ${alert.resolvedAt ? 'resolved' : alert.severity}`}>
      <span className="ai-alert-ico" aria-hidden="true">
        <Icon />
      </span>
      <div className="ai-alert-main">
        <div className="ai-alert-head">
          <strong>{title}</strong>
          <span className={`badge ${severityBadge(alert)}`}>
            {alert.resolvedAt ? t('ai.resolved') : t(`ai.severity.${alert.severity}`)}
          </span>
        </div>
        <p className="ai-alert-body">{body}</p>
        {alert.explanation ? (
          <div className="ai-explain">
            <Sparkles aria-hidden="true" />
            <p>{alert.explanation[language]}</p>
          </div>
        ) : null}
        <div className="ai-alert-foot muted sm">
          <span>
            {alert.resolvedAt
              ? t('ai.resolvedAgo', { ago: ago(alert.resolvedAt) })
              : t('ai.since', { ago: ago(alert.firstSeenAt) })}
          </span>
          {alert.acknowledgedAt && !alert.resolvedAt ? (
            <span className="ai-acked">
              <CheckCheck aria-hidden="true" />
              {t('ai.acked')}
            </span>
          ) : null}
          {canAck && !alert.resolvedAt && !alert.acknowledgedAt ? (
            <button
              type="button"
              className="btn btn-sm"
              disabled={ack.isPending}
              onClick={() =>
                ack.mutate(alert.id, {
                  onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
                })
              }
            >
              <CheckCheck aria-hidden="true" />
              {t('ai.ack')}
            </button>
          ) : null}
        </div>
      </div>
    </li>
  )
}

function severityBadge(alert: AiAlert): string {
  if (alert.resolvedAt) return 'badge-ok'
  return alert.severity === 'critical'
    ? 'badge-bad'
    : alert.severity === 'warn'
      ? 'badge-warn'
      : 'badge-info'
}

// ── Umumiy ko'rinish ────────────────────────────────────────────────────────

function ProfitCard({ snapshot }: { snapshot: AiSnapshot }) {
  const { t } = useTranslation()
  const rows: { key: keyof DayProfit; sign: string }[] = [
    { key: 'revenue', sign: '' },
    { key: 'cost', sign: '−' },
    { key: 'income', sign: '+' },
    { key: 'expense', sign: '−' },
  ]
  const profit = snapshot.profit
  const prev = snapshot.profitPrev
  return (
    <div className="card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('ai.profit.title')}</h2>
          <div className="muted sm">{t('ai.profit.sub')}</div>
        </div>
      </div>
      {profit ? (
        <dl className="ai-ledger">
          {rows.map((row) => (
            <div key={row.key}>
              <dt>{t(`ai.profit.${row.key}`)}</dt>
              <dd>
                {profit[row.key] === null ? (
                  <span className="muted">{t('ai.profit.unknownCost')}</span>
                ) : (
                  <>
                    {row.sign ? <span className="muted">{row.sign} </span> : null}
                    <Money value={profit[row.key] as number} />
                  </>
                )}
              </dd>
            </div>
          ))}
          <div className="ai-ledger-total">
            <dt>{t('ai.profit.profit')}</dt>
            <dd className={profit.profit !== null && profit.profit < 0 ? 'neg' : 'pos'}>
              {profit.profit === null ? '—' : <Money value={profit.profit} strong />}
            </dd>
          </div>
          {prev && prev.profit !== null ? (
            <div className="ai-ledger-prev">
              <dt>{t('ai.profit.yesterday')}</dt>
              <dd>
                <Money value={prev.profit} />
              </dd>
            </div>
          ) : null}
        </dl>
      ) : (
        <div className="empty">{t('ai.noData')}</div>
      )}
    </div>
  )
}

function PumpsCard({ snapshot }: { snapshot: AiSnapshot }) {
  const { t } = useTranslation()
  const ago = useTimeAgo()
  const bar = (value: number | null) => (value === null ? '—' : formatNumber(value, 1))
  return (
    <div className="card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('ai.pumps.title')}</h2>
          <div className="muted sm">{t('ai.pumps.sub')}</div>
        </div>
      </div>
      {snapshot.pumps.length === 0 ? (
        <div className="empty">{t('ai.pumps.empty')}</div>
      ) : (
        <ul className="ai-pumps">
          {snapshot.pumps.map((pump) => {
            const pressure = pump.pressure
            const used =
              pressure && pressure.first !== null && pressure.last !== null
                ? pressure.first - pressure.last
                : null
            const real =
              pressure && pressure.firstAt15 !== null && pressure.lastAt15 !== null
                ? pressure.firstAt15 - pressure.lastAt15
                : null
            const gap =
              pump.deviceVolume !== null && pump.kassaQuantity !== null
                ? pump.deviceVolume - pump.kassaQuantity
                : null
            return (
              <li key={pump.name}>
                <div className="ai-pump-head">
                  <CircleGauge aria-hidden="true" />
                  <strong>{pump.name}</strong>
                  <span
                    className={`badge ${pump.deviceConnected ? (pump.deviceLastSeenAt ? 'badge-ok' : 'badge-warn') : ''}`}
                  >
                    {pump.deviceConnected
                      ? t('ai.pumps.device', { ago: ago(pump.deviceLastSeenAt) })
                      : t('ai.pumps.noDevice')}
                  </span>
                </div>
                {pressure ? (
                  <div className="ai-pump-pressure">
                    <span>
                      {t('ai.pumps.pressure', {
                        first: bar(pressure.first),
                        last: bar(pressure.last),
                      })}
                    </span>
                    {used !== null ? (
                      <span className="num">{t('ai.pumps.used', { value: bar(used) })}</span>
                    ) : null}
                    {real !== null ? (
                      <span className="muted sm">{t('ai.pumps.real', { value: bar(real) })}</span>
                    ) : null}
                  </div>
                ) : (
                  <div className="muted sm">{t('ai.pumps.noPressure')}</div>
                )}
                <div className="ai-pump-volume muted sm">
                  {t('ai.pumps.volume', {
                    device: pump.deviceVolume === null ? '—' : formatNumber(pump.deviceVolume, 1),
                    kassa: pump.kassaQuantity === null ? '—' : formatNumber(pump.kassaQuantity, 1),
                  })}
                  {gap !== null && Math.abs(gap) >= 0.05 ? (
                    <strong className={Math.abs(gap) > 5 ? 'neg' : ''}>
                      {' '}
                      ({gap > 0 ? '+' : '−'}
                      {formatNumber(Math.abs(gap), 1)})
                    </strong>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}

function TerminalCheckCard({ snapshot }: { snapshot: AiSnapshot }) {
  const { t } = useTranslation()
  return (
    <div className="card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('ai.terminal.title')}</h2>
          <div className="muted sm">{t('ai.terminal.sub')}</div>
        </div>
      </div>
      {snapshot.terminal.length === 0 ? (
        <div className="empty">{t('ai.terminal.empty')}</div>
      ) : (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th>{t('panels.terminal.kind')}</th>
                <th className="right">{t('ai.terminal.manual')}</th>
                <th className="right">{t('ai.terminal.auto')}</th>
                <th className="right">{t('ai.terminal.diff')}</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.terminal.map((row) => {
                const diff = row.autoCount > 0 ? row.autoIn - row.manualIn : null
                return (
                  <tr key={`${row.day}-${row.kind}`}>
                    <td>
                      <KindBadge kind={row.kind} />
                    </td>
                    <td className="right">
                      <Money value={row.manualIn} />
                    </td>
                    <td className="right">
                      {row.autoCount > 0 ? (
                        <Money value={row.autoIn} />
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td className="right">
                      {diff === null ? (
                        <span className="muted">{t('ai.terminal.noAuto')}</span>
                      ) : diff === 0 ? (
                        <span className="badge badge-ok">{t('ai.terminal.match')}</span>
                      ) : (
                        <strong className="num neg">
                          {diff > 0 ? '+' : '−'}
                          {formatNumber(Math.abs(diff))}
                        </strong>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/** AI xatosi → tushunarli matn (aiTask.*) */
function engineError(code: string | null) {
  const known = code === 'AI_RATE_LIMIT' ? 'AI_BUSY' : code
  return AI_TASK_ERRORS.find((item) => item === known) ?? 'AI_FAILED'
}

function EngineRow({ engine }: { engine: AiEngineInfo }) {
  const { t } = useTranslation()
  return (
    <li className={`ai-engine-row${engine.ok === false ? 'bad' : ''}`}>
      <span className={`ai-engine-ico ${engine.provider}`} aria-hidden="true">
        {engine.provider === 'openai' ? <Bot /> : <Sparkles />}
      </span>
      <div className="ai-engine-main">
        <div className="ai-engine-head">
          <strong>{t(`ai.engine.provider.${engine.provider}`)}</strong>
          <span className={`badge ${engine.primary ? 'badge-info' : ''}`}>
            {engine.primary ? t('ai.engine.primary') : t('ai.engine.backup')}
          </span>
        </div>
        <div className="muted sm ai-engine-models">
          <span>{t('ai.engine.main', { model: engine.model })}</span>
          <span>{t('ai.engine.fast', { model: engine.fast })}</span>
        </div>
        {engine.ok === false ? (
          <div className="ai-engine-error sm">{t(`aiTask.${engineError(engine.error)}`)}</div>
        ) : null}
      </div>
      <span
        className={`badge ${engine.ok === true ? 'badge-ok' : engine.ok === false ? 'badge-bad' : ''}`}
      >
        {engine.ok === true ? (
          <CircleCheck aria-hidden="true" />
        ) : engine.ok === false ? (
          <CircleAlert aria-hidden="true" />
        ) : null}
        {engine.ok === true
          ? t('ai.engine.ok')
          : engine.ok === false
            ? t('ai.engine.failed')
            : t('ai.engine.unknown')}
      </span>
    </li>
  )
}

/** Qaysi AI ulangan, ishlayaptimi va kalitni qayerga qoʻyish (faqat AI'ni boshqaradiganlarga) */
function AiEngineCard() {
  const { t } = useTranslation()
  const toast = useToast()
  const engines = useAiEngines(true)
  const test = useTestAiEngines()
  const list = engines.data ?? []

  function runTest() {
    test.mutate(undefined, {
      onSuccess: (result) => {
        const broken = result.filter((engine) => engine.ok === false).length
        toast(
          broken > 0 ? t('ai.engine.someFailed', { n: broken }) : t('ai.engine.allOk'),
          broken > 0,
        )
      },
      onError: (error) => {
        const code = toAppError(error).code
        toast(code === 'serverMissing' ? t('ai.analyze.serverMissing') : t(`errors.${code}`), true)
      },
    })
  }

  const loadError = engines.isError ? toAppError(engines.error).code : null
  return (
    <div className="card ai-engine">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('ai.engine.title')}</h2>
          <div className="muted sm">{t('ai.engine.sub')}</div>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={runTest}
          disabled={test.isPending || list.length === 0}
        >
          {test.isPending ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : (
            <PlugZap aria-hidden="true" />
          )}
          {test.isPending ? t('ai.engine.testing') : t('ai.engine.test')}
        </button>
      </div>
      {engines.isPending ? (
        <Skel height={72} />
      ) : loadError ? (
        <div className="empty">
          {loadError === 'serverMissing' ? t('ai.analyze.serverMissing') : t(`errors.${loadError}`)}
        </div>
      ) : list.length === 0 ? (
        <div className="ai-engine-none">
          <CircleAlert aria-hidden="true" />
          <span>{t('ai.engine.none')}</span>
        </div>
      ) : (
        <ul className="ai-engines">
          {list.map((engine) => (
            <EngineRow key={engine.provider} engine={engine} />
          ))}
        </ul>
      )}
      {list.length > 1 ? (
        <p className="muted sm ai-engine-note">{t('ai.engine.fallbackHint')}</p>
      ) : null}
      <details className="ai-engine-how" open={!engines.isPending && list.length === 0}>
        <summary>{t('ai.engine.howTitle')}</summary>
        <ol>
          <li>{t('ai.engine.how1')}</li>
          <li>{t('ai.engine.how2')}</li>
          <li>{t('ai.engine.how3')}</li>
        </ol>
        <p className="ai-engine-credit sm">{t('ai.engine.credit')}</p>
      </details>
    </div>
  )
}

function OverviewTab({ canAck }: { canAck: boolean }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const ago = useTimeAgo()
  const now = useNow(60_000)
  const alerts = useAiAlerts()
  const summary = useAiSummary()
  const snapshot = useAiSnapshot()
  const [filter, setFilter] = useState<AlertFilter>('active')
  const list = alerts.data ?? []
  const active = list
    .filter((alert) => !alert.resolvedAt)
    .sort(
      (a, b) =>
        SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] ||
        b.lastSeenAt.localeCompare(a.lastSeenAt),
    )
  const resolved = list.filter((alert) => alert.resolvedAt)
  const shown = filter === 'active' ? active : resolved
  const critical = active.filter((alert) => alert.severity === 'critical').length
  const warn = active.filter((alert) => alert.severity === 'warn').length
  const lastCheck = list.reduce<string | null>(
    (latest, alert) => (!latest || alert.lastSeenAt > latest ? alert.lastSeenAt : latest),
    null,
  )
  const snap = snapshot.data
  const summaryText = summary.data ? summary.data[language] : null
  const vsAvg =
    snap && snap.revenueAvg7 && snap.revenueAvg7 > 0
      ? ((snap.revenue - snap.revenueAvg7) / snap.revenueAvg7) * 100
      : null

  return (
    <>
      <div className={`ai-status ${critical > 0 ? 'bad' : warn > 0 ? 'warn' : 'ok'}`} role="status">
        {critical > 0 || warn > 0 ? (
          <BellRing aria-hidden="true" />
        ) : (
          <CircleCheck aria-hidden="true" />
        )}
        <div>
          <strong>
            {critical > 0 || warn > 0
              ? t('ai.status.problems', { n: critical + warn })
              : t('ai.status.ok')}
          </strong>
          <span className="muted sm">
            {t('ai.status.auto')}
            {lastCheck ? ` · ${t('ai.status.lastCheck', { ago: ago(lastCheck) })}` : ''}
          </span>
        </div>
      </div>

      <div className="ad-grid mini-stats">
        <div className="card">
          <div className="stat-label">{t('ai.kpi.revenue')}</div>
          <div className="stat-value num">{snap ? formatNumber(snap.revenue) : '—'}</div>
          <div className="stat-sub">
            {vsAvg === null
              ? t('ai.kpi.revenueSub')
              : t(vsAvg >= 0 ? 'ai.kpi.aboveAvg' : 'ai.kpi.belowAvg', {
                  pct: formatNumber(Math.abs(vsAvg), 1),
                })}
          </div>
        </div>
        <div className="card">
          <div className="stat-label">{t('ai.kpi.profit')}</div>
          <div
            className={`stat-value num ${snap?.profit?.profit !== null && (snap?.profit?.profit ?? 0) < 0 ? 'neg' : ''}`}
          >
            {snap?.profit?.profit === null || !snap?.profit ? (
              '—'
            ) : (
              <>
                {snap.profit.profit < 0 ? (
                  <TrendingDown aria-hidden="true" />
                ) : (
                  <TrendingUp aria-hidden="true" />
                )}
                {formatNumber(snap.profit.profit)}
              </>
            )}
          </div>
          <div className="stat-sub">
            {snap?.profit && snap.profit.profit === null
              ? t('ai.kpi.profitUnknown')
              : t('ai.kpi.profitSub')}
          </div>
        </div>
        <div className="card">
          <div className="stat-label">{t('ai.kpi.weather')}</div>
          <div className="stat-value num">
            <Thermometer aria-hidden="true" />
            {snap?.weather?.last === null || !snap?.weather
              ? '—'
              : `${formatNumber(snap.weather.last, 1)} °C`}
          </div>
          <div className="stat-sub">
            {snap?.weather && snap.weather.min !== null && snap.weather.max !== null
              ? t('ai.kpi.weatherSub', {
                  min: formatNumber(snap.weather.min, 1),
                  max: formatNumber(snap.weather.max, 1),
                })
              : t('ai.kpi.weatherNone')}
          </div>
        </div>
        <div className="card">
          <div className="stat-label">{t('ai.kpi.cars')}</div>
          <div className="stat-value num">{snap ? formatNumber(snap.cameras.carsSeen) : '—'}</div>
          <div className="stat-sub">
            {snap
              ? t('ai.kpi.carsSub', {
                  unique: formatNumber(snap.cameras.uniquePlates),
                  back: formatNumber(snap.cameras.returningPlates),
                })
              : ''}
          </div>
        </div>
      </div>

      <div className="ai-layout">
        <div className="ai-col">
          <div className="card ai-summary">
            <div className="section-head">
              <div>
                <h2 className="section-title">
                  <Sparkles aria-hidden="true" />
                  {t('ai.summary.title')}
                </h2>
                <div className="muted sm">
                  {summary.data
                    ? t('ai.summary.written', {
                        when: formatDateTime(new Date(summary.data.createdAt), language, now),
                        model: summary.data.model ?? 'AI',
                      })
                    : t('ai.summary.sub')}
                </div>
              </div>
            </div>
            {summary.isPending ? (
              <Skel height={120} />
            ) : summary.isError ? (
              <div className="alert">{t(`errors.${toAppError(summary.error).code}`)}</div>
            ) : summaryText ? (
              <>
                <p className="ai-summary-title">{summaryText.title}</p>
                <p className="ai-summary-text">{summaryText.summary}</p>
                {summaryText.points.length > 0 ? (
                  <ul className="ai-points">
                    {summaryText.points.map((point) => (
                      <li key={point}>{point}</li>
                    ))}
                  </ul>
                ) : null}
              </>
            ) : (
              <div className="empty">{t('ai.summary.empty')}</div>
            )}
          </div>

          <div className="card">
            <div className="section-head">
              <div>
                <h2 className="section-title">{t('ai.alertsTitle')}</h2>
                <div className="muted sm">{t('ai.alertsSub')}</div>
              </div>
              <Seg<AlertFilter>
                label={t('ai.alertsTitle')}
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'active', label: t('ai.filter.active', { n: active.length }) },
                  { value: 'resolved', label: t('ai.filter.resolved', { n: resolved.length }) },
                ]}
              />
            </div>
            {alerts.isPending ? (
              <Skel height={200} />
            ) : alerts.isError ? (
              <div className="alert">{t(`errors.${toAppError(alerts.error).code}`)}</div>
            ) : shown.length === 0 ? (
              <div className="empty ai-empty">
                <CircleCheck aria-hidden="true" />
                <p>{filter === 'active' ? t('ai.noAlerts') : t('ai.noResolved')}</p>
              </div>
            ) : (
              <ul className="ai-alerts">
                {shown.map((alert) => (
                  <AlertItem key={alert.id} alert={alert} canAck={canAck} />
                ))}
              </ul>
            )}
          </div>
        </div>

        <div className="ai-col">
          {snapshot.isPending ? (
            <Skel height={320} />
          ) : snapshot.isError ? (
            <div className="alert">{t(`errors.${toAppError(snapshot.error).code}`)}</div>
          ) : snap ? (
            <>
              <ProfitCard snapshot={snap} />
              <PumpsCard snapshot={snap} />
              <TerminalCheckCard snapshot={snap} />
            </>
          ) : null}
        </div>
      </div>
    </>
  )
}

// ── Mashinalar (kamera tashriflari) ─────────────────────────────────────────

function rangeOf(range: Range, now: Date) {
  if (range === 'today') return getTashkentDayRange(now)
  return getTashkentLastDaysRange(range === 'week' ? 7 : 30, now)
}

function CarsTab() {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow(60_000)
  const searchId = useId()
  const [range, setRange] = useState<Range>('today')
  const [plate, setPlate] = useState('')
  const debounced = useDebouncedValue(
    plate
      .trim()
      .toUpperCase()
      .replace(/[^0-9A-ZА-ЯЁ]/g, ''),
    300,
  )
  const visits = useCameraVisits(rangeOf(range, now), debounced)
  const rows = visits.data ?? []
  const unique = new Set(rows.map((row) => row.plate)).size
  const returning = new Set(rows.filter((row) => row.visitsTotal > 1).map((row) => row.plate)).size

  return (
    <>
      <div className="ad-grid mini-stats">
        <div className="card">
          <div className="stat-label">{t('ai.cars.visits')}</div>
          <div className="stat-value num">{formatNumber(rows.length)}</div>
          <div className="stat-sub">{t(`ai.cars.range.${range}`)}</div>
        </div>
        <div className="card">
          <div className="stat-label">{t('ai.cars.unique')}</div>
          <div className="stat-value num">{formatNumber(unique)}</div>
          <div className="stat-sub">{t('ai.cars.uniqueSub')}</div>
        </div>
        <div className="card">
          <div className="stat-label">{t('ai.cars.returning')}</div>
          <div className="stat-value num">{formatNumber(returning)}</div>
          <div className="stat-sub">{t('ai.cars.returningSub')}</div>
        </div>
      </div>

      <div className="card">
        <div className="section-head ai-cars-head">
          <div>
            <h2 className="section-title">{t('ai.cars.title')}</h2>
            <div className="muted sm">{t('ai.cars.sub')}</div>
          </div>
          <div className="btn-row">
            <label className="ai-search" htmlFor={searchId}>
              <Search aria-hidden="true" />
              <span className="sr-only">{t('ai.cars.search')}</span>
              <input
                id={searchId}
                className="field"
                value={plate}
                placeholder={t('ai.cars.searchPlaceholder')}
                autoComplete="off"
                onChange={(event) => setPlate(event.target.value)}
              />
            </label>
            <Seg<Range>
              label={t('ai.cars.rangeLabel')}
              value={range}
              onChange={setRange}
              options={[
                { value: 'today', label: t('ai.cars.range.today') },
                { value: 'week', label: t('ai.cars.range.week') },
                { value: 'month', label: t('ai.cars.range.month') },
              ]}
            />
          </div>
        </div>
        {visits.isPending ? (
          <Skel height={240} />
        ) : visits.isError ? (
          <div className="alert">{t(`errors.${toAppError(visits.error).code}`)}</div>
        ) : rows.length === 0 ? (
          <div className="empty ai-empty">
            <Car aria-hidden="true" />
            <p>{debounced ? t('ai.cars.notFound') : t('ai.cars.empty')}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="tbl" style={{ minWidth: 760 }}>
              <thead>
                <tr>
                  <th>{t('ai.cars.time')}</th>
                  <th>{t('ai.cars.plate')}</th>
                  <th>{t('ai.cars.visitNo')}</th>
                  <th>{t('ai.cars.camera')}</th>
                  <th className="right">{t('ai.cars.fuel')}</th>
                  <th className="right">{t('ai.cars.amount')}</th>
                  <th className="right">{t('ai.cars.confidence')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((visit) => {
                  const volume = visit.sale?.quantity || visit.deviceVolume
                  const sum = visit.sale?.amount ?? visit.deviceAmount
                  return (
                    <tr key={visit.id}>
                      <td className="num">
                        {range === 'today'
                          ? formatTime(new Date(visit.at))
                          : formatDateTime(new Date(visit.at), language, now)}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="ai-plate"
                          title={t('ai.cars.filterPlate')}
                          onClick={() => setPlate(visit.plate)}
                        >
                          {formatPlate(visit.plate)}
                        </button>
                      </td>
                      <td>
                        {visit.visitsTotal <= 1 ? (
                          <span className="badge badge-info">{t('ai.cars.first')}</span>
                        ) : (
                          <span className="badge badge-ok">
                            {t('ai.cars.nth', { n: visit.visitNo, total: visit.visitsTotal })}
                          </span>
                        )}
                      </td>
                      <td>{visit.camera}</td>
                      <td className="right num">
                        {volume ? formatNumber(volume, 1) : <span className="muted">—</span>}
                        {visit.sale ? null : visit.deviceVolume ? (
                          <span className="muted sm"> {t('ai.cars.byDevice')}</span>
                        ) : null}
                      </td>
                      <td className="right">
                        <Money value={sum ?? null} />
                      </td>
                      <td className="right num">
                        {visit.confidence === null ? '—' : `${formatNumber(visit.confidence)}%`}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted sm ai-note">{t('ai.cars.note')}</p>
      </div>
    </>
  )
}

// ── Sahifa ──────────────────────────────────────────────────────────────────

/**
 * AI nazorat: avtomatik tekshiruvlar (har 10 daqiqada), Claude yozgan xulosa va tushuntirishlar,
 * foyda, bosim (havo haroratiga tuzatilgan), terminal solishtiruvi, kamera tashriflari.
 */
// ── AI bilan suhbat ─────────────────────────────────────────────────────────

/**
 * "AIʼdan soʻrang" — endi suhbat: xodim savol beradi yoki ish buyuradi (sotuv, kirim, xarajat,
 * sahifani ochish), AI tayyorlaydi, xodim tasdiqlaydi. Xuddi shu suhbat har sahifada pastki
 * o'ng burchakdagi tugma orqali ham ochiladi (AiChatLauncher).
 */
function AskTab() {
  return (
    <div className="card overflow-hidden p-0">
      <AiChat variant="page" />
    </div>
  )
}

export function AiPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const profile = useCurrentProfile()
  const [tab, setTab] = useState<Tab>('overview')
  const check = useRunChecks()
  const analyze = useAnalyzeNow()
  const canAck = can(profile, 'ai', 'edit')
  const canCameras = can(profile, 'cameras', 'view')
  // Kameralarni ulash — admin panelda (Qurilmalar)
  const canManage = adminItemsFor(profile).some((item) => item.key === 'devices')

  function runCheck() {
    check.mutate(undefined, {
      onSuccess: (result) => toast(t('ai.checked', { n: result.active, fresh: result.new })),
      onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
    })
  }

  function runAnalyze() {
    analyze.mutate(undefined, {
      onSuccess: (result) => {
        const known = [
          'SAVED',
          'TOO_SOON',
          'AI_NOT_CONFIGURED',
          'AI_KEY_INVALID',
          'AI_NO_CREDIT',
          'AI_MODEL_INVALID',
          'AI_RATE_LIMIT',
        ] as const
        const key = known.find((item) => item === result.summary) ?? 'AI_ERROR'
        toast(t(`ai.analyze.${key}`), key !== 'SAVED' && key !== 'TOO_SOON')
      },
      onError: (error) => {
        const code = toAppError(error).code
        // /api/ai topilmadi — sayt hali Vercel'ga chiqmagan (yoki mahalliy ishga tushirilgan)
        toast(code === 'serverMissing' ? t('ai.analyze.serverMissing') : t(`errors.${code}`), true)
      },
    })
  }

  return (
    <div className="view ai-page">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c2)' } as CSSProperties}>
          <div className="res-ico">
            <Sparkles aria-hidden="true" />
          </div>
          <div>
            <h1>{t('nav.ai')}</h1>
            <p>{t('ai.sub')}</p>
          </div>
        </div>
        <div className="btn-row">
          {canManage ? (
            <Link
              className="btn"
              to={`${adminPath('devices')}?tab=cameras`}
              title={t('admin.devices.manageHint')}
            >
              <Settings2 aria-hidden="true" />
              <span className="hide-sm">{t('admin.devices.cameras')}</span>
            </Link>
          ) : null}
          <button type="button" className="btn" onClick={runCheck} disabled={check.isPending}>
            {check.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <ScanSearch aria-hidden="true" />
            )}
            {t('ai.checkNow')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={runAnalyze}
            disabled={analyze.isPending}
            title={t('ai.analyzeHint')}
          >
            {analyze.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles aria-hidden="true" />
            )}
            {analyze.isPending ? t('ai.analyzing') : t('ai.analyze.button')}
          </button>
        </div>
      </div>

      <Tabs<Tab>
        label={t('nav.ai')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'overview', label: t('ai.tabs.overview') },
          { value: 'ask', label: t('ai.tabs.ask') },
          ...(canCameras ? [{ value: 'cars' as const, label: t('ai.tabs.cars') }] : []),
        ]}
      />

      {tab === 'overview' ? (
        <>
          <OverviewTab canAck={canAck} />
          {canAck ? <AiEngineCard /> : null}
        </>
      ) : tab === 'ask' ? (
        <AskTab />
      ) : (
        <CarsTab />
      )}
    </div>
  )
}
