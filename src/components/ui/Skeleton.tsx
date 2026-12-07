import { cn } from '@/lib/cn'

/** Yuklanayotgan joy o'rnida miltillovchi kulrang blok */
export function Skeleton({ className }: { className?: string }) {
  return (
    <div aria-hidden="true" className={cn('animate-pulse rounded-lg bg-panel-3/70', className)} />
  )
}
