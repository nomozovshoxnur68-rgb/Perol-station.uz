import type { LucideIcon } from 'lucide-react'
import { useRef, type KeyboardEvent } from 'react'
import { cn } from '@/lib/cn'

interface TabItem<T extends string> {
  key: T
  label: string
  icon: LucideIcon
}

interface TabBarProps<T extends string> {
  tabs: readonly TabItem<T>[]
  active: T
  onSelect: (tab: T) => void
  /** Ekran o'quvchilar uchun guruh nomi */
  label: string
  /** id lar uchun prefiks: `${idPrefix}-tab-${key}` va `${idPrefix}-panel-${key}` */
  idPrefix: string
}

/**
 * Sahifa ichidagi bo'limlar (tablar).
 * Telefonda teng ustunlar (belgi tepada), kattaroq ekranda bir qatorda.
 * Chap/o'ng strelkalar bilan yurish mumkin.
 */
export function TabBar<T extends string>({
  tabs,
  active,
  onSelect,
  label,
  idPrefix,
}: TabBarProps<T>) {
  const tabRefs = useRef(new Map<T, HTMLButtonElement>())

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const keys = tabs.map((tab) => tab.key)
    const index = keys.indexOf(active)
    let next: T | undefined
    if (event.key === 'ArrowRight') next = keys[(index + 1) % keys.length]
    if (event.key === 'ArrowLeft') next = keys[(index - 1 + keys.length) % keys.length]
    if (next === undefined) return
    event.preventDefault()
    onSelect(next)
    tabRefs.current.get(next)?.focus()
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={handleKeyDown}
      className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl border border-line bg-card p-1 shadow-card sm:inline-flex"
    >
      {tabs.map(({ key, label: tabLabel, icon: Icon }) => {
        const selected = key === active
        return (
          <button
            key={key}
            ref={(node) => {
              if (node) tabRefs.current.set(key, node)
              else tabRefs.current.delete(key)
            }}
            type="button"
            role="tab"
            id={`${idPrefix}-tab-${key}`}
            aria-selected={selected}
            aria-controls={`${idPrefix}-panel-${key}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onSelect(key)}
            className={cn(
              'flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-2 py-2 text-xs font-medium transition-colors sm:flex-row sm:gap-2 sm:px-4 sm:text-sm sm:whitespace-nowrap',
              selected
                ? 'bg-brand/10 font-semibold text-brand dark:bg-brand/20 dark:text-accent'
                : 'text-ink-muted hover:bg-panel-3 hover:text-ink',
            )}
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span className="max-w-full truncate">{tabLabel}</span>
          </button>
        )
      })}
    </div>
  )
}
