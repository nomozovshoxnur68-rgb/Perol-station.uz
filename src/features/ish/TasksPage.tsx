import { Bot, ClipboardCheck, Plus, Siren } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { ROLE_WORK } from '@/app/navigation'
import { ConfirmModal, Modal, Skel, Tabs } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { Field } from '@/features/panels/components/Field'
import { useLanguage } from '@/i18n/useLanguage'
import { dateFromKey, formatDayMonth } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { cn } from '@/lib/cn'
import type { AppRole } from '@/types/database'
import { PHASES, ROLE_DUTIES } from './duties'
import './ish.css'
import { useDeleteTask, useSaveTask, useTasksPanel } from './queries'
import { TASK_REPEATS, type TaskRepeat, type TaskRow, type TasksPanel } from './types'

type View = 'tasks' | 'roles'
const STAFF_ROLES = ['cashier', 'operator', 'manager', 'accountant', 'owner'] as const
type StaffRole = (typeof STAFF_ROLES)[number]

/**
 * Vazifalar: rahbar xodimga yoki butun lavozimga ish beradi (bir marta, har kuni, har hafta);
 * xodim uni bosh sahifada belgilaydi. "Kim nima qiladi" — har bir lavozimning kunlik
 * ishlari va qaysi sahifalardan foydalanishi.
 */
export function TasksPage() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const panel = useTasksPanel()
  const canCreate = can(profile, 'tasks', 'create')
  const canEdit = can(profile, 'tasks', 'edit')
  const [view, setView] = useState<View>(canCreate ? 'tasks' : 'roles')
  const [editing, setEditing] = useState<{ task: TaskRow | null } | null>(() =>
    canCreate && new URLSearchParams(window.location.search).get('new') ? { task: null } : null,
  )

  return (
    <div className="view ish">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c2)' } as CSSProperties}>
          <div className="res-ico">
            <ClipboardCheck aria-hidden="true" />
          </div>
          <div>
            <h1>{t('tasks.title')}</h1>
            <p>{t('tasks.sub')}</p>
          </div>
        </div>
        {canCreate ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setEditing({ task: null })}
          >
            <Plus aria-hidden="true" />
            {t('tasks.add')}
          </button>
        ) : null}
      </div>

      <Tabs
        label={t('tasks.title')}
        value={view}
        onChange={setView}
        options={[
          { value: 'tasks', label: t('tasks.tabs.tasks'), count: panel.data?.tasks.length },
          { value: 'roles', label: t('tasks.tabs.roles') },
        ]}
      />
      <div style={{ marginTop: 14 }}>
        {view === 'roles' ? (
          <RolesView />
        ) : panel.isPending ? (
          <Skel height={280} />
        ) : panel.isError ? (
          <div className="alert warn" role="alert">
            {t(`errors.${toAppError(panel.error).code}`)}
          </div>
        ) : (
          <TaskTable panel={panel.data} canEdit={canEdit} onEdit={(task) => setEditing({ task })} />
        )}
      </div>

      {editing && panel.data ? (
        <TaskModal
          task={editing.task}
          panel={panel.data}
          canDelete={can(profile, 'tasks', 'delete')}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  )
}

function TaskTable({
  panel,
  canEdit,
  onEdit,
}: {
  panel: TasksPanel
  canEdit: boolean
  onEdit: (task: TaskRow) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const weekDays = t('tasks.weekDays', { returnObjects: true }) as string[]
  if (panel.tasks.length === 0) return <div className="card empty">{t('tasks.empty')}</div>
  return (
    <div className="card">
      <div className="table-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>{t('tasks.col.task')}</th>
              <th>{t('tasks.col.who')}</th>
              <th>{t('tasks.col.when')}</th>
              <th>{t('tasks.col.today')}</th>
              <th className="right">{t('tasks.col.week')}</th>
            </tr>
          </thead>
          <tbody>
            {panel.tasks.map((task) => (
              <tr key={task.id} className={task.isActive ? undefined : 'muted'}>
                <td>
                  {canEdit ? (
                    <button
                      type="button"
                      className="link-btn ish-row-main"
                      onClick={() => onEdit(task)}
                    >
                      <strong>
                        {task.urgent ? <Siren aria-label={t('work.tasks.urgent')} /> : null}
                        {task.title}
                      </strong>
                      {task.note ? <small>{task.note}</small> : null}
                    </button>
                  ) : (
                    <span className="ish-row-main">
                      <strong>{task.title}</strong>
                      {task.note ? <small>{task.note}</small> : null}
                    </span>
                  )}
                </td>
                <td>
                  {task.person ?? (task.role ? t(`roles.${task.role}`) : t('tasks.everyone'))}
                </td>
                <td>
                  {task.repeat === 'once'
                    ? formatDayMonth(dateFromKey(task.dueOn), language)
                    : task.repeat === 'week' && task.weekDay
                      ? t('tasks.everyWeekDay', { day: weekDays[task.weekDay - 1] ?? '' })
                      : t(`work.repeat.${task.repeat}`)}
                  {task.isActive ? null : (
                    <span className="badge badge-warn"> {t('tasks.paused')}</span>
                  )}
                </td>
                <td>
                  {!task.dueToday ? (
                    <span className="muted">—</span>
                  ) : task.doneAt ? (
                    <span className="badge badge-ok">{t('work.status.done')}</span>
                  ) : (
                    <span className="badge badge-warn">{t('work.status.todo')}</span>
                  )}
                </td>
                <td className="right ish-money">{task.doneWeek}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function TaskModal({
  task,
  panel,
  canDelete,
  onClose,
}: {
  task: TaskRow | null
  panel: TasksPanel
  canDelete: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveTask()
  const remove = useDeleteTask()
  const weekDays = t('tasks.weekDays', { returnObjects: true }) as string[]
  const [title, setTitle] = useState(task?.title ?? '')
  const [note, setNote] = useState(task?.note ?? '')
  const [who, setWho] = useState(
    task?.profileId ? `p:${task.profileId}` : task?.role ? `r:${task.role}` : 'all',
  )
  const [repeat, setRepeat] = useState<TaskRepeat>(task?.repeat ?? 'day')
  const [weekDay, setWeekDay] = useState(task?.weekDay ?? 1)
  const [dueOn, setDueOn] = useState(task?.dueOn ?? panel.today)
  const [urgent, setUrgent] = useState(task?.urgent ?? false)
  const [isActive, setIsActive] = useState(task?.isActive ?? true)
  const [shown, setShown] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const error = title.trim().length < 3 ? t('tasks.form.titleRequired') : null

  function submit() {
    setShown(true)
    if (error) return
    save.mutate(
      {
        id: task?.id ?? null,
        title,
        note,
        role: who.startsWith('r:') ? (who.slice(2) as StaffRole) : null,
        profileId: who.startsWith('p:') ? who.slice(2) : null,
        repeat,
        weekDay: repeat === 'week' ? weekDay : null,
        dueOn,
        urgent,
        isActive,
      },
      {
        onSuccess: () => {
          toast(t('tasks.form.saved'))
          onClose()
        },
        onError: (failure) => toast(t(`errors.${toAppError(failure).code}`), true),
      },
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t(task ? 'tasks.form.editTitle' : 'tasks.form.newTitle')}
      footer={
        <>
          {task && canDelete ? (
            <button type="button" className="btn btn-danger" onClick={() => setConfirm(true)}>
              {t('common.delete')}
            </button>
          ) : null}
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={save.isPending}
          >
            {save.isPending ? t('common.loading') : t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label={t('tasks.form.title')} required error={shown ? error : null} span>
          {(id) => (
            <input
              id={id}
              className="field"
              value={title}
              maxLength={160}
              autoFocus
              placeholder={t('tasks.form.titlePlaceholder')}
              onChange={(event) => setTitle(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('tasks.form.note')} span>
          {(id) => (
            <textarea
              id={id}
              className="field"
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('tasks.form.who')} span>
          {(id) => (
            <select
              id={id}
              className="field"
              value={who}
              onChange={(event) => setWho(event.target.value)}
            >
              <option value="all">{t('tasks.everyone')}</option>
              <optgroup label={t('tasks.form.byRole')}>
                {STAFF_ROLES.map((role) => (
                  <option key={role} value={`r:${role}`}>
                    {t('tasks.form.allOf', { role: t(`roles.${role}`) })}
                  </option>
                ))}
              </optgroup>
              {panel.people.length > 0 ? (
                <optgroup label={t('tasks.form.byPerson')}>
                  {panel.people.map((person) => (
                    <option key={person.id} value={`p:${person.id}`}>
                      {person.name} — {t(`roles.${person.role}`)}
                    </option>
                  ))}
                </optgroup>
              ) : null}
            </select>
          )}
        </Field>
        <Field label={t('tasks.form.repeat')}>
          {(id) => (
            <select
              id={id}
              className="field"
              value={repeat}
              onChange={(event) => setRepeat(event.target.value as TaskRepeat)}
            >
              {TASK_REPEATS.map((item) => (
                <option key={item} value={item}>
                  {t(`work.repeat.${item}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        {repeat === 'week' ? (
          <Field label={t('tasks.form.weekDay')}>
            {(id) => (
              <select
                id={id}
                className="field"
                value={weekDay}
                onChange={(event) => setWeekDay(Number(event.target.value))}
              >
                {weekDays.map((day, index) => (
                  <option key={day} value={index + 1}>
                    {day}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : (
          <Field label={t(repeat === 'once' ? 'tasks.form.dueOn' : 'tasks.form.from')}>
            {(id) => (
              <input
                id={id}
                className="field"
                type="date"
                value={dueOn}
                onChange={(event) => setDueOn(event.target.value || panel.today)}
              />
            )}
          </Field>
        )}
        <label className="check span2">
          <input
            type="checkbox"
            checked={urgent}
            onChange={(event) => setUrgent(event.target.checked)}
          />
          {t('tasks.form.urgent')}
        </label>
        {task ? (
          <label className="check span2">
            <input
              type="checkbox"
              checked={isActive}
              onChange={(event) => setIsActive(event.target.checked)}
            />
            {t('tasks.form.active')}
          </label>
        ) : null}
      </div>
      <ConfirmModal
        open={confirm}
        title={t('tasks.form.deleteTitle')}
        body={t('tasks.form.deleteText', { title: task?.title ?? '' })}
        confirmLabel={t('common.delete')}
        danger
        pending={remove.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={() =>
          task &&
          remove.mutate(task.id, {
            onSuccess: () => {
              toast(t('tasks.form.deleted'))
              onClose()
            },
            onError: (failure) => {
              setConfirm(false)
              toast(t(`errors.${toAppError(failure).code}`), true)
            },
          })
        }
      />
    </Modal>
  )
}

/** Kim nima qiladi: har lavozimning kunlik ishlari va asosiy sahifalari */
function RolesView() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const roles: readonly AppRole[] =
    profile.role === 'admin' ? [...STAFF_ROLES, 'admin'] : STAFF_ROLES
  // O'z lavozimi birinchi
  const order = roles.includes(profile.role)
    ? [profile.role, ...roles.filter((role) => role !== profile.role)]
    : roles
  return (
    <div className="ish-roles">
      {order.map((role) => (
        <section key={role} className={cn('card', role === profile.role && 'ish-setup')}>
          <div className="section-title">
            {t(`roles.${role}`)}
            {role === profile.role ? (
              <span className="badge badge-own"> {t('tasks.you')}</span>
            ) : null}
          </div>
          <div className="muted sm">{t(`tasks.roleAbout.${role}`)}</div>
          {PHASES.map((phase) => {
            const duties = ROLE_DUTIES[role].filter((duty) => duty.phase === phase)
            if (duties.length === 0) return null
            return (
              <div key={phase}>
                <div className="nav-label" style={{ marginTop: 10 }}>
                  {t(`work.phase.${phase}`)}
                </div>
                <ol>
                  {duties.map((duty) => (
                    <li key={duty.key}>
                      {t(`work.duty.${duty.key}`)}
                      {duty.auto ? (
                        <span className="muted" title={t('tasks.canBeAuto')}>
                          {' '}
                          <Bot aria-label={t('tasks.canBeAuto')} />
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ol>
              </div>
            )
          })}
          <div className="nav-label" style={{ marginTop: 10 }}>
            {t('tasks.pages')}
          </div>
          <p className="sm" style={{ margin: '4px 0 0' }}>
            {ROLE_WORK[role].map((key) => t(`nav.${key}`)).join(' · ')}
          </p>
        </section>
      ))}
    </div>
  )
}
