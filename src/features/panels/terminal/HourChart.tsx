import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatCompactNumber, formatNumber } from '@/lib/format'
import { byHour, type FlowItem } from './flow'

const pad = (hour: number) => String(hour).padStart(2, '0')

/** Soatlar bo'yicha tushum: qaysi paytda ko'p to'langan. Tanlangan soat tepada yoziladi */
export function HourChart({ items }: { items: readonly FlowItem[] }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const hours = useMemo(() => byHour(items), [items])
  const [active, setActive] = useState<number | null>(null)
  const busy = hours.flatMap((hour, index) => (hour.count > 0 ? [index] : []))
  const first = busy[0]
  const last = busy.at(-1)
  if (first === undefined || last === undefined) return null
  const max = Math.max(...hours.map((hour) => hour.net))
  const peak = hours.findIndex((hour) => hour.net === max)
  const current = active ?? peak
  const skipped = items.filter((item) => item.moved && item.direction === 'in').length
  const describe = (hour: number) =>
    t('panels.terminal.flow.hourSum', {
      from: `${pad(hour)}:00`,
      to: `${pad(hour)}:59`,
      n: hours[hour]?.count ?? 0,
      sum: formatNumber(hours[hour]?.net ?? 0),
    })

  return (
    <div className="fl-hours">
      <div className="fl-hours-head">
        <strong>{t('panels.terminal.flow.hours')}</strong>
        <span className="muted sm num">{describe(current)}</span>
      </div>
      <div
        className="fl-bars"
        role="group"
        aria-label={t('panels.terminal.flow.hours')}
        onMouseLeave={() => setActive(null)}
      >
        {hours.slice(first, last + 1).map((hour, index) => {
          const at = first + index
          const height = max > 0 ? (Math.max(hour.net, 0) / max) * 100 : 0
          return (
            <button
              key={at}
              type="button"
              className={cn('fl-bar', at === current && 'on')}
              aria-label={describe(at)}
              onMouseEnter={() => setActive(at)}
              onFocus={() => setActive(at)}
              onBlur={() => setActive(null)}
              onClick={() => setActive(at)}
            >
              <span className="fl-bar-box">
                {at === peak ? (
                  <em className="num">{formatCompactNumber(hour.net, language)}</em>
                ) : null}
                <i style={{ height: `${height}%` }} />
              </span>
              <small className="num">{pad(at)}</small>
            </button>
          )
        })}
      </div>
      {skipped > 0 ? (
        <div className="muted sm">{t('panels.terminal.flow.hoursSkipped', { n: skipped })}</div>
      ) : null}
    </div>
  )
}
