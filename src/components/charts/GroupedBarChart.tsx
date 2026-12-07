import { useTranslation } from 'react-i18next'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'
import { useLanguage } from '@/i18n/useLanguage'
import { CHART_CHROME } from '@/lib/chart-colors'
import { formatCompactNumber, formatUZS } from '@/lib/format'
import { ChartTooltipBox } from './ChartTooltip'
import type { LinePoint, LineSeries } from './FuelLineChart'

/** Ustun ustiga kelganda qatorda ko'rinadigan matn (masalan, "1 250 m³ · 5 000 000 soʻm") */
export type DescribeValue = (point: LinePoint, series: LineSeries) => string

function GroupedTooltip({
  active,
  payload,
  series,
  describe,
  totalLabel,
  formatTotal,
}: TooltipContentProps & {
  series: LineSeries[]
  describe: DescribeValue
  totalLabel: string
  formatTotal: (value: number) => string
}) {
  const point = payload?.[0]?.payload as LinePoint | undefined
  if (!active || !point) return null
  const total = series.reduce(
    (sum, item) => sum + (typeof point[item.key] === 'number' ? (point[item.key] as number) : 0),
    0,
  )
  return (
    <ChartTooltipBox
      title={point.fullLabel}
      rows={series.map((item) => ({
        key: item.key,
        label: item.label,
        value: describe(point, item),
        color: item.color,
      }))}
      footer={
        <span className="flex justify-between gap-3">
          <span className="text-ink-muted">{totalLabel}</span>
          <span className="font-semibold text-ink tabular-nums">{formatTotal(total)}</span>
        </span>
      }
    />
  )
}

/**
 * Guruhlangan ustunlar: har bir kun uchun har bir tur alohida ustun (so'mda).
 * Ustunlar orasida 2px tirqish, uchlari yumaloq, o'q bitta.
 */
export function GroupedBarChart({
  points,
  series,
  label,
  describe,
  className = 'h-64 w-full sm:h-72',
}: {
  points: readonly LinePoint[]
  series: LineSeries[]
  label: string
  describe?: DescribeValue
  className?: string
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const formatAmount = (value: number) => formatUZS(value, language)
  const describeValue: DescribeValue =
    describe ??
    ((point, item) =>
      formatAmount(typeof point[item.key] === 'number' ? (point[item.key] as number) : 0))

  return (
    <div role="img" aria-label={label} className={className}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={points as LinePoint[]}
          margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
          barGap={2}
          barCategoryGap="22%"
        >
          <CartesianGrid vertical={false} stroke={CHART_CHROME.grid} strokeDasharray="3 6" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={6}
            tick={{ fill: CHART_CHROME.axisText, fontSize: 12 }}
            dy={6}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={62}
            allowDecimals={false}
            tickFormatter={(value: number) => formatCompactNumber(value, language)}
            tick={{ fill: CHART_CHROME.axisText, fontSize: 12 }}
          />
          <Tooltip
            cursor={{ fill: CHART_CHROME.hover, radius: 8 }}
            content={(props) => (
              <GroupedTooltip
                {...props}
                series={series}
                describe={describeValue}
                totalLabel={t('charts.total')}
                formatTotal={formatAmount}
              />
            )}
          />
          {series.map((item) => (
            <Bar
              key={item.key}
              dataKey={item.key}
              name={item.label}
              fill={item.color}
              radius={[4, 4, 0, 0]}
              maxBarSize={16}
              isAnimationActive={false}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
