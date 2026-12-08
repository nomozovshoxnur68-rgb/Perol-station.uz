import { useQuery } from '@tanstack/react-query'
import { Fuel, History, Plus, Ruler, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { ErrorState } from '@/components/ui/ErrorState'
import { Sheet } from '@/components/ui/Sheet'
import { Skeleton } from '@/components/ui/Skeleton'
import { canManageFuel } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { stockStatus } from '@/features/dashboard/calc'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatDateTime } from '@/lib/dates'
import { canRetry, toAppError } from '@/lib/errors'
import { formatPercent, formatQuantity, formatUnit } from '@/lib/format'
import { useFlash } from '@/lib/useFlash'
import { fetchStockCounts } from '../api'
import { FUEL_KEYS, useFuelCategories, useFuelStock } from '../queries'
import type { FuelCategory, FuelStock, StockCount } from '../types'
import { CountForm } from './CountForm'
import { FuelBadge } from './FuelBadge'

function StockCard({
  category,
  stock,
  canCount,
  onCount,
}: {
  category: FuelCategory
  stock: FuelStock | undefined
  canCount: boolean
  onCount: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const value = stock?.stock ?? 0
  const { ratio, level } = stockStatus({ stock: value, capacity: category.capacity })
  const name = category.name[language]

  return (
    <li className="flex flex-col rounded-2xl border border-line bg-panel p-4">
      <div className="flex items-center gap-3">
        <FuelBadge kind={category.kind} colorSlot={category.colorSlot} />
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{name}</p>
          <p className="text-xs text-ink-muted">
            {t(`fuelKinds.${category.kind}`)} · {formatUnit(category.unit, language)}
          </p>
        </div>
      </div>

      <p className="mt-4 text-xs text-ink-muted">{t('fuel.stock.current')}</p>
      <p className={cn('text-2xl font-bold tabular-nums', value < 0 ? 'text-danger' : 'text-ink')}>
        {formatQuantity(value, category.unit, language)}
      </p>

      {ratio !== null && (
        <div
          role="meter"
          aria-label={name}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(ratio * 100)}
          className="mt-2 h-2 overflow-hidden rounded-full bg-brand/15"
        >
          <div
            className={cn(
              'h-full rounded-full',
              level === 'ok' && 'bg-brand',
              level === 'low' && 'bg-warning',
              level === 'critical' && 'bg-danger',
            )}
            style={{ width: `${ratio * 100}%` }}
          />
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 text-xs text-ink-muted">
        <span>
          {category.capacity === null
            ? t('fuel.stock.noCapacity')
            : t('fuel.stock.capacity', {
                amount: formatQuantity(category.capacity, category.unit, language),
              })}
        </span>
        {ratio !== null &&
          (level === 'ok' ? (
            <span className="tabular-nums">{formatPercent(ratio * 100)}</span>
          ) : (
            <span
              className={cn(
                'flex items-center gap-1 font-semibold',
                level === 'critical' ? 'text-danger' : 'text-warning',
              )}
            >
              <TriangleAlert className="size-3.5" aria-hidden="true" />
              {t(level === 'critical' ? 'dashboard.fuel.critical' : 'dashboard.fuel.low')}
            </span>
          ))}
      </div>
      <p className="mt-1 text-xs text-ink-faint">
        {stock?.lastCountedAt
          ? t('fuel.stock.lastCount', {
              when: formatDateTime(new Date(stock.lastCountedAt), language),
            })
          : t('fuel.stock.neverCounted')}
      </p>

      {value < 0 && (
        <Alert tone="warning" className="mt-3">
          {t('fuel.stock.negative')}
        </Alert>
      )}

      {canCount && (
        // mt-auto: kartalar balandligi har xil bo'lsa ham tugmalar bir chiziqda turadi
        <div className="mt-auto pt-3">
          <Button variant="secondary" size="sm" className="w-full" onClick={onCount}>
            <Ruler className="size-4" aria-hidden="true" />
            {t('fuel.stock.count')}
          </Button>
        </div>
      )}
    </li>
  )
}

function DifferenceValue({ count, category }: { count: StockCount; category?: FuelCategory }) {
  const language = useLanguage()
  if (!category) return <span>—</span>
  const formatted = formatQuantity(count.difference, category.unit, language)
  return (
    <span
      className={cn(
        'font-semibold tabular-nums',
        count.difference > 0 && 'text-success',
        count.difference < 0 && 'text-danger',
        count.difference === 0 && 'text-ink-muted',
      )}
    >
      {count.difference > 0 ? `+${formatted}` : formatted}
    </span>
  )
}

function CountsHistory({ categories }: { categories: FuelCategory[] }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const query = useQuery({ queryKey: FUEL_KEYS.counts, queryFn: () => fetchStockCounts(10) })
  const byId = new Map(categories.map((item) => [item.id, item]))

  return (
    <Card>
      <CardHeader
        icon={<History className="size-5" aria-hidden="true" />}
        title={t('fuel.stock.countsTitle')}
      />
      {query.isPending ? (
        <Skeleton className="h-24 rounded-xl" />
      ) : query.isError ? (
        <ErrorState
          title={t(`errors.${toAppError(query.error).code}`)}
          onRetry={canRetry(toAppError(query.error)) ? () => void query.refetch() : undefined}
        />
      ) : query.data.length === 0 ? (
        <p className="text-sm text-ink-muted">{t('fuel.stock.countsEmpty')}</p>
      ) : (
        <>
          {/* Kompyuter: jadval */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-ink-muted">
                <tr className="border-b border-line">
                  <th className="py-2 pr-3 font-medium">{t('vehicles.columns.time')}</th>
                  <th className="py-2 pr-3 font-medium">{t('vehicles.columns.fuel')}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t('fuel.stock.measured')}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t('fuel.stock.book')}</th>
                  <th className="py-2 pr-3 text-right font-medium">{t('fuel.stock.difference')}</th>
                  <th className="py-2 font-medium">{t('fuel.deliveries.columns.by')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {query.data.map((count) => {
                  const category = byId.get(count.categoryId)
                  const unit = category?.unit ?? 'l'
                  return (
                    <tr key={count.id}>
                      <td className="py-2.5 pr-3 whitespace-nowrap text-ink-muted">
                        {formatDateTime(new Date(count.countedAt), language)}
                      </td>
                      <td className="py-2.5 pr-3 text-ink">{category?.name[language] ?? '—'}</td>
                      <td className="py-2.5 pr-3 text-right text-ink tabular-nums">
                        {formatQuantity(count.measured, unit, language)}
                      </td>
                      <td className="py-2.5 pr-3 text-right text-ink-muted tabular-nums">
                        {formatQuantity(count.book, unit, language)}
                      </td>
                      <td className="py-2.5 pr-3 text-right">
                        <DifferenceValue count={count} category={category} />
                      </td>
                      <td className="py-2.5 text-ink-muted">
                        {count.createdByName ?? t('common.unknownUser')}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {/* Telefon: kartalar */}
          <ul className="divide-y divide-line md:hidden">
            {query.data.map((count) => {
              const category = byId.get(count.categoryId)
              const unit = category?.unit ?? 'l'
              return (
                <li key={count.id} className="py-3">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-medium text-ink">{category?.name[language] ?? '—'}</span>
                    <DifferenceValue count={count} category={category} />
                  </div>
                  <p className="mt-0.5 text-xs text-ink-muted">
                    {t('fuel.stock.measured')}: {formatQuantity(count.measured, unit, language)} ·{' '}
                    {t('fuel.stock.book')}: {formatQuantity(count.book, unit, language)}
                  </p>
                  <p className="text-xs text-ink-faint">
                    {formatDateTime(new Date(count.countedAt), language)} ·{' '}
                    {count.createdByName ?? t('common.unknownUser')}
                  </p>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </Card>
  )
}

/** Qoldiq: har bir faol yoqilg'i turi bo'yicha hisobdagi qoldiq va o'lchovlar */
export function StockTab({ onAddType }: { onAddType: () => void }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const canCount = canManageFuel(profile)
  const categories = useFuelCategories()
  const stock = useFuelStock()
  // undefined — forma yopiq; aks holda tanlangan yoqilg'i turi
  const [countFor, setCountFor] = useState<string | undefined>()
  const [flash, showFlash] = useFlash()

  if (categories.isPending || stock.isPending) {
    return (
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
        {Array.from({ length: 3 }, (_, index) => (
          <Skeleton key={index} className="h-52 rounded-2xl" />
        ))}
      </div>
    )
  }

  if (categories.isError || stock.isError) {
    const error = toAppError(categories.error ?? stock.error)
    return (
      <ErrorState
        title={t(`errors.${error.code}`)}
        onRetry={
          canRetry(error)
            ? () => {
                void categories.refetch()
                void stock.refetch()
              }
            : undefined
        }
      />
    )
  }

  const active = categories.data.filter((item) => item.isActive)
  if (active.length === 0) {
    return (
      <EmptyState
        icon={<Fuel className="size-5" aria-hidden="true" />}
        title={t('fuel.stock.empty')}
        description={t('fuel.stock.emptyHint')}
        action={
          canManageFuel(profile) ? (
            <Button onClick={onAddType}>
              <Plus className="size-4" aria-hidden="true" />
              {t('fuel.types.add')}
            </Button>
          ) : undefined
        }
      />
    )
  }

  const stockById = new Map(stock.data.map((item) => [item.categoryId, item]))

  return (
    <div className="space-y-4 sm:space-y-6">
      <p className="max-w-3xl text-sm text-ink-muted">{t('fuel.stock.explain')}</p>
      {flash && <Alert tone="success">{flash}</Alert>}

      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {active.map((category) => (
          <StockCard
            key={category.id}
            category={category}
            stock={stockById.get(category.id)}
            canCount={canCount}
            onCount={() => setCountFor(category.id)}
          />
        ))}
      </ul>

      <CountsHistory categories={categories.data} />

      <Sheet
        open={countFor !== undefined}
        onClose={() => setCountFor(undefined)}
        title={t('fuel.stock.countTitle')}
        side="drawer"
      >
        <CountForm
          categories={active}
          stock={stock.data}
          initialCategoryId={countFor}
          onSaved={() => {
            setCountFor(undefined)
            showFlash(t('fuel.stock.countSaved'))
          }}
          onCancel={() => setCountFor(undefined)}
        />
      </Sheet>
    </div>
  )
}
