import {
  ArrowDownRight,
  ArrowUpRight,
  CalendarDays,
  ChartColumn,
  CircleCheck,
  Fuel,
  Gauge,
  TriangleAlert,
  Warehouse,
} from 'lucide-react'
import { useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ChartLegend } from '@/components/charts/ChartTooltip'
import { GroupedBarChart } from '@/components/charts/GroupedBarChart'
import type { LinePoint } from '@/components/charts/FuelLineChart'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { percentChange, stockStatus, type StockLevel } from '@/features/dashboard/calc'
import { StatusBanner } from '@/features/dashboard/components/StatusBanner'
import type { FuelStockItem } from '@/features/dashboard/types'
import { useDashboard } from '@/features/dashboard/useDashboard'
import { fuelTotals } from '@/features/reports/calc'
import { useReport } from '@/features/reports/useReport'
import { useLanguage } from '@/i18n/useLanguage'
import { seriesColor } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import { addDays, dateFromKey, formatDayMonth, formatLongDate, toDateKey } from '@/lib/dates'
import { formatPercent, formatQuantity, formatUZS } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { FUEL_ICONS } from './fuel-icons'

/** Bitta sana tanlash maydoni (shisha ramkada) */
function DateField({
  value,
  max,
  onChange,
}: {
  value: string
  max: string
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const id = useId()
  return (
    <div className="flex h-10 items-center gap-2 rounded-xl px-3 glass-inset">
      <CalendarDays className="size-4 shrink-0 text-accent" aria-hidden="true" />
      <label htmlFor={id} className="sr-only">
        {t('fuel.overview.date')}
      </label>
      <input
        id={id}
        type="date"
        value={value}
        max={max}
        onChange={(event) => {
          if (event.target.value) onChange(event.target.value)
        }}
        className="w-[8.6rem] bg-transparent text-sm text-ink tabular-nums [color-scheme:dark] focus:outline-none"
      />
    </div>
  )
}

/** Ombordagi eng yomon holat (sig'imi bor turlar orasida) */
function worstLevel(items: readonly FuelStockItem[]): StockLevel | null {
  let worst: StockLevel | null = null
  for (const item of items) {
    const { ratio, level } = stockStatus(item)
    if (ratio === null) continue
    if (level === 'critical') return 'critical'
    if (level === 'low' || worst === null) worst = level
  }
  return worst
}

const LEVEL_STYLE: Record<StockLevel, { text: string; ring: string; icon: typeof CircleCheck }> = {
  ok: {
    text: 'text-emerald-300',
    ring: 'bg-emerald-500/15 ring-emerald-400/30',
    icon: CircleCheck,
  },
  low: { text: 'text-warning', ring: 'bg-warning/15 ring-warning/30', icon: TriangleAlert },
  critical: { text: 'text-danger', ring: 'bg-danger/15 ring-danger/30', icon: TriangleAlert },
}

function StockList({ items }: { items: readonly FuelStockItem[] }) {
  const { t } = useTranslation()
  const language = useLanguage()
  return (
    <ul className="space-y-4">
      {items.map((item) => {
        const { ratio, level } = stockStatus(item)
        const color = seriesColor(item.colorSlot)
        const Icon = FUEL_ICONS[item.kind]
        const name = item.name[language]
        return (
          <li key={item.id} className="flex items-center gap-3">
            <span
              className="grid size-9 shrink-0 place-items-center rounded-full"
              style={{ backgroundColor: `${color}26`, color }}
            >
              <Icon className="size-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-2 text-sm">
                <span className="truncate text-ink">{name}</span>
                <span className="shrink-0 font-semibold text-ink tabular-nums">
                  {formatQuantity(item.stock, item.unit, language)}
                </span>
              </div>
              {ratio === null ? (
                <p className="mt-1 text-xs text-ink-muted">{t('dashboard.fuel.noTank')}</p>
              ) : (
                <div className="mt-1.5 flex items-center gap-2">
                  <div
                    role="meter"
                    aria-label={name}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(ratio * 100)}
                    className="h-2 flex-1 overflow-hidden rounded-full bg-white/[0.06]"
                  >
                    <div
                      className={cn(
                        'h-full rounded-full',
                        level === 'ok' && 'bg-linear-to-r from-blue-500 to-sky-400',
                        level === 'low' && 'bg-warning',
                        level === 'critical' && 'bg-danger',
                      )}
                      style={{ width: `${ratio * 100}%` }}
                    />
                  </div>
                  <span className="w-11 text-right text-xs text-ink-muted tabular-nums">
                    {formatPercent(ratio * 100)}
                  </span>
                </div>
              )}
            </div>
          </li>
        )
      })}
    </ul>
  )
}

/**
 * Yoqilg'i hisoboti (umumiy ko'rinish): tanlangan kundagi sotuv turlar bo'yicha,
 * so'nggi 7 kunlik grafik, qoldiq va ombor holati.
 */
export function OverviewTab({ onOpenStock }: { onOpenStock: () => void }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const todayKey = toDateKey(now)
  const [date, setDate] = useState(todayKey)

  const span = useMemo(
    () => ({ from: toDateKey(addDays(dateFromKey(date), -6)), to: date }),
    [date],
  )
  const report = useReport(span)
  const dashboard = useDashboard()

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-ink-muted">{formatLongDate(dateFromKey(date), language)}</p>
      <DateField value={date} max={todayKey} onChange={setDate} />
    </div>
  )

  if (report.isPending) {
    return (
      <div className="space-y-4" aria-busy="true">
        {header}
        <div className="grid gap-3 sm:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-32 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    )
  }
  if (report.isError) {
    return (
      <div className="space-y-4">
        {header}
        <ErrorState error={report.error} onRetry={() => void report.refetch()} />
      </div>
    )
  }

  const data = report.data
  const previousKey = toDateKey(addDays(dateFromKey(date), -1))
  const today = fuelTotals(data.fuelDaily, { from: date, to: date })
  const yesterday = fuelTotals(data.fuelDaily, { from: previousKey, to: previousKey })
  const fuels = data.fuel.map((fuel) => ({ ...fuel, color: seriesColor(fuel.colorSlot) }))

  const dayKeys = Array.from({ length: 7 }, (_, index) =>
    toDateKey(addDays(dateFromKey(span.from), index)),
  )
  const points: LinePoint[] = dayKeys.map((key) => {
    const point: LinePoint = {
      key,
      label: formatDayMonth(dateFromKey(key), language),
      fullLabel: formatLongDate(dateFromKey(key), language),
    }
    for (const fuel of fuels) {
      const entry = data.fuelDaily.find((item) => item.key === key && item.fuelId === fuel.id)
      point[fuel.id] = entry?.amount ?? 0
      point[`${fuel.id}:q`] = entry?.quantity ?? 0
    }
    return point
  })
  const hasSales = points.some((point) => fuels.some((fuel) => (point[fuel.id] as number) > 0))
  const series = fuels.map((fuel) => ({
    key: fuel.id,
    label: fuel.name[language],
    color: fuel.color,
  }))

  const stock = dashboard.data?.fuel ?? []
  const level = worstLevel(stock)
  const levelStyle = level ? LEVEL_STYLE[level] : null
  const okCount = stock.filter((item) => {
    const status = stockStatus(item)
    return status.ratio !== null && status.level === 'ok'
  }).length
  const tankCount = stock.filter((item) => item.capacity !== null && item.capacity > 0).length

  return (
    <div className="space-y-4 sm:space-y-5">
      {data.source === 'demo' && (
        <StatusBanner tone="demo">{t('dashboard.demoBanner')}</StatusBanner>
      )}
      {data.source === 'not-connected' && (
        <StatusBanner tone="info">{t('reports.notConnected')}</StatusBanner>
      )}
      {header}

      {fuels.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Fuel className="size-5" aria-hidden="true" />}
            title={t('dashboard.fuel.empty')}
            description={t('dashboard.fuel.emptyHint')}
          />
        </Card>
      ) : (
        <ul
          className={cn(
            'grid gap-3 sm:gap-4',
            fuels.length >= 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2',
          )}
        >
          {fuels.map((fuel) => {
            const Icon = FUEL_ICONS[fuel.kind]
            const value = today.get(fuel.id) ?? { quantity: 0, amount: 0 }
            const before = yesterday.get(fuel.id)?.quantity ?? 0
            const change = percentChange(value.quantity, before)
            const up = change !== null && change >= 0
            return (
              <li
                key={fuel.id}
                className="relative overflow-hidden rounded-2xl p-4 glass sm:p-5"
                style={{ boxShadow: `0 18px 44px -24px ${fuel.color}` }}
              >
                {/* Turga bog'langan rangli nur (nomi yonida yozilgan — rang yagona belgi emas) */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-10 -right-10 size-32 rounded-full opacity-25 blur-2xl"
                  style={{ backgroundColor: fuel.color }}
                />
                <div className="relative flex items-center gap-3">
                  <span
                    className="grid size-11 shrink-0 place-items-center rounded-xl ring-1 ring-white/10"
                    style={{ backgroundColor: `${fuel.color}2e`, color: fuel.color }}
                  >
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <h3 className="truncate font-semibold text-ink">{fuel.name[language]}</h3>
                </div>
                <p className="relative mt-4 text-2xl font-bold text-white tabular-nums">
                  {formatQuantity(value.quantity, fuel.unit, language)}
                </p>
                <div className="relative mt-1 flex flex-wrap items-center justify-between gap-x-2 text-sm">
                  <span className="text-ink-muted tabular-nums">
                    {formatUZS(value.amount, language)}
                  </span>
                  {change !== null && (
                    <span
                      className={cn(
                        'flex items-center gap-0.5 text-xs font-semibold',
                        up ? 'text-emerald-300' : 'text-rose-300',
                      )}
                    >
                      {up ? (
                        <ArrowUpRight className="size-3.5" aria-hidden="true" />
                      ) : (
                        <ArrowDownRight className="size-3.5" aria-hidden="true" />
                      )}
                      {up ? '+' : '-'}
                      {formatPercent(change)}
                      <span className="sr-only">{t('fuel.overview.vsYesterday')}</span>
                    </span>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader
            icon={<ChartColumn className="size-5" aria-hidden="true" />}
            title={t('fuel.overview.dailySales')}
            description={t('fuel.overview.dailySalesHint')}
            action={<ChartLegend items={series} />}
          />
          {!hasSales ? (
            <EmptyState
              icon={<ChartColumn className="size-5" aria-hidden="true" />}
              title={t('reports.empty')}
              description={t('reports.emptyHint')}
            />
          ) : (
            <GroupedBarChart
              points={points}
              series={series}
              label={t('fuel.overview.dailySales')}
              describe={(point, item) => {
                const fuel = fuels.find((entry) => entry.id === item.key)
                const quantity = point[`${item.key}:q`]
                const amount = point[item.key]
                return `${fuel ? formatQuantity(typeof quantity === 'number' ? quantity : 0, fuel.unit, language) : ''} · ${formatUZS(typeof amount === 'number' ? amount : 0, language)}`
              }}
            />
          )}
        </Card>

        <div className="space-y-4 sm:space-y-5">
          <Card>
            <CardHeader
              icon={<Gauge className="size-5" aria-hidden="true" />}
              title={t('fuel.overview.remaining')}
            />
            {dashboard.isPending ? (
              <Skeleton className="h-32 rounded-xl" />
            ) : stock.length === 0 ? (
              <p className="text-sm text-ink-muted">{t('dashboard.fuel.empty')}</p>
            ) : (
              <StockList items={stock} />
            )}
          </Card>

          <Card className="flex items-center gap-3">
            <span
              className={cn(
                'grid size-12 shrink-0 place-items-center rounded-xl ring-1',
                levelStyle?.ring ?? 'bg-white/[0.06] ring-glass-line',
              )}
            >
              {levelStyle ? (
                <levelStyle.icon className={cn('size-6', levelStyle.text)} aria-hidden="true" />
              ) : (
                <Warehouse className="size-6 text-ink-muted" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm text-ink-muted">{t('fuel.overview.warehouse')}</p>
              <p className={cn('font-semibold', levelStyle?.text ?? 'text-ink')}>
                {level ? t(`fuel.overview.level.${level}`) : t('fuel.overview.level.unknown')}
              </p>
              {tankCount > 0 && (
                <p className="text-xs text-ink-muted">
                  {t('fuel.overview.levelHint', { ok: okCount, total: tankCount })}
                </p>
              )}
            </div>
            <Button size="sm" variant="secondary" onClick={onOpenStock}>
              {t('fuel.overview.details')}
            </Button>
          </Card>
        </div>
      </div>
    </div>
  )
}
