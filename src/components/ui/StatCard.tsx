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

/** Rangli ko'rsatkich kartasi: belgi, katta raqam, nomi, o'zgarish va tendensiya chizig'i */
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
        'relative flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-linear-to-br backdrop-blur-md transition-transform duration-200 hover:-translate-y-0.5',
        compact ? 'p-3.5' : 'p-4 sm:p-5',
        style.card,
        style.glow,
        className,
      )}
    >
      {/* Yuqori burchakdagi yorug'lik */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-10 -right-10 size-32 rounded-full bg-white/10 blur-2xl"
      />

      <span
        className={cn(
          'relative grid shrink-0 place-items-center rounded-xl ring-1',
          compact ? 'size-9' : 'size-11',
          style.icon,
        )}
      >
        <Icon className={compact ? 'size-5' : 'size-6'} aria-hidden="true" />
      </span>

      {/* Qiymat va birlik orasida oddiy bo'sh joy: joy yetmasa birlik keyingi qatorga o'tadi */}
      <p
        className={cn(
          'relative mt-3 font-bold tracking-tight break-words text-white',
          compact ? 'text-lg' : 'text-xl sm:text-[1.65rem] sm:leading-tight',
        )}
      >
        {value}
        {unit && (
          <>
            {' '}
            <span
              className={cn(
                'font-semibold whitespace-nowrap text-white/75',
                compact ? 'text-xs' : 'text-sm sm:text-base',
              )}
            >
              {unit}
            </span>
          </>
        )}
      </p>
      <h3 className={cn('relative mt-0.5 text-white/75', compact ? 'text-xs' : 'text-sm')}>
        {title}
      </h3>

      <div className="relative mt-auto flex items-end justify-between gap-2 pt-3">
        {change !== null ? (
          <p
            className={cn(
              'flex items-center gap-0.5 text-xs font-semibold',
              isGood ? 'text-emerald-300' : 'text-rose-300',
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
          <p className="text-xs text-white/55">{hint}</p>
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
