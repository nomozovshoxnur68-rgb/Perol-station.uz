import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { formatNumber } from '@/lib/format'
import { Bars } from './Bars'
import { byHour, type FlowItem } from './flow'

const pad = (hour: number) => String(hour).padStart(2, '0')

/** Soatlar bo'yicha tushum: qaysi paytda ko'p to'langan */
export function HourChart({ items }: { items: readonly FlowItem[] }) {
  const { t } = useTranslation()
  const hours = useMemo(() => byHour(items), [items])
  const busy = hours.flatMap((hour, index) => (hour.count > 0 ? [index] : []))
  const first = busy[0]
  const last = busy.at(-1)
  if (first === undefined || last === undefined) return null
  const skipped = items.filter((item) => item.moved && item.direction === 'in').length

  return (
    <>
      <Bars
        title={t('panels.terminal.flow.hours')}
        bars={hours.slice(first, last + 1).map((hour, index) => ({
          key: String(first + index),
          value: hour.net,
          label: pad(first + index),
          text: t('panels.terminal.flow.hourSum', {
            from: `${pad(first + index)}:00`,
            to: `${pad(first + index)}:59`,
            n: hour.count,
            sum: formatNumber(hour.net),
          }),
        }))}
      />
      {skipped > 0 ? (
        <div className="muted sm">{t('panels.terminal.flow.hoursSkipped', { n: skipped })}</div>
      ) : null}
    </>
  )
}
