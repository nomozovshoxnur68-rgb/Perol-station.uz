import { cn } from '@/lib/cn'

/** Chap menyu bandi: ixcham, faqat yozuv; faol band — kulrang fon va yorqin matn */
export function navItemClass(active: boolean): string {
  return cn(
    'flex h-7 items-center rounded-lg px-2 text-[13px] transition-colors duration-150',
    active
      ? 'bg-panel-3 font-medium text-ink'
      : 'text-ink-muted hover:bg-panel-3/60 hover:text-ink',
  )
}
