import { useId } from 'react'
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
import { CHART_CHROME, FLOW_COLORS } from '@/lib/chart-colors'
import { formatCompactNumber, formatUZS } from '@/lib/format'
import type { Language } from '@/lib/language'
import { ChartTooltipBox } from './ChartTooltip'

export interface FlowPoint {
  key: string
  /** O'qdagi qisqa yozuv: "6-dek" */
  label: string
  /** Tooltip va jadvaldagi to'liq yozuv */
  fullLabel: string
  revenue: number
  expenses: number
}

function FlowTooltip({
  active,
  payload,
  language,
  labels,
}: TooltipContentProps & {
  language: Language
  labels: { income: string; expense: string; net: string }
}) {
  const point = payload?.[0]?.payload as FlowPoint | undefined
  if (!active || !point) return null
  const net = point.revenue - point.expenses
  return (
    <ChartTooltipBox
      title={point.fullLabel}
      rows={[
        {
          key: 'income',
          label: labels.income,
          value: formatUZS(point.revenue, language),
          color: FLOW_COLORS.income,
        },
        {
          key: 'expense',
          label: labels.expense,
          value: formatUZS(point.expenses, language),
          color: FLOW_COLORS.expense,
        },
      ]}
      footer={
        <span className="flex justify-between gap-3">
          <span className="text-ink-muted">{labels.net}</span>
          <span className="font-semibold text-ink tabular-nums">{formatUZS(net, language)}</span>
        </span>
      }
    />
  )
}

/** Kirim va chiqim ustunlari (har bir kun/oy uchun ikkita ustun) */
export function FlowBarChart({
  points,
  label,
  className = 'h-64 w-full sm:h-72',
}: {
  points: readonly FlowPoint[]
  /** Ekran o'quvchilar uchun grafik nomi */
  label: string
  className?: string
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const id = useId()
  const incomeId = `${id}-income`
  const expenseId = `${id}-expense`

  return (
    <div role="img" aria-label={label} className={className}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={points as FlowPoint[]}
          margin={{ top: 8, right: 4, bottom: 0, left: 0 }}
          barGap={3}
          barCategoryGap="26%"
        >
          <defs>
            <linearGradient id={incomeId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={FLOW_COLORS.income} stopOpacity={1} />
              <stop offset="100%" stopColor={FLOW_COLORS.income} stopOpacity={0.35} />
            </linearGradient>
            <linearGradient id={expenseId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={FLOW_COLORS.expense} stopOpacity={1} />
              <stop offset="100%" stopColor={FLOW_COLORS.expense} stopOpacity={0.35} />
            </linearGradient>
          </defs>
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
              <FlowTooltip
                {...props}
                language={language}
                labels={{
                  income: t('charts.income'),
                  expense: t('charts.expense'),
                  net: t('charts.net'),
                }}
              />
            )}
          />
          <Bar
            dataKey="revenue"
            fill={`url(#${incomeId})`}
            radius={[4, 4, 0, 0]}
            maxBarSize={18}
            isAnimationActive={false}
          />
          <Bar
            dataKey="expenses"
            fill={`url(#${expenseId})`}
            radius={[4, 4, 0, 0]}
            maxBarSize={18}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
