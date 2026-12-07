import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react'

export interface LineSeries {
  key: string
  name: string
  color: string
  values: readonly number[]
}

interface LineChartProps {
  days: readonly string[]
  series: readonly LineSeries[]
  /** "7-dek" kabi qisqa sana */
  dayLabel: (key: string) => string
  /** Maslahat oynasidagi to'liq sana */
  dayTitle: (key: string) => string
  label: string
}

const H = 240
const PL = 34
const PR = 12
const PT = 14
const PB = 28

/**
 * Silliq chiziqli grafik (ielts-x.uz/admin "Activity" grafigi bilan bir xil):
 * yumshoq bo'yalgan maydon, uzuq panjara, ko'rsatkich ostida yo'naltiruvchi chiziq va maslahat oynasi.
 */
export function LineChart({ days, series, dayLabel, dayTitle, label }: LineChartProps) {
  const wrap = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(600)
  const [hover, setHover] = useState<number | null>(null)

  useLayoutEffect(() => {
    const element = wrap.current
    if (!element) return
    const measure = () => setWidth(Math.max(280, element.clientWidth || 600))
    measure()
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(element)
    return () => observer?.disconnect()
  }, [])

  const n = days.length
  const iw = width - PL - PR
  const ih = H - PT - PB
  const rawMax = Math.max(1, ...series.flatMap((item) => item.values))
  const stepY = Math.max(1, Math.ceil(rawMax / 4))
  const max = stepY * 4
  const x = (index: number) => PL + (n <= 1 ? iw / 2 : (index * iw) / (n - 1))
  const y = (value: number) => PT + ih - (value / max) * ih
  const curve = (values: readonly number[]) =>
    values
      .map((value, index) => {
        if (index === 0) return `M${x(0).toFixed(1)} ${y(value).toFixed(1)}`
        const x0 = x(index - 1)
        const x1 = x(index)
        const y0 = y(values[index - 1])
        const y1 = y(value)
        const cx = (x1 - x0) / 2
        return `C${(x0 + cx).toFixed(1)} ${y0.toFixed(1)} ${(x1 - cx).toFixed(1)} ${y1.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}`
      })
      .join(' ')
  const every = n > 10 ? (width < 480 ? 3 : 2) : 1

  function onMove(event: PointerEvent<SVGRectElement>) {
    const rect = event.currentTarget.ownerSVGElement?.getBoundingClientRect()
    if (!rect || n === 0) return
    const px = ((event.clientX - rect.left) / rect.width) * width
    setHover(Math.max(0, Math.min(n - 1, Math.round(((px - PL) / iw) * (n - 1)))))
  }

  const tipLeft =
    hover === null
      ? 0
      : x(hover) > width / 2
        ? Math.max(0, x(hover) - 170)
        : Math.min(width - 160, x(hover) + 12)
  const tipTop =
    hover === null
      ? 0
      : Math.max(0, Math.min(...series.map((item) => y(item.values[hover] ?? 0))) - 30)

  return (
    <div className="lc" ref={wrap}>
      <svg viewBox={`0 0 ${width} ${H}`} role="img" aria-label={label}>
        <defs>
          {series.map((item) => (
            <linearGradient key={item.key} id={`lc-${item.key}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" style={{ stopColor: item.color, stopOpacity: 0.24 }} />
              <stop offset="1" style={{ stopColor: item.color, stopOpacity: 0 }} />
            </linearGradient>
          ))}
        </defs>
        {Array.from({ length: 5 }, (_, step) => {
          const value = stepY * step
          const yy = y(value).toFixed(1)
          return (
            <g key={step}>
              <line className="grid-line" x1={PL} x2={width - PR} y1={yy} y2={yy} />
              <text className="axis" x={PL - 8} y={yy} textAnchor="end" dominantBaseline="middle">
                {value}
              </text>
            </g>
          )
        })}
        {days.map((day, index) =>
          (n - 1 - index) % every === 0 ? (
            <text key={day} className="axis" x={x(index).toFixed(1)} y={H - 8} textAnchor="middle">
              {dayLabel(day)}
            </text>
          ) : null,
        )}
        {series.map((item) => {
          const path = curve(item.values)
          return (
            <g key={item.key}>
              <path
                className="s-area"
                d={`${path} L${x(n - 1).toFixed(1)} ${PT + ih} L${x(0).toFixed(1)} ${PT + ih} Z`}
                fill={`url(#lc-${item.key})`}
              />
              <path className="s-line" d={path} style={{ stroke: item.color }} />
            </g>
          )
        })}
        {hover !== null ? (
          <g>
            <line className="hover-line" x1={x(hover)} x2={x(hover)} y1={PT} y2={PT + ih} />
            {series.map((item) => (
              <circle
                key={item.key}
                className="hdot"
                r={4.5}
                cx={x(hover)}
                cy={y(item.values[hover] ?? 0)}
                style={{ fill: item.color }}
              />
            ))}
          </g>
        ) : null}
        <rect
          x={PL}
          y={PT}
          width={iw}
          height={ih}
          fill="transparent"
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
        />
      </svg>
      {hover !== null ? (
        <div
          className="lc-tip"
          style={{ transform: `translate(${tipLeft}px, ${tipTop}px)` }}
          aria-hidden="true"
        >
          <b>{dayTitle(days[hover])}</b>
          {series.map((item) => (
            <div key={item.key}>
              <i style={{ background: item.color }} />
              {item.name}: <strong>{item.values[hover] ?? 0}</strong>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/** Kichik chiziq (oxirgi 14 kun) — KPI kartasi uchun */
export function Spark({ values }: { values: readonly number[] }) {
  if (values.length === 0) return null
  const w = 96
  const h = 30
  const max = Math.max(1, ...values)
  const step = w / Math.max(1, values.length - 1)
  const line = values
    .map(
      (value, index) =>
        `${index ? 'L' : 'M'}${(index * step).toFixed(1)} ${(h - 3 - (value / max) * (h - 6)).toFixed(1)}`,
    )
    .join(' ')
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
      <path className="area" d={`${line} L${w} ${h} L0 ${h} Z`} />
      <path className="line" d={line} />
    </svg>
  )
}

export interface DonutPart {
  key: string
  name: string
  value: number
  color: string
}

/** Halqa (ielts-x "Audience" kartasi kabi) */
export function Donut({
  parts,
  total,
  label,
}: {
  parts: readonly DonutPart[]
  total: number
  label: string
}) {
  const r = 58
  const c = 2 * Math.PI * r
  const visible = parts.filter((part) => part.value > 0)
  const lengths = visible.map((part) => (part.value / Math.max(1, total)) * c)
  return (
    <svg
      className="donut"
      viewBox="0 0 150 150"
      role="img"
      aria-label={parts.map((part) => `${part.name} ${part.value}`).join(', ')}
    >
      <circle className="track" r={r} cx={75} cy={75} />
      {visible.map((part, index) => {
        const offset = lengths.slice(0, index).reduce((sum, value) => sum + value, 0)
        return (
          <circle
            key={part.key}
            r={r}
            cx={75}
            cy={75}
            style={{ stroke: part.color }}
            strokeDasharray={`${Math.max(0, lengths[index] - (visible.length > 1 ? 2 : 0)).toFixed(2)} ${c.toFixed(2)}`}
            strokeDashoffset={(-offset).toFixed(2)}
            transform="rotate(-90 75 75)"
          >
            <title>
              {part.name}: {part.value}
            </title>
          </circle>
        )
      })}
      <text className="big" x={75} y={74} textAnchor="middle">
        {total}
      </text>
      <text className="lbl2" x={75} y={94} textAnchor="middle">
        {label}
      </text>
    </svg>
  )
}
