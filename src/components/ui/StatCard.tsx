import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { MiniBars } from '@/components/charts/MiniBars'
import { Sparkline } from '@/components/charts/Sparkline'
import { cn } from '@/lib/cn'
import { formatPercent } from '@/lib/format'

interface StatCardProps {
  title: string
  /** Formatlangan qiymat: "16 500 000" */
  value: string
  /** O'lchov birligi: "soʻm", "m³" */
  unit?: string
  /** Oldingi davrga nisbatan o'zgarish foizi; null — ko'rsatilmaydi */
  change?: number | null
  /** O'sish yaxshimi (kirim — ha, xarajat — yo'q) */
  upIsGood?: boolean
  trend?: readonly number[]
  /** Tendensiya ko'rinishi: chiziq yoki ustunchalar */
  chart?: 'line' | 'bars'
  /** Kichik izoh (masalan, "6 ta ishlamoqda" yoki "Hali yozuv yo'q") */
  hint?: ReactNode
  /** Kartaning o'ng pastidagi boshqa chizma (trend o'rniga) */
  extra?: ReactNode
  className?: string
}

/** Ko'rsatkich kartasi: nomi, bir xil kenglikdagi raqam, o'zgarish foizi va kichik chizma */
export function StatCard({
  title,
  value,
  unit,
  change = null,
  upIsGood = true,
  trend = [],
  chart = 'line',
  hint,
  extra,
  className,
}: StatCardProps) {
  const { t } = useTranslation()
  const isGood = change !== null && (upIsGood ? change >= 0 : change <= 0)
  const hasTrend = trend.some((point) => point !== 0)

  return (
    <article
      className={cn(
        'flex min-w-0 flex-col rounded-xl border border-line bg-card p-3 shadow-card sm:px-4 sm:py-3',
        className,
      )}
    >
      <h3 className="truncate text-xs text-ink-muted sm:text-[13px]">{title}</h3>
      <p className="mt-0.5 font-mono text-[15px] leading-6 font-semibold tracking-tight break-words text-ink sm:text-lg">
        {value}
        {unit && (
          <>
            {' '}
            <span className="font-sans whitespace-nowrap max-sm:text-xs">{unit}</span>
          </>
        )}
      </p>
      <div className="mt-auto flex items-end justify-between gap-2 pt-1">
        <div className="min-w-0 text-xs text-ink-muted">
          {change !== null && (
            <p
              className={cn(
                'inline-flex rounded-full border px-1.5 text-[11px] leading-[18px] font-medium whitespace-nowrap',
                isGood
                  ? 'border-success-ink/25 bg-success-ink/10 text-success-ink'
                  : 'border-danger-ink/25 bg-danger-ink/10 text-danger-ink',
              )}
              title={t('dashboard.kpi.vsYesterday')}
            >
              {change >= 0 ? '+' : '−'}
              {formatPercent(change)}
              <span className="sr-only"> {t('dashboard.kpi.vsYesterday')}</span>
            </p>
          )}
          {hint && <div className={cn(change !== null && 'mt-0.5')}>{hint}</div>}
        </div>
        {extra ??
          (hasTrend &&
            (chart === 'bars' ? (
              <MiniBars values={trend} className="h-5 w-12 shrink-0 sm:w-[4.5rem]" />
            ) : (
              <Sparkline
                values={trend}
                color="var(--color-accent)"
                className="h-5 w-12 shrink-0 sm:w-[4.5rem]"
              />
            )))}
      </div>
    </article>
  )
}
