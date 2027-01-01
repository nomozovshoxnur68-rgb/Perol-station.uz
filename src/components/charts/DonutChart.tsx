import { useState } from 'react'
import { cn } from '@/lib/cn'
import { formatPercent } from '@/lib/format'

export interface DonutSegment {
  key: string
  label: string
  value: number
  color: string
  /** Sichqoncha ustiga kelganda markazda ko'rinadigan qiymat (masalan, "12 750 000 soʻm") */
  display?: string
}

interface DonutChartProps {
  segments: readonly DonutSegment[]
  /** Markazdagi asosiy yozuv (hech narsa tanlanmaganda) */
  centerValue: string
  centerLabel?: string
  /** Butun diagramma uchun ekran o'quvchi tavsifi */
  label: string
  className?: string
  /** Afsona (legend) joylashuvi; 'none' — ranglarni yonidagi ro'yxat o'zi tushuntiradi */
  legend?: 'right' | 'bottom' | 'none'
}

const RADIUS = 42
const STROKE = 13
const CIRCUMFERENCE = 2 * Math.PI * RADIUS
/** Bo'laklar orasidagi tirqish (aylana uzunligi birligida) */
const GAP = 1.6

/**
 * Halqa diagramma: bitta butunning qismlari (masalan, yoqilg'i turlari ulushi).
 * Bo'lak ustiga kelganda (yoki afsonadagi nomga) — markazda shu bo'lak qiymati chiqadi.
 */
export function DonutChart({
  segments,
  centerValue,
  centerLabel,
  label,
  className,
  legend = 'right',
}: DonutChartProps) {
  const [activeKey, setActiveKey] = useState<string | null>(null)
  const total = segments.reduce((sum, segment) => sum + Math.max(segment.value, 0), 0)
  const visible = segments.filter((segment) => segment.value > 0)
  const active = visible.find((segment) => segment.key === activeKey) ?? null

  // Har bir bo'lak oldingilarining umumiy uzunligidan boshlanadi
  const lengths = visible.map((segment) => (total > 0 ? segment.value / total : 0) * CIRCUMFERENCE)
  const arcs = visible.map((segment, index) => {
    const length = lengths[index]
    return {
      segment,
      share: total > 0 ? segment.value / total : 0,
      dash: Math.max(length - (visible.length > 1 ? GAP : 0), 0.001),
      offset: lengths.slice(0, index).reduce((sum, value) => sum + value, 0),
    }
  })

  // Joylashuv kartaning o'z kengligiga qarab tanlanadi (ekran kengligiga emas):
  // tor kartada afsona halqa ostiga tushadi va nomlar siqilib qolmaydi.
  return (
    <div className={cn('@container flex min-w-0 flex-col', className)}>
      <div
        className={cn(
          'flex w-full items-center gap-5',
          legend === 'right' ? 'flex-col @sm:flex-row' : 'flex-col',
        )}
      >
        <div
          role="img"
          aria-label={label}
          className="relative aspect-square w-40 shrink-0 sm:w-44"
          onMouseLeave={() => setActiveKey(null)}
        >
          <svg viewBox="0 0 100 100" className="size-full -rotate-90 overflow-visible">
            {/* Orqa halqa */}
            <circle
              cx="50"
              cy="50"
              r={RADIUS}
              fill="none"
              stroke="rgb(96 140 255 / 0.1)"
              strokeWidth={STROKE}
            />
            {arcs.map(({ segment, dash, offset: arcOffset }) => {
              const dimmed = active !== null && active.key !== segment.key
              return (
                <circle
                  key={segment.key}
                  cx="50"
                  cy="50"
                  r={RADIUS}
                  fill="none"
                  stroke={segment.color}
                  strokeWidth={active?.key === segment.key ? STROKE + 3 : STROKE}
                  strokeDasharray={`${dash} ${CIRCUMFERENCE - dash}`}
                  strokeDashoffset={-arcOffset}
                  onMouseEnter={() => setActiveKey(segment.key)}
                  className="cursor-pointer transition-[stroke-width,opacity] duration-200"
                  style={{
                    opacity: dimmed ? 0.35 : 1,
                    filter: `drop-shadow(0 0 3px ${segment.color})`,
                  }}
                />
              )
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
            <span className="text-lg leading-tight font-bold text-ink tabular-nums sm:text-xl">
              {active && total > 0 ? formatPercent((active.value / total) * 100) : centerValue}
            </span>
            <span className="mt-0.5 line-clamp-2 text-[11px] leading-tight text-ink-muted">
              {active ? (active.display ?? active.label) : centerLabel}
            </span>
          </div>
        </div>

        {legend !== 'none' && (
          <ul
            className={cn(
              'w-full min-w-0 space-y-2.5',
              legend === 'bottom' &&
                'grid grid-cols-[repeat(auto-fit,minmax(10rem,1fr))] space-y-0 gap-x-4 gap-y-2',
            )}
          >
            {segments.map((segment) => {
              const share = total > 0 ? (segment.value / total) * 100 : 0
              return (
                <li key={segment.key}>
                  <button
                    type="button"
                    onMouseEnter={() => setActiveKey(segment.key)}
                    onMouseLeave={() => setActiveKey(null)}
                    onFocus={() => setActiveKey(segment.key)}
                    onBlur={() => setActiveKey(null)}
                    className="flex w-full items-center gap-2.5 rounded-lg px-1 py-0.5 text-left text-sm hover:bg-panel-3/40"
                  >
                    <span
                      aria-hidden="true"
                      className="size-2.5 shrink-0 rounded-full"
                      style={{
                        backgroundColor: segment.color,
                        boxShadow: `0 0 8px ${segment.color}`,
                      }}
                    />
                    <span className="min-w-0 flex-1 truncate text-ink-muted" title={segment.label}>
                      {segment.label}
                    </span>
                    <span className="font-semibold text-ink tabular-nums">
                      {formatPercent(share)}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
