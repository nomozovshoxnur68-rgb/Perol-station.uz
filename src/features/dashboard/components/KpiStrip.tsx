import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { MiniBars } from '@/components/charts/MiniBars'
import { Skeleton } from '@/components/ui/Skeleton'
import { StatCard } from '@/components/ui/StatCard'
import { useStationLive } from '@/features/ish/queries'
import type { PumpState } from '@/features/ish/types'
import { useReport } from '@/features/reports/useReport'
import { useLanguage } from '@/i18n/useLanguage'
import { addDays, dateFromKey, toDateKey } from '@/lib/dates'
import { formatNumber, formatQuantity, formatUnit } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { percentChange } from '../calc'
import { averageCheck, soldByUnit } from '../fuelSold'
import { useDashboard } from '../useDashboard'
import { useTodaySales } from '../useTodaySales'

/** Ishlayotgan kolonka: quymoqda, tayyor yoki qo'lda yuritiladi (nosoz, o'chiq, signalsiz — yo'q) */
const WORKING: readonly PumpState[] = ['busy', 'ready', 'manual']

/** Bosh sahifadagi to'rtta asosiy ko'rsatkich: tushum, yoqilg'i, kolonkalar, o'rtacha chek */
export function KpiStrip() {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const { data, isPending } = useDashboard()
  const today = useTodaySales(6)
  const live = useStationLive()

  // Yoqilg'i kartasidagi 7 kunlik chiziq (kun almashgandagina qayta so'raladi)
  const todayKey = toDateKey(now)
  const span = useMemo(
    () => ({ from: toDateKey(addDays(dateFromKey(todayKey), -6)), to: todayKey }),
    [todayKey],
  )
  const week = useReport(span, { enabled: data?.source === 'database' || data?.source === 'demo' })
  const weekData = week.isError ? undefined : week.data

  if (isPending) {
    return (
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 @4xl:grid-cols-4" aria-busy="true">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-24 rounded-xl" />
        ))}
      </div>
    )
  }
  // Xato bo'lsa — pastdagi "Bugungi raqamlar" bo'limi sababini va "Qayta urinish"ni ko'rsatadi
  if (!data) return null

  const { revenue } = data.kpis
  const notConnected = data.source === 'not-connected'
  const noData = notConnected ? t('dashboard.kpi.noData') : undefined
  const currency = t('common.currency')

  const sold = soldByUnit(data.fuel)
  const primaryIds = new Set(
    data.fuel.filter((item) => item.unit === sold.primaryUnit).map((item) => item.id),
  )
  const fuelTrend = weekData
    ? weekData.days.map((day) =>
        weekData.fuelDaily
          .filter((entry) => entry.key === day.key && primaryIds.has(entry.fuelId))
          .reduce((sum, entry) => sum + entry.quantity, 0),
      )
    : []
  const fuelChange =
    fuelTrend.length >= 2
      ? percentChange(fuelTrend[fuelTrend.length - 1]!, fuelTrend[fuelTrend.length - 2]!)
      : null
  const otherUnits = sold.others
    .map(([unit, value]) => `+ ${formatQuantity(value, unit, language)}`)
    .join(' · ')

  const pumps = live.data?.pumps ?? []
  const working = pumps.filter((pump) => WORKING.includes(pump.state)).length
  const check = today.data ? averageCheck(today.data.totalAmount, today.data.totalRows) : null

  return (
    <div className="grid grid-cols-2 gap-2.5 sm:gap-3 @4xl:grid-cols-4">
      <StatCard
        title={t('dashboard.kpi.revenue')}
        value={formatNumber(revenue.today)}
        unit={currency}
        change={notConnected ? null : percentChange(revenue.today, revenue.yesterday)}
        trend={revenue.trend}
        chart="bars"
        hint={noData}
      />
      <StatCard
        title={t('dashboard.kpi.fuelSold')}
        value={formatNumber(sold.primary, 1)}
        unit={formatUnit(sold.primaryUnit, language)}
        change={fuelChange}
        trend={fuelTrend}
        hint={otherUnits || noData}
      />
      <StatCard
        title={t('dashboard.kpi.activePumps')}
        value={live.data ? `${working} / ${pumps.length}` : '—'}
        hint={
          live.data && pumps.length > 0 ? (
            <span className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className={`size-1.5 shrink-0 rounded-full ${working > 0 ? 'bg-success-ink' : 'bg-danger-ink'}`}
              />
              {t('dashboard.kpi.working', { count: working })}
            </span>
          ) : (
            t('dashboard.kpi.noData')
          )
        }
        extra={
          pumps.length > 0 ? (
            <MiniBars
              values={pumps.map(() => 1)}
              active={working}
              className="h-3.5 w-12 shrink-0 sm:w-[4.5rem]"
            />
          ) : undefined
        }
      />
      <StatCard
        title={t('dashboard.kpi.averageCheck')}
        value={check === null ? '—' : formatNumber(check)}
        unit={check === null ? undefined : currency}
        hint={
          check === null
            ? t('dashboard.kpi.noData')
            : t('dashboard.kpi.perSale', { count: today.data?.totalRows ?? 0 })
        }
      />
    </div>
  )
}
