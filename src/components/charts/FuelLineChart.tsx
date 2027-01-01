import { useTranslation } from 'react-i18next'
import {
  CartesianGrid,
  Line,
  LineChart,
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

export interface LineSeries {
  key: string
  label: string
  color: string
}

export interface LinePoint {
  key: string
  label: string
  fullLabel: string
  [seriesKey: string]: number | string
}

function LineTooltip({
  active,
  payload,
  series,
  totalLabel,
  format,
}: TooltipContentProps & {
  series: LineSeries[]
  totalLabel: string
  format: (value: number) => string
}) {
  const point = payload?.[0]?.payload as LinePoint | undefined
  if (!active || !point) return null
  const values = series.map((item) => ({
    ...item,
    value: typeof point[item.key] === 'number' ? (point[item.key] as number) : 0,
  }))
  const total = values.reduce((sum, item) => sum + item.value, 0)
  return (
    <ChartTooltipBox
      title={point.fullLabel}
      rows={values.map((item) => ({
        key: item.key,
        label: item.label,
        value: format(item.value),
        color: item.color,
      }))}
      footer={
        <span className="flex justify-between gap-3">
          <span className="text-ink-muted">{totalLabel}</span>
          <span className="font-semibold text-ink tabular-nums">{format(total)}</span>
        </span>
      }
    />
  )
}

/** Yoqilg'i turlari bo'yicha savdo (so'm yoki miqdor) — har bir tur alohida chiziq */
export function FuelLineChart({
  points,
  series,
  label,
  format,
  className = 'h-64 w-full sm:h-72',
}: {
  points: readonly LinePoint[]
  series: LineSeries[]
  label: string
  /** Tooltip'dagi yozuv; berilmasa — so'm */
  format?: (value: number) => string
  className?: string
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  // Nuqtalar ko'p bo'lsa (30+ kun) — nuqtasiz silliq chiziq
  const showDots = points.length <= 16

  return (
    <div role="img" aria-label={label} className={className}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points as LinePoint[]} margin={{ top: 10, right: 10, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={CHART_CHROME.grid} strokeDasharray="3 6" />
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={10}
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
            cursor={{ stroke: CHART_CHROME.cursor, strokeWidth: 1, strokeDasharray: '4 4' }}
            content={(props) => (
              <LineTooltip
                {...props}
                series={series}
                totalLabel={t('charts.total')}
                format={format ?? ((value) => formatUZS(value, language))}
              />
            )}
          />
          {series.map((item) => (
            <Line
              key={item.key}
              type="monotone"
              dataKey={item.key}
              name={item.label}
              stroke={item.color}
              strokeWidth={2}
              dot={
                showDots
                  ? { r: 4, fill: item.color, stroke: CHART_CHROME.surface, strokeWidth: 2 }
                  : false
              }
              activeDot={{ r: 6, fill: item.color, stroke: CHART_CHROME.surface, strokeWidth: 2 }}
              isAnimationActive={false}
              style={{ filter: `drop-shadow(0 0 4px ${item.color})` }}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  )
}
