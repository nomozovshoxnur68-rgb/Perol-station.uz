import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChartTooltipBox } from '@/components/charts/ChartTooltip'
import { useLanguage } from '@/i18n/useLanguage'
import { CHART_CHROME, seriesColor } from '@/lib/chart-colors'
import { formatDateTime, formatDayMonth, formatTime } from '@/lib/dates'
import { formatCompactNumber, formatNumber, formatUnit } from '@/lib/format'
import type { Tank, TankFuel, TankHistoryPoint, TankMetric } from './types'

/**
 * Tanlangan ko'rsatkichning vaqt bo'yicha grafigi. Har bir ko'rsatkich — alohida grafik
 * (bitta o'q), ruxsat etilgan chegaralar punktir chiziq bilan.
 */
export function TankChart({
  tank,
  fuel,
  metric,
  points,
  range,
}: {
  tank: Tank
  fuel: TankFuel | undefined
  metric: TankMetric
  points: readonly TankHistoryPoint[]
  range: { start: string; end: string }
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const color = seriesColor(fuel?.colorSlot ?? 1)
  const data = useMemo(
    () =>
      points
        .filter((point) => point[metric] !== null)
        .map((point) => ({ at: new Date(point.at).getTime(), value: point[metric] as number })),
    [points, metric],
  )
  const unit = {
    volume: fuel ? formatUnit(fuel.unit, language) : '',
    pressure: t('kolonka.unit.pressure'),
    temperature: '°C',
    water: t('tank.mm'),
  }[metric]
  const limits = {
    volume: [(tank.capacity * tank.minPercent) / 100, (tank.capacity * tank.maxPercent) / 100],
    pressure: [tank.pressureMin, tank.pressureMax],
    temperature: [null, 45],
    water: [null, 30],
  }[metric]
  const start = new Date(range.start).getTime()
  const end = new Date(range.end).getTime()
  const long = end - start > 36 * 3_600_000
  const digits = metric === 'volume' ? 0 : 1

  if (data.length < 2) {
    return <div className="tk-chart-empty muted">{t('tank.chart.empty')}</div>
  }
  const highest = Math.max(...data.map((point) => point.value))
  // Yuqori chegara ma'lumotdan juda uzoq bo'lsa, grafik yassilanib qolmasin — chiziq chizilmaydi
  const upper = limits[1] !== null && limits[1] <= highest * 2 ? limits[1] : null

  return (
    <div
      className="tk-chart"
      role="img"
      aria-label={t('tank.chart.label', {
        metric: t(`tank.metric.${metric}`),
        name: tank.name,
        from: `${formatNumber(data[0]?.value ?? 0, digits)} ${unit}`,
        to: `${formatNumber(data.at(-1)?.value ?? 0, digits)} ${unit}`,
      })}
    >
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 12, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke={CHART_CHROME.grid} />
          <XAxis
            dataKey="at"
            type="number"
            scale="time"
            domain={[start, end]}
            tickLine={false}
            axisLine={false}
            minTickGap={36}
            tick={{ fill: CHART_CHROME.axisText, fontSize: 12 }}
            tickFormatter={(value: number) =>
              long ? formatDayMonth(new Date(value), language) : formatTime(new Date(value))
            }
            dy={6}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={56}
            domain={metric === 'temperature' ? ['auto', 'auto'] : [0, 'auto']}
            tick={{ fill: CHART_CHROME.axisText, fontSize: 12 }}
            tickFormatter={(value: number) =>
              metric === 'volume' ? formatCompactNumber(value, language) : formatNumber(value, 1)
            }
          />
          <Tooltip
            cursor={{ stroke: CHART_CHROME.cursor, strokeWidth: 1 }}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as (typeof data)[number] | undefined
              if (!active || !point) return null
              return (
                <ChartTooltipBox
                  title={formatDateTime(new Date(point.at), language)}
                  rows={[
                    {
                      key: metric,
                      label: t(`tank.metric.${metric}`),
                      value: `${formatNumber(point.value, digits)} ${unit}`,
                      color,
                    },
                  ]}
                />
              )
            }}
          />
          {limits[0] !== null ? (
            <ReferenceLine
              y={limits[0]}
              stroke="var(--bad)"
              strokeDasharray="5 5"
              label={{
                value: t('tank.chart.min'),
                position: 'insideBottomRight',
                fill: CHART_CHROME.axisText,
                fontSize: 11,
              }}
            />
          ) : null}
          {upper !== null ? (
            <ReferenceLine
              y={upper}
              ifOverflow="extendDomain"
              stroke="var(--c4)"
              strokeDasharray="5 5"
              label={{
                value: t('tank.chart.max'),
                position: 'insideBottomRight',
                fill: CHART_CHROME.axisText,
                fontSize: 11,
              }}
            />
          ) : null}
          <Area
            type="monotone"
            dataKey="value"
            stroke={color}
            strokeWidth={2}
            fill={color}
            fillOpacity={0.12}
            dot={
              data.length <= 16
                ? { r: 4, fill: color, stroke: CHART_CHROME.surface, strokeWidth: 2 }
                : false
            }
            activeDot={{ r: 5, fill: color, stroke: CHART_CHROME.surface, strokeWidth: 2 }}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  )
}
