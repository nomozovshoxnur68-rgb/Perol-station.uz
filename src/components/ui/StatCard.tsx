import { ArrowDownRight, ArrowUpRight, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Sparkline } from '@/components/charts/Sparkline'
import { cn } from '@/lib/cn'
import { formatPercent } from '@/lib/format'

import { STAT_TONES, type StatTone } from './stat-tones'

export type { StatTone }

interface StatCardProps {
  title: string
  icon: LucideIcon
  tone: StatTone
  /** Formatlangan qiymat: "16 500 000" */
  value: string
  /** O'lchov birligi: "soʻm", "m³" */
  unit?: string
  /** Oldingi davrga nisbatan o'zgarish foizi; null — ko'rsatilmaydi */
  change?: number | null
  /** O'sish yaxshimi (kirim — ha, xarajat — yo'q) */
  upIsGood?: boolean
  trend?: readonly number[]
  /** O'zgarish o'rnida chiqadigan izoh (masalan, "Hali yozuv yo'q") */
  hint?: ReactNode
  /** O'zgarish foizi nimaga nisbatan (ekran o'quvchilar uchun) */
  changeLabel?: string
  className?: string
  /** Ixcham ko'rinish (telefondagi 2×2 kartalar) */
  compact?: boolean
}

/** Ko'rsatkich kartasi (admin uslubida): nomi, rangli belgi, katta raqam, o'zgarish va tendensiya chizig'i */
export function StatCard({
  title,
  icon: Icon,
  tone,
  value,
  unit,
  change = null,
  upIsGood = true,
  trend = [],
  hint,
  changeLabel,
  className,
  compact = false,
}: StatCardProps) {
  const { t } = useTranslation()
  const style = STAT_TONES[tone]
  const isUp = change !== null && change >= 0
  const isGood = change !== null && (upIsGood ? change >= 0 : change <= 0)
  const TrendIcon = isUp ? ArrowUpRight : ArrowDownRight
  const hasTrend = trend.some((point) => point !== 0)

  return (
    <article
      className={cn(
        'flex min-w-0 flex-col rounded-xl border border-line bg-card shadow-card',
        compact ? 'p-3.5' : 'p-4 sm:p-5',
        className,
      )}
    >
      {/* Admin paneldagidek: tepada nomi va rangli belgi, ostida katta raqam */}
      <div className="flex items-start justify-between gap-2">
        <h3 className={cn('min-w-0 font-medium text-ink-muted', compact ? 'text-xs' : 'text-sm')}>
          {title}
        </h3>
        <span
          className={cn(
            'grid shrink-0 place-items-center rounded-lg',
            compact ? 'size-8' : 'size-9',
            style.icon,
          )}
        >
          <Icon className={compact ? 'size-4' : 'size-[18px]'} aria-hidden="true" />
        </span>
      </div>

      {/* Qiymat va birlik orasida oddiy bo'sh joy: joy yetmasa birlik keyingi qatorga o'tadi */}
      <p
        className={cn(
          'mt-1.5 font-bold tracking-tight break-words text-ink tabular-nums',
          compact ? 'text-lg' : 'text-xl sm:text-2xl sm:leading-tight',
        )}
      >
        {value}
        {unit && (
          <>
            {' '}
            <span
              className={cn(
                'font-semibold whitespace-nowrap text-ink-muted',
                compact ? 'text-xs' : 'text-sm',
              )}
            >
              {unit}
            </span>
          </>
        )}
      </p>

      <div className="mt-auto flex items-end justify-between gap-2 pt-3">
        {change !== null ? (
          <p
            className={cn(
              'flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-semibold',
              isGood ? 'bg-success/10 text-success-ink' : 'bg-danger/10 text-danger-ink',
            )}
          >
            <TrendIcon className="size-4 shrink-0" aria-hidden="true" />
            <span>
              {isUp ? '+' : '-'}
              {formatPercent(change)}
            </span>
            <span className="sr-only">{changeLabel ?? t('dashboard.kpi.vsYesterday')}</span>
          </p>
        ) : (
          <p className="text-xs text-ink-faint">{hint}</p>
        )}
        {hasTrend && (
          <Sparkline
            values={trend}
            color={style.spark}
            className={cn('shrink-0', compact ? 'h-7 w-14' : 'h-9 w-20 sm:w-28')}
          />
        )}
      </div>
    </article>
  )
}
