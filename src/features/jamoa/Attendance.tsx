import {
  ChevronLeft,
  ChevronRight,
  Coffee,
  PencilLine,
  Plus,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, SectionHead, Seg, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { Field } from '@/features/panels/components/Field'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import {
  addDays,
  dateFromKey,
  formatDayMonth,
  formatLongDate,
  formatTime,
  fromTashkentInputValue,
  toDateKey,
  toTashkentInputValue,
} from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { Avatar } from './Avatar'
import { breakNow, canFixTimes, shiftDay } from './calc'
import { useEmployees, useFixAttendance, useShiftBoard } from './queries'
import { StateBadge } from './ShiftLine'
import { useMinutesText, usePositionText } from './texts'
import type { Employee, Shift, TimeSource } from './types'

const MAX_SHIFT_HOURS = 36
const toInput = (iso: string | null) => (iso ? toTashkentInputValue(new Date(iso)) : '')

/** Vaqtni kim yozdi: o'zi, rahbar yoki tizim (avtomatik yopilgan) */
export function SourceTag({ source }: { source: TimeSource | null }) {
  const { t } = useTranslation()
  if (!source || source === 'self') return null
  return (
    <span className={cn('jm-src', source)} title={t(`team.att.sourceHint.${source}`)}>
      {t(`team.att.source.${source}`)}
    </span>
  )
}

// ── Tuzatish oynasi ─────────────────────────────────────────────────────────

const REASONS = ['forgot', 'camera', 'phone', 'mistake'] as const

/**
 * Kelish-ketish vaqtini tuzatish (shift — bor smena) yoki ishlagan vaqtni qo'lda yozish
 * (shift = null). Sababsiz saqlanmaydi; kim, qachon, nima uchun tuzatgani tarixda qoladi.
 */
export function AttendanceFixModal({
  shift,
  day,
  employees = [],
  onClose,
}: {
  shift: Shift | null
  /** Yangi yozuv qaysi kunga */
  day?: string
  employees?: readonly Employee[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const now = useNow()
  const minutesText = useMinutesText()
  const fix = useFixAttendance()
  const base = day ?? toDateKey(now)
  const [employeeId, setEmployeeId] = useState('')
  const [opened, setOpened] = useState(() =>
    shift ? toInput(shift.openedAt ?? shift.scheduledStart) : `${base}T08:00`,
  )
  const [stillOpen, setStillOpen] = useState(() => shift?.state === 'now')
  const [closed, setClosed] = useState(() =>
    shift
      ? toInput(shift.closedAt ?? (shift.state === 'now' ? null : shift.scheduledEnd))
      : `${base}T20:00`,
  )
  const [pause, setPause] = useState(() => String(shift?.breakMinutes ?? 0))
  const [reason, setReason] = useState('')
  const [shown, setShown] = useState(false)

  const openedAt = fromTashkentInputValue(opened)
  const closedAt = stillOpen ? null : fromTashkentInputValue(closed)
  const breakMinutes = /^\d{1,3}$/.test(pause.trim()) ? Number(pause.trim()) : null
  const end = closedAt ?? now
  const span = openedAt ? (end.getTime() - openedAt.getTime()) / 60_000 : 0
  const future = (value: Date | null) => value !== null && value.getTime() > now.getTime() + 60_000
  const errors = {
    employee: !shift && !employeeId ? t('validation.required') : null,
    opened: !openedAt
      ? t('validation.required')
      : future(openedAt)
        ? t('validation.dateInFuture')
        : null,
    closed: stillOpen
      ? null
      : !closedAt
        ? t('validation.required')
        : future(closedAt)
          ? t('validation.dateInFuture')
          : openedAt && closedAt <= openedAt
            ? t('team.shift.endBeforeStart')
            : span > MAX_SHIFT_HOURS * 60
              ? t('team.att.err.tooLong', { n: MAX_SHIFT_HOURS })
              : null,
    pause:
      breakMinutes === null
        ? t('validation.numberInvalid')
        : breakMinutes > 0 && breakMinutes >= span
          ? t('team.att.err.breakTooLong')
          : null,
    reason: reason.trim().length < 3 ? t('team.att.err.reason') : null,
  }
  const worked = openedAt && span > 0 ? Math.max(0, span - (breakMinutes ?? 0)) : null
  // Tegilmagan vaqtning soniyalari o'zgarmasin
  const iso = (value: string, original: string | null, date: Date | null) =>
    original && value === toInput(original) ? original : (date?.toISOString() ?? null)

  function submit() {
    setShown(true)
    if (Object.values(errors).some(Boolean) || !openedAt) return
    fix.mutate(
      {
        shiftId: shift?.id ?? null,
        employeeId: shift ? null : employeeId,
        openedAt: iso(opened, shift?.openedAt ?? null, openedAt) ?? openedAt.toISOString(),
        closedAt: stillOpen ? null : iso(closed, shift?.closedAt ?? null, closedAt),
        breakMinutes: breakMinutes ?? 0,
        reason: reason.trim(),
      },
      {
        onSuccess: () => {
          toast(t(shift ? 'team.att.saved' : 'team.att.added'))
          onClose()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t(shift ? 'team.att.fixTitle' : 'team.att.addTitle')}
      sub={shift ? t('team.att.fixSub', { name: shift.employee }) : t('team.att.addSub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={fix.isPending}
          >
            {fix.isPending ? t('common.loading') : t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        {shift ? (
          shift.scheduledStart ? (
            <p className="span2 muted sm jm-fix-plan">
              {t('team.att.planWas', {
                time: `${formatTime(new Date(shift.scheduledStart))}–${
                  shift.scheduledEnd ? formatTime(new Date(shift.scheduledEnd)) : '…'
                }`,
              })}
            </p>
          ) : null
        ) : (
          <Field
            label={t('team.col.employee')}
            required
            span
            error={shown ? errors.employee : null}
          >
            {(id) => (
              <select
                id={id}
                className="field"
                value={employeeId}
                onChange={(event) => setEmployeeId(event.target.value)}
              >
                <option value="">{t('team.att.pick')}</option>
                {employees
                  .filter((employee) => employee.isActive)
                  .map((employee) => (
                    <option key={employee.id} value={employee.id}>
                      {employee.fullName}
                    </option>
                  ))}
              </select>
            )}
          </Field>
        )}
        <Field label={t('team.att.openedAt')} required error={shown ? errors.opened : null}>
          {(id) => (
            <input
              id={id}
              type="datetime-local"
              className="field"
              value={opened}
              onChange={(event) => setOpened(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('team.att.closedAt')} error={shown ? errors.closed : null}>
          {(id) => (
            <input
              id={id}
              type="datetime-local"
              className="field"
              value={stillOpen ? '' : closed}
              disabled={stillOpen}
              onChange={(event) => setClosed(event.target.value)}
            />
          )}
        </Field>
        <label className="span2 jm-check">
          <input
            type="checkbox"
            checked={stillOpen}
            onChange={(event) => setStillOpen(event.target.checked)}
          />
          {t('team.att.stillOpen')}
        </label>
        <Field
          label={t('team.att.breakMinutes')}
          hint={t('team.att.breakHint')}
          error={shown ? errors.pause : null}
        >
          {(id) => (
            <input
              id={id}
              className="field"
              inputMode="numeric"
              value={pause}
              onChange={(event) => setPause(event.target.value)}
            />
          )}
        </Field>
        <div className="jm-fix-total" aria-live="polite">
          <small>{t('team.att.worked')}</small>
          <b className="num">{worked === null ? '—' : minutesText(worked)}</b>
        </div>
        <Field
          label={t('team.att.reason')}
          hint={t('team.att.reasonHint')}
          required
          span
          error={shown ? errors.reason : null}
        >
          {(id) => (
            <>
              <div className="jm-chips" role="group" aria-label={t('team.att.reason')}>
                {REASONS.map((key) => (
                  <button
                    key={key}
                    type="button"
                    className={cn(reason === t(`team.att.reasons.${key}`) && 'on')}
                    onClick={() => setReason(t(`team.att.reasons.${key}`))}
                  >
                    {t(`team.att.reasons.${key}`)}
                  </button>
                ))}
              </div>
              <textarea
                id={id}
                className="field"
                rows={2}
                maxLength={300}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </>
          )}
        </Field>
      </div>
    </Modal>
  )
}

/** Tekshiruvdan "Tuzatish": smenani id bo'yicha topib, tuzatish oynasini ochadi */
export function FixShiftById({
  shiftId,
  day,
  onClose,
}: {
  shiftId: string
  day: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  // Tungi smena oldingi kunda boshlangan bo'lishi mumkin
  const board = useShiftBoard(toDateKey(addDays(dateFromKey(day), -1)), day)
  const shift = board.data?.shifts.find((item) => item.id === shiftId)
  if (shift) return <AttendanceFixModal shift={shift} onClose={onClose} />
  return (
    <Modal open onClose={onClose} title={t('team.att.fixTitle')}>
      {board.isPending ? (
        <Skel height={120} />
      ) : board.isError ? (
        <div className="alert">{t(`errors.${toAppError(board.error).code}`)}</div>
      ) : (
        <p className="muted">{t('errors.notFound')}</p>
      )}
    </Modal>
  )
}

// ── Davomat (Smenalar sahifasidagi bo'lim) ──────────────────────────────────

type Filter = 'all' | 'issues'

const hasIssue = (shift: Shift) =>
  shift.state === 'absent' ||
  shift.state === 'late' ||
  shift.lateMinutes !== null ||
  shift.earlyMinutes !== null ||
  shift.fixedAt !== null ||
  shift.closeSource === 'auto'

/** Bir kun: har bir xodim qachon keldi, qachon ketdi, tanaffus, ishlagan soati */
export function AttendanceTab({
  today,
  onOpen,
}: {
  today: string
  onOpen: (shift: Shift) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const now = useNow()
  const minutesText = useMinutesText()
  const positionText = usePositionText()
  const canFix = can(profile, 'shifts', 'edit')
  const [day, setDay] = useState(today)
  const [filter, setFilter] = useState<Filter>('all')
  const [fixing, setFixing] = useState<Shift | 'new' | null>(null)
  const board = useShiftBoard(day, day)
  const employees = useEmployees(canFix)
  const move = (count: number) => setDay(toDateKey(addDays(dateFromKey(day), count)))

  const all = (board.data?.shifts ?? [])
    .filter((shift) => shift.state !== 'cancelled' && shiftDay(shift) === day)
    .sort((a, b) =>
      (a.scheduledStart ?? a.openedAt ?? '').localeCompare(b.scheduledStart ?? b.openedAt ?? ''),
    )
  const shown = filter === 'issues' ? all.filter(hasIssue) : all
  const came = all.filter((shift) => shift.openedAt !== null)
  const hours = came.reduce((total, shift) => total + (shift.hours ?? 0), 0)
  const summary = [
    { key: 'came' as const, value: formatNumber(came.length), tone: '' },
    {
      key: 'late' as const,
      value: formatNumber(all.filter((shift) => shift.lateMinutes !== null).length),
      tone: 'warn',
    },
    {
      key: 'absent' as const,
      value: formatNumber(all.filter((shift) => shift.state === 'absent').length),
      tone: 'bad',
    },
    { key: 'hours' as const, value: formatNumber(hours, 1), tone: '' },
  ]
  const time = (iso: string | null) => (iso ? formatTime(new Date(iso)) : null)

  return (
    <section className="card">
      <SectionHead
        title={t('team.att.title')}
        sub={t('team.att.sub')}
        actions={
          canFix ? (
            <button type="button" className="btn btn-sm" onClick={() => setFixing('new')}>
              <Plus aria-hidden="true" />
              {t('team.att.add')}
            </button>
          ) : null
        }
      />
      <div className="toolbar jm-toolbar">
        <div className="jm-nav">
          <button
            type="button"
            className="btn btn-sm btn-icon"
            onClick={() => move(-1)}
            aria-label={t('team.journal.prevDay')}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <strong>{formatLongDate(dateFromKey(day), language)}</strong>
          <button
            type="button"
            className="btn btn-sm btn-icon"
            onClick={() => move(1)}
            disabled={day >= today}
            aria-label={t('team.journal.nextDay')}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
        <Seg<Filter>
          label={t('team.att.title')}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t('team.att.filter.all') },
            { value: 'issues', label: t('team.att.filter.issues') },
          ]}
        />
      </div>
      {board.isPending ? (
        <Skel height={260} />
      ) : board.isError ? (
        <div className="alert">{t(`errors.${toAppError(board.error).code}`)}</div>
      ) : (
        <>
          <ul className="jm-att-sum">
            {summary.map((item) => (
              <li key={item.key} className={item.tone}>
                <b className="num">{item.value}</b>
                <small>{t(`team.att.sum.${item.key}`)}</small>
              </li>
            ))}
          </ul>
          {shown.length === 0 ? (
            <p className="muted">
              {t(filter === 'issues' && all.length > 0 ? 'team.att.noIssues' : 'team.att.empty')}
            </p>
          ) : (
            <div className="jm-att" role="table" aria-label={t('team.att.title')}>
              <div className="jm-att-row head" role="row">
                <span role="columnheader">{t('team.col.employee')}</span>
                <span role="columnheader">{t('team.att.plan')}</span>
                <span role="columnheader">{t('team.att.came')}</span>
                <span role="columnheader">{t('team.att.left')}</span>
                <span role="columnheader">{t('team.att.break')}</span>
                <span role="columnheader">{t('team.att.worked')}</span>
                <span role="columnheader">{t('team.att.status')}</span>
                <span role="columnheader">
                  <span className="sr-only">{t('common.actions')}</span>
                </span>
              </div>
              {shown.map((shift) => {
                const pause = breakNow(shift, now)
                return (
                  <div
                    key={shift.id}
                    className={cn('jm-att-row', shift.state === 'absent' && 'absent')}
                    role="row"
                  >
                    <span role="cell" className="who">
                      <button type="button" className="jm-person" onClick={() => onOpen(shift)}>
                        <Avatar employeeId={shift.employeeId} name={shift.employee} size="sm" />
                        <span>
                          <strong>{shift.employee}</strong>
                          <span className="muted sm">
                            {positionText(shift)} · {t(`team.post.${shift.post}`)}
                          </span>
                        </span>
                      </button>
                    </span>
                    <span role="cell" data-label={t('team.att.plan')} className="num">
                      {shift.scheduledStart
                        ? `${time(shift.scheduledStart)}–${time(shift.scheduledEnd) ?? '…'}`
                        : t('team.att.noPlan')}
                    </span>
                    <span role="cell" data-label={t('team.att.came')}>
                      {shift.openedAt ? (
                        <>
                          <b className="num">{time(shift.openedAt)}</b>
                          <SourceTag source={shift.openSource} />
                          {shift.lateMinutes ? (
                            <small className="jm-late">
                              {t('team.att.lateShort', { time: minutesText(shift.lateMinutes) })}
                            </small>
                          ) : null}
                        </>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </span>
                    <span role="cell" data-label={t('team.att.left')}>
                      {shift.closedAt ? (
                        <>
                          <b className="num">{time(shift.closedAt)}</b>
                          <SourceTag source={shift.closeSource} />
                          {shift.earlyMinutes ? (
                            <small className="jm-late">
                              {t('team.att.earlyShort', { time: minutesText(shift.earlyMinutes) })}
                            </small>
                          ) : null}
                        </>
                      ) : shift.state === 'now' ? (
                        <span className="muted sm">{t('team.att.working')}</span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </span>
                    <span role="cell" data-label={t('team.att.break')} className="num">
                      {shift.breakStartedAt ? (
                        <span className="jm-on-break">
                          <Coffee aria-hidden="true" />
                          {minutesText(pause)}
                        </span>
                      ) : pause > 0 ? (
                        minutesText(pause)
                      ) : (
                        '—'
                      )}
                    </span>
                    <span role="cell" data-label={t('team.att.worked')}>
                      {shift.hours === null ? (
                        '—'
                      ) : (
                        <>
                          <b className="num">{minutesText(shift.hours * 60)}</b>
                          {shift.overtimeHours ? (
                            <small className="jm-over">
                              {t('team.att.overtime', {
                                time: minutesText(shift.overtimeHours * 60),
                              })}
                            </small>
                          ) : null}
                        </>
                      )}
                    </span>
                    <span role="cell" data-label={t('team.att.status')} className="flags">
                      {shift.breakStartedAt ? (
                        <span className="badge badge-warn">{t('team.att.onBreak')}</span>
                      ) : (
                        <StateBadge state={shift.state} />
                      )}
                      {shift.fixedAt ? (
                        <span
                          className="badge"
                          title={t('team.att.fixedBy', {
                            name: shift.fixedBy ?? '—',
                            reason: shift.fixReason ?? t('team.att.noReason'),
                          })}
                        >
                          <ShieldCheck aria-hidden="true" />
                          {t('team.att.fixed')}
                        </span>
                      ) : null}
                      {shift.closeSource === 'auto' ? (
                        <span className="badge badge-warn" title={t('team.att.sourceHint.auto')}>
                          <TriangleAlert aria-hidden="true" />
                          {t('team.att.source.auto')}
                        </span>
                      ) : null}
                    </span>
                    <span role="cell" className="act">
                      {canFix && canFixTimes(shift) ? (
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => setFixing(shift)}
                          aria-label={`${t('team.att.fix')}: ${shift.employee}`}
                        >
                          <PencilLine aria-hidden="true" />
                          {t('team.att.fix')}
                        </button>
                      ) : null}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
          {all.some((shift) => shift.fixedAt) ? (
            <ul className="jm-lines jm-fix-log">
              {all
                .filter((shift) => shift.fixedAt)
                .map((shift) => (
                  <li key={shift.id}>
                    <span>
                      <strong>
                        <ShieldCheck aria-hidden="true" />
                        {shift.employee}
                      </strong>
                      <span className="muted sm">
                        {t('team.att.fixedBy', {
                          name: shift.fixedBy ?? '—',
                          reason: shift.fixReason ?? t('team.att.noReason'),
                        })}
                        {shift.fixedAt
                          ? ` · ${formatDayMonth(new Date(shift.fixedAt), language)} ${formatTime(new Date(shift.fixedAt))}`
                          : ''}
                      </span>
                    </span>
                  </li>
                ))}
            </ul>
          ) : null}
        </>
      )}
      {fixing ? (
        <AttendanceFixModal
          shift={fixing === 'new' ? null : fixing}
          day={day}
          employees={employees.data ?? []}
          onClose={() => setFixing(null)}
        />
      ) : null}
    </section>
  )
}
