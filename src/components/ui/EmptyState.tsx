import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

interface EmptyStateProps {
  icon: ReactNode
  title: string
  description?: string
  action?: ReactNode
  className?: string
}

/** Ma'lumot yo'q holati: belgi + sarlavha + izoh (+ ixtiyoriy tugma) */
export function EmptyState({ icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-glass-line bg-panel-2/30 px-4 py-8 text-center',
        className,
      )}
    >
      <div className="grid size-11 place-items-center rounded-full bg-brand/15 text-accent">
        {icon}
      </div>
      <p className="font-medium text-ink">{title}</p>
      {description && <p className="max-w-xs text-sm text-ink-muted">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  )
}
