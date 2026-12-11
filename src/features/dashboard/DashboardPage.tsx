import { Car, Fuel, Receipt, Wallet } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { StatCard } from '@/components/ui/StatCard'
import { canSeeAll } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useReport } from '@/features/reports/useReport'
import { useLanguage } from '@/i18n/useLanguage'
import { addDays, dateFromKey, toDateKey } from '@/lib/dates'
import { formatNumber, formatQuantity, formatUnit, type FuelUnit } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { percentChange } from './calc'
import { BranchesCompareCard } from './components/BranchesCompareCard'
import { CashSummaryCard } from './components/CashSummaryCard'
import { CurrentShiftCard } from './components/CurrentShiftCard'
import { DailyStatsCard } from './components/DailyStatsCard'
import { FuelShareCard } from './components/FuelShareCard'
import { FuelStockPanel } from './components/FuelStockPanel'
import { MobileShortcuts } from './components/MobileShortcuts'
import { QuickActions } from './components/QuickActions'
import { RecentOperations } from './components/RecentOperations'
import { RecentVehicles } from './components/RecentVehicles'
import { StatusBanner } from './components/StatusBanner'
import { WelcomeBanner } from './components/WelcomeBanner'
import type { FuelStockItem } from './types'
import { useDashboard } from './useDashboard'
import { useTodaySales } from './useTodaySales'

/** Ma'lumot yuklanayotganda sahifa shaklini oldindan ko'rsatadi */
function DashboardSkeleton() {
  return (
    <div className="space-y-4 sm:space-y-5" aria-busy="true">
      <Skeleton className="h-44 rounded-2xl sm:h-56" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-40 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
        <Skeleton className="h-80 rounded-2xl lg:col-span-2" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    </div>
  )
}

/**
 * Sotilgan yoqilg'i birliklar bo'yicha: m³ va litrni qo'shib bo'lmaydi.
 * Asosiy birlik — ro'yxatdagi birinchi turning birligi (odatda metan, m³).
 */
function soldByUnit(fuel: readonly FuelStockItem[]) {
  const totals = new Map<FuelUnit, number>()
  for (const item of fuel) totals.set(item.unit, (totals.get(item.unit) ?? 0) + item.soldToday)
  const primaryUnit: FuelUnit = fuel[0]?.unit ?? 'm3'
  return {
    primaryUnit,
    primary: totals.get(primaryUnit) ?? 0,
    others: [...totals.entries()].filter(([unit, value]) => unit !== primaryUnit && value > 0),
  }
}

/** Bosh sahifadagi "Bugungi raqamlar" (salomlashuv va tezkor amallarsiz — ular "Mening ishim"da) */
export function DashboardNumbers() {
  return <DashboardPage embedded />
}

/** Savdo va pul raqamlari (Dashboard). embedded — "Mening ishim" ichida */
export function DashboardPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const profile = useCurrentProfile()
  // Har kim faqat o'zi kiritganini ko'radi (M bosqich) — raqamlar ham shunga yarasha
  const ownOnly = !canSeeAll(profile, 'finance')
  const { data, isPending, isError, error, refetch } = useDashboard()
  const today = useTodaySales(6)

  // Yoqilg'i kartasidagi 7 kunlik chiziq uchun (hisobot funksiyasi bo'lmasa — chiziqsiz).
  // Kun almashgandagina qayta so'raladi.
  const todayKey = toDateKey(now)
  const span = useMemo(
    () => ({ from: toDateKey(addDays(dateFromKey(todayKey), -6)), to: todayKey }),
    [todayKey],
  )
  const week = useReport(span, { enabled: data?.source === 'database' || data?.source === 'demo' })
  const weekData = week.isError ? undefined : week.data

  if (isPending) return <DashboardSkeleton />
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />

  const { revenue, expenses, vehicles } = data.kpis
  const notConnected = data.source === 'not-connected'
  const noDataHint = notConnected ? t('dashboard.kpi.noData') : undefined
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
      ? percentChange(fuelTrend[fuelTrend.length - 1], fuelTrend[fuelTrend.length - 2])
      : null
  const otherUnits = sold.others
    .map(([unit, value]) => `+ ${formatQuantity(value, unit, language)}`)
    .join(' · ')

  return (
    <div className="animate-fade-in space-y-4 sm:space-y-5">
      {data.source === 'demo' && (
        <StatusBanner tone="demo">{t('dashboard.demoBanner')}</StatusBanner>
      )}
      {notConnected && <StatusBanner tone="info">{t('dashboard.notConnected')}</StatusBanner>}
      {ownOnly && !notConnected ? (
        <StatusBanner tone="info">{t('dashboard.ownOnly')}</StatusBanner>
      ) : null}

      {embedded ? null : <WelcomeBanner />}

      {embedded ? null : <MobileShortcuts className="lg:hidden" />}

      <BranchesCompareCard />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard
          title={t('dashboard.kpi.vehicles')}
          icon={Car}
          tone="blue"
          value={formatNumber(vehicles.today)}
          change={notConnected ? null : percentChange(vehicles.today, vehicles.yesterday)}
          trend={vehicles.trend}
          hint={noDataHint}
        />
        <StatCard
          title={t('dashboard.kpi.fuelSold')}
          icon={Fuel}
          tone="green"
          value={formatNumber(sold.primary, 1)}
          unit={formatUnit(sold.primaryUnit, language)}
          change={fuelChange}
          trend={fuelTrend}
          hint={otherUnits || noDataHint}
        />
        <StatCard
          title={t('dashboard.kpi.revenue')}
          icon={Wallet}
          tone="violet"
          value={formatNumber(revenue.today)}
          unit={currency}
          change={notConnected ? null : percentChange(revenue.today, revenue.yesterday)}
          trend={revenue.trend}
          hint={noDataHint}
        />
        <StatCard
          title={t('dashboard.kpi.expenses')}
          icon={Receipt}
          tone="orange"
          value={formatNumber(expenses.today)}
          unit={currency}
          change={notConnected ? null : percentChange(expenses.today, expenses.yesterday)}
          upIsGood={false}
          trend={expenses.trend}
          hint={noDataHint}
        />
      </div>

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-3">
        <DailyStatsCard data={data} className="lg:col-span-2" />
        <FuelShareCard fuel={data.fuel} sales={today.data} loading={today.isPending} />
      </div>

      <div className="grid gap-4 sm:gap-5 lg:grid-cols-5">
        <RecentVehicles
          rows={today.data?.rows ?? []}
          fuel={data.fuel}
          loading={today.isPending}
          className={embedded ? 'lg:col-span-5' : 'lg:col-span-3'}
        />
        {embedded ? null : <QuickActions className="hidden lg:col-span-2 lg:flex" />}
      </div>

      <div className="grid gap-4 sm:gap-5 md:grid-cols-2 xl:grid-cols-3">
        <FuelStockPanel items={data.fuel} />
        <div className="space-y-4 sm:space-y-5">
          <CashSummaryCard cash={data.cash} />
          <CurrentShiftCard />
        </div>
        <RecentOperations items={data.recent} className="md:col-span-2 xl:col-span-1" />
      </div>
    </div>
  )
}
