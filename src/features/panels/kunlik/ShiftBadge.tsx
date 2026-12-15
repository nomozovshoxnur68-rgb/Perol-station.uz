import { CalendarClock, LoaderCircle, Play, ShieldCheck, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { formatTime } from '@/lib/dates'
import type { KassaShift } from '../types'

/**
 * Smena belgisi: "Smena: Ism · Ochiq" va boshqa holatlar. Kunlik sotuv va Naqd pul panellarida.
 * onStart berilsa — jadvaldagi smenani boshlash tugmasi ham chiqadi.
 */
export function ShiftBadge({
  shift,
  opening = false,
  onStart,
}: {
  shift: KassaShift
  opening?: boolean
  onStart?: () => void
}) {
  const { t } = useTranslation()
  if (shift.state === 'open') {
    return (
      <span className="ks-shift is-open">
        <span className="ks-pulse" aria-hidden="true" />
        {t('panels.kunlik.shift.open', { name: shift.employeeName ?? '—' })}
      </span>
    )
  }
  if (shift.state === 'scheduled') {
    return (
      <>
        <span className="ks-shift is-open">
          <CalendarClock aria-hidden="true" />
          {t('panels.kunlik.shift.scheduled', {
            name: shift.employeeName ?? '—',
            time: shift.scheduledStart ? formatTime(new Date(shift.scheduledStart)) : '—',
          })}
        </span>
        {onStart ? (
          <button type="button" className="btn btn-sm" disabled={opening} onClick={onStart}>
            {opening ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Play aria-hidden="true" />
            )}
            {t('panels.kunlik.shift.start')}
          </button>
        ) : null}
      </>
    )
  }
  if (shift.state === 'manager') {
    return (
      <span className="ks-shift is-manager">
        <ShieldCheck aria-hidden="true" />
        {t('panels.kunlik.shift.manager')}
      </span>
    )
  }
  return (
    <span className="ks-shift is-none">
      <UserRound aria-hidden="true" />
      {t('panels.kunlik.shift.none')}
    </span>
  )
}
