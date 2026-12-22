import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { cn } from '@/lib/cn'

export interface RailItem {
  key: string
  label: string
  to: string
  icon: LucideIcon
  active: boolean
}

/**
 * Eng chapdagi tor ustun: faqat belgilar.
 * Menyu yoyilganda — guruhlar (nomlari yonidagi menyuda bor, shuning uchun ekran o'quvchi va
 * Tab tugmasi uchun takrorlanmaydi: decorative). Yig'ilganda — menyuning o'zi, hamma bo'limlar.
 */
export function NavRail({
  items,
  decorative = false,
  label,
  footer,
}: {
  items: readonly RailItem[]
  decorative?: boolean
  label?: string
  footer?: ReactNode
}) {
  const list = (
    <ul className="flex flex-col items-center gap-1">
      {items.map(({ key, label: name, to, icon: Icon, active }) => (
        <li key={key}>
          <Link
            to={to}
            title={name}
            aria-label={name}
            aria-current={active ? 'page' : undefined}
            tabIndex={decorative ? -1 : undefined}
            className={cn(
              'grid size-8 place-items-center rounded-lg transition-colors',
              active ? 'bg-panel-3 text-ink' : 'text-ink-muted hover:bg-panel-3 hover:text-ink',
            )}
          >
            <Icon className="size-4" aria-hidden="true" />
          </Link>
        </li>
      ))}
    </ul>
  )
  return (
    <div className="flex w-11 shrink-0 flex-col border-r border-line bg-sidebar">
      <div className="min-h-0 flex-1 [scrollbar-width:none] overflow-x-hidden overflow-y-auto py-2.5">
        {decorative ? <div aria-hidden="true">{list}</div> : <nav aria-label={label}>{list}</nav>}
      </div>
      {footer && <div className="flex flex-col items-center gap-1 py-2.5">{footer}</div>}
    </div>
  )
}
