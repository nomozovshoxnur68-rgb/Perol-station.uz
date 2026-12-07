import { FlaskConical, Info } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'

/** Sahifa tepasidagi izoh: info — ko'k, demo — sariq */
export function StatusBanner({ tone, children }: { tone: 'info' | 'demo'; children: ReactNode }) {
  const Icon = tone === 'demo' ? FlaskConical : Info
  return (
    <div
      role="status"
      className={cn(
        'flex items-start gap-3 rounded-xl border px-4 py-3 text-sm',
        tone === 'info' && 'border-brand/30 bg-brand/10 text-ink',
        tone === 'demo' && 'border-warning/40 bg-warning/10 text-ink',
      )}
    >
      <Icon
        className={cn('mt-0.5 size-4 shrink-0', tone === 'demo' ? 'text-warning' : 'text-accent')}
        aria-hidden="true"
      />
      <p>{children}</p>
    </div>
  )
}
