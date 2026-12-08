import { cn } from '@/lib/cn'

/** Chap menyu bandining uslubi (admin paneldagidek): faol — och ko'k fon va ko'k matn */
export function navItemClass(active: boolean, collapsed: boolean): string {
  return cn(
    'group flex h-9 items-center gap-3 rounded-lg text-sm transition-colors duration-150',
    collapsed ? 'justify-center px-0' : 'px-3',
    active
      ? 'bg-brand/10 font-semibold text-brand dark:bg-brand/20 dark:text-accent'
      : 'font-medium text-ink-muted hover:bg-panel-3 hover:text-ink',
  )
}
