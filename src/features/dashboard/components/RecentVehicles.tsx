import { Car, CarFront } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { Skeleton } from '@/components/ui/Skeleton'
import type { VehicleSale } from '@/features/vehicles/api'
import { useLanguage } from '@/i18n/useLanguage'
import { seriesColor } from '@/lib/chart-colors'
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
        'inline-flex items-center rounded-md border border-white/25 bg-white/95 px-2 py-0.5 font-mono text-[13px] font-bold tracking-wide whitespace-nowrap text-[#0b1226] shadow-[0_0_12px_-4px_rgba(255,255,255,0.6)]',
        className,
      )}
    >
      {formatPlate(plate)}
    </span>
  )
}

/** "So'nggi avtomobillar": bugun kelgan mashinalar (jadval; telefonda ro'yxat) */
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
    <Card className={cn('flex flex-col', className)}>
      <CardHeader
        icon={<CarFront className="size-5" aria-hidden="true" />}
        title={t('dashboard.vehicles.title')}
        action={
          <Link
            to={getNavItem('vehicles').path}
            className="text-sm font-medium text-accent hover:underline"
          >
            {t('common.viewAll')} →
          </Link>
        }
      />
      {loading ? (
        <div className="space-y-2" aria-busy="true">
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
        <>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-ink-muted">
                <tr className="border-b border-glass-line">
                  <th scope="col" className="w-10 py-2.5 pr-2 font-medium">
                    №
                  </th>
                  <th scope="col" className="py-2.5 pr-3 font-medium">
                    {t('dashboard.vehicles.plate')}
                  </th>
                  <th scope="col" className="py-2.5 pr-3 font-medium">
                    {t('dashboard.vehicles.fuel')}
                  </th>
                  <th scope="col" className="py-2.5 pr-3 text-right font-medium">
                    {t('dashboard.vehicles.quantity')}
                  </th>
                  <th
                    scope="col"
                    className="hidden py-2.5 pr-3 text-right font-medium xl:table-cell"
                  >
                    {t('dashboard.vehicles.amount')}
                  </th>
                  <th scope="col" className="py-2.5 text-right font-medium">
                    {t('dashboard.vehicles.time')}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-glass-line">
                {rows.map((sale, index) => {
                  const meta = fuelOf(sale)
                  return (
                    <tr key={sale.rowKey} className="transition-colors hover:bg-white/[0.03]">
                      <td className="py-2.5 pr-2 text-ink-muted tabular-nums">{index + 1}</td>
                      <td className="py-2.5 pr-3">
                        <PlateBadge plate={sale.plate} />
                      </td>
                      <td className="py-2.5 pr-3">
                        {meta ? (
                          <span className="flex items-center gap-2 text-ink">
                            <span
                              aria-hidden="true"
                              className="size-2 rounded-full"
                              style={{ backgroundColor: seriesColor(meta.colorSlot) }}
                            />
                            {meta.name[language]}
                          </span>
                        ) : (
                          <span className="text-ink-faint">—</span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-right whitespace-nowrap text-ink tabular-nums">
                        {sale.quantity !== null && meta
                          ? formatQuantity(sale.quantity, meta.unit, language)
                          : '—'}
                      </td>
                      <td className="hidden py-2.5 pr-3 text-right whitespace-nowrap text-ink tabular-nums xl:table-cell">
                        {sale.amount !== null ? formatUZS(sale.amount, language) : '—'}
                      </td>
                      <td className="py-2.5 text-right whitespace-nowrap text-ink-muted tabular-nums">
                        {formatTime(new Date(sale.recordedAt))}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Telefonda: kartochkalar ro'yxati (maketdagidek) */}
          <ul className="space-y-2 sm:hidden">
            {rows.map((sale) => {
              const meta = fuelOf(sale)
              return (
                <li
                  key={sale.rowKey}
                  className="flex items-center gap-3 rounded-xl p-2.5 glass-inset"
                >
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-linear-to-br from-blue-500/30 to-indigo-600/20 text-blue-100">
                    <Car className="size-6" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <PlateBadge plate={sale.plate} className="text-xs" />
                    <p className="mt-1 truncate text-xs text-ink-muted">
                      {meta?.name[language] ?? '—'}
                      {sale.quantity !== null && meta
                        ? ` · ${formatQuantity(sale.quantity, meta.unit, language)}`
                        : ''}
                    </p>
                  </div>
                  <span className="shrink-0 text-sm font-semibold text-ink tabular-nums">
                    {formatTime(new Date(sale.recordedAt))}
                  </span>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Card>
  )
}
