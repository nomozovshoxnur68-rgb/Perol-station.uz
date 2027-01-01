import { CreditCard } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import type { FinanceTotals } from '@/features/finance/calc'
import { useLanguage } from '@/i18n/useLanguage'
import { PAY_COLORS } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import { formatNumber, formatPercent, formatUZS } from '@/lib/format'
import { cardExtras, shareOf, type KindTotal } from '../money'

/** Terminal puli karta turlari bo'yicha: Uzcard, Humo, Payme ... — summa, soni va ulushi */
export function TerminalKinds({
  totals,
  kinds,
}: {
  totals: FinanceTotals
  kinds: readonly KindTotal[]
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const sum = kinds.reduce((result, item) => result + item.net, 0)
  const extras = cardExtras(totals, kinds)
  return (
    <Card className="flex flex-col">
      <CardHeader
        icon={<CreditCard className="size-5" aria-hidden="true" />}
        title={t('reports.kinds.title')}
        description={t('reports.kinds.subtitle')}
      />
      {kinds.length === 0 ? (
        <EmptyState
          className="flex-1"
          icon={<CreditCard className="size-5" aria-hidden="true" />}
          title={t('reports.kinds.empty')}
        />
      ) : (
        <ul className="space-y-3">
          {kinds.map((item) => {
            const share = shareOf(item.net, sum) ?? 0
            return (
              <li key={item.kind}>
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="min-w-0 truncate text-ink">
                    {t(`panels.kinds.${item.kind}`)}{' '}
                    <span className="text-xs text-ink-muted">
                      {t('reports.kinds.count', { n: formatNumber(item.count) })}
                    </span>
                  </span>
                  <span className="shrink-0 font-semibold text-ink tabular-nums">
                    {formatUZS(item.net, language)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-panel-3">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(Math.min(share, 100), 0)}%`,
                        backgroundColor: PAY_COLORS.card,
                      }}
                    />
                  </div>
                  <span className="w-11 text-right text-xs text-ink-muted tabular-nums">
                    {formatPercent(share)}
                  </span>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {(kinds.length > 0 || extras.length > 0) && (
        <dl className="mt-auto space-y-1 pt-4 text-sm">
          {extras.map((item) => (
            <div key={item.key} className="flex justify-between gap-3 text-ink-muted">
              <dt>{t(`reports.scheme.extra.${item.key}`)}</dt>
              <dd className="tabular-nums">{formatNumber(item.value)}</dd>
            </div>
          ))}
          <div
            className={cn(
              'flex justify-between gap-3 border-t border-line pt-2 font-semibold text-ink',
            )}
          >
            <dt>{t('reports.kinds.total')}</dt>
            <dd className="tabular-nums">{formatUZS(totals.income.card, language)}</dd>
          </div>
        </dl>
      )}
      {canAccess(profile, 'terminal') && (
        <Link
          to={getNavItem('terminal').path}
          className="mt-3 text-sm font-medium text-accent hover:underline print:hidden"
        >
          {t('reports.kinds.open')}
        </Link>
      )}
    </Card>
  )
}
