import { useTranslation } from 'react-i18next'
import { ErrorState } from '@/components/ui/ErrorState'
import { Skeleton } from '@/components/ui/Skeleton'
import { StatCard } from '@/components/ui/StatCard'
import { canSeeAll } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { formatNumber } from '@/lib/format'
import { percentChange } from './calc'
import { BranchesCompareCard } from './components/BranchesCompareCard'
import { CashSummaryCard } from './components/CashSummaryCard'
import { CurrentShiftCard } from './components/CurrentShiftCard'
import { DailyStatsCard } from './components/DailyStatsCard'
import { FuelShareCard } from './components/FuelShareCard'
import { FuelStockPanel } from './components/FuelStockPanel'
import { KpiStrip } from './components/KpiStrip'
import { MobileShortcuts } from './components/MobileShortcuts'
import { QuickActions } from './components/QuickActions'
import { RecentOperations } from './components/RecentOperations'
import { RecentVehicles } from './components/RecentVehicles'
import { StatusBanner } from './components/StatusBanner'
import { WelcomeBanner } from './components/WelcomeBanner'
import { useDashboard } from './useDashboard'
import { useTodaySales } from './useTodaySales'

/** Ma'lumot yuklanayotganda sahifa shaklini oldindan ko'rsatadi */
function DashboardSkeleton() {
  return (
    <div className="space-y-3.5" aria-busy="true">
      <Skeleton className="h-44 rounded-2xl sm:h-56" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <Skeleton key={index} className="h-40 rounded-2xl" />
        ))}
      </div>
      <div className="grid gap-3.5 lg:grid-cols-3">
        <Skeleton className="h-80 rounded-2xl lg:col-span-2" />
        <Skeleton className="h-80 rounded-2xl" />
      </div>
    </div>
  )
}

/** Bosh sahifadagi "Bugungi raqamlar" (asosiy to'rt ko'rsatkich va oxirgi sotuvlar sahifa tepasida) */
export function DashboardNumbers() {
  return <DashboardPage embedded />
}

/** Savdo va pul raqamlari (Dashboard). embedded — "Mening ishim" ichida */
export function DashboardPage({ embedded = false }: { embedded?: boolean }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  // Har kim faqat o'zi kiritganini ko'radi (M bosqich) — raqamlar ham shunga yarasha
  const ownOnly = !canSeeAll(profile, 'finance')
  const { data, isPending, isError, error, refetch } = useDashboard()
  const today = useTodaySales(6)

  if (isPending) return <DashboardSkeleton />
  if (isError) return <ErrorState error={error} onRetry={() => void refetch()} />

  const { expenses, vehicles } = data.kpis
  const notConnected = data.source === 'not-connected'
  const noDataHint = notConnected ? t('dashboard.kpi.noData') : undefined
  const currency = t('common.currency')

  return (
    <div className="animate-fade-in space-y-3.5">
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

      {embedded ? null : <KpiStrip />}

      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        <StatCard
          title={t('dashboard.kpi.vehicles')}
          value={formatNumber(vehicles.today)}
          change={notConnected ? null : percentChange(vehicles.today, vehicles.yesterday)}
          trend={vehicles.trend}
          hint={noDataHint}
        />
        <StatCard
          title={t('dashboard.kpi.expenses')}
          value={formatNumber(expenses.today)}
          unit={currency}
          change={notConnected ? null : percentChange(expenses.today, expenses.yesterday)}
          upIsGood={false}
          trend={expenses.trend}
          hint={noDataHint}
        />
      </div>

      <div className="grid gap-3.5 lg:grid-cols-3">
        <DailyStatsCard data={data} className="lg:col-span-2" />
        <FuelShareCard fuel={data.fuel} sales={today.data} loading={today.isPending} />
      </div>

      {embedded ? null : (
        <div className="grid gap-3.5 lg:grid-cols-5">
          <RecentVehicles
            rows={today.data?.rows ?? []}
            fuel={data.fuel}
            loading={today.isPending}
            className="lg:col-span-3"
          />
          <QuickActions className="hidden lg:col-span-2 lg:flex" />
        </div>
      )}

      <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
        <FuelStockPanel items={data.fuel} />
        <div className="space-y-3.5">
          <CashSummaryCard cash={data.cash} />
          <CurrentShiftCard />
        </div>
        <RecentOperations items={data.recent} className="md:col-span-2 xl:col-span-1" />
      </div>
    </div>
  )
}
