import { cn } from '@/lib/cn'

/** Menyu bandining umumiy uslubi (faol — ko'k gradient va yorug'lik) */
export function navItemClass(active: boolean, collapsed: boolean): string {
  return cn(
    'group flex items-center gap-3 rounded-xl py-2.5 text-sm font-medium transition-all duration-150',
    collapsed ? 'justify-center px-0' : 'px-3.5',
    active
      ? 'bg-brand-gradient text-white shadow-glow'
      : 'text-ink-muted hover:bg-white/5 hover:text-ink',
  )
}
