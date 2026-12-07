import { CircleAlert, CircleCheck, Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

type AlertTone = 'error' | 'success' | 'info' | 'warning'

const TONES: Record<AlertTone, { box: string; icon: string }> = {
  error: { box: 'border-danger/40 bg-danger/10', icon: 'text-danger' },
  success: { box: 'border-success/40 bg-success/10', icon: 'text-success' },
  info: { box: 'border-brand/30 bg-brand/10', icon: 'text-accent' },
  warning: { box: 'border-warning/40 bg-warning/10', icon: 'text-warning' },
}

const ICONS = { error: CircleAlert, success: CircleCheck, info: Info, warning: CircleAlert }

/**
 * Forma ostidagi xabar. Xato — role="alert" (ekran o'quvchi darhol o'qiydi),
 * qolganlari — role="status".
 */
export function Alert({
  tone,
  children,
  className,
}: {
  tone: AlertTone
  children: ReactNode
  className?: string
}) {
  const Icon = ICONS[tone]
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn(
        'flex items-start gap-3 rounded-xl border px-4 py-3 text-sm text-ink',
        TONES[tone].box,
        className,
      )}
    >
      <Icon className={cn('mt-0.5 size-4 shrink-0', TONES[tone].icon)} aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  )
}
