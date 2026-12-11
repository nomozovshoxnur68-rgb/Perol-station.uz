import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { dateFromKey, formatDayMonth, formatShortMonth, formatTime } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import type { Employee, PayRow, Shift } from './types'

/** "2 yil 3 oy" */
export function useSpanText() {
  const { t } = useTranslation()
  return ({ years, months }: { years: number; months: number }): string => {
    if (years === 0 && months === 0) return t('team.span.new')
    return [
      years > 0 ? t('team.span.years', { n: years }) : '',
      months > 0 ? t('team.span.months', { n: months }) : '',
    ]
      .filter(Boolean)
      .join(' ')
  }
}

/** Daqiqalar: "45 daqiqa" yoki "2 soat 10 daqiqa" */
export function useMinutesText() {
  const { t } = useTranslation()
  return (value: number): string => {
    const minutes = Math.round(value)
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    if (hours === 0) return t('team.time.minutes', { n: rest })
    if (rest === 0) return t('team.time.hours', { n: hours })
    return t('team.time.both', { hours, minutes: rest })
  }
}

/** "19-dek 2026" */
export function useDateText() {
  const language = useLanguage()
  return (key: string | null): string =>
    key ? `${formatDayMonth(dateFromKey(key), language)} ${key.slice(0, 4)}` : '—'
}

/** Lavozim: aniq nomi yozilgan bo'lsa — o'sha */
export function usePositionText() {
  const { t } = useTranslation()
  return (person: Pick<Employee | Shift | PayRow, 'position' | 'jobTitle'>): string =>
    person.jobTitle ?? t(`team.position.${person.position}`)
}

/** Reja: "08:00–20:00"; reja bo'lmasa — haqiqiy vaqti */
export function shiftHours(shift: Shift): string {
  const time = (iso: string | null) => (iso ? formatTime(new Date(iso)) : '…')
  return shift.scheduledStart
    ? `${time(shift.scheduledStart)}–${time(shift.scheduledEnd)}`
    : `${time(shift.openedAt)}–${time(shift.closedAt)}`
}

/** Stavka: "4 000 000 soʻm / oy + savdodan 1%" */
export function useRateText() {
  const { t } = useTranslation()
  return (rate: PayRow['rate']): string => {
    if (!rate) return t('team.rate.none')
    const parts = [
      rate.amount > 0
        ? t(`team.rate.text.${rate.kind}`, { amount: formatNumber(rate.amount) })
        : '',
      rate.salesPercent > 0
        ? t('team.rate.text.percent', { n: formatNumber(rate.salesPercent, 2) })
        : '',
    ].filter(Boolean)
    return parts.length > 0 ? parts.join(' + ') : t('team.rate.none')
  }
}

/** Oy nomi: "dek 2026" */
export function useMonthText() {
  const language = useLanguage()
  return (month: string) => `${formatShortMonth(dateFromKey(month), language)} ${month.slice(0, 4)}`
}
