import type { ReactNode } from 'react'

export interface TooltipRow {
  key: string
  label: string
  value: string
  color: string
}

/**
 * Grafik ustidagi ma'lumot oynasi: avval qiymatlar (qalin), keyin davr nomi.
 * Rang — faqat chiziq/nuqta belgisida, matn doim oddiy matn rangida.
 */
export function ChartTooltipBox({
  title,
  rows,
  footer,
}: {
  title: string
  rows: TooltipRow[]
  footer?: ReactNode
}) {
  return (
    <div className="min-w-40 rounded-xl border border-glass-line bg-panel/95 px-3 py-2.5 shadow-2xl shadow-black/60 backdrop-blur-xl">
      <p className="mb-1.5 text-xs text-ink-muted">{title}</p>
      <ul className="space-y-1">
        {rows.map((row) => (
          <li key={row.key} className="flex items-center gap-2 text-sm">
            <span
              aria-hidden="true"
              className="size-2 shrink-0 rounded-full"
              style={{ backgroundColor: row.color }}
            />
            <span className="flex-1 text-ink-muted">{row.label}</span>
            <span className="font-semibold text-ink tabular-nums">{row.value}</span>
          </li>
        ))}
      </ul>
      {footer && <div className="mt-1.5 border-t border-glass-line pt-1.5 text-xs">{footer}</div>}
    </div>
  )
}

/** Grafik ustidagi afsona (legend): ● Kirim  ● Chiqim */
export function ChartLegend({ items }: { items: { key: string; label: string; color: string }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
      {items.map((item) => (
        <li key={item.key} className="flex items-center gap-1.5 text-xs font-medium text-ink-muted">
          <span
            aria-hidden="true"
            className="size-2.5 rounded-full"
            style={{ backgroundColor: item.color, boxShadow: `0 0 8px ${item.color}` }}
          />
          {item.label}
        </li>
      ))}
    </ul>
  )
}
