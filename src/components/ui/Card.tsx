import type { HTMLAttributes, ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Shisha karta: yarim shaffof to'q ko'k panel, yumaloq burchak, ingichka ko'k chet */
export function Card({ className, ...props }: HTMLAttributes<HTMLElement>) {
  return <section className={cn('rounded-2xl p-4 glass sm:p-5', className)} {...props} />
}

interface CardHeaderProps {
  icon?: ReactNode
  title: ReactNode
  /** O'ng tomondagi tugma yoki havola */
  action?: ReactNode
  /** Sarlavha ostidagi qisqa izoh */
  description?: ReactNode
  /** Sarlavha elementining id si (aria-labelledby uchun) */
  titleId?: string
  className?: string
}

export function CardHeader({
  icon,
  title,
  action,
  description,
  titleId,
  className,
}: CardHeaderProps) {
  return (
    <div className={cn('mb-4 flex items-start justify-between gap-3', className)}>
      <div className="flex min-w-0 items-center gap-2.5">
        {icon && <span className="shrink-0 text-accent">{icon}</span>}
        <div className="min-w-0">
          <h2 id={titleId} className="truncate font-semibold text-ink">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-xs text-ink-muted">{description}</p>}
        </div>
      </div>
      {action && <div className="flex shrink-0 items-center gap-2">{action}</div>}
    </div>
  )
}
