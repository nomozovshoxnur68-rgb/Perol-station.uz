import { useId } from 'react'
import type { TankShape } from './types'

/** Rezervuar shaklining konturi (yon tomondan), 200×120 maydonda */
const BODY: Record<Exclude<TankShape, 'cascade'>, { path: string; top: number; bottom: number }> = {
  horizontal: {
    path: 'M34 22H166Q184 22 184 60T166 98H34Q16 98 16 60T34 22Z',
    top: 22,
    bottom: 98,
  },
  vertical: { path: 'M66 24Q100 6 134 24V104H66Z', top: 18, bottom: 104 },
  rect: { path: 'M28 26H172V100H28Z', top: 26, bottom: 100 },
  sphere: { path: 'M100 14A46 46 0 1 1 99.9 14Z', top: 14, bottom: 106 },
}

const BOTTLES = 6

/**
 * Rezervuarning oddiy (2D) sxemasi: kartada, formada va 3D ochilmaydigan qurilmada.
 * Daraja — balandlik ulushi (0..1); `before` — oldingi daraja (qabulda qancha qo'shilganini ko'rsatadi).
 */
export function TankScheme({
  shape,
  level,
  before,
  water = 0,
  min,
  max,
  color,
  label,
  sizes,
}: {
  shape: TankShape
  level: number
  before?: number | null
  water?: number
  min?: number
  max?: number
  color: string
  label: string
  /** O'lcham chiziqlari: balandlik va uzunlik yozuvlari (formada) */
  sizes?: { height?: string; length?: string }
}) {
  const clip = useId()
  const at = (value: number) => Math.min(1, Math.max(0, value))
  const cascade = shape === 'cascade'
  const body = cascade ? { top: 16, bottom: 104, path: '' } : BODY[shape]
  const y = (value: number) => body.bottom - at(value) * (body.bottom - body.top)
  const bottles = Array.from({ length: BOTTLES }, (_, index) => 22 + index * 27)

  const outline = cascade
    ? bottles.map((x) => <rect key={x} x={x} y="16" width="21" height="88" rx="10" />)
    : [<path key="body" d={body.path} />]

  return (
    <svg className="tk-scheme" viewBox="0 0 200 120" role="img" aria-label={label}>
      <defs>
        <clipPath id={clip}>{outline}</clipPath>
      </defs>
      <g className="tk-shell">{outline}</g>
      <g clipPath={`url(#${clip})`}>
        <rect
          className="tk-liquid"
          x="0"
          width="200"
          y={y(level)}
          height={Math.max(0, body.bottom - y(level))}
          fill={color}
          opacity={before == null ? 0.85 : 0.5}
        />
        {before != null ? (
          <rect x="0" width="200" y={y(before)} height={body.bottom - y(before)} fill={color} />
        ) : null}
        {water > 0 ? (
          <rect
            x="0"
            width="200"
            y={y(Math.max(water, 0.03))}
            height={body.bottom - y(Math.max(water, 0.03))}
            fill="#2f7fe0"
          />
        ) : null}
        {min !== undefined ? (
          <line className="tk-min" x1="0" x2="200" y1={y(min)} y2={y(min)} />
        ) : null}
        {max !== undefined ? (
          <line className="tk-max" x1="0" x2="200" y1={y(max)} y2={y(max)} />
        ) : null}
      </g>
      <g className="tk-edge">{outline}</g>
      {sizes?.height ? (
        <g className="tk-size">
          <line x1="7" x2="7" y1={body.top} y2={body.bottom} />
          <text x="10" y={body.top - 4}>
            {sizes.height}
          </text>
        </g>
      ) : null}
      {sizes?.length ? (
        <g className="tk-size">
          <line x1="28" x2="172" y1="112" y2="112" />
          <text x="174" y="118" textAnchor="end">
            {sizes.length}
          </text>
        </g>
      ) : null}
    </svg>
  )
}
