import { Car } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { Card } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { StatusPill } from '@/components/ui/PageHeader'
import { Skeleton } from '@/components/ui/Skeleton'
import type { VehicleSale } from '@/features/vehicles/api'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatTime } from '@/lib/dates'
import { formatPlate, formatQuantity, formatUZS } from '@/lib/format'
import type { FuelStockItem } from '../types'

/** Davlat raqami — haqiqiy raqam lavhasiga o'xshash */
export function PlateBadge({ plate, className }: { plate: string | null; className?: string }) {
  const { t } = useTranslation()
  if (!plate) return <span className="text-ink-faint">{t('vehicles.noPlate')}</span>
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md border border-line-strong bg-white px-2 py-0.5 font-mono text-[13px] font-bold tracking-wide whitespace-nowrap text-[#0b1226]',
        className,
      )}
    >
      {formatPlate(plate)}
    </span>
  )
}

const TH = 'px-2 py-1.5 font-medium first:pl-3 last:pr-3 sm:px-4'
const TD = 'px-2 py-2 first:pl-3 last:pr-3 sm:px-4'

/** Oxirgi sotuvlar: vaqt, mashina, yoqilg'i, hajm, summa va to'lov (telefonda ixcham jadval) */
export function RecentVehicles({
  rows,
  fuel,
  loading,
  className,
}: {
  rows: VehicleSale[]
  fuel: FuelStockItem[]
  loading: boolean
  className?: string
}) {
  const { t } = useTranslation()
  const language = useLanguage()

  function fuelOf(sale: VehicleSale) {
    return fuel.find((item) => item.id === sale.categoryId)
  }

  return (
    <Card className={cn('flex flex-col overflow-hidden p-0 sm:p-0', className)}>
      <div className="flex items-center justify-between gap-3 px-3 py-3 sm:px-4">
        <h2 className="text-sm font-semibold text-ink">{t('dashboard.vehicles.title')}</h2>
        <Link
          to={getNavItem('sotuv').path}
          className="text-xs font-medium text-accent hover:underline"
        >
          {t('common.viewAll')} →
        </Link>
      </div>
      {loading ? (
        <div className="space-y-2 px-4 pb-4" aria-busy="true">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-11 rounded-xl" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <EmptyState
          className="flex-1"
          icon={<Car className="size-5" aria-hidden="true" />}
          title={t('dashboard.vehicles.empty')}
          description={t('dashboard.vehicles.emptyHint')}
        />
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead className="border-y border-line bg-panel-2 text-xs text-ink-muted">
              <tr>
                <th scope="col" className={TH}>
                  {t('dashboard.vehicles.time')}
                </th>
                <th scope="col" className={TH}>
                  {t('dashboard.vehicles.plate')}
                </th>
                <th scope="col" className={cn(TH, 'max-sm:hidden')}>
                  {t('dashboard.vehicles.fuel')}
                </th>
                <th scope="col" className={TH}>
                  {t('dashboard.vehicles.quantity')}
                </th>
                <th scope="col" className={TH}>
                  {t('dashboard.vehicles.amount')}
                </th>
                <th scope="col" className={cn(TH, 'max-sm:hidden')}>
                  {t('dashboard.overview.payment')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((sale) => {
                const meta = fuelOf(sale)
                return (
                  <tr key={sale.rowKey} className="transition-colors hover:bg-panel-2">
                    <td className={cn(TD, 'text-ink-muted tabular-nums')}>
                      {formatTime(new Date(sale.recordedAt))}
                    </td>
                    <td className={cn(TD, 'font-medium whitespace-nowrap text-ink')}>
                      {sale.plate ? formatPlate(sale.plate) : t('vehicles.noPlate')}
                      {/* Telefonda yoqilg'i nomi raqam ostida — jadval ekranga sig'sin */}
                      <span className="block text-xs font-normal text-ink-muted sm:hidden">
                        {meta?.name[language] ?? '—'}
                      </span>
                    </td>
                    <td className={cn(TD, 'text-ink-muted max-sm:hidden')}>
                      {meta?.name[language] ?? '—'}
                    </td>
                    <td className={cn(TD, 'whitespace-nowrap text-ink-muted tabular-nums')}>
                      {sale.quantity !== null && meta
                        ? formatQuantity(sale.quantity, meta.unit, language)
                        : '—'}
                    </td>
                    <td className={cn(TD, 'whitespace-nowrap text-ink tabular-nums')}>
                      {sale.amount !== null ? formatUZS(sale.amount, language) : '—'}
                    </td>
                    <td className={cn(TD, 'max-sm:hidden')}>
                      {sale.paymentMethod ? (
                        <StatusPill tone="success">
                          {t(`paymentMethods.${sale.paymentMethod}`)}
                        </StatusPill>
                      ) : (
                        '—'
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  )
}
