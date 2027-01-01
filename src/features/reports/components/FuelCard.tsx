import { Fuel } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DonutChart } from '@/components/charts/DonutChart'
import { Card, CardHeader } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/EmptyState'
import { useLanguage } from '@/i18n/useLanguage'
import { seriesColor } from '@/lib/chart-colors'
import {
  formatCompactNumber,
  formatNumber,
  formatPercent,
  formatQuantity,
  formatUZS,
} from '@/lib/format'
import { shareOf, type SoldFuel } from '../money'

/** Yoqilg'i turlari: qancha sotildi, o'rtacha narxi va summasi; bir nechta bo'lsa — ulushi ham */
export function FuelCard({ fuels }: { fuels: readonly SoldFuel[] }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const total = fuels.reduce((sum, fuel) => sum + fuel.amount, 0)
  return (
    <Card className="flex flex-col">
      <CardHeader
        icon={<Fuel className="size-5" aria-hidden="true" />}
        title={t('reports.fuels.title')}
        description={t('reports.fuels.subtitle')}
      />
      {fuels.length === 0 ? (
        <EmptyState
          className="flex-1"
          icon={<Fuel className="size-5" aria-hidden="true" />}
          title={t('reports.empty')}
        />
      ) : (
        <>
          {/* Bitta tur bo'lsa halqa 100% — hech narsa aytmaydi, ko'rsatilmaydi */}
          {fuels.length > 1 && (
            <DonutChart
              className="mb-4"
              legend="none"
              segments={fuels.map((fuel) => ({
                key: fuel.id,
                label: fuel.name[language],
                value: fuel.amount,
                color: seriesColor(fuel.colorSlot),
                display: `${formatQuantity(fuel.quantity, fuel.unit, language)} · ${formatUZS(fuel.amount, language)}`,
              }))}
              centerValue={formatCompactNumber(total, language)}
              centerLabel={t('reports.share.center')}
              label={t('reports.share.title')}
            />
          )}
          <ul className="space-y-3">
            {fuels.map((fuel) => (
              <li key={fuel.id} className="flex items-start gap-2.5">
                <span
                  aria-hidden="true"
                  className="mt-1.5 size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: seriesColor(fuel.colorSlot) }}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate text-ink">
                      {fuel.name[language]}
                      {fuels.length > 1 && (
                        <span className="ml-1.5 text-xs text-ink-muted tabular-nums">
                          {formatPercent(shareOf(fuel.amount, total) ?? 0)}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 font-semibold text-ink tabular-nums">
                      {formatQuantity(fuel.quantity, fuel.unit, language)}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-baseline justify-between gap-2 text-xs text-ink-muted tabular-nums">
                    <span>
                      {fuel.price === null
                        ? '—'
                        : t('reports.fuels.price', { price: formatNumber(fuel.price) })}
                    </span>
                    <span className="shrink-0">{formatUZS(fuel.amount, language)}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  )
}
