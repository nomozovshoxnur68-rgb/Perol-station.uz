import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { dateFromKey, formatDayMonth, formatShortWeekday } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import { shiftDay } from './calc'
import { shiftHours, useMinutesText } from './texts'
import type { Shift, ShiftState } from './types'

const TONE: Record<ShiftState, string> = {
  planned: 'badge-info',
  late: 'badge-bad',
  now: 'badge-ok',
  done: '',
  absent: 'badge-bad',
  cancelled: '',
}

export function StateBadge({ state }: { state: ShiftState }) {
  const { t } = useTranslation()
  return <span className={cn('badge', TONE[state])}>{t(`team.state.${state}`)}</span>
}

/** Smena haqida bir qator: qachon, qayerda, kechikdimi, qancha sotdi */
export function ShiftLine({
  shift,
  showDate = false,
  onOpen,
}: {
  shift: Shift
  showDate?: boolean
  onOpen?: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const minutesText = useMinutesText()
  const day = shiftDay(shift)
  const date = day ? dateFromKey(day) : null
  const title =
    showDate && date
      ? `${formatDayMonth(date, language)}, ${formatShortWeekday(date, language)} · ${shiftHours(shift)}`
      : `${shift.employee} · ${shiftHours(shift)}`
  const facts = [
    t(`team.post.${shift.post}`),
    shift.hours !== null ? t('team.shift.hoursShort', { n: formatNumber(shift.hours, 1) }) : null,
    shift.lateMinutes ? t('team.shift.lateBy', { time: minutesText(shift.lateMinutes) }) : null,
    shift.earlyMinutes ? t('team.shift.earlyBy', { time: minutesText(shift.earlyMinutes) }) : null,
    shift.salesAmount > 0
      ? t('team.shift.sold', { amount: formatNumber(shift.salesAmount) })
      : null,
  ].filter(Boolean)
  return (
    <li>
      <span>
        {onOpen ? (
          <button type="button" className="link-btn" onClick={onOpen}>
            {title}
          </button>
        ) : (
          <strong>{title}</strong>
        )}
        <span className="muted sm">{facts.join(' · ')}</span>
      </span>
      <StateBadge state={shift.state} />
    </li>
  )
}
