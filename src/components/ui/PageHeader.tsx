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

/** Sahifa sarlavhasi: ko'k belgi, nomi, izoh va o'ng tomonda amallar */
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
          <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-brand-gradient text-white shadow-glow sm:size-12">
            <Icon className="size-6" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="text-xl font-bold text-ink sm:text-2xl">{title}</h1>
            {badge}
          </div>
          {subtitle && <p className="mt-0.5 text-sm text-ink-muted">{subtitle}</p>}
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
}: {
  tone: 'success' | 'danger' | 'warning' | 'neutral'
  children: ReactNode
  pulse?: boolean
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold',
        tone === 'success' && 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300',
        tone === 'danger' && 'border-rose-400/30 bg-rose-500/15 text-rose-300',
        tone === 'warning' && 'border-amber-400/30 bg-amber-500/15 text-amber-300',
        tone === 'neutral' && 'border-glass-line bg-panel-3/50 text-ink-muted',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'size-1.5 rounded-full',
          tone === 'success' && 'bg-emerald-400',
          tone === 'danger' && 'bg-rose-400',
          tone === 'warning' && 'bg-amber-400',
          tone === 'neutral' && 'bg-ink-faint',
          pulse && 'animate-soft-pulse',
        )}
      />
      {children}
    </span>
  )
}
