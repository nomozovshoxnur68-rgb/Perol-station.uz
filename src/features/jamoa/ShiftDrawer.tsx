import { Ban, LogIn, LogOut, Pencil, PencilLine, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CloseButton, ConfirmModal, Drawer, Modal, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { Field } from '@/features/panels/components/Field'
import { useLanguage } from '@/i18n/useLanguage'
import {
  dateFromKey,
  formatDateTime,
  formatLongDate,
  formatTime,
  fromTashkentInputValue,
  toTashkentInputValue,
} from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { useNow } from '@/lib/useNow'
import { formatNumber } from '@/lib/format'
import { AttendanceFixModal } from './Attendance'
import { breakNow, canFixTimes } from './calc'
import { Avatar } from './Avatar'
import { shiftDay, sumActivities } from './calc'
import { FinishModal } from './MyShift'
import {
  useCancelShift,
  useDeleteShift,
  useShiftReport,
  useStartShift,
  useUpdateShift,
  useWorkLogs,
  useWriteShiftReport,
} from './queries'
import { StateBadge } from './ShiftLine'
import { shiftHours, useMinutesText, usePositionText } from './texts'
import { POSTS, type Post, type Shift } from './types'
import { ActivityBars, WorkLogList, WorkNoteForm } from './WorkLog'

type TimeKey = 'scheduledStart' | 'scheduledEnd'
const toInput = (iso: string | null) => (iso ? toTashkentInputValue(new Date(iso)) : '')

/** Smenaning rejasi, joyi va izohi. Kelish-ketish vaqti — alohida, sabab bilan (AttendanceFixModal) */
function ShiftEditModal({ shift, onClose }: { shift: Shift; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const update = useUpdateShift()
  const [post, setPost] = useState<Post>(shift.post)
  const [times, setTimes] = useState<Record<TimeKey, string>>({
    scheduledStart: toInput(shift.scheduledStart),
    scheduledEnd: toInput(shift.scheduledEnd),
  })
  const [notes, setNotes] = useState(shift.notes ?? '')
  const [shown, setShown] = useState(false)

  // Rejasiz ochilgan smenada reja maydoni chiqmaydi
  const fields = (
    [
      { key: 'scheduledStart', label: t('team.shift.planStart'), after: null },
      { key: 'scheduledEnd', label: t('team.shift.planEnd'), after: 'scheduledStart' },
    ] as { key: TimeKey; label: string; after: TimeKey | null }[]
  ).filter((field) => shift[field.key] !== null)
  const errorOf = (field: (typeof fields)[number]) => {
    const value = times[field.key]
    if (!fromTashkentInputValue(value)) return t('validation.required')
    if (field.after && value <= times[field.after]) return t('team.shift.endBeforeStart')
    return null
  }
  // Tegilmagan vaqtning soniyalari ham o'zgarmasin
  const toIso = (key: TimeKey) =>
    times[key] === toInput(shift[key])
      ? shift[key]
      : (fromTashkentInputValue(times[key])?.toISOString() ?? null)

  function submit() {
    setShown(true)
    if (fields.some((field) => errorOf(field))) return
    update.mutate(
      {
        id: shift.id,
        input: {
          post,
          scheduledStart: toIso('scheduledStart'),
          scheduledEnd: toIso('scheduledEnd'),
          notes: notes.trim() || null,
        },
      },
      {
        onSuccess: () => {
          toast(t('admin.crud.updated'))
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
      title={t('team.shift.editTitle')}
      sub={shift.employee}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={update.isPending}
          >
            {update.isPending ? t('common.loading') : t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        {shift.openedAt ? <p className="span2 muted sm">{t('team.att.editHint')}</p> : null}
        {fields.map((field) => (
          <Field key={field.key} label={field.label} error={shown ? errorOf(field) : null}>
            {(id) => (
              <input
                id={id}
                type="datetime-local"
                className="field"
                value={times[field.key]}
                onChange={(event) =>
                  setTimes((old) => ({ ...old, [field.key]: event.target.value }))
                }
              />
            )}
          </Field>
        ))}
        <Field label={t('team.shift.post')} span>
          {(id) => (
            <select
              id={id}
              className="field"
              value={post}
              onChange={(event) => setPost(event.target.value as Post)}
            >
              {POSTS.map((value) => (
                <option key={value} value={value}>
                  {t(`team.post.${value}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('team.form.notes')} span>
          {(id) => (
            <textarea
              id={id}
              className="field"
              rows={2}
              maxLength={500}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          )}
        </Field>
      </div>
    </Modal>
  )
}

/** Claude yozgan qisqa hisobot: nima qilindi, nimaga e'tibor kerak */
function Report({ shift, canWrite }: { shift: Shift; canWrite: boolean }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const report = useShiftReport(shift.id)
  const write = useWriteShiftReport()
  const text = report.data?.[language === 'ru' ? 'ru' : 'uz']
  if (!text && !canWrite) return null

  function run() {
    write.mutate(shift.id, {
      onSuccess: (result) =>
        result.ok ? toast(t('team.report.ready')) : toast(t(`aiTask.${result.error}`), true),
      onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
    })
  }

  return (
    <section className="jm-report">
      <div className="jm-sub-head">
        <h4>
          <Sparkles aria-hidden="true" />
          {t('team.report.title')}
        </h4>
        {canWrite ? (
          <button type="button" className="btn btn-sm" onClick={run} disabled={write.isPending}>
            {write.isPending
              ? t('team.report.writing')
              : t(text ? 'team.report.again' : 'team.report.write')}
          </button>
        ) : null}
      </div>
      {report.isPending ? (
        <Skel height={70} />
      ) : text && report.data ? (
        <>
          <strong>{text.title}</strong>
          <p>{text.summary}</p>
          {(['done', 'attention'] as const).map((part) =>
            text[part].length > 0 ? (
              <div key={part}>
                <h5>{t(`team.report.${part}`)}</h5>
                <ul>
                  {text[part].map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ) : null,
          )}
          <p className="muted sm">
            {t('team.report.at', {
              time: formatDateTime(new Date(report.data.createdAt), language),
            })}
          </p>
        </>
      ) : (
        <p className="muted sm">{t('team.report.empty')}</p>
      )}
    </section>
  )
}

const span = (from: string | null, to: string | null) =>
  from ? `${formatTime(new Date(from))}–${to ? formatTime(new Date(to)) : '…'}` : null

/** Bitta smena: kim, qachon, nima qildi. Boshlash/tugatish, ish jurnali va AI hisoboti */
export function ShiftDrawer({ shift, onClose }: { shift: Shift; onClose: () => void }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const profile = useCurrentProfile()
  const minutesText = useMinutesText()
  const positionText = usePositionText()
  const now = useNow()
  const canEdit = can(profile, 'shifts', 'edit')
  // Jurnalni rahbar va xodimning o'zi ko'radi
  const seesWork = canEdit || shift.mine
  const started = shift.openedAt !== null
  const logs = useWorkLogs({ shiftId: shift.id }, started && seesWork)
  const start = useStartShift()
  const cancel = useCancelShift()
  const remove = useDeleteShift()
  const [finishing, setFinishing] = useState(false)
  const [editing, setEditing] = useState(false)
  const [fixing, setFixing] = useState(false)
  const [confirm, setConfirm] = useState<'cancel' | 'delete' | null>(null)
  const day = shiftDay(shift)
  const waiting = shift.state === 'planned' || shift.state === 'late'
  const camera = sumActivities((logs.data ?? []).filter((log) => log.source === 'camera')).filter(
    (item) => item.minutes > 0,
  )
  const fail = (error: Error) => toast(t(`errors.${toAppError(error).code}`), true)

  const facts: [string, string][] = [
    [t('team.shift.post'), t(`team.post.${shift.post}`)],
    [
      t('team.shift.plan'),
      span(shift.scheduledStart, shift.scheduledEnd) ?? t('team.shift.noPlan'),
    ],
    [t('team.shift.actual'), span(shift.openedAt, shift.closedAt) ?? '—'],
    [t('team.shift.worked'), shift.hours === null ? '—' : minutesText(shift.hours * 60)],
    ...(shift.breakMinutes > 0 || shift.breakStartedAt
      ? ([[t('team.att.break'), minutesText(breakNow(shift, now))]] as [string, string][])
      : []),
    ...(shift.overtimeHours
      ? ([[t('team.att.overtimeTitle'), minutesText(shift.overtimeHours * 60)]] as [
          string,
          string,
        ][])
      : []),
    [
      t('team.shift.sales'),
      shift.salesCount > 0
        ? `${formatNumber(shift.salesAmount)} · ${t('team.shift.salesCount', { n: shift.salesCount })}`
        : '—',
    ],
    [t('team.shift.income'), shift.incomeAmount > 0 ? formatNumber(shift.incomeAmount) : '—'],
  ]

  return (
    <Drawer open onClose={onClose} label={`${shift.employee}, ${shiftHours(shift)}`}>
      <div className="drawer-head">
        <Avatar employeeId={shift.employeeId} name={shift.employee} size="lg" />
        <div className="fill">
          <h2>{shift.employee}</h2>
          <div className="muted sm">
            {positionText(shift)}
            {day ? ` · ${formatLongDate(dateFromKey(day), language)}` : ''}
          </div>
        </div>
        <StateBadge state={shift.state} />
        <CloseButton onClick={onClose} />
      </div>

      <div className="btn-row jm-drawer-actions">
        {waiting && seesWork ? (
          <button
            type="button"
            className="btn btn-sm btn-primary"
            disabled={start.isPending}
            onClick={() =>
              start.mutate(
                { employeeId: shift.mine ? null : shift.employeeId, post: shift.post },
                { onSuccess: () => toast(t('team.shift.started')), onError: fail },
              )
            }
          >
            <LogIn aria-hidden="true" />
            {t('team.shift.start')}
          </button>
        ) : null}
        {shift.state === 'now' && seesWork ? (
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => setFinishing(true)}
          >
            <LogOut aria-hidden="true" />
            {t('team.shift.finish')}
          </button>
        ) : null}
        {canEdit && canFixTimes(shift) ? (
          <button type="button" className="btn btn-sm" onClick={() => setFixing(true)}>
            <PencilLine aria-hidden="true" />
            {t('team.att.fixTime')}
          </button>
        ) : null}
        {canEdit && shift.state !== 'cancelled' ? (
          <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
            <Pencil aria-hidden="true" />
            {t('common.edit')}
          </button>
        ) : null}
        {canEdit && (waiting || shift.state === 'absent') ? (
          <button type="button" className="btn btn-sm" onClick={() => setConfirm('cancel')}>
            <Ban aria-hidden="true" />
            {t('team.shift.cancel')}
          </button>
        ) : null}
        {can(profile, 'shifts', 'delete') ? (
          <button
            type="button"
            className="btn btn-sm btn-danger"
            onClick={() => setConfirm('delete')}
          >
            <Trash2 aria-hidden="true" />
            {t('common.delete')}
          </button>
        ) : null}
      </div>

      {shift.lateMinutes ? (
        <div className="alert warn">
          {t('team.shift.lateBy', { time: minutesText(shift.lateMinutes) })}
        </div>
      ) : null}
      {shift.fixedAt ? (
        <div className="alert info">
          <ShieldCheck aria-hidden="true" />
          {t('team.att.fixedBy', {
            name: shift.fixedBy ?? '—',
            reason: shift.fixReason ?? t('team.att.noReason'),
          })}
        </div>
      ) : null}
      {shift.closeSource === 'auto' ? (
        <div className="alert warn">{t('team.att.sourceHint.auto')}</div>
      ) : null}
      <div className="kv">
        {facts.map(([name, value]) => (
          <div key={name}>
            <small>{name}</small>
            <b>{value}</b>
          </div>
        ))}
      </div>
      {shift.notes ? <p className="jm-notes">{shift.notes}</p> : null}

      {started && seesWork ? (
        <>
          <Report shift={shift} canWrite={canEdit} />
          {camera.length > 0 ? (
            <section className="jm-block">
              <h4>{t('team.log.summary')}</h4>
              <ActivityBars items={camera} />
            </section>
          ) : null}
          <section className="jm-block">
            <h4>{t('team.log.title')}</h4>
            <WorkNoteForm shiftId={shift.id} />
            {logs.isPending ? (
              <Skel height={160} />
            ) : logs.isError ? (
              <div className="alert">{t(`errors.${toAppError(logs.error).code}`)}</div>
            ) : logs.data.length === 0 ? (
              <p className="muted sm">{t('team.log.empty')}</p>
            ) : (
              <WorkLogList logs={logs.data} />
            )}
          </section>
        </>
      ) : null}

      {finishing ? (
        <FinishModal shiftId={shift.id} name={shift.employee} onClose={() => setFinishing(false)} />
      ) : null}
      {editing ? <ShiftEditModal shift={shift} onClose={() => setEditing(false)} /> : null}
      {fixing ? <AttendanceFixModal shift={shift} onClose={() => setFixing(false)} /> : null}
      <ConfirmModal
        open={confirm !== null}
        title={t(confirm === 'delete' ? 'team.shift.deleteTitle' : 'team.shift.cancelTitle')}
        body={t(confirm === 'delete' ? 'team.shift.deleteBody' : 'team.shift.cancelBody', {
          name: shift.employee,
          hours: shiftHours(shift),
        })}
        confirmLabel={t(confirm === 'delete' ? 'common.delete' : 'team.shift.cancel')}
        danger
        pending={cancel.isPending || remove.isPending}
        onClose={() => setConfirm(null)}
        onConfirm={() =>
          (confirm === 'delete' ? remove : cancel).mutate(shift.id, {
            onSuccess: () => {
              toast(t(confirm === 'delete' ? 'admin.crud.deleted' : 'team.shift.cancelled'))
              onClose()
            },
            onError: (error) => {
              setConfirm(null)
              fail(error)
            },
          })
        }
      />
    </Drawer>
  )
}
