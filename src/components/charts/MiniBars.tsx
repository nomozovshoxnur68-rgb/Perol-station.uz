import { cn } from '@/lib/cn'

/**
 * Kartadagi kichik ustunchalar. values — kunlar (0 bo'lsa ham past chiziq ko'rinadi);
 * active berilsa — faqat dastlabki shuncha ustun yashil, qolgani kulrang (masalan, 6 / 8 kolonka).
 */
export function MiniBars({
  values,
  active,
  className,
}: {
  values: readonly number[]
  active?: number
  className?: string
}) {
  const max = Math.max(...values, 0) || 1
  return (
    <div aria-hidden="true" className={cn('flex items-end gap-0.5', className)}>
      {values.map((value, index) => (
        <span
          key={index}
          className={cn(
            'min-w-0 flex-1 rounded-[1px]',
            active === undefined || index < active ? 'bg-accent' : 'bg-line-strong',
          )}
          style={{ height: `${Math.max(10, (Math.max(value, 0) / max) * 100)}%` }}
        />
      ))}
    </div>
  )
}
