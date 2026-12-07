import { useId } from 'react'
import { cn } from '@/lib/cn'

interface SparklineProps {
  values: readonly number[]
  color: string
  className?: string
  /** Chiziq ostini rangli soya bilan to'ldirish */
  area?: boolean
}

const WIDTH = 100
const HEIGHT = 36
const PADDING = 4

/**
 * Kichik tendensiya chizig'i (so'nggi kunlar). Chiziq yorug'lik bilan, ostida
 * xira soya; oxirgi nuqta (bugun) yorqin — ko'z bugungi qiymatga tushadi.
 */
export function Sparkline({ values, color, className, area = true }: SparklineProps) {
  const gradientId = useId()
  if (values.length === 0) return null

  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const points = values.map((value, index) => {
    const x =
      values.length === 1
        ? WIDTH / 2
        : PADDING + (index * (WIDTH - 2 * PADDING)) / (values.length - 1)
    const y = HEIGHT - PADDING - ((value - min) / range) * (HEIGHT - 2 * PADDING)
    return { x, y }
  })

  // Silliq egri chiziq (har bir nuqta orasida yumshoq burilish)
  const path = points
    .map((point, index) => {
      if (index === 0) return `M${point.x.toFixed(1)} ${point.y.toFixed(1)}`
      const previous = points[index - 1]
      const midX = (previous.x + point.x) / 2
      return `C${midX.toFixed(1)} ${previous.y.toFixed(1)} ${midX.toFixed(1)} ${point.y.toFixed(1)} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`
    })
    .join(' ')
  const first = points[0]
  const last = points[points.length - 1]
  const areaPath = `${path} L${last.x.toFixed(1)} ${HEIGHT} L${first.x.toFixed(1)} ${HEIGHT} Z`

  return (
    <div aria-hidden="true" className={cn('relative', className)}>
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        className="size-full overflow-visible"
      >
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.35} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        {area && <path d={areaPath} fill={`url(#${gradientId})`} />}
        <path
          d={path}
          fill="none"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          vectorEffect="non-scaling-stroke"
          style={{ filter: `drop-shadow(0 0 4px ${color})` }}
        />
      </svg>
      {/* Nuqta HTML'da — SVG cho'zilganda ham yumaloq qoladi */}
      <span
        className="absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white/20"
        style={{
          left: `${(last.x / WIDTH) * 100}%`,
          top: `${(last.y / HEIGHT) * 100}%`,
          backgroundColor: color,
          boxShadow: `0 0 8px ${color}`,
        }}
      />
    </div>
  )
}
