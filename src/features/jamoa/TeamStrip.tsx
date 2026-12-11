import { ArrowRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { formatTime, toDateKey } from '@/lib/dates'
import { useNow } from '@/lib/useNow'
import { Avatar } from './Avatar'
import './jamoa.css'
import { MyShift } from './MyShift'
import { useShiftBoard } from './queries'
import { StateBadge } from './ShiftLine'
import { useMinutesText } from './texts'

/**
 * Kassir va Rahbar panelida: hozir kim ishlayapti, kim kechikyapti va o'z smenasini boshlash.
 * Smenalar umuman yuritilmasa — ko'rinmaydi.
 */
export function TeamStrip() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const minutesText = useMinutesText()
  const today = toDateKey(useNow())
  const board = useShiftBoard(today, today)
  if (!board.data) return null
  if (!board.data.me && board.data.shifts.length === 0) return null
  const people = board.data.shifts.filter(
    (shift) => shift.state === 'now' || shift.state === 'late',
  )
  const waiting = board.data.shifts.filter((shift) => shift.state === 'planned').length

  return (
    <section className="card jm-strip-card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('team.strip.title')}</h2>
          <div className="muted sm">
            {waiting > 0 ? t('team.strip.waiting', { n: waiting }) : t('team.strip.sub')}
          </div>
        </div>
        {canAccess(profile, 'shifts') ? (
          <Link className="btn btn-sm" to={getNavItem('shifts').path}>
            {t('nav.shifts')}
            <ArrowRight aria-hidden="true" />
          </Link>
        ) : null}
      </div>
      <MyShift board={board.data} />
      {people.length > 0 ? (
        <ul className="jm-strip">
          {people.map((shift) => (
            <li key={shift.id}>
              <Avatar employeeId={shift.employeeId} name={shift.employee} size="sm" />
              <span>
                <strong>{shift.employee}</strong>
                <span className="muted sm">
                  {t(`team.post.${shift.post}`)}
                  {shift.openedAt
                    ? ` · ${t('team.strip.since', { time: formatTime(new Date(shift.openedAt)) })}`
                    : shift.lateMinutes
                      ? ` · ${minutesText(shift.lateMinutes)}`
                      : ''}
                </span>
              </span>
              <StateBadge state={shift.state} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="muted sm">{t('team.strip.nobody')}</p>
      )}
    </section>
  )
}
