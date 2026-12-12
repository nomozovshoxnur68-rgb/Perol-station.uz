import {
  ArrowDownRight,
  ArrowUpRight,
  Car,
  ChartColumn,
  ChartSpline,
  Download,
  FileSpreadsheet,
  FileText,
  Fuel,
  LoaderCircle,
  PieChart,
  Receipt,
  Scale,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { ChartLegend } from '@/components/charts/ChartTooltip'
import { DonutChart } from '@/components/charts/DonutChart'
import { FlowBarChart, type FlowPoint } from '@/components/charts/FlowBarChart'
import { FuelLineChart, type LinePoint } from '@/components/charts/FuelLineChart'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { DateRangeField } from '@/components/ui/DateRangeField'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { PageHeader } from '@/components/ui/PageHeader'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Skeleton } from '@/components/ui/Skeleton'
import { STAT_TONES, type StatTone } from '@/components/ui/stat-tones'
import { canAccess, canSeeAll } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { percentChange } from '@/features/dashboard/calc'
import { changePercent, countedRevenue, profitMargin } from '@/features/panels/profit/profit'
import { useProfitReport } from '@/features/panels/profit/useProfitReport'
import { StatusBanner } from '@/features/dashboard/components/StatusBanner'
import { useLanguage } from '@/i18n/useLanguage'
import { FLOW_COLORS, seriesColor } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import {
  dateFromKey,
  formatDayMonth,
  formatLongDate,
  formatShortMonth,
  getTashkentDateParts,
  toDateKey,
} from '@/lib/dates'
import {
  formatCompactNumber,
  formatNumber,
  formatPercent,
  formatQuantity,
  formatUnit,
  formatUZS,
} from '@/lib/format'
import type { Language } from '@/lib/language'
import { useNow } from '@/lib/useNow'
import { exportXlsx } from '@/lib/xlsx'
import {
  chartSpan,
  coveringSpan,
  daysIn,
  fuelSeries,
  fuelTotals,
  groupByMonth,
  hasReportData,
  periodSpan,
  previousSpan,
  shouldGroupByMonth,
  sumDays,
  type DateSpan,
  type ReportPeriod,
} from './calc'
import type { ReportData, ReportDay } from './types'
import { useReport } from './useReport'

/** Sana yozuvi: kun bo'yicha "6-dek", oy bo'yicha "Dek 2026" */
function rowLabel(key: string, byMonth: boolean, language: Language) {
  const date = dateFromKey(key)
  if (byMonth) {
    const label = `${formatShortMonth(date, language)} ${getTashkentDateParts(date).year}`
    return { short: formatShortMonth(date, language), full: label }
  }
  return { short: formatDayMonth(date, language), full: formatLongDate(date, language) }
}

/** "06.12.2026" ko'rinishi (jadval va eksport uchun) */
function dotted(key: string): string {
  const [year, month, day] = key.split('-')
  return `${day}.${month}.${year}`
}

/** Gorizontal ko'rsatkich kartasi (maketdagidek: chapda belgi, o'ngda raqam) */
function ReportStat({
  icon: Icon,
  tone,
  value,
  unit,
  label,
  change,
  upIsGood = true,
}: {
  icon: LucideIcon
  tone: StatTone
  value: string
  unit?: string
  label: string
  change: number | null
  upIsGood?: boolean
}) {
  const { t } = useTranslation()
  const style = STAT_TONES[tone]
  const good = change !== null && (upIsGood ? change >= 0 : change <= 0)
  const TrendIcon = change !== null && change >= 0 ? ArrowUpRight : ArrowDownRight
  return (
    <article className="flex min-w-0 flex-col rounded-xl border border-line bg-card p-3.5 shadow-card sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 text-xs font-medium text-ink-muted sm:text-sm">{label}</h3>
        <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg sm:size-9', style.icon)}>
          <Icon className="size-4 sm:size-[18px]" aria-hidden="true" />
        </span>
      </div>
      <div className="mt-1 min-w-0">
        {/* Raqam hech qachon "…" bilan kesilmaydi: joy yetmasa birlik keyingi qatorga o'tadi */}
        <p className="text-lg font-bold tracking-tight break-words text-ink tabular-nums sm:text-xl">
          {value}
          {unit && (
            <>
              {' '}
              <span className="text-xs font-semibold whitespace-nowrap text-ink-muted sm:text-sm">
                {unit}
              </span>
            </>
          )}
        </p>
        {change !== null && (
          <p
            className={cn(
              'mt-0.5 flex items-center gap-0.5 text-xs font-semibold',
              good ? 'text-success-ink' : 'text-danger-ink',
            )}
          >
            <TrendIcon className="size-3.5" aria-hidden="true" />
            {change >= 0 ? '+' : '-'}
            {formatPercent(change)}
            <span className="sr-only">{t('reports.vsPrevious')}</span>
          </p>
        )}
      </div>
    </article>
  )
}

/**
 * Sof foyda (tushum − tannarx − xarajat − komissiya) — faqat foydani ko'rish huquqi borlarga
 * (ega, admin, buxgalter). Batafsil tahlil Rahbar panelining "Foyda va zarar" bo'limida.
 */
function ProfitStrip({ span }: { span: DateSpan }) {
  const profile = useCurrentProfile()
  const allowed = canAccess(profile, 'rahbar') || canSeeAll(profile, 'finance')
  return allowed ? <ProfitStripView span={span} link={canAccess(profile, 'rahbar')} /> : null
}

function ProfitStripView({ span, link }: { span: DateSpan; link: boolean }) {
  const { t } = useTranslation()
  const report = useProfitReport(span)
  const data = report.data
  if (!data) return null
  const { current, previous } = data
  const loss = current.profit < 0
  const margin = profitMargin(current)
  const delta = changePercent(current.profit, previous.profit)
  const costs = current.cost + current.expense + current.commission
  return (
    <section
      aria-label={t('panels.profit.title')}
      className={cn(
        'flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-card sm:flex-row sm:items-center sm:gap-6',
        loss ? 'border-danger/30' : 'border-success/30',
      )}
    >
      <div className="min-w-0">
        <p className="text-xs font-medium text-ink-muted sm:text-sm">
          {loss ? t('panels.profit.loss') : t('panels.profit.net')}
        </p>
        <p
          className={cn(
            'text-2xl font-extrabold tracking-tight break-words tabular-nums',
            loss ? 'text-danger-ink' : 'text-success-ink',
          )}
        >
          {loss ? '−' : ''}
          {formatNumber(Math.abs(current.profit))}{' '}
          <span className="text-sm font-semibold text-ink-muted">{t('common.currency')}</span>
        </p>
        {delta !== null && (
          <p
            className={cn(
              'text-xs font-semibold',
              delta >= 0 ? 'text-success-ink' : 'text-danger-ink',
            )}
          >
            {delta >= 0 ? '+' : '−'}
            {formatPercent(Math.abs(delta))}{' '}
            <span className="font-normal text-ink-muted">{t('panels.profit.vsPrev')}</span>
          </p>
        )}
        {!current.complete && (
          <p className="mt-1 text-xs text-warning-ink">{t('reports.profitPartial')}</p>
        )}
      </div>
      <dl className="grid flex-1 grid-cols-3 gap-3 text-sm">
        <div className="min-w-0">
          <dt className="text-xs text-ink-muted">{t('panels.profit.revenue')}</dt>
          <dd className="font-semibold break-words text-ink tabular-nums">
            {formatNumber(countedRevenue(current))}
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-ink-muted">{t('panels.profit.costs')}</dt>
          <dd className="font-semibold break-words text-ink tabular-nums">{formatNumber(costs)}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-ink-muted">{t('panels.profit.margin')}</dt>
          <dd className="font-semibold text-ink tabular-nums">
            {margin === null ? '—' : `${formatNumber(margin, 1)}%`}
          </dd>
        </div>
      </dl>
      {link && (
        <Link
          to={getNavItem('rahbar').path}
          className="inline-flex min-h-10 items-center justify-center rounded-lg border border-line-strong px-3 text-sm font-semibold text-accent hover:bg-panel-3"
        >
          {t('reports.profitMore')}
        </Link>
      )}
    </section>
  )
}

function ReportSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-24 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Skeleton className="h-80 rounded-2xl lg:col-span-2" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
      <Skeleton className="h-72 rounded-2xl" />
    </div>
  )
}

interface ReportViewProps {
  report: ReportData
  span: DateSpan
  previous: DateSpan
  chart: DateSpan
}

function ReportView({ report, span, previous, chart }: ReportViewProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState(false)

  const current = sumDays(daysIn(report.days, span))
  const before = sumDays(daysIn(report.days, previous))
  const hasPrevious = daysIn(report.days, previous).length > 0
  const change = (now: number, then: number) => (hasPrevious ? percentChange(now, then) : null)

  const byMonth = shouldGroupByMonth(chart)
  const chartDays = byMonth ? groupByMonth(daysIn(report.days, chart)) : daysIn(report.days, chart)
  const tableDays: ReportDay[] = shouldGroupByMonth(span)
    ? groupByMonth(daysIn(report.days, span))
    : daysIn(report.days, span)
  const tableByMonth = shouldGroupByMonth(span)

  // Yoqilg'i: davrdagi jami (tur bo'yicha) va grafik chiziqlari
  const totals = fuelTotals(report.fuelDaily, span)
  const fuels = report.fuel.map((item) => ({
    ...item,
    color: seriesColor(item.colorSlot),
    period: totals.get(item.id) ?? { quantity: 0, amount: 0 },
  }))
  const primaryUnit = fuels[0]?.unit ?? 'm3'
  const primaryQuantity = fuels
    .filter((item) => item.unit === primaryUnit)
    .reduce((sum, item) => sum + item.period.quantity, 0)
  const previousTotals = fuelTotals(report.fuelDaily, previous)
  const previousPrimary = fuels
    .filter((item) => item.unit === primaryUnit)
    .reduce((sum, item) => sum + (previousTotals.get(item.id)?.quantity ?? 0), 0)

  const linePoints: LinePoint[] = fuelSeries(
    report.fuelDaily,
    chartDays.map((day) => day.key),
    'amount',
    byMonth,
  ).map((row) => {
    const key = String(row.key)
    const labels = rowLabel(key, byMonth, language)
    const point: LinePoint = { ...row, key, label: labels.short, fullLabel: labels.full }
    for (const fuel of fuels) if (typeof point[fuel.id] !== 'number') point[fuel.id] = 0
    return point
  })
  const lineSeries = fuels.map((fuel) => ({
    key: fuel.id,
    label: fuel.name[language],
    color: fuel.color,
  }))

  const flowPoints: FlowPoint[] = chartDays.map((day) => {
    const labels = rowLabel(day.key, byMonth, language)
    return {
      key: day.key,
      label: labels.short,
      fullLabel: labels.full,
      revenue: day.revenue,
      expenses: day.expenses,
    }
  })

  const fuelAmount = fuels.reduce((sum, fuel) => sum + fuel.period.amount, 0)
  const expensesTotal = report.expenseCategories.reduce((sum, item) => sum + item.amount, 0)
  const rangeLabel =
    span.from === span.to
      ? formatLongDate(dateFromKey(span.from), language)
      : `${formatLongDate(dateFromKey(span.from), language)} — ${formatLongDate(dateFromKey(span.to), language)}`

  async function exportExcel() {
    setExporting(true)
    setExportError(false)
    try {
      const rows = tableDays.map((day) => [
        tableByMonth ? rowLabel(day.key, true, language).full : dotted(day.key),
        day.vehicles,
        day.revenue,
        day.expenses,
        day.net,
      ])
      const last = rows.length + 1
      await exportXlsx(`hisobot_${span.from}_${span.to}.xlsx`, [
        {
          name: t('reports.table.title'),
          columns: [
            { header: t('reports.table.date'), width: 16 },
            { header: t('reports.table.vehicles'), width: 14, numFmt: '#,##0' },
            { header: t('reports.table.income'), width: 18, numFmt: '#,##0' },
            { header: t('reports.table.expense'), width: 18, numFmt: '#,##0' },
            { header: t('reports.table.result'), width: 18, numFmt: '#,##0' },
          ],
          rows: [
            ...rows,
            [
              t('reports.table.total'),
              `=SUM(B2:B${last})`,
              `=SUM(C2:C${last})`,
              `=SUM(D2:D${last})`,
              `=SUM(E2:E${last})`,
            ],
          ],
          styles: Object.fromEntries(
            [0, 1, 2, 3, 4].map((column) => [`${rows.length}:${column}`, { bold: true }]),
          ),
        },
        {
          name: t('reports.fuel.title'),
          columns: [
            { header: t('reports.fuel.name'), width: 20 },
            { header: t('reports.fuel.quantity'), width: 16, numFmt: '#,##0.###' },
            { header: t('reports.fuel.unit'), width: 10 },
            { header: t('reports.fuel.amount'), width: 18, numFmt: '#,##0' },
          ],
          rows: fuels.map((fuel) => [
            fuel.name[language],
            fuel.period.quantity,
            formatUnit(fuel.unit, language),
            fuel.period.amount,
          ]),
        },
      ])
    } catch {
      setExportError(true)
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="space-y-4 sm:space-y-5">
      <p className="text-sm text-ink-muted">{rangeLabel}</p>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <ReportStat
          icon={Car}
          tone="blue"
          value={formatNumber(current.vehicles)}
          label={t('reports.kpi.vehicles')}
          change={change(current.vehicles, before.vehicles)}
        />
        <ReportStat
          icon={Fuel}
          tone="green"
          value={formatNumber(primaryQuantity, 1)}
          unit={formatUnit(primaryUnit, language)}
          label={t('reports.kpi.fuel')}
          change={change(primaryQuantity, previousPrimary)}
        />
        <ReportStat
          icon={Wallet}
          tone="violet"
          value={formatNumber(current.revenue)}
          unit={t('common.currency')}
          label={t('reports.kpi.revenue')}
          change={change(current.revenue, before.revenue)}
        />
        <ReportStat
          icon={Receipt}
          tone="orange"
          value={formatNumber(current.expenses)}
          unit={t('common.currency')}
          label={t('reports.kpi.expenses')}
          change={change(current.expenses, before.expenses)}
          upIsGood={false}
        />
      </div>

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
            action={<ChartLegend items={lineSeries} />}
          />
          {lineSeries.length === 0 || fuelAmount === 0 ? (
            <EmptyState
              icon={<ChartSpline className="size-5" aria-hidden="true" />}
              title={t('reports.empty')}
              description={t('reports.emptyHint')}
            />
          ) : (
            <FuelLineChart
              points={linePoints}
              series={lineSeries}
              label={t('reports.fuelChart.title')}
            />
          )}
        </Card>

        <Card className="flex flex-col">
          <CardHeader
            icon={<PieChart className="size-5" aria-hidden="true" />}
            title={t('reports.share.title')}
            description={t('reports.share.subtitle')}
          />
          {fuelAmount === 0 ? (
            <EmptyState
              className="flex-1"
              icon={<PieChart className="size-5" aria-hidden="true" />}
              title={t('reports.empty')}
            />
          ) : (
            <DonutChart
              className="flex-1 justify-center"
              legend="bottom"
              segments={fuels.map((fuel) => ({
                key: fuel.id,
                label: fuel.name[language],
                value: fuel.period.amount,
                color: fuel.color,
                display: `${formatQuantity(fuel.period.quantity, fuel.unit, language)} · ${formatUZS(fuel.period.amount, language)}`,
              }))}
              centerValue={formatCompactNumber(fuelAmount, language)}
              centerLabel={t('reports.share.center')}
              label={t('reports.share.title')}
            />
          )}
        </Card>
      </div>

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            icon={<ChartColumn className="size-5" aria-hidden="true" />}
            title={t('reports.flow.title')}
            description={t('reports.flow.subtitle', {
              net: formatUZS(current.net, language),
            })}
            action={
              <ChartLegend
                items={[
                  { key: 'income', label: t('charts.income'), color: FLOW_COLORS.income },
                  { key: 'expense', label: t('charts.expense'), color: FLOW_COLORS.expense },
                ]}
              />
            }
          />
          {!hasReportData(report) ? (
            <EmptyState
              icon={<ChartColumn className="size-5" aria-hidden="true" />}
              title={t('reports.empty')}
            />
          ) : (
            <FlowBarChart points={flowPoints} label={t('reports.flow.title')} />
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
                const share = (category.amount / expensesTotal) * 100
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
                          className="h-full rounded-full bg-danger/80"
                          style={{ width: `${share}%` }}
                        />
                      </div>
                      <span className="w-11 text-right text-xs text-ink-muted tabular-nums">
                        {formatPercent(share)}
                      </span>
                    </div>
                  </li>
                )
              })}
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
        <div className="max-h-[28rem] overflow-auto">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead className="sticky top-0 z-10 bg-panel/95 text-xs text-ink-muted backdrop-blur">
              <tr className="border-y border-glass-line">
                <th scope="col" className="px-4 py-3 font-medium sm:px-5">
                  {t('reports.table.date')}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  {t('reports.table.vehicles')}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  {t('reports.table.income')}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium">
                  {t('reports.table.expense')}
                </th>
                <th scope="col" className="px-4 py-3 text-right font-medium sm:px-5">
                  {t('reports.table.result')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-glass-line">
              {[...tableDays].reverse().map((day) => (
                <tr key={day.key} className="transition-colors hover:bg-panel-2">
                  <td className="px-4 py-2.5 whitespace-nowrap text-ink tabular-nums sm:px-5">
                    {tableByMonth ? rowLabel(day.key, true, language).full : dotted(day.key)}
                  </td>
                  <td className="px-4 py-2.5 text-right text-ink tabular-nums">
                    {formatNumber(day.vehicles)}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap text-ink tabular-nums">
                    {formatNumber(day.revenue)}
                  </td>
                  <td className="px-4 py-2.5 text-right whitespace-nowrap text-ink tabular-nums">
                    {formatNumber(day.expenses)}
                  </td>
                  <td
                    className={cn(
                      'px-4 py-2.5 text-right font-semibold whitespace-nowrap tabular-nums sm:px-5',
                      day.net >= 0 ? 'text-success-ink' : 'text-danger-ink',
                    )}
                  >
                    {formatNumber(day.net)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0 bg-panel/95 backdrop-blur">
              <tr className="border-t border-glass-line font-semibold">
                <th scope="row" className="px-4 py-3 text-left text-ink sm:px-5">
                  {t('reports.table.total')}
                </th>
                <td className="px-4 py-3 text-right text-ink tabular-nums">
                  {formatNumber(current.vehicles)}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap text-ink tabular-nums">
                  {formatNumber(current.revenue)}
                </td>
                <td className="px-4 py-3 text-right whitespace-nowrap text-ink tabular-nums">
                  {formatNumber(current.expenses)}
                </td>
                <td
                  className={cn(
                    'px-4 py-3 text-right whitespace-nowrap tabular-nums sm:px-5',
                    current.net >= 0 ? 'text-success-ink' : 'text-danger-ink',
                  )}
                >
                  {formatNumber(current.net)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Card>
    </div>
  )
}

/** Hisobotlar: davr bo'yicha to'liq statistika, grafiklar va eksport (PDF, Excel) */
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
  const query = useReport(
    useMemo(() => coveringSpan(previous, span, chart), [previous, span, chart]),
  )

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

      {query.data?.source === 'demo' && (
        <StatusBanner tone="demo">{t('dashboard.demoBanner')}</StatusBanner>
      )}
      {query.data?.source === 'not-connected' && (
        <StatusBanner tone="info">{t('reports.notConnected')}</StatusBanner>
      )}

      {query.isPending ? (
        <ReportSkeleton />
      ) : query.isError ? (
        <ErrorState error={query.error} onRetry={() => void query.refetch()} />
      ) : (
        <div className={cn(query.isPlaceholderData && 'opacity-60 transition-opacity')}>
          <ReportView report={query.data} span={span} previous={previous} chart={chart} />
        </div>
      )}
    </div>
  )
}
