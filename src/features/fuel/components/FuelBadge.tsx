import type { FuelKind } from '@/features/dashboard/types'
import { seriesColor } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import { FUEL_ICONS } from './fuel-icons'

/**
 * Yoqilg'i turining rangli belgisi. Rang turga doimiy bog'langan (color slot),
 * nomi doim yonida yoziladi — rang yagona belgi emas.
 */
export function FuelBadge({
  kind,
  colorSlot,
  size = 'md',
}: {
  kind: FuelKind
  colorSlot: number
  size?: 'sm' | 'md'
}) {
  const Icon = FUEL_ICONS[kind]
  const color = seriesColor(colorSlot)
  return (
    <span
      className={cn(
        'grid shrink-0 place-items-center rounded-full',
        size === 'md' ? 'size-10' : 'size-8',
      )}
      style={{ backgroundColor: `${color}26`, color }}
    >
      <Icon className={size === 'md' ? 'size-5' : 'size-4'} aria-hidden="true" />
    </span>
  )
}
