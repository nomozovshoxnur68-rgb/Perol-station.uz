import {
  ArrowDownLeft,
  ClipboardList,
  Fuel,
  Receipt,
  Truck,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatDayMonth, formatTime, toDateKey } from '@/lib/dates'
import { formatQuantity, formatSignedUZS } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { isIncoming } from '../calc'
import type { OperationKind, RecentOperation } from '../types'

const KIND_STYLE: Record<OperationKind, { icon: LucideIcon; tint: string }> = {
  fuel_sale: { icon: Fuel, tint: 'bg-success/15 text-success' },
  income: { icon: ArrowDownLeft, tint: 'bg-success/15 text-success' },
  fuel_delivery: { icon: Truck, tint: 'bg-accent/15 text-accent' },
  expense: { icon: Receipt, tint: 'bg-danger/15 text-danger' },
  salary: {
    icon: Users,
    tint: 'bg-violet-500/10 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400',
  },
}

/** So'nggi operatsiyalar ro'yxati (sotuv, kirim, xarajat, maosh, yoqilg'i qabuli) */
export function RecentOperations({
  items,
  className,
}: {
  items: RecentOperation[]
  className?: string
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const todayKey = toDateKey(now)

  function titleOf(operation: RecentOperation): string {
    if (operation.description) return operation.description
    if (operation.categoryName) return operation.categoryName[language]
    const fuel = operation.fuelName?.[language] ?? ''
    return t(`dashboard.recent.kinds.${operation.kind}`, { fuel })
  }

  return (
    <Card className={className}>
      <CardHeader
        icon={<ClipboardList className="size-5" aria-hidden="true" />}
        title={t('dashboard.recent.title')}
        action={
          <Link
            to={getNavItem('finance').path}
            className="text-sm font-medium text-accent hover:underline"
          >
            {t('common.viewAll')} →
          </Link>
        }
      />
      {items.length === 0 ? (
        <EmptyState
          icon={<ClipboardList className="size-5" aria-hidden="true" />}
          title={t('dashboard.recent.empty')}
          description={t('dashboard.recent.emptyHint')}
        />
      ) : (
        <ul className="divide-y divide-glass-line">
          {items.map((operation) => {
            const { icon: Icon, tint } = KIND_STYLE[operation.kind]
            const incoming = isIncoming(operation.kind)
            // Narxi yozilmagan yoqilg'i qabuli: summa o'rniga miqdor ko'rsatiladi
            const quantityOnly =
              operation.kind === 'fuel_delivery' &&
              operation.amount === 0 &&
              operation.quantity != null &&
              operation.unit != null
                ? formatQuantity(operation.quantity, operation.unit, language)
                : null
            const date = new Date(operation.occurredAt)
            const when =
              toDateKey(date) === todayKey
                ? formatTime(date)
                : `${formatDayMonth(date, language)}, ${formatTime(date)}`
            return (
              <li key={operation.id} className="flex items-center gap-3 py-2.5">
                <span className={cn('grid size-9 shrink-0 place-items-center rounded-full', tint)}>
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-ink">
                  {titleOf(operation)}
                </span>
                <span className="shrink-0 text-right">
                  <span
                    className={cn(
                      'block text-sm font-semibold tabular-nums',
                      quantityOnly ? 'text-accent' : incoming ? 'text-success' : 'text-danger',
                    )}
                  >
                    {quantityOnly
                      ? t('dashboard.recent.received', { amount: quantityOnly })
                      : formatSignedUZS(incoming ? operation.amount : -operation.amount, language)}
                  </span>
                  <time dateTime={operation.occurredAt} className="block text-xs text-ink-faint">
                    {when}
                  </time>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}
