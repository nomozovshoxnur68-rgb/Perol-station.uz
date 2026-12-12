import { useMemo } from 'react'
import { encode } from 'uqr'
import { cn } from '@/lib/cn'

/**
 * QR kod (telefon kamerasi bilan skanerlash uchun). Har doim oq fonda qora — qorong'i
 * mavzuda ham kameralar oson o'qisin. Bitta <path> bilan chiziladi (tez va yengil).
 */
export function QrCode({
  value,
  label,
  className,
}: {
  value: string
  label: string
  className?: string
}) {
  const { size, path } = useMemo(() => {
    const qr = encode(value, { ecc: 'M', border: 2 })
    let d = ''
    qr.data.forEach((row, y) => {
      row.forEach((dark, x) => {
        if (dark) d += `M${x} ${y}h1v1h-1z`
      })
    })
    return { size: qr.size, path: d }
  }, [value])

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className={cn('rounded-xl bg-white', className)}
    >
      <path d={path} fill="#0f172a" />
    </svg>
  )
}
