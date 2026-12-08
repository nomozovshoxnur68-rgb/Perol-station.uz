import { ChartColumnBig, ChartNoAxesColumn, Table2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChartLegend } from '@/components/charts/ChartTooltip'
import { FlowBarChart, type FlowPoint } from '@/components/charts/FlowBarChart'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { useLanguage } from '@/i18n/useLanguage'
import { FLOW_COLORS } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import { dateFromKey, formatDayMonth, formatLongDate } from '@/lib/dates'
import { formatCompactNumber, formatUZS } from '@/lib/format'
import type { DashboardData } from '../types'

/** "Kunlik statistika": so'nggi 7 kunning kirim va chiqimi (ustunli grafik yoki jadval) */
export function DailyStatsCard({ data, className }: { data: DashboardData; className?: string }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const [view, setView] = useState<'chart' | 'table'>('chart')

  const points = useMemo<FlowPoint[]>(
    () =>
      data.sales.day.map((day, index) => {
        const date = dateFromKey(day.key)
        return {
          key: day.key,
          label: formatDayMonth(date, language),
          fullLabel: formatLongDate(date, language),
          revenue: data.kpis.revenue.trend[index] ?? day.revenue,
          expenses: data.kpis.expenses.trend[index] ?? 0,
        }
      }),
    [data, language],
  )

  const totals = points.reduce(
    (sum, point) => ({
      revenue: sum.revenue + point.revenue,
      expenses: sum.expenses + point.expenses,
    }),
    { revenue: 0, expenses: 0 },
  )
  const hasData = totals.revenue > 0 || totals.expenses > 0
  const net = totals.revenue - totals.expenses

  return (
    <Card className={cn('flex flex-col', className)}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <ChartColumnBig className="size-5 shrink-0 text-accent" aria-hidden="true" />
          <div className="min-w-0">
            <h2 className="font-semibold text-ink">{t('dashboard.daily.title')}</h2>
            <p className="text-xs text-ink-muted">{t('dashboard.daily.subtitle')}</p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <ChartLegend
            items={[
              { key: 'income', label: t('charts.income'), color: FLOW_COLORS.income },
              { key: 'expense', label: t('charts.expense'), color: FLOW_COLORS.expense },
            ]}
          />
          <button
            type="button"
            onClick={() => setView(view === 'chart' ? 'table' : 'chart')}
            aria-pressed={view === 'table'}
            aria-label={view === 'chart' ? t('charts.showTable') : t('charts.showChart')}
            title={view === 'chart' ? t('charts.showTable') : t('charts.showChart')}
            disabled={!hasData}
            className="grid size-8 place-items-center rounded-lg text-ink-muted glass-inset hover:text-ink disabled:opacity-40"
          >
            {view === 'chart' ? (
              <Table2 className="size-4" aria-hidden="true" />
            ) : (
              <ChartNoAxesColumn className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {!hasData ? (
        <EmptyState
          className="flex-1"
          icon={<ChartColumnBig className="size-5" aria-hidden="true" />}
          title={t('dashboard.daily.empty')}
          description={t('dashboard.daily.emptyHint')}
        />
      ) : view === 'table' ? (
        <div className="max-h-72 overflow-y-auto rounded-xl border border-glass-line">
          <table className="w-full text-sm">
            <caption className="sr-only">{t('dashboard.daily.title')}</caption>
            <thead className="sticky top-0 bg-panel text-left text-xs text-ink-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  {t('charts.date')}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t('charts.income')}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t('charts.expense')}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {t('charts.net')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-glass-line">
              {points.map((point) => (
                <tr key={point.key}>
                  <td className="px-3 py-2 text-ink-muted">{point.fullLabel}</td>
                  <td className="px-3 py-2 text-right text-ink tabular-nums">
                    {formatUZS(point.revenue, language)}
                  </td>
                  <td className="px-3 py-2 text-right text-ink tabular-nums">
                    {formatUZS(point.expenses, language)}
                  </td>
                  <td className="px-3 py-2 text-right font-semibold text-ink tabular-nums">
                    {formatUZS(point.revenue - point.expenses, language)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <FlowBarChart
          points={points}
          label={t('dashboard.daily.chartLabel')}
          className="h-56 w-full sm:h-64"
        />
      )}

      {hasData && (
        <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-glass-line pt-3 text-center">
          {[
            { key: 'income', label: t('dashboard.daily.totalIncome'), value: totals.revenue },
            { key: 'expense', label: t('dashboard.daily.totalExpense'), value: totals.expenses },
            { key: 'net', label: t('dashboard.daily.totalNet'), value: net },
          ].map((item) => (
            <div key={item.key} className="min-w-0">
              <dt className="truncate text-[11px] text-ink-muted">{item.label}</dt>
              <dd
                className={cn(
                  'mt-0.5 truncate text-sm font-bold tabular-nums',
                  item.key === 'net'
                    ? net >= 0
                      ? 'text-success-ink'
                      : 'text-danger-ink'
                    : 'text-ink',
                )}
                title={formatUZS(item.value, language)}
              >
                {formatCompactNumber(item.value, language)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Card>
  )
}
