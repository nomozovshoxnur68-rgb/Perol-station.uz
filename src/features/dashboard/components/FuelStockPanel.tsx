import { Fuel, TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { FUEL_ICONS } from '@/features/fuel/components/fuel-icons'
import { useLanguage } from '@/i18n/useLanguage'
import { seriesColor } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import { formatPercent, formatQuantity } from '@/lib/format'
import { stockStatus } from '../calc'
import type { FuelStockItem } from '../types'

function FuelRow({ item }: { item: FuelStockItem }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const { ratio, level } = stockStatus(item)
  const color = seriesColor(item.colorSlot)
  const Icon = FUEL_ICONS[item.kind]
  const name = item.name[language]

  return (
    <li className="flex items-center gap-3">
      {/* Rangli belgi — yoqilg'i turini ajratadi (nomi yonida yozilgan) */}
      <span
        className="grid size-10 shrink-0 place-items-center rounded-full"
        style={{ backgroundColor: `${color}26`, color }}
      >
        <Icon className="size-5" aria-hidden="true" />
      </span>

      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <span className="truncate text-sm font-medium text-ink">{name}</span>
          {ratio !== null && (
            <span className="shrink-0 text-sm font-semibold text-ink tabular-nums">
              {formatQuantity(item.stock, item.unit, language)}
            </span>
          )}
        </div>

        {/* To'lganlik o'lchagichi: odatda ko'k, kam qolsa — sariq, juda kam — qizil */}
        {ratio !== null && (
          <div
            role="meter"
            aria-label={name}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(ratio * 100)}
            className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/[0.06]"
          >
            <div
              className={cn(
                'h-full rounded-full transition-[width] duration-700',
                level === 'ok' &&
                  'bg-linear-to-r from-blue-500 to-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.6)]',
                level === 'low' && 'bg-warning',
                level === 'critical' && 'bg-danger',
              )}
              style={{ width: `${ratio * 100}%` }}
            />
          </div>
        )}

        <div className="mt-1 flex flex-wrap items-center justify-between gap-x-2 text-xs text-ink-muted">
          <span>
            {t('dashboard.fuel.soldToday', {
              amount: formatQuantity(item.soldToday, item.unit, language),
            })}
          </span>
          {ratio === null ? (
            <span>{t('dashboard.fuel.noTank')}</span>
          ) : level === 'ok' ? (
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
          )}
        </div>
      </div>
    </li>
  )
}

/** Yoqilg'i qoldig'i: har bir tur bo'yicha qoldiq, to'lganlik va bugungi sotuv */
export function FuelStockPanel({
  items,
  className,
}: {
  items: FuelStockItem[]
  className?: string
}) {
  const { t } = useTranslation()

  return (
    <Card className={className}>
      <CardHeader
        icon={<Fuel className="size-5" aria-hidden="true" />}
        title={t('dashboard.fuel.title')}
        action={
          <Link
            to={getNavItem('fuel').path}
            className="text-sm font-medium text-accent hover:underline"
          >
            {t('common.viewAll')} →
          </Link>
        }
      />
      {items.length === 0 ? (
        <EmptyState
          icon={<Fuel className="size-5" aria-hidden="true" />}
          title={t('dashboard.fuel.empty')}
          description={t('dashboard.fuel.emptyHint')}
        />
      ) : (
        <ul className="space-y-4">
          {items.map((item) => (
            <FuelRow key={item.id} item={item} />
          ))}
        </ul>
      )}
    </Card>
  )
}
