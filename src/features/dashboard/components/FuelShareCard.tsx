import { CircleDashed, PieChart } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { DonutChart, type DonutSegment } from '@/components/charts/DonutChart'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import type { VehicleSalesPage } from '@/features/vehicles/api'
import { useLanguage } from '@/i18n/useLanguage'
import { seriesColor } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import { formatCompactNumber, formatQuantity, formatUZS } from '@/lib/format'
import type { FuelStockItem } from '../types'

/** "Yoqilg'i bo'yicha": bugungi savdoning yoqilg'i turlari bo'yicha ulushi (summa bo'yicha) */
export function FuelShareCard({
  fuel,
  sales,
  loading,
  className,
}: {
  fuel: FuelStockItem[]
  sales: VehicleSalesPage | undefined
  loading: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const language = useLanguage()

  const segments: DonutSegment[] = (sales?.byFuel ?? []).map((entry) => {
    const meta = fuel.find((item) => item.id === entry.categoryId)
    return {
      key: entry.categoryId,
      label: meta?.name[language] ?? t('common.unknownFuel'),
      value: entry.amount,
      color: seriesColor(meta?.colorSlot ?? 8),
      display: meta
        ? `${formatQuantity(entry.quantity, meta.unit, language)} · ${formatUZS(entry.amount, language)}`
        : formatUZS(entry.amount, language),
    }
  })
  const total = segments.reduce((sum, segment) => sum + segment.value, 0)

  return (
    <Card className={cn('flex flex-col', className)}>
      <CardHeader
        icon={<PieChart className="size-5" aria-hidden="true" />}
        title={t('dashboard.fuelShare.title')}
        description={t('dashboard.fuelShare.subtitle')}
        action={
          <Link
            to={getNavItem('rezervuar').path}
            className="text-sm font-medium text-accent hover:underline"
          >
            {t('common.viewAll')} →
          </Link>
        }
      />
      {loading ? (
        <div className="flex flex-1 items-center gap-5">
          <Skeleton className="size-40 rounded-full" />
          <div className="flex-1 space-y-3">
            <Skeleton className="h-4" />
            <Skeleton className="h-4" />
            <Skeleton className="h-4" />
          </div>
        </div>
      ) : total === 0 ? (
        <EmptyState
          className="flex-1"
          icon={<CircleDashed className="size-5" aria-hidden="true" />}
          title={t('dashboard.fuelShare.empty')}
          description={t('dashboard.fuelShare.emptyHint')}
        />
      ) : (
        <DonutChart
          className="flex-1 justify-center"
          segments={segments}
          centerValue={formatCompactNumber(total, language)}
          centerLabel={t('dashboard.fuelShare.center')}
          label={t('dashboard.fuelShare.chartLabel', {
            parts: segments
              .map((segment) => `${segment.label}: ${formatUZS(segment.value, language)}`)
              .join(', '),
          })}
        />
      )}
    </Card>
  )
}
