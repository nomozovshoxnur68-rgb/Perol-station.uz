import {
  ArrowDownRight,
  ArrowUpRight,
  HandCoins,
  Receipt,
  TrendingUp,
  TriangleAlert,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { Seg, Skel } from '@/features/admin/kit'
import type { FuelCategory } from '@/features/fuel/types'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import {
  addDays,
  dateFromKey,
  formatDayMonth,
  formatLongDate,
  formatWeekday,
  monthStartKey,
  toDateKey,
} from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatCompactNumber, formatNumber, formatQuantity } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { usePanelFuels, type Span } from '../queries'
import {
  changePercent,
  countedRevenue,
  cumulative,
  fuelMargin,
  profitBridge,
  profitMargin,
  totalCosts,
  type ProfitDay,
  type ProfitReport,
  type ProfitSpan,
} from './profit'
import { useProfitReport } from './useProfitReport'
import './profit.css'

type Range = 'last7' | 'last30' | 'month' | 'previous' | 'year'

function profitSpanFor(range: Range, now: Date): Span {
  const today = toDateKey(now)
  switch (range) {
    case 'last7':
      return { from: toDateKey(addDays(now, -6)), to: today }
    case 'month':
      return { from: monthStartKey(now), to: today }
    case 'previous':
      return {
        from: monthStartKey(now, 1),
        to: toDateKey(addDays(dateFromKey(monthStartKey(now)), -1)),
      }
    case 'year':
      return { from: `${today.slice(0, 4)}-01-01`, to: today }
    default:
      return { from: toDateKey(addDays(now, -29)), to: today }
  }
}

/** Ishorali summa: "−1 250 000" (zarar), "+…" faqat so'ralganda */
function signed(value: number, plus = false): string {
  if (value < 0) return `−${formatNumber(Math.abs(value))}`
  return `${plus && value > 0 ? '+' : ''}${formatNumber(value)}`
}

/** Oldingi davrga nisbatan o'zgarish belgisi */
function Delta({
  current,
  previous,
  upIsGood = true,
}: {
  current: number
  previous: number
  upIsGood?: boolean
}) {
  const { t } = useTranslation()
  const change = changePercent(current, previous)
  if (change === null) return <span className="pl-delta none">{t('panels.profit.noCompare')}</span>
  const up = change >= 0
  const good = upIsGood ? up : !up
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <span className={cn('pl-delta', good ? 'good' : 'bad')}>
      <Icon aria-hidden="true" />
      {up ? '+' : '−'}
      {formatNumber(Math.abs(change), 1)}%
      <span className="sr-only">{t('panels.profit.vsPrev')}</span>
    </span>
  )
}

function Metric({
  label,
  value,
  sub,
  icon: Icon,
  color,
  children,
}: {
  label: string
  value: ReactNode
  sub: ReactNode
  icon: LucideIcon
  color: string
  children?: ReactNode
}) {
  return (
    <div className="card kpi pl-metric" style={{ '--k': color } as CSSProperties}>
      <div className="kpi-top">
        <h3 className="stat-label">{label}</h3>
        <div className="kpi-ico">
          <Icon aria-hidden="true" />
        </div>
      </div>
      <div className="stat-value num">{value}</div>
      <div className="pl-metric-foot">
        {children}
        <span className="stat-sub">{sub}</span>
      </div>
    </div>
  )
}

/** Yig'ilib boruvchi foyda chizig'i (asosiy kartaning pastida) */
function CumulativeLine({ days, loss }: { days: readonly ProfitDay[]; loss: boolean }) {
  const points = cumulative(days)
  if (points.length < 2) return null
  const min = Math.min(0, ...points)
  const max = Math.max(0, ...points)
  const range = max - min || 1
  const x = (index: number) => (index / (points.length - 1)) * 100
  const y = (value: number) => 36 - ((value - min) / range) * 32
  const line = points.map((value, index) => `${index ? 'L' : 'M'}${x(index)},${y(value)}`).join(' ')
  return (
    <svg
      className={cn('pl-cum', loss && 'loss')}
      viewBox="0 0 100 40"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <line x1="0" x2="100" y1={y(0)} y2={y(0)} className="zero" />
      <path d={`${line} L100,${y(min)} L0,${y(min)} Z`} className="area" />
      <path d={line} className="stroke" />
    </svg>
  )
}

function Hero({ report, rangeLabel }: { report: ProfitReport; rangeLabel: string }) {
  const { t } = useTranslation()
  const { current, previous } = report
  const loss = current.profit < 0
  const margin = profitMargin(current)
  const perDay = current.days.length ? current.profit / current.days.length : 0
  return (
    <div className={cn('card pl-hero', loss ? 'loss' : 'gain')}>
      <div className="pl-hero-top">
        <span className="pl-hero-label">
          {loss ? <TriangleAlert aria-hidden="true" /> : <TrendingUp aria-hidden="true" />}
          {loss ? t('panels.profit.loss') : t('panels.profit.net')}
        </span>
        <span className="pl-chip">{rangeLabel}</span>
      </div>
      <div className="pl-hero-value num">
        {signed(current.profit)}
        <small>{t('common.currency')}</small>
      </div>
      <div className="pl-hero-meta">
        <Delta current={current.profit} previous={previous.profit} />
        <span className="muted">{t('panels.profit.prev', { value: signed(previous.profit) })}</span>
      </div>
      <dl className="pl-hero-facts">
        <div>
          <dt>{t('panels.profit.margin')}</dt>
          <dd className="num">{margin === null ? '—' : `${formatNumber(margin, 1)}%`}</dd>
        </div>
        <div>
          <dt>{t('panels.profit.perDay')}</dt>
          <dd className="num">{signed(Math.round(perDay))}</dd>
        </div>
        <div>
          <dt>{t('panels.profit.lossDays')}</dt>
          <dd className="num">
            {current.lossDays} / {current.days.length}
          </dd>
        </div>
      </dl>
      <CumulativeLine days={current.days} loss={loss} />
    </div>
  )
}

/** Kunlik foyda: noldan yuqori — foyda, pastda — zarar. Ustun ustiga kelsa (yoki bosilsa) — tafsilot */
function ProfitBars({ days }: { days: readonly ProfitDay[] }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const [active, setActive] = useState<number | null>(null)
  const max = Math.max(0, ...days.map((day) => day.profit))
  const min = Math.min(0, ...days.map((day) => day.profit))
  const range = max - min || 1
  const zero = (max / range) * 100 // nol chizig'i tepadan necha foiz pastda
  const every = Math.max(1, Math.ceil(days.length / 8))
  const shown = active === null ? null : days[active]

  return (
    <div className="pl-bars-wrap" onMouseLeave={() => setActive(null)}>
      <div className="pl-bars-axis" aria-hidden="true">
        <span>{formatCompactNumber(max, language)}</span>
        <span style={{ top: `${zero}%` }}>0</span>
        {min < 0 ? (
          <span style={{ top: '100%' }}>−{formatCompactNumber(-min, language)}</span>
        ) : null}
      </div>
      <div className="pl-bars" role="group" aria-label={t('panels.profit.chartLabel')}>
        <i className="pl-zero" style={{ top: `${zero}%` }} aria-hidden="true" />
        {days.map((day, index) => {
          const date = dateFromKey(day.day)
          const height = (Math.abs(day.profit) / range) * 100
          const loss = day.profit < 0
          return (
            <button
              key={day.day}
              type="button"
              className={cn('pl-bar', loss && 'loss', active === index && 'on')}
              onMouseEnter={() => setActive(index)}
              onFocus={() => setActive(index)}
              onBlur={() => setActive(null)}
              onClick={() => setActive(index)}
              aria-label={`${formatDayMonth(date, language)}: ${signed(day.profit)} ${t('common.currency')}`}
            >
              <i
                style={{
                  top: loss ? `${zero}%` : `${zero - height}%`,
                  height: `max(${height}%, ${day.profit === 0 ? 0 : 2}px)`,
                }}
              />
              {(days.length - 1 - index) % every === 0 ? (
                <span
                  className={cn(
                    'pl-bar-label',
                    ((days.length - 1 - index) / every) % 2 === 1 && 'alt',
                  )}
                  aria-hidden="true"
                >
                  {formatDayMonth(date, language)}
                </span>
              ) : null}
            </button>
          )
        })}
        {shown ? (
          <div
            className="pl-tip"
            style={{
              left: `clamp(86px, ${((active ?? 0) + 0.5) * (100 / days.length)}%, calc(100% - 86px))`,
            }}
            role="status"
          >
            <strong>
              {formatWeekday(dateFromKey(shown.day), language)},{' '}
              {formatDayMonth(dateFromKey(shown.day), language)}
            </strong>
            <span>
              {t('panels.profit.tipIn')}:{' '}
              <b className="num">{formatNumber(shown.revenue + shown.income)}</b>
            </span>
            <span>
              {t('panels.profit.tipOut')}:{' '}
              <b className="num">{formatNumber(shown.cost + shown.expense + shown.commission)}</b>
            </span>
            <span className={shown.profit < 0 ? 'bad' : 'good'}>
              {shown.profit < 0 ? t('panels.profit.lossDay') : t('panels.profit.profitDay')}:{' '}
              <b className="num">{signed(shown.profit)}</b>
            </span>
          </div>
        ) : null}
      </div>
      <div className="lc-legend">
        <span>
          <i style={{ background: 'var(--accent)' }} />
          {t('panels.profit.profitDay')}
        </span>
        <span>
          <i style={{ background: 'var(--c8)' }} />
          {t('panels.profit.lossDay')}
        </span>
      </div>
    </div>
  )
}

function DaysTable({ days }: { days: readonly ProfitDay[] }) {
  const { t } = useTranslation()
  const language = useLanguage()
  return (
    <details className="pl-table">
      <summary>{t('panels.profit.tableView')}</summary>
      <div className="table-wrap">
        <table className="tbl" style={{ minWidth: 560 }}>
          <thead>
            <tr>
              <th scope="col">{t('panels.day')}</th>
              <th scope="col" className="right">
                {t('panels.profit.tipIn')}
              </th>
              <th scope="col" className="right">
                {t('panels.profit.steps.cost')}
              </th>
              <th scope="col" className="right">
                {t('panels.profit.steps.expense')}
              </th>
              <th scope="col" className="right">
                {t('panels.profit.steps.profit')}
              </th>
            </tr>
          </thead>
          <tbody>
            {[...days].reverse().map((day) => (
              <tr key={day.day}>
                <td className="nowrap">{formatDayMonth(dateFromKey(day.day), language)}</td>
                <td className="right num">{formatNumber(day.revenue + day.income)}</td>
                <td className="right num">{formatNumber(day.cost)}</td>
                <td className="right num">{formatNumber(day.expense + day.commission)}</td>
                <td className={cn('right num', day.profit < 0 ? 'pl-neg' : 'pl-pos')}>
                  <strong>{signed(day.profit)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  )
}

/** Foyda tarkibi: tushumdan boshlab har bir chiqim ayirilib, sof foydaga keladi */
function Bridge({ report }: { report: ProfitReport }) {
  const { t } = useTranslation()
  const { current } = report
  const steps = profitBridge(current)
  const base = Math.max(1, ...steps.map((step) => Math.abs(step.value)))
  return (
    <div className="pl-bridge">
      <ol>
        {steps.map((step) => {
          const share = (Math.abs(step.value) / base) * 100
          const negative = step.value < 0
          return (
            <li
              key={step.key}
              className={cn(
                step.total && 'total',
                step.key === 'profit' && (negative ? 'loss' : 'gain'),
              )}
            >
              <span className="pl-bridge-name">{t(`panels.profit.steps.${step.key}`)}</span>
              <span className={cn('pl-bridge-val num', negative && !step.total && 'out')}>
                {step.total ? signed(step.value) : signed(step.value, true)}
              </span>
              {step.total ? null : (
                <span className="pl-bridge-bar" aria-hidden="true">
                  <i
                    className={negative ? 'out' : 'in'}
                    style={{ width: `${Math.max(step.value === 0 ? 0 : 1.5, share)}%` }}
                  />
                </span>
              )}
            </li>
          )
        })}
      </ol>
      {current.fuelPurchase > 0 ? (
        <p className="pl-note">
          <Receipt aria-hidden="true" />
          {t('panels.profit.fuelPurchaseNote', { value: formatNumber(current.fuelPurchase) })}
        </p>
      ) : null}
      {report.creditBalance > 0 ? (
        <p className="pl-note">
          <HandCoins aria-hidden="true" />
          {t('panels.profit.creditNote', { value: formatNumber(report.creditBalance) })}
        </p>
      ) : null}
    </div>
  )
}

function Expenses({ span }: { span: ProfitSpan }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const counted = span.expenses.filter((row) => row.inProfit)
  const outside = span.expenses.filter((row) => !row.inProfit)
  const total = counted.reduce((sum, row) => sum + row.amount, 0) + span.commission
  if (counted.length === 0 && span.commission === 0)
    return <div className="empty">{t('panels.profit.noExpenses')}</div>
  const rows = [
    ...counted.map((row) => ({
      key: row.id,
      name: row.name[language],
      amount: row.amount,
      count: row.count,
    })),
    ...(span.commission > 0
      ? [
          {
            key: 'commission',
            name: t('panels.profit.steps.commission'),
            amount: span.commission,
            count: null,
          },
        ]
      : []),
  ].sort((a, b) => b.amount - a.amount)
  return (
    <>
      <div className="hbars" style={{ '--k': 'var(--c2)' } as CSSProperties}>
        {rows.map((row) => {
          const share = total > 0 ? (row.amount / total) * 100 : 0
          return (
            <div key={row.key}>
              <div className="hbar-top">
                <span>{row.name}</span>
                <span>
                  <b className="num">{formatNumber(row.amount)}</b>
                  <em>{formatNumber(share, 1)}%</em>
                </span>
              </div>
              <div className="hbar">
                <i style={{ width: `${Math.max(2, share)}%` }} />
              </div>
              {row.count !== null ? (
                <div className="muted sm">{t('panels.profit.records', { count: row.count })}</div>
              ) : null}
            </div>
          )
        })}
      </div>
      {outside.map((row) => (
        <p key={row.id} className="pl-note">
          <Receipt aria-hidden="true" />
          {t('panels.profit.outsideNote', {
            name: row.name[language],
            value: formatNumber(row.amount),
          })}
        </p>
      ))}
    </>
  )
}

function Fuels({ span, fuels }: { span: ProfitSpan; fuels: Map<string, FuelCategory> }) {
  const { t } = useTranslation()
  const language = useLanguage()
  if (span.fuels.length === 0) return <div className="empty">{t('panels.profit.noFuel')}</div>
  return (
    <ul className="pl-fuels">
      {span.fuels.map((row) => {
        const fuel = fuels.get(row.fuelId)
        const margin = fuelMargin(row)
        return (
          <li
            key={row.fuelId}
            style={{ '--k': `var(--c${fuel?.colorSlot ?? 1})` } as CSSProperties}
          >
            <div className="pl-fuel-head">
              <span className="fuel-name">
                <i className="dot" aria-hidden="true" />
                {fuel?.name[language] ?? '—'}
              </span>
              {row.profit === null ? (
                <span className="badge badge-warn">{t('panels.profit.noCost')}</span>
              ) : (
                <strong className={cn('num', row.profit < 0 ? 'pl-neg' : 'pl-pos')}>
                  {signed(row.profit)}
                </strong>
              )}
            </div>
            <div className="pl-fuel-sub muted sm">
              <span>
                {fuel
                  ? formatQuantity(row.quantity, fuel.unit, language)
                  : formatNumber(row.quantity, 3)}
              </span>
              <span>{t('panels.profit.fuelRevenue', { value: formatNumber(row.revenue) })}</span>
              {margin !== null ? (
                <span>{t('panels.profit.fuelMargin', { value: formatNumber(margin, 1) })}</span>
              ) : null}
            </div>
            {margin !== null ? (
              <div className="hbar">
                <i style={{ width: `${Math.min(100, Math.max(2, margin))}%` }} />
              </div>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Ega paneli — "Foyda va zarar": tanlangan davrda qancha pul tushdi, qancha sarflandi va
 * qancha sof foyda (yoki zarar) qoldi. Oldingi teng davr bilan taqqoslanadi.
 */
export function ProfitTab() {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const titleId = useId()
  const [range, setRange] = useState<Range>('last30')
  const span = profitSpanFor(range, now)
  const report = useProfitReport(span)
  const fuelList = usePanelFuels()
  const fuels = new Map((fuelList.data ?? []).map((fuel) => [fuel.id, fuel]))
  const data = report.data
  const rangeLabel = t(`panels.profit.ranges.${range}`)

  const unknownFuels = (data?.current.fuels ?? [])
    .filter((row) => row.cost === null)
    .map((row) => fuels.get(row.fuelId)?.name[language] ?? '—')

  return (
    <section aria-labelledby={titleId} className="pl">
      <div className="section-head">
        <div>
          <h2 id={titleId} className="section-title">
            {t('panels.profit.title')}
          </h2>
          <div className="muted sm">
            {formatLongDate(dateFromKey(span.from), language)} —{' '}
            {formatLongDate(dateFromKey(span.to), language)}
          </div>
        </div>
        <Seg
          label={t('admin.daily.range')}
          value={range}
          onChange={setRange}
          options={(['last7', 'last30', 'month', 'previous', 'year'] as const).map((value) => ({
            value,
            label: t(`panels.profit.ranges.${value}`),
          }))}
        />
      </div>

      {report.isError ? (
        <div className="alert">{t(`errors.${toAppError(report.error).code}`)}</div>
      ) : null}

      {data && !data.current.complete ? (
        <div className="alert warn pl-alert">
          <TriangleAlert aria-hidden="true" />
          <span>
            {t('panels.profit.unknown', {
              amount: formatNumber(data.current.unknownRevenue),
              fuels: unknownFuels.join(', '),
            })}{' '}
            <Link to={getNavItem('qabul').path} className="link-btn">
              {t('panels.profit.openDeliveries')}
            </Link>
          </span>
        </div>
      ) : null}

      {!data ? (
        report.isPending ? (
          <div className="pl-grid">
            <Skel height={210} />
            <Skel height={210} />
          </div>
        ) : null
      ) : (
        <>
          <div className="pl-grid">
            <Hero report={data} rangeLabel={rangeLabel} />
            <div className="pl-metrics">
              <Metric
                label={t('panels.profit.revenue')}
                value={formatNumber(countedRevenue(data.current))}
                sub={t('panels.profit.revenueSub')}
                icon={Wallet}
                color="var(--c1)"
              >
                <Delta
                  current={countedRevenue(data.current)}
                  previous={countedRevenue(data.previous)}
                />
              </Metric>
              <Metric
                label={t('panels.profit.costs')}
                value={formatNumber(totalCosts(data.current))}
                sub={t('panels.profit.costsSub')}
                icon={Receipt}
                color="var(--c2)"
              >
                <Delta
                  current={totalCosts(data.current)}
                  previous={totalCosts(data.previous)}
                  upIsGood={false}
                />
              </Metric>
              <Metric
                label={t('panels.profit.gross')}
                value={signed(data.current.gross)}
                sub={t('panels.profit.grossSub')}
                icon={TrendingUp}
                color="var(--c3)"
              >
                <Delta current={data.current.gross} previous={data.previous.gross} />
              </Metric>
            </div>
          </div>

          <div className="dash-row r-main">
            <div className="card">
              <div className="section-head">
                <div>
                  <h3 className="section-title">{t('panels.profit.daysTitle')}</h3>
                  <div className="muted sm">{t('panels.profit.daysSub')}</div>
                </div>
              </div>
              {data.current.activeDays === 0 && data.current.expense === 0 ? (
                <div className="empty">{t('panels.profit.empty')}</div>
              ) : (
                <>
                  <ProfitBars days={data.current.days} />
                  <DaysTable days={data.current.days} />
                </>
              )}
            </div>
            <div className="card">
              <div className="section-head">
                <div>
                  <h3 className="section-title">{t('panels.profit.bridgeTitle')}</h3>
                  <div className="muted sm">{t('panels.profit.bridgeSub')}</div>
                </div>
              </div>
              <Bridge report={data} />
            </div>
          </div>

          <div className="dash-row r-2">
            <div className="card">
              <div className="section-head">
                <div>
                  <h3 className="section-title">{t('panels.profit.expensesTitle')}</h3>
                  <div className="muted sm">{t('panels.profit.expensesSub')}</div>
                </div>
              </div>
              <Expenses span={data.current} />
            </div>
            <div className="card">
              <div className="section-head">
                <div>
                  <h3 className="section-title">{t('panels.profit.fuelsTitle')}</h3>
                  <div className="muted sm">{t('panels.profit.fuelsSub')}</div>
                </div>
              </div>
              <Fuels span={data.current} fuels={fuels} />
            </div>
          </div>
        </>
      )}
    </section>
  )
}
