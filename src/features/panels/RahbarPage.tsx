import {
  Banknote,
  CreditCard,
  Crown,
  Fuel,
  Gauge,
  Pencil,
  Plus,
  Trash2,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useId, useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmModal, Modal, Seg, Skel, Switch, Tabs } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import type { FuelCategory } from '@/features/fuel/types'
import { useLanguage } from '@/i18n/useLanguage'
import {
  addDays,
  dateFromKey,
  formatDateTime,
  formatDayMonth,
  formatLongDate,
  formatWeekday,
  monthStartKey,
  toDateKey,
} from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatCompactNumber, formatNumber, formatQuantity, formatUnit } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { decimalToInput, parseDecimal, validateDecimal } from '@/lib/validation'
import { Money } from './components/shared'
import {
  useCorrections,
  useDeletePump,
  useFuelBatches,
  usePanelFuels,
  usePumps,
  useRahbarDays,
  useSavePump,
  type Span,
} from './queries'
import { batchStatus, type BatchStatus, type Correction, type FuelBatch, type Pump } from './types'

type Tab = 'overview' | 'batches' | 'pumps' | 'corrections'
type Range = 'last7' | 'last30' | 'month' | 'previous'

/** Yoqilg'i turlari id bo'yicha (nomi, birligi, rangi) */
function useFuelMap(): Map<string, FuelCategory> {
  const fuels = usePanelFuels()
  return new Map((fuels.data ?? []).map((fuel) => [fuel.id, fuel]))
}

function spanFor(range: Range, now: Date): Span {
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
    default:
      return { from: toDateKey(addDays(now, -29)), to: today }
  }
}

function Kpi({
  label,
  value,
  sub,
  icon: Icon,
  color,
}: {
  label: string
  value: ReactNode
  sub: ReactNode
  icon: LucideIcon
  color: string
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
        <div className="stat-value num">{value}</div>
      </div>
      <div className="kpi-foot">
        <div className="stat-sub">{sub}</div>
      </div>
    </div>
  )
}

/** Yoqilg'i nomi rangli nuqta bilan */
function FuelName({ fuel }: { fuel: FuelCategory | undefined }) {
  const language = useLanguage()
  if (!fuel) return <span className="muted">—</span>
  return (
    <span className="fuel-name" style={{ '--k': `var(--c${fuel.colorSlot})` } as CSSProperties}>
      <i className="dot" aria-hidden="true" />
      {fuel.name[language]}
    </span>
  )
}

// ── Umumiy ko'rinish ───────────────────────────────────────────────────────

/** Kunlik savdo ustunlari: naqd, terminal va o'tkazma qatlamlari */
function DayBars({
  days,
}: {
  days: readonly { day: string; cash: number; terminal: number; transfer: number }[]
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const parts = (day: (typeof days)[number]) => [
    { key: 'cash', value: Math.max(0, day.cash), color: 'var(--c3)' },
    { key: 'terminal', value: Math.max(0, day.terminal), color: 'var(--c1)' },
    { key: 'transfer', value: Math.max(0, day.transfer), color: 'var(--c2)' },
  ]
  const max = Math.max(1, ...days.map((day) => parts(day).reduce((sum, p) => sum + p.value, 0)))
  const every = Math.max(1, Math.ceil(days.length / 10))
  return (
    <div className="day-bars-wrap">
      <div className="day-bars" role="img" aria-label={t('panels.rahbar.chartLabel')}>
        {days.map((day, index) => {
          const segments = parts(day)
          const total = segments.reduce((sum, p) => sum + p.value, 0)
          const date = dateFromKey(day.day)
          return (
            <div
              key={day.day}
              className="day-bar"
              title={`${formatWeekday(date, language)}, ${formatDayMonth(date, language)}\n${t(
                'panels.rahbar.cash',
              )}: ${formatNumber(day.cash)}\n${t('panels.rahbar.terminal')}: ${formatNumber(
                day.terminal,
              )}\n${t('panels.rahbar.transfer')}: ${formatNumber(day.transfer)}`}
            >
              <div className="day-bar-stack" style={{ height: `${(total / max) * 100}%` }}>
                {segments.map((segment) =>
                  segment.value > 0 ? (
                    <i
                      key={segment.key}
                      style={{
                        height: `${(segment.value / Math.max(1, total)) * 100}%`,
                        background: segment.color,
                      }}
                    />
                  ) : null,
                )}
              </div>
              <span className="day-bar-label">
                {(days.length - 1 - index) % every === 0 ? formatDayMonth(date, language) : ''}
              </span>
            </div>
          )
        })}
      </div>
      <div className="day-bars-axis muted sm">
        {t('panels.rahbar.chartMax', { value: formatCompactNumber(max, language) })}
      </div>
      <div className="lc-legend">
        <span>
          <i style={{ background: 'var(--c3)' }} />
          {t('panels.rahbar.cash')}
        </span>
        <span>
          <i style={{ background: 'var(--c1)' }} />
          {t('panels.rahbar.terminal')}
        </span>
        <span>
          <i style={{ background: 'var(--c2)' }} />
          {t('panels.rahbar.transfer')}
        </span>
      </div>
    </div>
  )
}

function OverviewTab() {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const [range, setRange] = useState<Range>('last30')
  const span = spanFor(range, now)
  const days = useRahbarDays(span)
  const fuels = usePanelFuels()
  const fuelMap = new Map((fuels.data ?? []).map((fuel) => [fuel.id, fuel]))
  const rows = days.data ?? []

  const sum = (pick: (day: (typeof rows)[number]) => number) =>
    rows.reduce((total, day) => total + pick(day), 0)
  const sales = sum((day) => day.sales)
  const cash = sum((day) => day.cash)
  const terminal = sum((day) => day.terminal)
  const otherIncome = sum((day) => day.otherIncome)
  const expense = sum((day) => day.expense)
  const net = sales + otherIncome - expense
  const activeDays = rows.filter((day) => day.sales > 0).length

  // Yoqilg'i turlari bo'yicha jami: miqdor, summa, o'rtacha narx, ulushi
  const byFuel = new Map<string, { quantity: number; amount: number }>()
  for (const day of rows) {
    for (const item of day.fuels) {
      const current = byFuel.get(item.fuelId) ?? { quantity: 0, amount: 0 }
      byFuel.set(item.fuelId, {
        quantity: current.quantity + item.quantity,
        amount: current.amount + item.amount,
      })
    }
  }
  const fuelOrder = (id: string) => fuelMap.get(id)?.sortOrder ?? 999
  const fuelTotals = [...byFuel.entries()]
    .map(([fuelId, value]) => ({ fuelId, ...value }))
    .sort((a, b) => fuelOrder(a.fuelId) - fuelOrder(b.fuelId))
  const fuelSales = fuelTotals.reduce((total, item) => total + item.amount, 0)
  const tableFuels = fuelTotals.map((item) => item.fuelId)
  const newestFirst = [...rows].reverse()

  return (
    <>
      <div className="section-head">
        <div className="muted sm">
          {formatLongDate(dateFromKey(span.from), language)} —{' '}
          {formatLongDate(dateFromKey(span.to), language)}
        </div>
        <Seg
          label={t('admin.daily.range')}
          value={range}
          onChange={setRange}
          options={[
            { value: 'last7', label: t('panels.rahbar.ranges.last7') },
            { value: 'last30', label: t('admin.daily.ranges.last30') },
            { value: 'month', label: t('admin.daily.ranges.month') },
            { value: 'previous', label: t('admin.daily.ranges.previous') },
          ]}
        />
      </div>

      {days.isError ? (
        <div className="alert">{t(`errors.${toAppError(days.error).code}`)}</div>
      ) : null}

      <div className="ad-grid kpis">
        <Kpi
          label={t('panels.rahbar.sales')}
          value={days.isPending ? '…' : formatNumber(sales)}
          sub={t('panels.rahbar.salesSub', {
            days: activeDays,
            avg: formatNumber(activeDays ? sales / activeDays : 0),
          })}
          icon={Fuel}
          color="var(--c1)"
        />
        <Kpi
          label={t('panels.rahbar.cash')}
          value={days.isPending ? '…' : formatNumber(cash)}
          sub={t('panels.rahbar.cashSub')}
          icon={Banknote}
          color="var(--c3)"
        />
        <Kpi
          label={t('panels.rahbar.terminal')}
          value={days.isPending ? '…' : formatNumber(terminal)}
          sub={t('panels.rahbar.terminalSub')}
          icon={CreditCard}
          color="var(--c2)"
        />
        <Kpi
          label={t('panels.rahbar.net')}
          value={
            days.isPending ? (
              '…'
            ) : (
              <span style={{ color: net < 0 ? 'var(--bad)' : undefined }}>
                {net < 0 ? '−' : ''}
                {formatNumber(Math.abs(net))}
              </span>
            )
          }
          sub={t('panels.rahbar.netSub', {
            income: formatNumber(otherIncome),
            expense: formatNumber(expense),
          })}
          icon={Wallet}
          color="var(--c4)"
        />
      </div>

      <div className="dash-row r-main">
        <div className="card">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('panels.rahbar.chartTitle')}</h2>
              <div className="muted sm">{t('panels.rahbar.chartSub')}</div>
            </div>
          </div>
          {days.isPending ? (
            <Skel height={220} />
          ) : rows.length === 0 ? (
            <div className="empty">{t('panels.rahbar.empty')}</div>
          ) : (
            <DayBars days={rows} />
          )}
        </div>

        <div className="card">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('panels.rahbar.byFuel')}</h2>
              <div className="muted sm">{t('panels.rahbar.byFuelSub')}</div>
            </div>
          </div>
          {days.isPending ? (
            <Skel height={220} />
          ) : fuelTotals.length === 0 ? (
            <div className="empty">{t('panels.rahbar.noFuelSales')}</div>
          ) : (
            <div className="hbars">
              {fuelTotals.map((item) => {
                const fuel = fuelMap.get(item.fuelId)
                const share = fuelSales > 0 ? (item.amount / fuelSales) * 100 : 0
                return (
                  <div
                    key={item.fuelId}
                    style={{ '--k': `var(--c${fuel?.colorSlot ?? 1})` } as CSSProperties}
                  >
                    <div className="hbar-top">
                      <span>
                        <Gauge aria-hidden="true" />
                        {fuel?.name[language] ?? '—'}
                      </span>
                      <span>
                        <b>{formatNumber(item.amount)}</b>
                        <em>{formatNumber(share, 1)}%</em>
                      </span>
                    </div>
                    <div className="hbar">
                      <i style={{ width: `${Math.max(2, share)}%` }} />
                    </div>
                    <div className="muted sm fuel-line-sub">
                      {fuel
                        ? formatQuantity(item.quantity, fuel.unit, language)
                        : formatNumber(item.quantity, 3)}
                      {item.quantity > 0 ? (
                        <>
                          {' · '}
                          {t('panels.rahbar.avgPrice', {
                            price: formatNumber(item.amount / item.quantity),
                            unit: fuel ? formatUnit(fuel.unit, language) : '',
                          })}
                        </>
                      ) : null}
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('panels.rahbar.historyTitle')}</h2>
            <div className="muted sm">{t('panels.rahbar.historySub')}</div>
          </div>
        </div>
        {days.isPending ? (
          <Skel height={300} />
        ) : rows.length === 0 ? (
          <div className="empty">{t('panels.rahbar.empty')}</div>
        ) : (
          <div className="table-wrap">
            <table className="tbl" style={{ minWidth: 640 + tableFuels.length * 110 }}>
              <thead>
                <tr>
                  <th scope="col">{t('panels.day')}</th>
                  {tableFuels.map((fuelId) => (
                    <th key={fuelId} scope="col" className="right">
                      <FuelName fuel={fuelMap.get(fuelId)} />
                    </th>
                  ))}
                  <th scope="col" className="right">
                    {t('panels.rahbar.sales')}
                  </th>
                  <th scope="col" className="right">
                    {t('panels.rahbar.cash')}
                  </th>
                  <th scope="col" className="right">
                    {t('panels.rahbar.terminal')}
                  </th>
                  <th scope="col" className="right">
                    {t('panels.rahbar.expense')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {newestFirst.map((day) => (
                  <tr key={day.day} className={day.sales === 0 ? 'row-quiet' : undefined}>
                    <td className="nowrap">
                      <strong>{formatDayMonth(dateFromKey(day.day), language)}</strong>
                      <div className="muted sm">
                        {formatWeekday(dateFromKey(day.day), language)}
                      </div>
                    </td>
                    {tableFuels.map((fuelId) => {
                      const item = day.fuels.find((entry) => entry.fuelId === fuelId)
                      const fuel = fuelMap.get(fuelId)
                      return (
                        <td key={fuelId} className="right">
                          {item && item.quantity > 0 ? (
                            <>
                              <span className="num">
                                {fuel
                                  ? formatQuantity(item.quantity, fuel.unit, language)
                                  : formatNumber(item.quantity, 3)}
                              </span>
                              <div className="muted sm num">{formatNumber(item.amount)}</div>
                            </>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                      )
                    })}
                    <td className="right">
                      <Money value={day.sales} strong />
                    </td>
                    <td className="right">
                      <Money value={day.cash} />
                    </td>
                    <td className="right">
                      <Money value={day.terminal} />
                    </td>
                    <td className="right">
                      {day.expense > 0 ? (
                        <Money value={day.expense} />
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{t('reports.table.total')}</th>
                  {tableFuels.map((fuelId) => {
                    const item = byFuel.get(fuelId)
                    const fuel = fuelMap.get(fuelId)
                    return (
                      <td key={fuelId} className="right num">
                        {item
                          ? fuel
                            ? formatQuantity(item.quantity, fuel.unit, language)
                            : formatNumber(item.quantity, 3)
                          : '—'}
                      </td>
                    )
                  })}
                  <td className="right">
                    <Money value={sales} strong />
                  </td>
                  <td className="right">
                    <Money value={cash} />
                  </td>
                  <td className="right">
                    <Money value={terminal} />
                  </td>
                  <td className="right">
                    <Money value={expense} />
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </>
  )
}

// ── Partiyalar (FIFO) ──────────────────────────────────────────────────────

const STATUS_BADGE: Record<BatchStatus, string> = {
  waiting: 'badge badge-info',
  selling: 'badge badge-warn',
  finished: 'badge badge-ok',
}

function BatchRow({ batch, fuel }: { batch: FuelBatch; fuel: FuelCategory | undefined }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const status = batchStatus(batch)
  const soldPct = batch.quantity > 0 ? Math.min(100, (batch.sold / batch.quantity) * 100) : 0
  const qty = (value: number) =>
    fuel ? formatQuantity(value, fuel.unit, language) : formatNumber(value, 3)
  const margin =
    batch.salePrice !== null && batch.unitCost !== null ? batch.salePrice - batch.unitCost : null
  return (
    <tr>
      <td>
        <FuelName fuel={fuel} />
        <div className="muted sm">
          {formatDateTime(new Date(batch.deliveredAt), language, now)}
          {batch.supplier ? ` · ${batch.supplier}` : ''}
          {batch.documentNumber ? ` · №${batch.documentNumber}` : ''}
        </div>
      </td>
      <td className="right num">{qty(batch.quantity)}</td>
      <td className="right">
        <Money value={batch.unitCost} />
        {batch.totalCost !== null ? (
          <div className="muted sm num">{formatNumber(batch.totalCost)}</div>
        ) : null}
      </td>
      <td className="right">
        <Money value={batch.salePrice} />
        {margin !== null ? (
          <div className="muted sm num">
            {t('panels.rahbar.batches.margin', {
              value: `${margin < 0 ? '−' : '+'}${formatNumber(Math.abs(margin))}`,
            })}
          </div>
        ) : null}
      </td>
      <td style={{ minWidth: 150 }}>
        <div
          className="hbar"
          style={{ '--k': `var(--c${fuel?.colorSlot ?? 1})` } as CSSProperties}
          title={`${formatNumber(soldPct, 1)}%`}
        >
          <i style={{ width: `${soldPct}%` }} />
        </div>
        <div className="muted sm num batch-sold">
          {qty(batch.sold)} · {formatNumber(soldPct, 1)}%
        </div>
      </td>
      <td className="right num">
        {batch.remaining > 0 ? (
          <strong>{qty(batch.remaining)}</strong>
        ) : (
          <span className="muted">0</span>
        )}
      </td>
      <td className="right">
        <Money value={batch.revenue} strong />
      </td>
      <td className="right">
        {batch.profit === null ? (
          <span className="muted" title={t('panels.rahbar.batches.noCost')}>
            —
          </span>
        ) : (
          <strong className="num" style={{ color: batch.profit < 0 ? 'var(--bad)' : 'var(--ok)' }}>
            {batch.profit < 0 ? '−' : '+'}
            {formatNumber(Math.abs(batch.profit))}
          </strong>
        )}
      </td>
      <td>
        <span className={STATUS_BADGE[status]}>{t(`panels.rahbar.batches.status.${status}`)}</span>
        <div className="muted sm nowrap">
          {status === 'finished' && batch.finishedAt
            ? t('panels.rahbar.batches.finishedAt', {
                date: formatDateTime(new Date(batch.finishedAt), language, now),
              })
            : batch.firstSaleAt
              ? t('panels.rahbar.batches.startedAt', {
                  date: formatDateTime(new Date(batch.firstSaleAt), language, now),
                })
              : ''}
        </div>
      </td>
    </tr>
  )
}

function BatchesTab() {
  const { t } = useTranslation()
  const language = useLanguage()
  const batches = useFuelBatches()
  const fuelMap = useFuelMap()
  const [fuelFilter, setFuelFilter] = useState('all')
  const [showFinished, setShowFinished] = useState(false)
  const all = batches.data ?? []
  const fuelIds = [...new Set(all.map((batch) => batch.fuelId))].sort(
    (a, b) => (fuelMap.get(a)?.sortOrder ?? 999) - (fuelMap.get(b)?.sortOrder ?? 999),
  )
  const byFuel = all.filter((batch) => fuelFilter === 'all' || batch.fuelId === fuelFilter)
  const finishedCount = byFuel.filter((batch) => batchStatus(batch) === 'finished').length
  const shown = (showFinished ? byFuel : byFuel.filter((b) => batchStatus(b) !== 'finished'))
    .slice()
    .sort((a, b) => b.deliveredAt.localeCompare(a.deliveredAt))

  // Har bir yoqilg'i turi bo'yicha: partiyalardagi qoldiq va sotilmagan qismning tannarxi
  const stock = fuelIds.map((fuelId) => {
    const list = all.filter((batch) => batch.fuelId === fuelId)
    const remaining = list.reduce((sum, batch) => sum + Math.max(0, batch.remaining), 0)
    const value = list.reduce(
      (sum, batch) => sum + Math.max(0, batch.remaining) * (batch.unitCost ?? 0),
      0,
    )
    const profit = list.reduce((sum, batch) => sum + (batch.profit ?? 0), 0)
    const current = list
      .filter((batch) => batchStatus(batch) === 'selling')
      .sort((a, b) => a.deliveredAt.localeCompare(b.deliveredAt))[0]
    return { fuelId, remaining, value, profit, current }
  })

  return (
    <>
      <div className="alert info">{t('panels.rahbar.batches.fifo')}</div>

      {batches.isPending ? (
        <Skel height={120} />
      ) : stock.length > 0 ? (
        <div className="ad-grid batch-stock">
          {stock.map((item) => {
            const fuel = fuelMap.get(item.fuelId)
            return (
              <div
                key={item.fuelId}
                className="card stock-card"
                style={{ '--k': `var(--c${fuel?.colorSlot ?? 1})` } as CSSProperties}
              >
                <div className="stat-label">
                  <FuelName fuel={fuel} />
                </div>
                <div className="stat-value num">
                  {fuel
                    ? formatQuantity(item.remaining, fuel.unit, language)
                    : formatNumber(item.remaining, 3)}
                </div>
                <div className="stat-sub">
                  {t('panels.rahbar.batches.stockValue', { value: formatNumber(item.value) })}
                </div>
                <div className="stat-sub">
                  {item.current?.salePrice
                    ? t('panels.rahbar.batches.currentPrice', {
                        price: formatNumber(item.current.salePrice),
                      })
                    : null}
                </div>
              </div>
            )
          })}
        </div>
      ) : null}

      <div className="card">
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('panels.rahbar.batches.title')}</h2>
            <div className="muted sm">{t('panels.rahbar.batches.sub')}</div>
          </div>
          <div className="btn-row">
            {fuelIds.length > 1 ? (
              <Seg
                label={t('panels.rahbar.batches.fuelFilter')}
                value={fuelFilter}
                onChange={setFuelFilter}
                options={[
                  { value: 'all', label: t('panels.rahbar.batches.allFuels') },
                  ...fuelIds.map((id) => ({
                    value: id,
                    label: fuelMap.get(id)?.name[language] ?? '—',
                  })),
                ]}
              />
            ) : null}
            {finishedCount > 0 ? (
              <label className="switch-line">
                <Switch
                  checked={showFinished}
                  onChange={setShowFinished}
                  label={t('panels.rahbar.batches.showFinished')}
                />
                <span>
                  {t('panels.rahbar.batches.showFinishedCount', { count: finishedCount })}
                </span>
              </label>
            ) : null}
          </div>
        </div>
        {batches.isPending ? (
          <Skel height={260} />
        ) : batches.isError ? (
          <div className="alert">{t(`errors.${toAppError(batches.error).code}`)}</div>
        ) : all.length === 0 ? (
          <div className="empty">{t('panels.rahbar.batches.empty')}</div>
        ) : shown.length === 0 ? (
          <div className="empty">{t('panels.rahbar.batches.allFinished')}</div>
        ) : (
          <div className="table-wrap">
            <table className="tbl" style={{ minWidth: 1100 }}>
              <thead>
                <tr>
                  <th scope="col">{t('panels.rahbar.batches.batch')}</th>
                  <th scope="col" className="right">
                    {t('panels.rahbar.batches.quantity')}
                  </th>
                  <th scope="col" className="right">
                    {t('panels.rahbar.batches.unitCost')}
                  </th>
                  <th scope="col" className="right">
                    {t('panels.rahbar.batches.salePrice')}
                  </th>
                  <th scope="col">{t('panels.rahbar.batches.sold')}</th>
                  <th scope="col" className="right">
                    {t('panels.rahbar.batches.remaining')}
                  </th>
                  <th scope="col" className="right">
                    {t('panels.rahbar.batches.revenue')}
                  </th>
                  <th scope="col" className="right">
                    {t('panels.rahbar.batches.profit')}
                  </th>
                  <th scope="col">{t('panels.rahbar.batches.state')}</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((batch) => (
                  <BatchRow key={batch.id} batch={batch} fuel={fuelMap.get(batch.fuelId)} />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  )
}

// ── Kolonkalar ─────────────────────────────────────────────────────────────

function PumpModal({
  open,
  pump,
  pumps,
  fuels,
  onClose,
}: {
  open: boolean
  pump: Pump | null
  pumps: readonly Pump[]
  fuels: readonly FuelCategory[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const save = useSavePump()
  const nameId = useId()
  const fuelId = useId()
  const meterId = useId()
  const [wasOpen, setWasOpen] = useState(false)
  const [name, setName] = useState('')
  const [fuel, setFuel] = useState('')
  const [hasMeter, setHasMeter] = useState(true)
  const [meter, setMeter] = useState('0')
  const [active, setActive] = useState(true)
  const [shown, setShown] = useState(false)
  // Har ochilganda maydonlar tanlangan kolonkadan (yoki bo'sh) to'ldiriladi
  if (wasOpen !== open) {
    setWasOpen(open)
    if (open) {
      setName(pump?.name ?? '')
      setFuel(pump?.fuelId ?? fuels.find((item) => item.isActive)?.id ?? '')
      setHasMeter(pump?.hasMeter ?? true)
      setMeter(decimalToInput(pump?.initialMeter ?? 0))
      setActive(pump?.isActive ?? true)
      setShown(false)
    }
  }

  const trimmed = name.trim()
  const nameError = !trimmed ? 'required' : trimmed.length > 40 ? 'tooLong' : null
  const duplicate = pumps.some(
    (item) => item.id !== pump?.id && item.name.trim().toLowerCase() === trimmed.toLowerCase(),
  )
  const meterError = hasMeter ? validateDecimal(meter, { max: 1e10, decimals: 3 }) : null
  const fuelError = fuel ? null : 'required'
  const invalid = Boolean(nameError || duplicate || meterError || fuelError)

  function submit() {
    setShown(true)
    if (invalid) return
    save.mutate(
      {
        id: pump?.id ?? null,
        input: {
          name: trimmed,
          fuelId: fuel,
          hasMeter,
          initialMeter: hasMeter ? (parseDecimal(meter) ?? 0) : 0,
          isActive: active,
        },
        existing: pumps,
      },
      {
        onSuccess: () => {
          toast(t(pump ? 'panels.rahbar.pumps.updated' : 'panels.rahbar.pumps.added'))
          onClose()
        },
        onError: (err) => toast(t(`errors.${toAppError(err).code}`), true),
      },
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t(pump ? 'panels.rahbar.pumps.editTitle' : 'panels.rahbar.pumps.addTitle')}
      sub={t('panels.rahbar.pumps.modalSub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={save.isPending}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div>
          <label className="lbl" htmlFor={nameId}>
            {t('panels.rahbar.pumps.name')}
            <span className="req">*</span>
          </label>
          <input
            id={nameId}
            className="field"
            maxLength={40}
            value={name}
            placeholder={t('panels.rahbar.pumps.namePlaceholder')}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={shown && (Boolean(nameError) || duplicate)}
            data-autofocus
          />
          {shown && nameError ? (
            <div className="err">{t(`validation.${nameError}`)}</div>
          ) : shown && duplicate ? (
            <div className="err">{t('panels.rahbar.pumps.duplicate')}</div>
          ) : null}
        </div>
        <div>
          <label className="lbl" htmlFor={fuelId}>
            {t('panels.rahbar.pumps.fuel')}
            <span className="req">*</span>
          </label>
          <select
            id={fuelId}
            className="field"
            value={fuel}
            onChange={(event) => setFuel(event.target.value)}
            aria-invalid={shown && Boolean(fuelError)}
          >
            <option value="" disabled>
              {t('panels.rahbar.pumps.chooseFuel')}
            </option>
            {fuels.map((item) => (
              <option key={item.id} value={item.id} disabled={!item.isActive && item.id !== fuel}>
                {item.name[language]}
              </option>
            ))}
          </select>
          {shown && fuelError ? <div className="err">{t('validation.required')}</div> : null}
        </div>
        <div className="span2 switch-line">
          <Switch
            checked={hasMeter}
            onChange={setHasMeter}
            label={t('panels.rahbar.pumps.hasMeter')}
          />
          <div>
            <strong>{t('panels.rahbar.pumps.hasMeter')}</strong>
            <div className="muted sm">{t('panels.rahbar.pumps.hasMeterHint')}</div>
          </div>
        </div>
        {hasMeter ? (
          <div>
            <label className="lbl" htmlFor={meterId}>
              {t('panels.rahbar.pumps.initialMeter')}
            </label>
            <input
              id={meterId}
              className="field"
              inputMode="decimal"
              value={meter}
              onChange={(event) => setMeter(event.target.value)}
              aria-invalid={shown && Boolean(meterError)}
            />
            {shown && meterError ? (
              <div className="err">{t(`validation.${meterError}`)}</div>
            ) : (
              <div className="hint">{t('panels.rahbar.pumps.initialMeterHint')}</div>
            )}
          </div>
        ) : null}
        <div className="span2 switch-line">
          <Switch checked={active} onChange={setActive} label={t('panels.rahbar.pumps.active')} />
          <div>
            <strong>{t('panels.rahbar.pumps.active')}</strong>
            <div className="muted sm">{t('panels.rahbar.pumps.activeHint')}</div>
          </div>
        </div>
      </div>
    </Modal>
  )
}

function PumpsTab() {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const profile = useCurrentProfile()
  const pumps = usePumps()
  const fuels = usePanelFuels()
  const remove = useDeletePump()
  const fuelMap = new Map((fuels.data ?? []).map((fuel) => [fuel.id, fuel]))
  const canEdit = can(profile, 'kassa', 'edit')
  const canDelete = can(profile, 'kassa', 'delete')
  const [editing, setEditing] = useState<Pump | null>(null)
  const [adding, setAdding] = useState(false)
  const [deleting, setDeleting] = useState<Pump | null>(null)
  const list = pumps.data ?? []

  return (
    <div className="card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('panels.rahbar.pumps.title')}</h2>
          <div className="muted sm">{t('panels.rahbar.pumps.sub')}</div>
        </div>
        {canEdit ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setAdding(true)}
            disabled={(fuels.data ?? []).length === 0}
          >
            <Plus aria-hidden="true" />
            {t('panels.rahbar.pumps.add')}
          </button>
        ) : null}
      </div>
      {pumps.isPending ? (
        <Skel height={200} />
      ) : pumps.isError ? (
        <div className="alert">{t(`errors.${toAppError(pumps.error).code}`)}</div>
      ) : list.length === 0 ? (
        <div className="empty">{t('panels.rahbar.pumps.empty')}</div>
      ) : (
        <div className="table-wrap">
          <table className="tbl" style={{ minWidth: 640 }}>
            <thead>
              <tr>
                <th scope="col">{t('panels.rahbar.pumps.name')}</th>
                <th scope="col">{t('panels.rahbar.pumps.fuel')}</th>
                <th scope="col">{t('panels.rahbar.pumps.meter')}</th>
                <th scope="col">{t('panels.rahbar.pumps.state')}</th>
                {canEdit || canDelete ? (
                  <th scope="col" className="right">
                    <span className="sr-only">{t('common.actions')}</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {list.map((pump) => {
                const fuel = fuelMap.get(pump.fuelId)
                return (
                  <tr key={pump.id}>
                    <td>
                      <strong>{pump.name}</strong>
                    </td>
                    <td>
                      <FuelName fuel={fuel} />
                    </td>
                    <td>
                      {pump.hasMeter ? (
                        <span className="num">
                          {t('panels.rahbar.pumps.meterFrom', {
                            value: fuel
                              ? formatQuantity(pump.initialMeter, fuel.unit, language)
                              : formatNumber(pump.initialMeter, 3),
                          })}
                        </span>
                      ) : (
                        <span className="muted">{t('panels.rahbar.pumps.noMeter')}</span>
                      )}
                    </td>
                    <td>
                      <span className={pump.isActive ? 'badge badge-ok' : 'badge'}>
                        {t(pump.isActive ? 'panels.rahbar.pumps.on' : 'panels.rahbar.pumps.off')}
                      </span>
                    </td>
                    {canEdit || canDelete ? (
                      <td className="right nowrap">
                        {canEdit ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-icon"
                            aria-label={t('common.edit')}
                            title={t('common.edit')}
                            onClick={() => setEditing(pump)}
                          >
                            <Pencil aria-hidden="true" />
                          </button>
                        ) : null}
                        {canDelete ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-icon"
                            aria-label={t('common.delete')}
                            title={t('common.delete')}
                            onClick={() => setDeleting(pump)}
                          >
                            <Trash2 aria-hidden="true" />
                          </button>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {canEdit ? (
        <PumpModal
          open={adding || editing !== null}
          pump={editing}
          pumps={list}
          fuels={fuels.data ?? []}
          onClose={() => {
            setAdding(false)
            setEditing(null)
          }}
        />
      ) : null}
      <ConfirmModal
        open={deleting !== null}
        title={t('panels.rahbar.pumps.deleteTitle', { name: deleting?.name ?? '' })}
        body={t('panels.rahbar.pumps.deleteBody')}
        confirmLabel={t('common.delete')}
        danger
        pending={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          if (!deleting) return
          remove.mutate(deleting.id, {
            onSuccess: () => {
              toast(t('panels.deleted'))
              setDeleting(null)
            },
            onError: (err) => {
              toast(t(`errors.${toAppError(err).code}`), true)
              setDeleting(null)
            },
          })
        }}
      />
    </div>
  )
}

// ── Tuzatishlar jurnali ────────────────────────────────────────────────────

const TABLE_LABEL = {
  fuel_transactions: 'panels.rahbar.corrections.sale',
  terminal_payments: 'panels.rahbar.corrections.payment',
  terminal_zreports: 'panels.rahbar.corrections.zreport',
} as const satisfies Record<Correction['table'], string>

function CorrectionsTab() {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const corrections = useCorrections()
  const list = corrections.data ?? []

  return (
    <div className="card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('panels.rahbar.corrections.title')}</h2>
          <div className="muted sm">{t('panels.rahbar.corrections.sub')}</div>
        </div>
      </div>
      {corrections.isPending ? (
        <Skel height={240} />
      ) : corrections.isError ? (
        <div className="alert">{t(`errors.${toAppError(corrections.error).code}`)}</div>
      ) : list.length === 0 ? (
        <div className="empty">{t('panels.rahbar.corrections.empty')}</div>
      ) : (
        <div className="table-wrap">
          <table className="tbl" style={{ minWidth: 760 }}>
            <thead>
              <tr>
                <th scope="col">{t('panels.rahbar.corrections.when')}</th>
                <th scope="col">{t('panels.rahbar.corrections.what')}</th>
                <th scope="col" className="right">
                  {t('panels.rahbar.corrections.amount')}
                </th>
                <th scope="col">{t('panels.rahbar.corrections.reason')}</th>
                <th scope="col">{t('panels.rahbar.corrections.who')}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((item) => (
                <tr key={item.id}>
                  <td className="nowrap">{formatDateTime(new Date(item.at), language, now)}</td>
                  <td>
                    <div>{t(TABLE_LABEL[item.table])}</div>
                    <span
                      className={item.action === 'delete' ? 'badge badge-bad' : 'badge badge-warn'}
                    >
                      {t(item.action === 'delete' ? 'panels.deleted' : 'panels.corrected')}
                    </span>
                  </td>
                  <td className="right nowrap">
                    {item.oldAmount !== null ? (
                      <span className="num muted strike">{formatNumber(item.oldAmount)}</span>
                    ) : null}
                    {item.action === 'update' && item.newAmount !== null ? (
                      <>
                        {' → '}
                        <strong className="num">{formatNumber(item.newAmount)}</strong>
                      </>
                    ) : null}
                  </td>
                  <td className="reason-cell">{item.reason ?? <span className="muted">—</span>}</td>
                  <td>{item.actorName ?? <span className="muted">—</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

/**
 * Rahbar paneli (faqat ega va admin): kunlik savdo — qaysi yoqilg'idan qancha sotilgani,
 * naqd va terminal; yoqilg'i partiyalari (qachon keldi, nechpuldan, qanchadan sotildi,
 * qachon tugadi, foyda); kolonkalar; kassir yozuvlariga kiritilgan tuzatishlar jurnali.
 */
export function RahbarPage() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const [tab, setTab] = useState<Tab>('overview')
  const showPumps = can(profile, 'kassa', 'view')
  const showCorrections = can(profile, 'kassa', 'edit') || can(profile, 'terminal', 'edit')

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c4)' } as CSSProperties}>
          <div className="res-ico">
            <Crown aria-hidden="true" />
          </div>
          <div>
            <h1>{t('nav.rahbar')}</h1>
            <p>{t('panels.rahbar.sub')}</p>
          </div>
        </div>
      </div>

      <Tabs<Tab>
        label={t('nav.rahbar')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'overview', label: t('panels.rahbar.tabs.overview') },
          { value: 'batches', label: t('panels.rahbar.tabs.batches') },
          ...(showPumps ? [{ value: 'pumps' as const, label: t('panels.rahbar.tabs.pumps') }] : []),
          ...(showCorrections
            ? [{ value: 'corrections' as const, label: t('panels.rahbar.tabs.corrections') }]
            : []),
        ]}
      />

      {tab === 'overview' ? (
        <OverviewTab />
      ) : tab === 'batches' ? (
        <BatchesTab />
      ) : tab === 'pumps' && showPumps ? (
        <PumpsTab />
      ) : tab === 'corrections' && showCorrections ? (
        <CorrectionsTab />
      ) : (
        <OverviewTab />
      )}
    </div>
  )
}
