import { ArrowDownRight, ArrowUpRight, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { formatPercent } from '@/lib/format'

/** Ko'rsatkich kartasi: nomi, raqami, izohi va oldingi davrga nisbatan o'zgarishi */
export function ReportStat({
  icon: Icon,
  value,
  unit,
  label,
  hint,
  change,
  color,
  upIsGood = true,
  negative = false,
}: {
  icon: LucideIcon
  value: string
  unit?: string
  label: string
  hint?: string | null
  change: number | null
  /** Grafikdagi rangi (terminal, naqd) — belgi yonida nuqta */
  color?: string
  upIsGood?: boolean
  negative?: boolean
}) {
  const { t } = useTranslation()
  const good = change !== null && (upIsGood ? change >= 0 : change <= 0)
  const TrendIcon = change !== null && change >= 0 ? ArrowUpRight : ArrowDownRight
  return (
    <article className="flex min-w-0 flex-col rounded-xl border border-line bg-card p-3.5 shadow-card sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-ink-muted sm:text-sm">
          {color && (
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: color }}
            />
          )}
          {label}
        </h3>
        <Icon className="size-4 shrink-0 text-ink-faint" aria-hidden="true" />
      </div>
      <div className="mt-1 min-w-0">
        {/* Raqam hech qachon "…" bilan kesilmaydi: joy yetmasa birlik keyingi qatorga o'tadi */}
        <p
          className={cn(
            'font-mono text-[15px] font-semibold tracking-tight break-words sm:text-lg',
            negative ? 'text-danger-ink' : 'text-ink',
          )}
        >
          {value}
          {unit && (
            <>
              {' '}
              <span className="font-sans text-xs font-medium whitespace-nowrap text-ink-muted">
                {unit}
              </span>
            </>
          )}
        </p>
        {hint && <p className="mt-0.5 text-xs text-ink-muted">{hint}</p>}
        {change !== null && (
          <p
            className={cn(
              'mt-0.5 flex items-center gap-0.5 text-xs font-semibold',
              good ? 'text-success-ink' : 'text-danger-ink',
            )}
          >
            <TrendIcon className="size-3.5" aria-hidden="true" />
            {change >= 0 ? '+' : '-'}
            {formatPercent(change)}
            <span className="sr-only">{t('reports.vsPrevious')}</span>
          </p>
        )}
      </div>
    </article>
  )
}
