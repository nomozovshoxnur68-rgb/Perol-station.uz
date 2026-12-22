import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

interface PageHeaderProps {
  icon?: LucideIcon
  title: string
  subtitle?: ReactNode
  /** Sarlavha yonidagi belgi (masalan, "Online") */
  badge?: ReactNode
  /** O'ng tomondagi tugmalar va filtrlar */
  actions?: ReactNode
  className?: string
}

/** Sahifa sarlavhasi: ixcham belgi, nomi, izoh va o'ng tomonda amallar */
export function PageHeader({
  icon: Icon,
  title,
  subtitle,
  badge,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between',
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {Icon && (
          <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-card text-accent">
            <Icon className="size-[18px]" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-xl font-semibold tracking-tight text-ink">{title}</h1>
            {badge}
          </div>
          {subtitle && <p className="mt-0.5 text-[13px] text-ink-muted">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

/** Kichik holat belgisi: ● Online */
export function StatusPill({
  tone,
  children,
  pulse = false,
  className,
}: {
  tone: 'success' | 'danger' | 'warning' | 'neutral'
  children: ReactNode
  pulse?: boolean
  className?: string
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-px text-[11px] font-medium whitespace-nowrap',
        tone === 'success' && 'border-success/25 bg-success/10 text-success-ink',
        tone === 'danger' && 'border-danger/25 bg-danger/10 text-danger-ink',
        tone === 'warning' && 'border-warning/25 bg-warning/10 text-warning-ink',
        tone === 'neutral' && 'border-line bg-panel-3 text-ink-muted',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'size-1.5 rounded-full',
          tone === 'success' && 'bg-success-ink',
          tone === 'danger' && 'bg-danger-ink',
          tone === 'warning' && 'bg-warning-ink',
          tone === 'neutral' && 'bg-ink-faint',
          pulse && 'animate-soft-pulse',
        )}
      />
      {children}
    </span>
  )
}
