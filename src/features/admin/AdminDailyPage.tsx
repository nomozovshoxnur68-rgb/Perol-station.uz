import {
  CalendarCheck,
  ChevronDown,
  ChevronRight,
  Download,
  LoaderCircle,
  Lock,
  RefreshCw,
} from 'lucide-react'
import { Fragment, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import {
  cashFlow,
  cashGap,
  closingState,
  emptyDay,
  expectedCash,
  netResult,
  sumFinance,
  totalIncome,
  type ClosingState,
  type FinanceDay,
} from '@/features/finance/calc'
import { useClosings, useCloseDay, useDailyFinance, type Span } from '@/features/finance/queries'
import { useLanguage } from '@/i18n/useLanguage'
import {
  addDays,
  dateFromKey,
  formatDateTime,
  formatLongDate,
  isDateKey,
  monthStartKey,
  toDateKey,
} from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { ConfirmModal, Seg, Skel } from './kit'
import { useToast } from './toast'

type Range = 'month' | 'previous' | 'last30' | 'custom'

const STATE_BADGE: Record<ClosingState, string> = {
  today: 'badge',
  open: 'badge badge-warn',
  closed: 'badge badge-ok',
  changed: 'badge badge-bad',
}

/** "06.12.2026" */
function dotted(key: string): string {
  const [year, month, day] = key.split('-')
  return `${day}.${month}.${year}`
}

function rangeSpan(range: Range, now: Date, custom: Span): Span {
  const today = toDateKey(now)
  if (range === 'previous') {
    const start = monthStartKey(now)
    return { from: monthStartKey(now, 1), to: toDateKey(addDays(dateFromKey(start), -1)) }
  }
  if (range === 'last30') return { from: toDateKey(addDays(now, -29)), to: today }
  if (range === 'custom') return custom
  return { from: monthStartKey(now), to: today }
}

function Money({ value, signed = false }: { value: number | null; signed?: boolean }) {
  if (value === null) return <span className="muted">—</span>
  const text = formatNumber(Math.abs(value))
  return (
    <span className="num">
      {signed || value < 0 ? (value < 0 ? '−' : value > 0 ? '+' : '') : ''}
      {text}
    </span>
  )
}

function Gap({ value }: { value: number | null }) {
  if (value === null) return <span className="muted">—</span>
  const color = value === 0 ? 'var(--ok)' : value < 0 ? 'var(--bad)' : 'var(--warn)'
  return (
    <strong className="num" style={{ color }}>
      {value === 0 ? '0' : `${value < 0 ? '−' : '+'}${formatNumber(Math.abs(value))}`}
    </strong>
  )
}

/** Kun tafsiloti: to'lov turlari, kassa harakati va (o'zgargan bo'lsa) yopilgan paytdagi raqamlar */
function DayDetails({ day, closed }: { day: FinanceDay; closed: FinanceDay | undefined }) {
  const { t } = useTranslation()
  const lines: [string, number | null][] = [
    [t('admin.daily.fuelCash'), day.fuel.cash],
    [t('admin.daily.fuelCard'), day.fuel.card],
    [t('admin.daily.fuelTransfer'), day.fuel.transfer],
    [t('admin.daily.other'), day.other.total],
    [t('admin.daily.expenseCash'), day.expense.cash],
    [t('admin.daily.expenseOther'), day.expense.card + day.expense.transfer],
    [t('admin.daily.cashIn'), day.cashIn],
    [t('admin.daily.cashOut'), day.cashOut],
    [t('admin.daily.opening'), day.opening],
    [t('admin.daily.cashFlow'), cashFlow(day)],
  ]
  return (
    <div className="daily-detail">
      <div className="mini-kv">
        {lines.map(([label, value]) => (
          <div key={label}>
            <small>{label}</small>
            <b>
              <Money value={value} />
            </b>
          </div>
        ))}
      </div>
      {closed ? (
        <div className="hint">
          {t('admin.daily.atClosing', {
            income: formatNumber(totalIncome(closed)),
            expense: formatNumber(closed.expense.total),
            net: formatNumber(netResult(closed)),
          })}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Kunlik hisob (admin): har bir kunning kirim-chiqimi avtomatik hisoblanadi,
 * kunlar yopiladi (server har kecha o'zi yopadi), yopilgandan keyin o'zgarganlar ajratiladi.
 */
export function AdminDailyPage({
  embedded = false,
  canClose = true,
  onOpenDay,
}: {
  /** Kunlik hisobot sahifasining "Davr" bo'limida: sarlavha takrorlanmaydi */
  embedded?: boolean
  /** Kunni yopish — faqat admin va ega */
  canClose?: boolean
  /** Kunning to'liq hisobotini ochish */
  onOpenDay?: (key: string) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const now = useNow()
  const todayKey = toDateKey(now)
  const yesterdayKey = toDateKey(addDays(now, -1))
  const [range, setRange] = useState<Range>('month')
  const [custom, setCustom] = useState<Span>(() => ({ from: monthStartKey(now), to: todayKey }))
  const [expanded, setExpanded] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<FinanceDay | null>(null)
  const [exporting, setExporting] = useState(false)
  const customError =
    range === 'custom' &&
    (!isDateKey(custom.from) ||
      !isDateKey(custom.to) ||
      custom.from > custom.to ||
      custom.to > todayKey)
  // Noto'g'ri oraliq tanlansa — joriy oy ko'rsatilib turadi
  const span = rangeSpan(customError ? 'month' : range, now, custom)
  const days = useDailyFinance(span)
  const closings = useClosings(span)
  const close = useCloseDay()

  const closedMap = new Map((closings.data ?? []).map((item) => [item.key, item]))
  const list = days.data ?? []
  const rows = [...list].reverse()
  const totals = sumFinance(list)
  const states = new Map(
    list.map((day) => [day.key, closingState(day, closedMap.get(day.key)?.data, todayKey)]),
  )
  const count = (state: ClosingState) =>
    [...states.values()].filter((item) => item === state).length
  const past = list.filter((day) => day.key < todayKey).length

  function askClose(day: FinanceDay) {
    setConfirm(day)
  }

  function doClose() {
    if (!confirm) return
    const day = confirm
    close.mutate(
      { day: day.key, data: day },
      {
        onSuccess: () => {
          setConfirm(null)
          toast(t('admin.daily.closed', { date: dotted(day.key) }))
        },
        onError: (error) => {
          setConfirm(null)
          toast(t(`errors.${toAppError(error).code}`), true)
        },
      },
    )
  }

  async function exportExcel() {
    setExporting(true)
    try {
      const { exportXlsx } = await import('@/lib/xlsx')
      const header = (key: string) => t(`admin.daily.columns.${key as 'date'}`)
      await exportXlsx(`kunlik_hisob_${span.from}_${span.to}.xlsx`, [
        {
          name: t('admin.pages.daily'),
          columns: [
            { header: header('date'), width: 12 },
            { header: header('vehicles'), width: 10, numFmt: '#,##0' },
            { header: header('fuel'), width: 16, numFmt: '#,##0' },
            { header: header('other'), width: 14, numFmt: '#,##0' },
            { header: header('expense'), width: 14, numFmt: '#,##0' },
            { header: header('net'), width: 16, numFmt: '#,##0' },
            { header: header('expected'), width: 16, numFmt: '#,##0' },
            { header: header('counted'), width: 16, numFmt: '#,##0' },
            { header: header('gap'), width: 12, numFmt: '#,##0' },
            { header: header('state'), width: 22 },
          ],
          rows: [
            ...list.map((day) => [
              dotted(day.key),
              day.vehicles,
              day.fuel.total,
              day.other.total,
              day.expense.total,
              netResult(day),
              expectedCash(day),
              day.closing,
              cashGap(day),
              t(`admin.daily.states.${states.get(day.key) ?? 'open'}`),
            ]),
            [
              t('reports.table.total'),
              `=SUM(B2:B${list.length + 1})`,
              `=SUM(C2:C${list.length + 1})`,
              `=SUM(D2:D${list.length + 1})`,
              `=SUM(E2:E${list.length + 1})`,
              `=SUM(F2:F${list.length + 1})`,
              null,
              null,
              null,
              null,
            ],
          ],
          styles: Object.fromEntries(
            Array.from({ length: 10 }, (_, col) => [`${list.length}:${col}`, { bold: true }]),
          ),
        },
      ])
    } catch {
      toast(t('excel.exportError'), true)
    } finally {
      setExporting(false)
    }
  }

  const stats = [
    {
      label: t('admin.daily.statIncome'),
      value: formatNumber(totals.income.total),
      tone: 'var(--ok)',
    },
    {
      label: t('admin.daily.statExpense'),
      value: formatNumber(totals.expense.total),
      tone: 'var(--bad)',
    },
    {
      label: t('admin.daily.statNet'),
      value: `${totals.net < 0 ? '−' : ''}${formatNumber(Math.abs(totals.net))}`,
      tone: totals.net < 0 ? 'var(--bad)' : 'var(--ink)',
    },
    { label: t('admin.daily.statAverage'), value: formatNumber(Math.round(totals.averageNet)) },
    { label: t('admin.daily.statClosed'), value: `${count('closed')} / ${past}` },
  ]

  return (
    <div className={embedded ? undefined : 'view'}>
      <div className="dash-hero">
        {embedded ? (
          <p className="muted">{t('admin.daily.sub')}</p>
        ) : (
          <div className="res-head" style={{ '--k': 'var(--c3)' } as CSSProperties}>
            <div className="res-ico">
              <CalendarCheck aria-hidden="true" />
            </div>
            <div>
              <h1>{t('admin.pages.daily')}</h1>
              <p>{t('admin.daily.sub')}</p>
            </div>
          </div>
        )}
        <div className="btn-row">
          <button
            type="button"
            className="btn"
            onClick={() => void exportExcel()}
            disabled={exporting || list.length === 0}
          >
            {exporting ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Download aria-hidden="true" />
            )}
            Excel
          </button>
          {canClose ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() =>
                askClose(list.find((day) => day.key === yesterdayKey) ?? emptyDay(yesterdayKey))
              }
            >
              <Lock aria-hidden="true" />
              {t('admin.daily.closeYesterday')}
            </button>
          ) : null}
        </div>
      </div>

      <div className="alert info">{t('admin.daily.autoNote')}</div>
      {count('changed') > 0 ? (
        <div className="alert">{t('admin.daily.changedNote', { n: count('changed') })}</div>
      ) : null}

      <div className="ad-grid mini-stats five">
        {stats.map((item) => (
          <div key={item.label} className="card">
            <div className="stat-label">{item.label}</div>
            <div className="stat-value num" style={item.tone ? { color: item.tone } : undefined}>
              {days.data ? item.value : '—'}
            </div>
          </div>
        ))}
      </div>

      <div className="card">
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('admin.daily.tableTitle')}</h2>
            <div className="muted sm">{t('admin.daily.tableHint')}</div>
          </div>
          <div className="btn-row">
            {days.isFetching ? (
              <RefreshCw
                className="muted animate-spin"
                width={15}
                aria-label={t('common.loading')}
              />
            ) : null}
            <Seg<Range>
              label={t('admin.daily.range')}
              value={range}
              onChange={setRange}
              options={[
                { value: 'month', label: t('admin.daily.ranges.month') },
                { value: 'previous', label: t('admin.daily.ranges.previous') },
                { value: 'last30', label: t('admin.daily.ranges.last30') },
                { value: 'custom', label: t('admin.daily.ranges.custom') },
              ]}
            />
          </div>
        </div>
        {range === 'custom' ? (
          <div className="toolbar">
            <input
              type="date"
              className="field"
              value={custom.from}
              max={todayKey}
              aria-label={t('admin.daily.from')}
              onChange={(event) => setCustom((value) => ({ ...value, from: event.target.value }))}
            />
            <input
              type="date"
              className="field"
              value={custom.to}
              max={todayKey}
              aria-label={t('admin.daily.to')}
              onChange={(event) => setCustom((value) => ({ ...value, to: event.target.value }))}
            />
            {customError ? <span className="err">{t('admin.daily.badRange')}</span> : null}
          </div>
        ) : null}

        {days.isPending ? (
          <Skel height={360} />
        ) : days.isError ? (
          <div className="alert">
            {t(`errors.${toAppError(days.error).code}`)}{' '}
            <button type="button" className="link-btn" onClick={() => void days.refetch()}>
              {t('common.retry')}
            </button>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="tbl daily-tbl" style={{ minWidth: 980 }}>
              <thead>
                <tr>
                  <th scope="col">{t('admin.daily.columns.date')}</th>
                  <th scope="col" className="right">
                    {t('admin.daily.columns.vehicles')}
                  </th>
                  <th scope="col" className="right">
                    {t('admin.daily.columns.income')}
                  </th>
                  <th scope="col" className="right">
                    {t('admin.daily.columns.expense')}
                  </th>
                  <th scope="col" className="right">
                    {t('admin.daily.columns.net')}
                  </th>
                  <th scope="col" className="right">
                    {t('admin.daily.columns.expected')}
                  </th>
                  <th scope="col" className="right">
                    {t('admin.daily.columns.counted')}
                  </th>
                  <th scope="col" className="right">
                    {t('admin.daily.columns.gap')}
                  </th>
                  <th scope="col">{t('admin.daily.columns.state')}</th>
                  <th scope="col" className="right">
                    <span className="sr-only">{t('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((day) => {
                  const state = states.get(day.key) ?? 'open'
                  const closing = closedMap.get(day.key)
                  const isOpen = expanded === day.key
                  return (
                    <Fragment key={day.key}>
                      <tr className={day.key > todayKey ? 'off' : undefined}>
                        <td className="nowrap">
                          <button
                            type="button"
                            className="link-btn daily-toggle"
                            aria-expanded={isOpen}
                            onClick={() => setExpanded(isOpen ? null : day.key)}
                            title={formatLongDate(dateFromKey(day.key), language)}
                          >
                            {isOpen ? (
                              <ChevronDown aria-hidden="true" />
                            ) : (
                              <ChevronRight aria-hidden="true" />
                            )}
                            {dotted(day.key)}
                          </button>
                        </td>
                        <td className="right num">{formatNumber(day.vehicles)}</td>
                        <td className="right">
                          <Money value={totalIncome(day)} />
                        </td>
                        <td className="right">
                          <Money value={day.expense.total} />
                        </td>
                        <td className="right">
                          <strong style={{ color: netResult(day) < 0 ? 'var(--bad)' : undefined }}>
                            <Money value={netResult(day)} />
                          </strong>
                        </td>
                        <td className="right">
                          <Money value={expectedCash(day)} />
                        </td>
                        <td className="right">
                          <Money value={day.closing} />
                        </td>
                        <td className="right">
                          <Gap value={cashGap(day)} />
                        </td>
                        <td>
                          <span
                            className={STATE_BADGE[state]}
                            title={
                              closing
                                ? t('admin.daily.closedAt', {
                                    time: formatDateTime(new Date(closing.closedAt), language),
                                    by: closing.closedBy
                                      ? t('admin.daily.byHand')
                                      : t('admin.daily.byServer'),
                                  })
                                : undefined
                            }
                          >
                            {t(`admin.daily.states.${state}`)}
                          </span>
                        </td>
                        <td className="right">
                          {canClose && (state === 'open' || state === 'changed') ? (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => askClose(day)}
                            >
                              <Lock aria-hidden="true" />
                              {state === 'changed'
                                ? t('admin.daily.reclose')
                                : t('admin.daily.close')}
                            </button>
                          ) : null}
                        </td>
                      </tr>
                      {isOpen ? (
                        <tr className="daily-detail-row">
                          <td colSpan={10}>
                            <DayDetails
                              day={day}
                              closed={state === 'changed' ? closing?.data : undefined}
                            />
                            {onOpenDay ? (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => onOpenDay(day.key)}
                              >
                                {t('money.day.open')}
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">{t('reports.table.total')}</th>
                  <td className="right num">{formatNumber(totals.vehicles)}</td>
                  <td className="right">
                    <Money value={totals.income.total} />
                  </td>
                  <td className="right">
                    <Money value={totals.expense.total} />
                  </td>
                  <td className="right">
                    <strong>
                      <Money value={totals.net} />
                    </strong>
                  </td>
                  <td colSpan={5} />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={confirm !== null}
        title={confirm ? t('admin.daily.closeTitle', { date: dotted(confirm.key) }) : ''}
        body={
          confirm
            ? t('admin.daily.closeBody', {
                income: formatNumber(totalIncome(confirm)),
                expense: formatNumber(confirm.expense.total),
                net: formatNumber(netResult(confirm)),
              })
            : ''
        }
        confirmLabel={t('admin.daily.close')}
        pending={close.isPending}
        onConfirm={doClose}
        onClose={() => setConfirm(null)}
      />
    </div>
  )
}
