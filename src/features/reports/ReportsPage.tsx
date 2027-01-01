import {
  Banknote,
  ChartColumn,
  ChartSpline,
  Coins,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  Fuel,
  HandCoins,
  LoaderCircle,
  Receipt,
  Scale,
  Wallet,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChartLegend } from '@/components/charts/ChartTooltip'
import { FlowBarChart, type FlowPoint } from '@/components/charts/FlowBarChart'
import { FuelLineChart, type LinePoint } from '@/components/charts/FuelLineChart'
import { PayBarChart, type PayPoint } from '@/components/charts/PayBarChart'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { DateRangeField } from '@/components/ui/DateRangeField'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { PageHeader } from '@/components/ui/PageHeader'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Skeleton } from '@/components/ui/Skeleton'
import { canSeeAll } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { percentChange } from '@/features/dashboard/calc'
import { StatusBanner } from '@/features/dashboard/components/StatusBanner'
import { sumFinance, type FinanceDay } from '@/features/finance/calc'
import { useLanguage } from '@/i18n/useLanguage'
import { FLOW_COLORS, PAY_COLORS, seriesColor } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import { dateFromKey, formatLongDate, toDateKey } from '@/lib/dates'
import { formatNumber, formatPercent, formatQuantity, formatUnit, formatUZS } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import {
  chartSpan,
  fuelSeries,
  periodSpan,
  previousSpan,
  shouldGroupByMonth,
  type DateSpan,
  type ReportPeriod,
} from './calc'
import { moneyColumns } from './columns'
import { FuelCard } from './components/FuelCard'
import { MoneyScheme } from './components/MoneyScheme'
import { MoneyTable } from './components/MoneyTable'
import { ProfitStrip } from './components/ProfitStrip'
import { ReportStat } from './components/ReportStat'
import { TerminalKinds } from './components/TerminalKinds'
import { exportReport } from './exportReport'
import { rowLabel } from './labels'
import {
  countsCars,
  dayStats,
  moneyIssues,
  moneyRows,
  moneyScheme,
  plainRows,
  rowsByMonth,
  shareOf,
  soldFuels,
  sumRows,
  unitTotals,
  usedPayKeys,
  type KindTotal,
} from './money'
import type { ReportData } from './types'
import { useReportMoney, useTerminalKinds } from './useMoney'
import { useReport } from './useReport'

function ReportSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="grid grid-cols-2 gap-3 @3xl:grid-cols-3 @7xl:grid-cols-6">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-24 rounded-2xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-2xl" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-80 rounded-2xl lg:col-span-2" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    </div>
  )
}

/** Bitta davrning ma'lumoti: savdo va xarajat + (ruxsat bo'lsa) to'lov turlari */
interface PeriodData {
  report: ReportData
  /** null — to'lov turlarini ko'rishga ruxsat yo'q yoki olib bo'lmadi */
  money: FinanceDay[] | null
}

interface ReportViewProps {
  span: DateSpan
  chart: DateSpan
  today: string
  current: PeriodData
  previous: PeriodData
  chartData: PeriodData
  /** null — terminal bo'limini ko'rishga ruxsat yo'q */
  kinds: KindTotal[] | null
  /** Davr almashdi, yangi raqamlar hali to'liq kelmagan */
  stale: boolean
}

const rowsOf = ({ report, money }: PeriodData) =>
  money
    ? moneyRows(money, report.fuel, report.fuelDaily)
    : plainRows(report.days, report.fuel, report.fuelDaily)

function ReportView({
  span,
  chart,
  today,
  current,
  previous,
  chartData,
  kinds,
  stale,
}: ReportViewProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState(false)
  const [measure, setMeasure] = useState<'quantity' | 'amount'>('quantity')

  const { report, money } = current
  const split = money !== null
  const rows = rowsOf(current)
  const now = sumRows(rows)
  const before = sumRows(rowsOf(previous))
  const change = (value: number, then: number) => percentChange(value, then)

  // Yoqilg'i: turlar bo'yicha miqdor × narx; litr va m³ alohida jamlanadi
  const fuels = soldFuels(report.fuel, report.fuelDaily, span)
  const units = unitTotals(fuels)
  const mainUnit = units[0]?.unit ?? report.fuel[0]?.unit ?? 'l'
  const volume = now.volume[mainUnit] ?? 0
  const mainPrice = units[0] && units[0].quantity > 0 ? units[0].amount / units[0].quantity : null

  const totals = money ? sumFinance(money) : null
  const scheme = totals ? moneyScheme(totals, fuels, kinds ?? []) : []
  const issues = money && !stale ? moneyIssues(money, scheme, today) : null
  const stats = dayStats(rows, today)

  const byMonth = shouldGroupByMonth(chart)
  const chartRows = byMonth ? rowsByMonth(rowsOf(chartData)) : rowsOf(chartData)
  const tableByMonth = shouldGroupByMonth(span)
  const tableRows = tableByMonth ? rowsByMonth(rows) : rows
  const columns = moneyColumns(
    rows,
    units.map((item) => item.unit),
    split,
    language,
    t,
  )

  // Yoqilg'i grafigi: litr va m³ bitta o'qda turolmaydi — birlik har xil bo'lsa faqat so'm
  const chartFuels = soldFuels(chartData.report.fuel, chartData.report.fuelDaily, chart)
  const oneUnit = new Set(chartFuels.map((fuel) => fuel.unit)).size === 1
  const shownMeasure = oneUnit ? measure : 'amount'
  const lineSeries = chartFuels.map((fuel) => ({
    key: fuel.id,
    label: fuel.name[language],
    color: seriesColor(fuel.colorSlot),
  }))
  const linePoints: LinePoint[] = fuelSeries(
    chartData.report.fuelDaily,
    chartRows.map((row) => row.key),
    shownMeasure,
    byMonth,
  ).map((row) => {
    const key = String(row.key)
    const labels = rowLabel(key, byMonth, language)
    const point: LinePoint = { ...row, key, label: labels.short, fullLabel: labels.full }
    for (const fuel of chartFuels) if (typeof point[fuel.id] !== 'number') point[fuel.id] = 0
    return point
  })

  const payKeys = usedPayKeys(chartRows)
  const paySeries = payKeys.map((key) => ({
    key,
    label: t(`reports.pay.${key}`),
    color: PAY_COLORS[key],
  }))
  const payPoints: PayPoint[] = chartRows.map((row) => {
    const labels = rowLabel(row.key, byMonth, language)
    return {
      key: row.key,
      label: labels.short,
      fullLabel: labels.full,
      total: row.income,
      cash: row.cash,
      card: row.card,
      transfer: row.transfer,
      credit: row.credit,
    }
  })
  const flowPoints: FlowPoint[] = chartRows.map((row) => {
    const labels = rowLabel(row.key, byMonth, language)
    return {
      key: row.key,
      label: labels.short,
      fullLabel: labels.full,
      revenue: row.income,
      expenses: row.expense,
    }
  })
  const hasFlow = chartRows.some((row) => row.income !== 0 || row.expense !== 0)

  const expensesTotal = report.expenseCategories.reduce((sum, item) => sum + item.amount, 0)
  const long = (key: string) => formatLongDate(dateFromKey(key), language)
  const rangeLabel =
    span.from === span.to ? long(span.from) : `${long(span.from)} — ${long(span.to)}`
  const share = (value: number) => {
    const percent = shareOf(value, now.income)
    return percent === null || value < 0
      ? null
      : t('reports.kpi.share', { value: formatPercent(percent) })
  }

  async function exportExcel() {
    setExporting(true)
    setExportError(false)
    try {
      await exportReport(span, {
        rows: tableRows,
        byMonth: tableByMonth,
        columns,
        fuels,
        kinds: kinds ?? [],
        scheme,
        language,
        t,
      })
    } catch {
      setExportError(true)
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      <p className="text-sm text-ink-muted">
        {rangeLabel}
        {stats && span.from !== span.to && (
          <>
            {' · '}
            {t('reports.stats', {
              average: formatUZS(stats.average, language),
              best: rowLabel(stats.best.key, false, language).short,
              value: formatUZS(stats.best.income, language),
            })}
          </>
        )}
      </p>

      <div
        className={cn(
          'grid grid-cols-2 gap-3 sm:gap-4',
          split ? '@3xl:grid-cols-3 @7xl:grid-cols-6' : '@3xl:grid-cols-3',
        )}
      >
        <ReportStat
          icon={Wallet}
          value={formatNumber(now.income)}
          unit={t('common.currency')}
          label={t('reports.kpi.revenue')}
          hint={countsCars(rows) ? t('reports.kpi.cars', { n: formatNumber(now.vehicles) }) : null}
          change={change(now.income, before.income)}
        />
        {split && (
          <>
            <ReportStat
              icon={CreditCard}
              color={PAY_COLORS.card}
              value={formatNumber(now.card)}
              unit={t('common.currency')}
              label={t('reports.pay.card')}
              hint={share(now.card)}
              change={change(now.card, before.card)}
            />
            <ReportStat
              icon={Banknote}
              color={PAY_COLORS.cash}
              value={formatNumber(now.cash)}
              unit={t('common.currency')}
              label={t('reports.pay.cash')}
              hint={share(now.cash)}
              negative={now.cash < 0}
              change={before.cash > 0 ? change(now.cash, before.cash) : null}
            />
          </>
        )}
        <ReportStat
          icon={Fuel}
          value={formatNumber(volume, 1)}
          unit={formatUnit(mainUnit, language)}
          label={t('reports.kpi.fuel')}
          hint={
            units.length > 1
              ? units
                  .slice(1)
                  .map((item) => `+ ${formatQuantity(item.quantity, item.unit, language)}`)
                  .join(' ')
              : mainPrice === null
                ? null
                : t('reports.kpi.price', {
                    price: formatNumber(mainPrice),
                    unit: formatUnit(mainUnit, language),
                  })
          }
          change={change(volume, before.volume[mainUnit] ?? 0)}
        />
        <ReportStat
          icon={Receipt}
          value={formatNumber(now.expense)}
          unit={t('common.currency')}
          label={t('reports.kpi.expenses')}
          hint={share(now.expense)}
          change={change(now.expense, before.expense)}
          upIsGood={false}
        />
        {split && (
          <ReportStat
            icon={HandCoins}
            value={formatNumber(now.cashLeft)}
            unit={t('common.currency')}
            label={t('reports.kpi.cashLeft')}
            hint={t('reports.kpi.cashLeftHint')}
            negative={now.cashLeft < 0}
            change={before.cashLeft > 0 ? change(now.cashLeft, before.cashLeft) : null}
          />
        )}
      </div>

      {totals && <MoneyScheme steps={scheme} issues={issues} />}

      {split && (
        <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
          <Card className={kinds ? 'lg:col-span-2' : 'lg:col-span-3'}>
            <CardHeader
              icon={<Coins className="size-5" aria-hidden="true" />}
              title={t('reports.pay.title')}
              description={
                span.from === span.to ? t('reports.pay.lastWeek') : t('reports.pay.subtitle')
              }
            />
            {chartRows.some((row) => row.income !== 0 || row.card !== 0) ? (
              <>
                <div className="mb-2">
                  <ChartLegend items={paySeries} />
                </div>
                <PayBarChart points={payPoints} series={paySeries} label={t('reports.pay.title')} />
              </>
            ) : (
              <EmptyState
                icon={<Coins className="size-5" aria-hidden="true" />}
                title={t('reports.empty')}
                description={t('reports.emptyHint')}
              />
            )}
          </Card>
          {kinds && totals && <TerminalKinds totals={totals} kinds={kinds} />}
        </div>
      )}

      <ProfitStrip span={span} />

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            icon={<ChartSpline className="size-5" aria-hidden="true" />}
            title={t('reports.fuelChart.title')}
            description={
              span.from === span.to
                ? t('reports.fuelChart.lastWeek')
                : t('reports.fuelChart.subtitle')
            }
            action={
              oneUnit ? (
                <SegmentedControl<'quantity' | 'amount'>
                  label={t('reports.fuelChart.measure')}
                  size="sm"
                  className="print:hidden"
                  options={[
                    { value: 'quantity', label: formatUnit(chartFuels[0].unit, language) },
                    { value: 'amount', label: t('common.currency') },
                  ]}
                  value={measure}
                  onChange={setMeasure}
                />
              ) : undefined
            }
          />
          {lineSeries.length === 0 ? (
            <EmptyState
              icon={<ChartSpline className="size-5" aria-hidden="true" />}
              title={t('reports.empty')}
              description={t('reports.emptyHint')}
            />
          ) : (
            <>
              {lineSeries.length > 1 && (
                <div className="mb-2">
                  <ChartLegend items={lineSeries} />
                </div>
              )}
              <FuelLineChart
                points={linePoints}
                series={lineSeries}
                label={t('reports.fuelChart.title')}
                format={
                  shownMeasure === 'quantity'
                    ? (value) => formatQuantity(value, chartFuels[0].unit, language)
                    : undefined
                }
              />
            </>
          )}
        </Card>

        <FuelCard fuels={fuels} />
      </div>

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            icon={<ChartColumn className="size-5" aria-hidden="true" />}
            title={t('reports.flow.title')}
            description={t('reports.flow.subtitle', {
              net: formatUZS(now.net, language),
            })}
          />
          {hasFlow ? (
            <>
              <div className="mb-2">
                <ChartLegend
                  items={[
                    { key: 'income', label: t('charts.income'), color: FLOW_COLORS.income },
                    { key: 'expense', label: t('charts.expense'), color: FLOW_COLORS.expense },
                  ]}
                />
              </div>
              <FlowBarChart points={flowPoints} label={t('reports.flow.title')} />
            </>
          ) : (
            <EmptyState
              icon={<ChartColumn className="size-5" aria-hidden="true" />}
              title={t('reports.empty')}
            />
          )}
        </Card>

        <Card>
          <CardHeader
            icon={<Scale className="size-5" aria-hidden="true" />}
            title={t('reports.expenses.title')}
            description={t('reports.expenses.subtitle')}
          />
          {expensesTotal === 0 ? (
            <EmptyState
              icon={<Receipt className="size-5" aria-hidden="true" />}
              title={t('reports.expenses.empty')}
            />
          ) : (
            <ul className="space-y-3.5">
              {report.expenseCategories.map((category) => {
                const part = (category.amount / expensesTotal) * 100
                return (
                  <li key={category.id}>
                    <div className="flex items-baseline justify-between gap-2 text-sm">
                      <span className="truncate text-ink">{category.name[language]}</span>
                      <span className="shrink-0 font-semibold text-ink tabular-nums">
                        {formatUZS(category.amount, language)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-panel-3">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${part}%`, backgroundColor: FLOW_COLORS.expense }}
                        />
                      </div>
                      <span className="w-11 text-right text-xs text-ink-muted tabular-nums">
                        {formatPercent(part)}
                      </span>
                    </div>
                  </li>
                )
              })}
              <li className="flex justify-between gap-3 border-t border-line pt-2.5 text-sm font-semibold text-ink">
                <span>{t('reports.table.total')}</span>
                <span className="tabular-nums">{formatUZS(expensesTotal, language)}</span>
              </li>
            </ul>
          )}
        </Card>
      </div>

      <Card className="p-0 sm:p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4 pb-3 sm:p-5 sm:pb-3">
          <h2 className="flex items-center gap-2.5 font-semibold text-ink">
            <FileText className="size-5 text-accent" aria-hidden="true" />
            {tableByMonth ? t('reports.table.monthlyTitle') : t('reports.table.title')}
          </h2>
          <div className="flex items-center gap-2 print:hidden">
            <span className="hidden items-center gap-1.5 text-sm text-ink-muted sm:flex">
              <Download className="size-4" aria-hidden="true" />
              {t('reports.export')}
            </span>
            <Button size="sm" variant="danger" onClick={() => window.print()}>
              <FileText className="size-4" aria-hidden="true" />
              PDF
            </Button>
            <Button
              size="sm"
              variant="success"
              onClick={() => void exportExcel()}
              disabled={exporting}
            >
              {exporting ? (
                <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <FileSpreadsheet className="size-4" aria-hidden="true" />
              )}
              Excel
            </Button>
          </div>
        </div>
        {exportError && (
          <Alert tone="error" className="mx-4 mb-3 sm:mx-5">
            {t('reports.exportError')}
          </Alert>
        )}
        <MoneyTable rows={tableRows} columns={columns} byMonth={tableByMonth} />
      </Card>
    </div>
  )
}

/**
 * Davr, oldingi davr va grafik davri alohida so'raladi: har birining jami va xarajat toifalari
 * faqat o'z kunlaridan yig'iladi. Bir xil oraliq ikki marta so'ralmaydi (kalit bir xil).
 */
function useReportPage(span: DateSpan, previous: DateSpan, chart: DateSpan) {
  const profile = useCurrentProfile()
  // To'lov turlari butun shoxobcha hisobidan chiqadi: qisman ko'rgan odamga noto'g'ri raqam
  // ko'rsatilmaydi (masalan, o'z savdosidan hamma terminal puli ayrilib ketardi)
  const split =
    (canSeeAll(profile, 'vehicles') || canSeeAll(profile, 'kassa')) && canSeeAll(profile, 'finance')
  const seesTerminal = canSeeAll(profile, 'terminal')

  const reports = [useReport(span), useReport(previous), useReport(chart)] as const
  const money = [
    useReportMoney(span, split),
    useReportMoney(previous, split),
    useReportMoney(chart, split),
  ] as const
  const kinds = useTerminalKinds(span, split && seesTerminal)

  const failed = reports.find((query) => query.isError)
  const moneyFailed = split && (money.some((query) => query.isError) || kinds.isError)
  const period = (index: 0 | 1 | 2): PeriodData | null => {
    const report = reports[index].data
    if (!report) return null
    const connected = report.source !== 'not-connected'
    const days = money[index].data ?? null
    return { report, money: split && connected && !moneyFailed ? days : null }
  }
  const [current, before, chartData] = [period(0), period(1), period(2)]
  const waiting = split && !moneyFailed && [...money, kinds].some((query) => query.isLoading)

  return {
    data:
      current && before && chartData && !waiting
        ? { current, previous: before, chartData, kinds: kinds.data ?? null }
        : null,
    error: failed?.error ?? null,
    moneyFailed,
    stale: [...reports, ...money, kinds].some((query) => query.isPlaceholderData),
    refetch: () => {
      for (const query of [...reports, ...(split ? money : [])]) void query.refetch()
      if (split && seesTerminal) void kinds.refetch()
    },
  }
}

/** Hisobotlar: davr bo'yicha savdo, terminal, naqd, xarajat, hisoblash sxemasi va eksport */
export function ReportsPage() {
  const { t } = useTranslation()
  const now = useNow()
  const todayKey = toDateKey(now)
  const [period, setPeriod] = useState<ReportPeriod>('week')
  const [custom, setCustom] = useState<DateSpan>(() => periodSpan('week', now))

  const span = useMemo(
    () => (period === 'custom' ? custom : periodSpan(period, dateFromKey(todayKey))),
    [period, custom, todayKey],
  )
  const previous = useMemo(() => previousSpan(span), [span])
  const chart = useMemo(() => chartSpan(span), [span])
  const page = useReportPage(span, previous, chart)
  const source = page.data?.current.report.source

  const periodOptions = [
    { value: 'today', label: t('reports.period.today') },
    { value: 'week', label: t('reports.period.week') },
    { value: 'month', label: t('reports.period.month') },
    { value: 'year', label: t('reports.period.year') },
  ] as const

  return (
    <div className="animate-fade-in space-y-4 sm:space-y-5">
      <PageHeader
        icon={ChartColumn}
        title={t('reports.title')}
        subtitle={t('reports.subtitle')}
        actions={
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <DateRangeField
              from={span.from}
              to={span.to}
              max={todayKey}
              onChange={(range) => {
                setCustom(range)
                setPeriod('custom')
              }}
            />
            <SegmentedControl<ReportPeriod>
              label={t('reports.period.label')}
              options={periodOptions}
              value={period}
              onChange={setPeriod}
            />
          </div>
        }
      />

      {source === 'demo' && <StatusBanner tone="demo">{t('dashboard.demoBanner')}</StatusBanner>}
      {source === 'not-connected' && (
        <StatusBanner tone="info">{t('reports.notConnected')}</StatusBanner>
      )}

      {page.error ? (
        <ErrorState error={page.error} onRetry={page.refetch} />
      ) : !page.data ? (
        <ReportSkeleton />
      ) : (
        <div className={cn('space-y-4', page.stale && 'opacity-60 transition-opacity')}>
          {page.moneyFailed && (
            <Alert tone="warning">
              {t('reports.moneyFailed')}{' '}
              <button
                type="button"
                className="font-semibold text-accent hover:underline"
                onClick={page.refetch}
              >
                {t('common.retry')}
              </button>
            </Alert>
          )}
          <ReportView
            {...page.data}
            span={span}
            chart={chart}
            today={todayKey}
            stale={page.stale}
          />
        </div>
      )}
    </div>
  )
}
