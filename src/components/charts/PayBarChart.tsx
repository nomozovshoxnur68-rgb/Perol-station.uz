import { useTranslation } from 'react-i18next'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
} from 'recharts'
import { useLanguage } from '@/i18n/useLanguage'
import { CHART_CHROME } from '@/lib/chart-colors'
import { formatCompactNumber, formatUZS } from '@/lib/format'
import type { Language } from '@/lib/language'
import { ChartTooltipBox } from './ChartTooltip'

export interface PaySeries {
  key: string
  label: string
  color: string
}

export interface PayPoint {
  key: string
  /** O'qdagi qisqa yozuv: "6-dek" */
  label: string
  fullLabel: string
  total: number
  [seriesKey: string]: number | string
}

/** Bo'laklar orasidagi tirqish, px */
const GAP = 2
const RADIUS = 4

interface SegmentProps {
  x?: number
  y?: number
  width?: number
  height?: number
  fill?: string
  payload?: PayPoint
}

/** Ustun bo'lagi: pastki bo'lak o'qda turadi, qolganlari 2px tirqish bilan; tepasi yumaloq */
function segment(series: readonly PaySeries[], key: string) {
  return function Segment({ x = 0, y = 0, width = 0, height = 0, fill, payload }: SegmentProps) {
    const value = Number(payload?.[key] ?? 0)
    if (!payload || value === 0 || width <= 0) return <g />
    const top = Math.min(y, y + height)
    const full = Math.abs(height)
    const visible = series.filter((item) => Number(payload[item.key] ?? 0) > 0)
    const isFirst = visible[0]?.key === key
    const isLast = visible[visible.length - 1]?.key === key
    const size = Math.max(full - (isFirst || value < 0 ? 0 : GAP), 1)
    const r = isLast ? Math.min(RADIUS, size, width / 2) : 0
    return (
      <path
        fill={fill}
        d={`M${x},${top + size}V${top + r}Q${x},${top} ${x + r},${top}H${x + width - r}Q${x + width},${top} ${x + width},${top + r}V${top + size}Z`}
      />
    )
  }
}

function PayTooltip({
  active,
  payload,
  series,
  language,
  totalLabel,
}: TooltipContentProps & {
  series: readonly PaySeries[]
  language: Language
  totalLabel: string
}) {
  const point = payload?.[0]?.payload as PayPoint | undefined
  if (!active || !point) return null
  return (
    <ChartTooltipBox
      title={point.fullLabel}
      rows={series.map((item) => ({
        key: item.key,
        label: item.label,
        value: formatUZS(Number(point[item.key] ?? 0), language),
        color: item.color,
      }))}
      footer={
        <span className="flex justify-between gap-3">
          <span className="text-ink-muted">{totalLabel}</span>
          <span className="font-semibold text-ink tabular-nums">
            {formatUZS(point.total, language)}
          </span>
        </span>
      }
    />
  )
}

/** Kunma-kun tushum: har bir ustun — naqd, terminal (va bo'lsa o'tkazma, nasiya) ustma-ust */
export function PayBarChart({
  points,
  series,
  label,
  className = 'h-64 w-full sm:h-72',
}: {
  points: readonly PayPoint[]
  series: readonly PaySeries[]
  /** Ekran o'quvchilar uchun grafik nomi */
  label: string
  className?: string
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  return (
    <div role="img" aria-label={label} className={className}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={points as PayPoint[]}
          stackOffset="sign"
          margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
          barCategoryGap="24%"
        >
          <CartesianGrid vertical={false} stroke={CHART_CHROME.grid} />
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
          <ReferenceLine y={0} stroke={CHART_CHROME.grid} />
          <Tooltip
            cursor={{ fill: CHART_CHROME.hover, radius: 8 }}
            content={(props) => (
              <PayTooltip
                {...props}
                series={series}
                language={language}
                totalLabel={t('reports.pay.total')}
              />
            )}
          />
          {series.map((item) => (
            <Bar
              key={item.key}
              dataKey={item.key}
              stackId="pay"
              fill={item.color}
              maxBarSize={24}
              isAnimationActive={false}
              shape={segment(series, item.key)}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
