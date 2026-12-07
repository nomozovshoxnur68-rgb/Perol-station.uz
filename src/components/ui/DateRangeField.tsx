import { CalendarRange } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'

interface DateRangeFieldProps {
  from: string
  to: string
  /** Eng katta tanlanadigan sana (odatda bugun) */
  max: string
  onChange: (range: { from: string; to: string }) => void
  className?: string
}

/** Sanalar oralig'i: [📅 06.12.2026 – 07.12.2026] (ikki sana maydoni bitta ramkada) */
export function DateRangeField({ from, to, max, onChange, className }: DateRangeFieldProps) {
  const { t } = useTranslation()
  const fromId = useId()
  const toId = useId()

  const inputClass =
    'w-[8.6rem] bg-transparent text-sm text-ink tabular-nums [color-scheme:dark] focus:outline-none'

  return (
    <div
      className={cn('flex h-10 items-center gap-2 rounded-xl px-3 glass-inset', className)}
      role="group"
      aria-label={t('charts.dateRange')}
    >
      <CalendarRange className="size-4 shrink-0 text-accent" aria-hidden="true" />
      <label htmlFor={fromId} className="sr-only">
        {t('charts.from')}
      </label>
      <input
        id={fromId}
        type="date"
        value={from}
        max={to}
        onChange={(event) => {
          if (event.target.value) onChange({ from: event.target.value, to })
        }}
        className={inputClass}
      />
      <span aria-hidden="true" className="text-ink-faint">
        –
      </span>
      <label htmlFor={toId} className="sr-only">
        {t('charts.to')}
      </label>
      <input
        id={toId}
        type="date"
        value={to}
        min={from}
        max={max}
        onChange={(event) => {
          if (event.target.value) onChange({ from, to: event.target.value })
        }}
        className={inputClass}
      />
    </div>
  )
}
