import { useState } from 'react'
import { cn } from '@/lib/cn'
import { formatCompactNumber } from '@/lib/format'
import { useLanguage } from '@/i18n/useLanguage'

export interface Bar {
  key: string
  value: number
  /** Ustun tagidagi qisqa yozuv */
  label: string
  /** To'liq ma'nosi: ustiga borilganda tepada chiqadi, ekran o'quvchi o'qiydi */
  text: string
  /** Tekshirish kerak — ustun tepasida sariq belgi */
  flag?: boolean
}

/**
 * Bitta rangli ustunlar: kunlar yoki soatlar bo'yicha tushum. Tanlangan ustun izohi tepada
 * yoziladi, eng kattasining summasi doim ko'rinadi.
 */
export function Bars({
  title,
  bars,
  onOpen,
}: {
  title: string
  bars: readonly Bar[]
  /** Berilsa — ustun bosilganda ochiladi (masalan, kun) */
  onOpen?: (key: string) => void
}) {
  const language = useLanguage()
  const [active, setActive] = useState<string | null>(null)
  const max = bars.reduce((top, bar) => Math.max(top, bar.value), 0)
  const peak = bars.find((bar) => bar.value === max)
  const current = bars.find((bar) => bar.key === active) ?? peak
  if (!current) return null

  return (
    <div className="fl-hours">
      <div className="fl-hours-head">
        <strong>{title}</strong>
        <span className="muted sm num">{current.text}</span>
      </div>
      <div
        className={cn('fl-bars', bars.length > 16 && 'many')}
        role="group"
        aria-label={title}
        onMouseLeave={() => setActive(null)}
      >
        {bars.map((bar) => (
          <button
            key={bar.key}
            type="button"
            className={cn('fl-bar', bar === current && 'on')}
            aria-label={bar.text}
            onMouseEnter={() => setActive(bar.key)}
            onFocus={() => setActive(bar.key)}
            onBlur={() => setActive(null)}
            onClick={() => (onOpen ? onOpen(bar.key) : setActive(bar.key))}
          >
            <span className="fl-bar-box">
              {bar === peak ? (
                <em className="num">{formatCompactNumber(bar.value, language)}</em>
              ) : bar.flag ? (
                <b className="fl-bar-flag" aria-hidden="true" />
              ) : null}
              <i style={{ height: `${max > 0 ? (Math.max(bar.value, 0) / max) * 100 : 0}%` }} />
            </span>
            <small className="num">{bar.label}</small>
          </button>
        ))}
      </div>
    </div>
  )
}
