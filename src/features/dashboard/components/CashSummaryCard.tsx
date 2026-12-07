import { Banknote, CreditCard, Landmark, Wallet, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { useLanguage } from '@/i18n/useLanguage'
import { seriesColor } from '@/lib/chart-colors'
import { formatNumber, formatPercent, formatUZS } from '@/lib/format'
import type { CashBreakdown, PaymentMethod } from '../types'

const METHODS: readonly { key: PaymentMethod; icon: LucideIcon; color: string }[] = [
  { key: 'cash', icon: Banknote, color: seriesColor(1) },
  { key: 'card', icon: CreditCard, color: seriesColor(2) },
  { key: 'transfer', icon: Landmark, color: seriesColor(3) },
]

/** Bugungi kassa: naqd, karta va o'tkazma bo'yicha taqsimot */
export function CashSummaryCard({ cash, className }: { cash: CashBreakdown; className?: string }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const total = cash.cash + cash.card + cash.transfer

  const breakdown = METHODS.map((method) => ({
    ...method,
    label: t(`dashboard.cash.${method.key}`),
    amount: cash[method.key],
    share: total > 0 ? (cash[method.key] / total) * 100 : 0,
  }))

  return (
    <Card className={className}>
      <CardHeader
        icon={<Wallet className="size-5" aria-hidden="true" />}
        title={t('dashboard.cash.title')}
      />
      {total === 0 ? (
        <EmptyState
          icon={<Wallet className="size-5" aria-hidden="true" />}
          title={t('dashboard.cash.empty')}
        />
      ) : (
        <>
          <p className="text-xs text-ink-muted">{t('dashboard.cash.total')}</p>
          <p className="text-2xl font-bold text-ink">
            {formatNumber(total)}{' '}
            <span className="text-sm font-semibold whitespace-nowrap text-ink-muted">
              {t('common.currency')}
            </span>
          </p>

          {/* Bitta butunning qismlari: ingichka bo'lingan chiziq (2px oraliq bilan) */}
          <div
            role="img"
            aria-label={breakdown
              .map(
                (part) =>
                  `${part.label}: ${formatUZS(part.amount, language)} (${formatPercent(part.share)})`,
              )
              .join(', ')}
            className="mt-4 flex h-2 gap-0.5 overflow-hidden rounded-full"
          >
            {breakdown
              .filter((part) => part.amount > 0)
              .map((part) => (
                <div
                  key={part.key}
                  className="h-full first:rounded-l-full last:rounded-r-full"
                  style={{ width: `${part.share}%`, backgroundColor: part.color }}
                />
              ))}
          </div>

          <ul className="mt-4 space-y-2.5">
            {breakdown.map((part) => {
              const Icon = part.icon
              return (
                <li key={part.key} className="flex items-center gap-2.5 text-sm">
                  <span
                    className="size-2.5 shrink-0 rounded-sm"
                    style={{ backgroundColor: part.color }}
                  />
                  <Icon className="size-4 shrink-0 text-ink-muted" aria-hidden="true" />
                  <span className="flex-1 text-ink-muted">{part.label}</span>
                  <span className="font-semibold text-ink tabular-nums">
                    {formatUZS(part.amount, language)}
                  </span>
                  <span className="w-12 text-right text-xs text-ink-faint tabular-nums">
                    {formatPercent(part.share)}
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
