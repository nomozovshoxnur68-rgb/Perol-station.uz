import {
  CalendarPlus,
  Camera,
  Car,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  LogIn,
  Plus,
  Settings2,
} from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, SectionHead, Skel, Tabs } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useTimeAgo } from '@/features/customer/hooks'
import { Field } from '@/features/panels/components/Field'
import { useLanguage } from '@/i18n/useLanguage'
import { seriesColor } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import {
  addDays,
  dateFromKey,
  formatDayMonth,
  formatLongDate,
  formatShortWeekday,
  formatTime,
  getTashkentDayRange,
  toDateKey,
  weekStartKey,
} from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { AttendanceTab, SourceTag } from './Attendance'
import { Avatar } from './Avatar'
import { dayKeys, shiftDay, sumActivities } from './calc'
import './jamoa.css'
import { MyShift } from './MyShift'
import { PlanModal, QuickShiftModal, TemplatesModal, WatchModal } from './PlanModals'
import { useCopyWeek, useEmployees, useShiftBoard, useStartShift, useWorkLogs } from './queries'
import { ShiftDrawer } from './ShiftDrawer'
import { ShiftLine, StateBadge } from './ShiftLine'
import { shiftHours, useMinutesText, usePositionText } from './texts'
import {
  POSTS,
  type Employee,
  type Post,
  type Shift,
  type ShiftBoard,
  type ShiftTemplate,
} from './types'
import { ActivityBars, WorkLogList } from './WorkLog'

type Tab = 'now' | 'attendance' | 'plan' | 'journal'

const colorOf = (shift: Shift, templates: readonly ShiftTemplate[]) => {
  const template = templates.find((item) => item.id === shift.templateId)
  return template ? seriesColor(template.colorSlot) : 'var(--faint)'
}

// ── Kun sxemasi ─────────────────────────────────────────────────────────────

/** Bir kunlik lenta: reja — och, haqiqiy ish vaqti — to'q. Chiziq — hozir */
function DayTimeline({
  board,
  day,
  onOpen,
}: {
  board: ShiftBoard
  day: string
  onOpen: (id: string) => void
}) {
  const { t } = useTranslation()
  const now = useNow()
  const range = getTashkentDayRange(dateFromKey(day))
  const from = new Date(range.start).getTime()
  const length = new Date(range.end).getTime() - from
  const at = (time: number) => Math.min(100, Math.max(0, ((time - from) / length) * 100))
  const bar = (begin: string, finish: string | null): CSSProperties => {
    const left = at(new Date(begin).getTime())
    const right = at(finish ? new Date(finish).getTime() : now.getTime())
    return { left: `${left}%`, width: `${Math.max(0.6, right - left)}%` }
  }
  const shifts = board.shifts.filter((shift) => shift.state !== 'cancelled')
  const current = now.getTime()
  return (
    <div className="jm-day" role="list" aria-label={t('team.day.title')}>
      <div className="jm-day-hours" aria-hidden="true">
        {[0, 3, 6, 9, 12, 15, 18, 21, 24].map((hour) => (
          <span key={hour} style={{ left: `${(hour / 24) * 100}%` }}>
            {String(hour).padStart(2, '0')}
          </span>
        ))}
      </div>
      {shifts.map((shift) => (
        <div
          key={shift.id}
          role="listitem"
          style={{ '--k': colorOf(shift, board.templates) } as CSSProperties}
        >
          <button type="button" className="jm-day-name" onClick={() => onOpen(shift.id)}>
            <strong>{shift.employee}</strong>
            <span className="muted sm">
              {t(`team.post.${shift.post}`)} · {shiftHours(shift)}
            </span>
          </button>
          <span className="jm-day-track">
            {shift.scheduledStart ? (
              <i
                className={cn('plan', shift.state === 'absent' && 'bad')}
                style={bar(shift.scheduledStart, shift.scheduledEnd)}
              />
            ) : null}
            {shift.openedAt ? (
              <i className="real" style={bar(shift.openedAt, shift.closedAt)} />
            ) : null}
            {current >= from && current < from + length ? (
              <b style={{ left: `${at(current)}%` }} />
            ) : null}
          </span>
        </div>
      ))}
    </div>
  )
}

function DutyCard({ shift, onOpen }: { shift: Shift; onOpen: () => void }) {
  const { t } = useTranslation()
  const minutesText = useMinutesText()
  const top = shift.work?.[0]
  const now = useNow().getTime()
  // Smenaning necha foizi o'tdi (jadvaldagi vaqt bo'yicha)
  const begin = shift.scheduledStart ? new Date(shift.scheduledStart).getTime() : 0
  const finish = shift.scheduledEnd ? new Date(shift.scheduledEnd).getTime() : 0
  const passed =
    finish > begin
      ? Math.min(100, Math.max(0, Math.round(((now - begin) / (finish - begin)) * 100)))
      : null
  const facts = [
    shift.openedAt ? null : shiftHours(shift),
    shift.hours !== null ? t('team.shift.hoursShort', { n: formatNumber(shift.hours, 1) }) : null,
    shift.scheduledEnd
      ? t('team.shift.until', { time: formatTime(new Date(shift.scheduledEnd)) })
      : null,
  ].filter(Boolean)
  return (
    <button type="button" className="card jm-duty" onClick={onOpen}>
      <Avatar employeeId={shift.employeeId} name={shift.employee} />
      <span>
        <strong>{shift.employee}</strong>
        <span className="muted sm">{t(`team.post.${shift.post}`)}</span>
      </span>
      <StateBadge state={shift.state} />
      <span className="jm-duty-facts">
        {shift.openedAt ? (
          <span>
            <Clock aria-hidden="true" />
            {t('team.strip.since', { time: formatTime(new Date(shift.openedAt)) })}
            <SourceTag source={shift.openSource} />
          </span>
        ) : null}
        {passed !== null ? (
          <span className="jm-duty-bar" aria-hidden="true">
            <i style={{ width: `${passed}%` }} />
          </span>
        ) : null}
        {facts.length > 0 ? <span>{facts.join(' · ')}</span> : null}
        {shift.lateMinutes ? (
          <span className="jm-late">
            {t('team.shift.lateBy', { time: minutesText(shift.lateMinutes) })}
          </span>
        ) : null}
        {shift.cars !== null && shift.carsSource ? (
          <span title={t(`team.cars.hint.${shift.carsSource}`)}>
            <Car aria-hidden="true" />
            {t('team.cars.served', { n: formatNumber(shift.cars) })}
          </span>
        ) : null}
        {shift.salesAmount + shift.incomeAmount > 0 ? (
          <span className="num">
            {t('team.shift.sold', { amount: formatNumber(shift.salesAmount + shift.incomeAmount) })}
          </span>
        ) : null}
        {top ? (
          <span>
            <Camera aria-hidden="true" />
            {t(`team.activity.${top.activity}`)} · {minutesText(top.minutes)}
          </span>
        ) : null}
      </span>
    </button>
  )
}

/** Rejada bo'lmagan odamni ishga qo'yish (kimdir o'rniga chiqdi) */
function StartModal({
  employees,
  busy,
  onClose,
}: {
  employees: readonly Employee[]
  busy: ReadonlySet<string>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const start = useStartShift()
  const free = employees.filter((employee) => !busy.has(employee.id))
  const [employeeId, setEmployeeId] = useState(free[0]?.id ?? '')
  const [post, setPost] = useState<Post | ''>('')
  return (
    <Modal
      open
      onClose={onClose}
      title={t('team.shift.startTitle')}
      sub={t('team.shift.startSub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!employeeId || start.isPending}
            onClick={() =>
              start.mutate(
                { employeeId, post: post || null },
                {
                  onSuccess: () => {
                    toast(t('team.shift.started'))
                    onClose()
                  },
                  onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
                },
              )
            }
          >
            <LogIn aria-hidden="true" />
            {start.isPending ? t('common.loading') : t('team.shift.start')}
          </button>
        </>
      }
    >
      {free.length === 0 ? (
        <p className="muted">{t('team.shift.allBusy')}</p>
      ) : (
        <div className="form-grid">
          <Field label={t('team.col.employee')} span>
            {(id) => (
              <select
                id={id}
                className="field"
                data-autofocus
                value={employeeId}
                onChange={(event) => setEmployeeId(event.target.value)}
              >
                {free.map((employee) => (
                  <option key={employee.id} value={employee.id}>
                    {employee.fullName}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <Field label={t('team.shift.post')} span>
            {(id) => (
              <select
                id={id}
                className="field"
                value={post}
                onChange={(event) => setPost(event.target.value as Post | '')}
              >
                <option value="">{t('team.shift.postAuto')}</option>
                {POSTS.map((value) => (
                  <option key={value} value={value}>
                    {t(`team.post.${value}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
      )}
    </Modal>
  )
}

function NowTab({
  board,
  today,
  onOpen,
}: {
  board: ShiftBoard
  today: string
  onOpen: (id: string) => void
}) {
  const { t } = useTranslation()
  const of = (...states: Shift['state'][]) =>
    board.shifts.filter((shift) => states.includes(shift.state))
  const duty = [...of('now'), ...of('late')]
  const rest = [...of('planned'), ...of('done', 'absent')]
  const stats = [
    { label: t('team.stat.onDuty'), value: of('now').length },
    { label: t('team.stat.waiting'), value: of('planned').length },
    { label: t('team.stat.late'), value: of('late', 'absent').length, bad: true },
    { label: t('team.stat.done'), value: of('done').length },
    {
      label: t('team.stat.cars'),
      value: formatNumber(board.shifts.reduce((total, shift) => total + (shift.cars ?? 0), 0)),
    },
  ]
  return (
    <>
      <MyShift board={board} />
      <div className="ad-grid mini-stats jm-stats">
        {stats.map((item) => (
          <div key={item.label} className="card">
            <div className="stat-label">{item.label}</div>
            <div
              className="stat-value num"
              style={item.bad && Number(item.value) > 0 ? { color: 'var(--bad)' } : undefined}
            >
              {item.value}
            </div>
          </div>
        ))}
      </div>
      {duty.length > 0 ? (
        <div className="jm-duties">
          {duty.map((shift) => (
            <DutyCard key={shift.id} shift={shift} onOpen={() => onOpen(shift.id)} />
          ))}
        </div>
      ) : null}
      <section className="card">
        <SectionHead title={t('team.day.title')} sub={t('team.day.sub')} />
        {board.shifts.length === 0 ? (
          <p className="muted">{t('team.day.empty')}</p>
        ) : (
          <DayTimeline board={board} day={today} onOpen={onOpen} />
        )}
      </section>
      {rest.length > 0 ? (
        <section className="card">
          <SectionHead title={t('team.day.rest')} />
          <ul className="jm-lines">
            {rest.map((shift) => (
              <ShiftLine key={shift.id} shift={shift} onOpen={() => onOpen(shift.id)} />
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}

// ── Haftalik jadval ─────────────────────────────────────────────────────────

function PlanTab({
  week,
  onWeek,
  board,
  employees,
  today,
  onOpen,
}: {
  week: string
  onWeek: (week: string) => void
  board: ShiftBoard
  employees: readonly Employee[]
  today: string
  onOpen: (id: string) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const profile = useCurrentProfile()
  const positionText = usePositionText()
  const copy = useCopyWeek()
  const canPlan = can(profile, 'shifts', 'create')
  const canEdit = can(profile, 'shifts', 'edit')
  const [planning, setPlanning] = useState(false)
  const [editTemplates, setEditTemplates] = useState(false)
  const [quick, setQuick] = useState<{ employee: Employee; day: string } | null>(null)
  const days = dayKeys(week, 7)
  const templates = board.templates.filter((template) => template.isActive)
  const move = (count: number) => onWeek(toDateKey(addDays(dateFromKey(week), count * 7)))

  const cells = new Map<string, Shift[]>()
  for (const shift of board.shifts) {
    const key = `${shift.employeeId} ${shiftDay(shift) ?? ''}`
    cells.set(key, [...(cells.get(key) ?? []), shift])
  }
  // Ro'yxat: ishlayotganlar va shu haftada smenasi bor (ketgan bo'lsa ham) odamlar
  const people: Pick<Employee, 'id' | 'fullName' | 'position' | 'jobTitle'>[] = [
    ...employees.filter(
      (employee) =>
        employee.isActive || board.shifts.some((shift) => shift.employeeId === employee.id),
    ),
  ]
  for (const shift of board.shifts) {
    if (!people.some((person) => person.id === shift.employeeId)) {
      people.push({
        id: shift.employeeId,
        fullName: shift.employee,
        position: shift.position,
        jobTitle: shift.jobTitle,
      })
    }
  }
  const planned = (employeeId: string) =>
    board.shifts
      .filter((shift) => shift.employeeId === employeeId && shift.state !== 'cancelled')
      .reduce(
        (sum, shift) =>
          sum +
          (shift.scheduledStart && shift.scheduledEnd
            ? (new Date(shift.scheduledEnd).getTime() - new Date(shift.scheduledStart).getTime()) /
              3_600_000
            : (shift.hours ?? 0)),
        0,
      )

  return (
    <section className="card">
      <SectionHead
        title={t('team.plan.week', {
          from: formatDayMonth(dateFromKey(week), language),
          to: formatDayMonth(dateFromKey(days[6] ?? week), language),
        })}
        sub={canPlan ? t('team.plan.gridHint') : undefined}
        actions={
          <div className="btn-row">
            <div className="jm-nav">
              <button
                type="button"
                className="btn btn-sm btn-icon"
                onClick={() => move(-1)}
                aria-label={t('team.plan.prevWeek')}
              >
                <ChevronLeft aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onWeek(weekStartKey(dateFromKey(today)))}
              >
                {t('team.plan.thisWeek')}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-icon"
                onClick={() => move(1)}
                aria-label={t('team.plan.nextWeek')}
              >
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
            {canEdit ? (
              <button type="button" className="btn btn-sm" onClick={() => setEditTemplates(true)}>
                <Settings2 aria-hidden="true" />
                {t('team.templates.title')}
              </button>
            ) : null}
            {canPlan ? (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={copy.isPending}
                  onClick={() =>
                    copy.mutate(week, {
                      onSuccess: (result) =>
                        result === null
                          ? toast(t('team.plan.copyEmpty'), true)
                          : toast(
                              t('team.plan.addedSkipped', {
                                added: result.added,
                                skipped: result.skipped,
                              }),
                            ),
                      onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
                    })
                  }
                >
                  <Copy aria-hidden="true" />
                  {copy.isPending ? t('common.loading') : t('team.plan.copy')}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setPlanning(true)}
                  disabled={templates.length === 0 || employees.length === 0}
                >
                  <CalendarPlus aria-hidden="true" />
                  {t('team.plan.title')}
                </button>
              </>
            ) : null}
          </div>
        }
      />
      {people.length === 0 ? (
        <p className="muted">{t('team.plan.noPeople')}</p>
      ) : (
        <div className="table-wrap">
          <table className="jm-week">
            <thead>
              <tr>
                <th scope="col">{t('team.col.employee')}</th>
                {days.map((day) => (
                  <th key={day} scope="col" className={day === today ? 'today' : undefined}>
                    {formatShortWeekday(dateFromKey(day), language)}
                    <small>{formatDayMonth(dateFromKey(day), language)}</small>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {people.map((person) => {
                const employee = employees.find((item) => item.id === person.id && item.isActive)
                return (
                  <tr key={person.id}>
                    <th scope="row">
                      <span className="jm-person">
                        <Avatar employeeId={person.id} name={person.fullName} size="sm" />
                        <span>
                          <strong>{person.fullName}</strong>
                          <span className="muted sm">
                            {positionText(person)} ·{' '}
                            {t('team.shift.hoursShort', { n: formatNumber(planned(person.id), 1) })}
                          </span>
                        </span>
                      </span>
                    </th>
                    {days.map((day) => {
                      const shifts = cells.get(`${person.id} ${day}`) ?? []
                      return (
                        <td key={day} className={day === today ? 'today' : undefined}>
                          {shifts.map((shift) => (
                            <button
                              key={shift.id}
                              type="button"
                              className={cn('jm-chip', shift.state)}
                              style={{ '--k': colorOf(shift, board.templates) } as CSSProperties}
                              onClick={() => onOpen(shift.id)}
                              title={`${t(`team.state.${shift.state}`)} · ${t(`team.post.${shift.post}`)}`}
                            >
                              <span className="num">{shiftHours(shift)}</span>
                              <small>
                                {shift.state === 'planned' || shift.state === 'done'
                                  ? t(`team.post.${shift.post}`)
                                  : t(`team.state.${shift.state}`)}
                              </small>
                            </button>
                          ))}
                          {canPlan && employee && shifts.length === 0 ? (
                            <button
                              type="button"
                              className="jm-add"
                              onClick={() => setQuick({ employee, day })}
                              aria-label={t('team.plan.addFor', {
                                name: person.fullName,
                                day: formatDayMonth(dateFromKey(day), language),
                              })}
                            >
                              <Plus aria-hidden="true" />
                            </button>
                          ) : null}
                        </td>
                      )
                    })}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {templates.length > 0 ? (
        <p className="jm-legend muted sm">
          {templates.map((template) => (
            <span key={template.id}>
              <i className="dot" style={{ background: seriesColor(template.colorSlot) }} />
              {template.name} {template.startsAt}–{template.endsAt}
            </span>
          ))}
        </p>
      ) : null}
      {planning ? (
        <PlanModal
          employees={employees.filter((employee) => employee.isActive)}
          templates={templates}
          from={week > today ? week : today}
          onClose={() => setPlanning(false)}
        />
      ) : null}
      {quick ? (
        <QuickShiftModal {...quick} templates={templates} onClose={() => setQuick(null)} />
      ) : null}
      {editTemplates ? (
        <TemplatesModal templates={board.templates} onClose={() => setEditTemplates(false)} />
      ) : null}
    </section>
  )
}

// ── AI jurnal ───────────────────────────────────────────────────────────────

function JournalTab({ today, onOpen }: { today: string; onOpen: (shift: Shift) => void }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const timeAgo = useTimeAgo()
  const [day, setDay] = useState(today)
  const [person, setPerson] = useState('')
  const [watching, setWatching] = useState(false)
  const range = getTashkentDayRange(dateFromKey(day))
  const logs = useWorkLogs(range)
  // Kechagi tungi smena shu kunda ham davom etadi — ismini topish uchun bir kun oldindan olinadi
  const board = useShiftBoard(toDateKey(addDays(dateFromKey(day), -1)), day)
  const shifts = new Map((board.data?.shifts ?? []).map((shift) => [shift.id, shift]))
  const shiftOf = (id: string | null) => (id ? shifts.get(id) : undefined)
  const people = new Map<string, string>()
  for (const log of logs.data ?? []) {
    const shift = shiftOf(log.shiftId)
    if (shift) people.set(shift.employeeId, shift.employee)
  }
  const shown = (logs.data ?? []).filter(
    (log) => !person || shiftOf(log.shiftId)?.employeeId === person,
  )
  const summary = sumActivities(shown.filter((log) => log.source === 'camera')).filter(
    (item) => item.minutes > 0,
  )
  const cameras = board.data?.cameras ?? []
  const move = (count: number) => setDay(toDateKey(addDays(dateFromKey(day), count)))
  const ofPerson = (board.data?.shifts ?? []).filter(
    (shift) =>
      shift.openedAt !== null &&
      shiftDay(shift) === day &&
      (!person || shift.employeeId === person),
  )

  return (
    <>
      <section className="card">
        <SectionHead
          title={t('team.journal.title')}
          sub={t('team.journal.sub')}
          actions={
            <button type="button" className="btn btn-sm" onClick={() => setWatching(true)}>
              <Camera aria-hidden="true" />
              {t('team.watch.title')}
            </button>
          }
        />
        {cameras.length === 0 && board.data ? (
          <div className="alert info">{t('team.journal.noCameras')}</div>
        ) : (
          <ul className="jm-cameras">
            {cameras.map((camera) => (
              <li key={camera.id} className={camera.connected ? 'ok' : undefined}>
                <Camera aria-hidden="true" />
                <span>
                  <strong>{camera.name}</strong>
                  <span className="muted sm">
                    {t(`team.post.${camera.post}`)} · {t('team.watch.everyN', { n: camera.every })}
                  </span>
                </span>
                <span className="muted sm">
                  {!camera.connected
                    ? t('team.watch.notConnected')
                    : camera.lastWorkAt
                      ? t('team.watch.last', { ago: timeAgo(camera.lastWorkAt) })
                      : t('team.watch.waiting')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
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
        {people.size > 0 ? (
          <select
            className="field"
            aria-label={t('team.col.employee')}
            value={person}
            onChange={(event) => setPerson(event.target.value)}
          >
            <option value="">{t('team.journal.everyone')}</option>
            {[...people].map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        ) : null}
      </div>
      <div className="jm-journal">
        <section className="card">
          <SectionHead title={t('team.log.title')} />
          {logs.isPending ? (
            <Skel height={260} />
          ) : logs.isError ? (
            <div className="alert">{t(`errors.${toAppError(logs.error).code}`)}</div>
          ) : shown.length === 0 ? (
            <p className="muted">{t('team.journal.empty')}</p>
          ) : (
            <WorkLogList
              logs={shown}
              nameOf={(log) => shiftOf(log.shiftId)?.employee ?? t('team.journal.unknown')}
            />
          )}
        </section>
        <div>
          <section className="card">
            <SectionHead title={t('team.log.summary')} sub={t('team.log.summarySub')} />
            {summary.length === 0 ? (
              <p className="muted sm">{t('team.journal.empty')}</p>
            ) : (
              <ActivityBars items={summary} />
            )}
          </section>
          {ofPerson.length > 0 ? (
            <section className="card">
              <SectionHead title={t('team.report.list')} sub={t('team.report.listSub')} />
              <ul className="jm-lines">
                {ofPerson.map((shift) => (
                  <li key={shift.id}>
                    <span>
                      <button type="button" className="link-btn" onClick={() => onOpen(shift)}>
                        {shift.employee}
                      </button>
                      <span className="muted sm">{shiftHours(shift)}</span>
                    </span>
                    <span className={cn('badge', shift.hasReport && 'badge-ok')}>
                      {t(shift.hasReport ? 'team.report.has' : 'team.report.hasNot')}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
      {watching ? <WatchModal onClose={() => setWatching(false)} /> : null}
    </>
  )
}

/** Smenalar: hozir kim ishlayapti, haftalik jadval va AI kamera jurnali */
export function ShiftsPage({ admin = false }: { admin?: boolean }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const today = toDateKey(useNow())
  const canEdit = can(profile, 'shifts', 'edit')
  // Davomat: kim qachon keldi-ketdi — rahbar va hammasini ko'radigan xodim uchun
  const seesAttendance = canEdit || can(profile, 'shifts', 'all')
  const [tab, setTab] = useState<Tab>(() => {
    const asked = new URLSearchParams(window.location.search).get('tab')
    if (asked === 'plan') return 'plan'
    return asked === 'attendance' && seesAttendance ? 'attendance' : 'now'
  })
  const [week, setWeek] = useState(() => weekStartKey(dateFromKey(today)))
  const board = useShiftBoard(today, today)
  const weekBoard = useShiftBoard(week, toDateKey(addDays(dateFromKey(week), 6)), tab === 'plan')
  const employees = useEmployees()
  const [openId, setOpenId] = useState<string | null>(null)
  // Jurnaldan ochilgan smena boshqa kunniki bo'lishi mumkin
  const [other, setOther] = useState<Shift | null>(null)
  const [starting, setStarting] = useState(false)
  const opened =
    board.data?.shifts.find((shift) => shift.id === openId) ??
    weekBoard.data?.shifts.find((shift) => shift.id === openId) ??
    (other?.id === openId ? other : null)
  const people = (employees.data ?? []).filter((employee) => employee.isActive)
  const current = tab === 'plan' ? weekBoard : board

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c3)' } as CSSProperties}>
          <div className="res-ico">
            <Clock aria-hidden="true" />
          </div>
          <div>
            {admin ? <div className="eyebrow">{t('admin.title')}</div> : null}
            <h1>{t('nav.shifts')}</h1>
            <p>{t('team.shiftsSub')}</p>
          </div>
        </div>
        {canEdit ? (
          <button type="button" className="btn btn-primary" onClick={() => setStarting(true)}>
            <LogIn aria-hidden="true" />
            {t('team.shift.startTitle')}
          </button>
        ) : null}
      </div>
      <Tabs<Tab>
        label={t('nav.shifts')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'now', label: t('team.tabs.now') },
          ...(seesAttendance
            ? [{ value: 'attendance' as const, label: t('team.tabs.attendance') }]
            : []),
          { value: 'plan', label: t('team.tabs.plan') },
          ...(canEdit ? [{ value: 'journal' as const, label: t('team.tabs.journal') }] : []),
        ]}
      />
      {tab === 'attendance' && seesAttendance ? (
        <AttendanceTab
          today={today}
          onOpen={(shift) => {
            setOther(shift)
            setOpenId(shift.id)
          }}
        />
      ) : tab === 'journal' && canEdit ? (
        <JournalTab
          today={today}
          onOpen={(shift) => {
            setOther(shift)
            setOpenId(shift.id)
          }}
        />
      ) : current.isPending ? (
        <Skel height={380} />
      ) : current.isError ? (
        <div className="alert">{t(`errors.${toAppError(current.error).code}`)}</div>
      ) : tab === 'plan' ? (
        <PlanTab
          week={week}
          onWeek={setWeek}
          board={current.data}
          employees={employees.data ?? []}
          today={today}
          onOpen={setOpenId}
        />
      ) : (
        <NowTab board={current.data} today={today} onOpen={setOpenId} />
      )}
      {opened ? <ShiftDrawer shift={opened} onClose={() => setOpenId(null)} /> : null}
      {starting ? (
        <StartModal
          employees={people}
          busy={
            new Set(
              (board.data?.shifts ?? [])
                .filter((shift) => shift.state === 'now')
                .map((shift) => shift.employeeId),
            )
          }
          onClose={() => setStarting(false)}
        />
      ) : null}
    </div>
  )
}
