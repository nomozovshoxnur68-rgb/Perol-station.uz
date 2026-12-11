import { Camera, Info, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Seg, Skel, Switch } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { Field } from '@/features/panels/components/Field'
import { useLanguage } from '@/i18n/useLanguage'
import { seriesColor, SERIES_COLORS } from '@/lib/chart-colors'
import { addDays, dateFromKey, formatLongDate, formatShortWeekday, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { Avatar } from './Avatar'
import { buildPlan, dayKeys, daysBetween, templateSpan, type PlanPattern } from './calc'
import {
  useCameraWatch,
  useDeleteTemplate,
  usePlanShifts,
  useSaveCameraWatch,
  useSaveTemplate,
} from './queries'
import { usePositionText } from './texts'
import {
  POSTS,
  type CameraWatch,
  type Employee,
  type PlanItem,
  type Post,
  type ShiftTemplate,
} from './types'

/** Jadvalni saqlash va natijani aytish: qancha qo'shildi, qanchasi ustma-ust tushdi */
function useSavePlan(onDone: () => void) {
  const { t } = useTranslation()
  const toast = useToast()
  const plan = usePlanShifts()
  return {
    pending: plan.isPending,
    save: (items: readonly PlanItem[]) =>
      plan.mutate(items, {
        onSuccess: ({ added, skipped }) => {
          toast(
            skipped > 0
              ? t('team.plan.addedSkipped', { added, skipped })
              : t('team.plan.added', { added }),
            added === 0,
          )
          if (added > 0) onDone()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      }),
  }
}

function TemplateChips({
  templates,
  value,
  onChange,
}: {
  templates: readonly ShiftTemplate[]
  value: string
  onChange: (id: string) => void
}) {
  const { t } = useTranslation()
  return (
    <div className="jm-chips" role="group" aria-label={t('team.plan.template')}>
      {templates.map((template) => (
        <button
          key={template.id}
          type="button"
          className={template.id === value ? 'on' : undefined}
          aria-pressed={template.id === value}
          onClick={() => onChange(template.id)}
        >
          <i className="dot" style={{ background: seriesColor(template.colorSlot) }} />
          {template.name}
          <small className="num">
            {template.startsAt}–{template.endsAt}
          </small>
        </button>
      ))}
    </div>
  )
}

function PostSelect({
  id,
  value,
  onChange,
}: {
  id: string
  value: Post | ''
  onChange: (value: Post | '') => void
}) {
  const { t } = useTranslation()
  return (
    <select
      id={id}
      className="field"
      value={value}
      onChange={(event) => onChange(event.target.value as Post | '')}
    >
      <option value="">{t('team.shift.postAuto')}</option>
      {POSTS.map((item) => (
        <option key={item} value={item}>
          {t(`team.post.${item}`)}
        </option>
      ))}
    </select>
  )
}

/** Jadvaldagi bo'sh katak bosilganda: shu odamga shu kunga bitta smena */
export function QuickShiftModal({
  employee,
  day,
  templates,
  onClose,
}: {
  employee: Employee
  day: string
  templates: readonly ShiftTemplate[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? 'own')
  const [own, setOwn] = useState({ startsAt: '08:00', endsAt: '20:00' })
  const [post, setPost] = useState<Post | ''>('')
  const plan = useSavePlan(onClose)
  const template = templates.find((item) => item.id === templateId)
  const times = template ?? own
  const valid = times.startsAt !== '' && times.endsAt !== ''

  return (
    <Modal
      open
      onClose={onClose}
      title={t('team.plan.quickTitle', { name: employee.fullName })}
      sub={formatLongDate(dateFromKey(day), language)}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!valid || plan.pending}
            onClick={() =>
              plan.save([
                {
                  employeeId: employee.id,
                  templateId: template?.id ?? null,
                  post: post || null,
                  ...templateSpan(day, times),
                },
              ])
            }
          >
            {plan.pending ? t('common.loading') : t('team.plan.add')}
          </button>
        </>
      }
    >
      <TemplateChips templates={templates} value={templateId} onChange={setTemplateId} />
      <button
        type="button"
        className="link-btn jm-own"
        aria-pressed={!template}
        onClick={() => setTemplateId('own')}
      >
        {t('team.plan.ownTime')}
      </button>
      <div className="form-grid">
        {template ? null : (
          <>
            <Field label={t('team.plan.startsAt')}>
              {(id) => (
                <input
                  id={id}
                  type="time"
                  className="field"
                  value={own.startsAt}
                  onChange={(event) => setOwn({ ...own, startsAt: event.target.value })}
                />
              )}
            </Field>
            <Field
              label={t('team.plan.endsAt')}
              hint={own.endsAt <= own.startsAt ? t('team.plan.nextDay') : undefined}
            >
              {(id) => (
                <input
                  id={id}
                  type="time"
                  className="field"
                  value={own.endsAt}
                  onChange={(event) => setOwn({ ...own, endsAt: event.target.value })}
                />
              )}
            </Field>
          </>
        )}
        <Field label={t('team.shift.post')} hint={t('team.plan.postHint')} span>
          {(id) => <PostSelect id={id} value={post} onChange={setPost} />}
        </Field>
      </div>
    </Modal>
  )
}

type Mode = PlanPattern['mode']
const ROTATIONS = [
  { on: 1, off: 1 },
  { on: 1, off: 2 },
  { on: 1, off: 3 },
  { on: 2, off: 2 },
  { on: 3, off: 3 },
  { on: 5, off: 2 },
] as const
const PREVIEW_DAYS = 14

/** Jadval tuzish: bir nechta odamga oldindan bir necha hafta — hafta kunlari yoki navbat bilan */
export function PlanModal({
  employees,
  templates,
  from,
  onClose,
}: {
  employees: readonly Employee[]
  templates: readonly ShiftTemplate[]
  from: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const positionText = usePositionText()
  const plan = useSavePlan(onClose)
  const [chosen, setChosen] = useState<readonly string[]>([])
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '')
  const [post, setPost] = useState<Post | ''>('')
  const [range, setRange] = useState({
    from,
    to: toDateKey(addDays(dateFromKey(from), 13)),
  })
  const [mode, setMode] = useState<Mode>('weekdays')
  const [days, setDays] = useState<readonly number[]>([1, 2, 3, 4, 5])
  const [rotation, setRotation] = useState('1-1')
  const [stagger, setStagger] = useState(true)
  const template = templates.find((item) => item.id === templateId)
  const [on = 1, off = 1] = rotation.split('-').map(Number)
  const length = range.from && range.to ? daysBetween(range.from, range.to) + 1 : 0
  const pattern: PlanPattern =
    mode === 'weekdays' ? { mode, days } : { mode, on, off, stagger: stagger && chosen.length > 1 }
  const items =
    template && length >= 1 && length <= 62
      ? buildPlan({
          employees: chosen,
          template,
          post: post || null,
          from: range.from,
          to: range.to,
          pattern,
        })
      : []
  const previewDays = length >= 1 ? dayKeys(range.from, Math.min(length, PREVIEW_DAYS)) : []
  const works = new Set(
    items.map((item) => `${item.employeeId} ${toDateKey(new Date(item.start))}`),
  )
  const problem =
    length < 1
      ? t('team.plan.rangeOrder')
      : length > 62
        ? t('team.plan.rangeLong')
        : items.length > 400
          ? t('team.plan.tooMany')
          : null
  // 2024-01-01 — dushanba: hafta kunlarining nomi shundan olinadi
  const weekdays = dayKeys('2024-01-01', 7).map((key) =>
    formatShortWeekday(dateFromKey(key), language),
  )
  const toggle = <T,>(list: readonly T[], value: T) =>
    list.includes(value) ? list.filter((item) => item !== value) : [...list, value]

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={t('team.plan.title')}
      sub={t('team.plan.sub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={items.length === 0 || problem !== null || plan.pending}
            onClick={() => plan.save(items)}
          >
            {plan.pending ? t('common.loading') : t('team.plan.create', { n: items.length })}
          </button>
        </>
      }
    >
      <div className="lbl">{t('team.plan.who')}</div>
      <div className="jm-pick">
        {employees.map((employee) => (
          <label key={employee.id} className={chosen.includes(employee.id) ? 'on' : undefined}>
            <input
              type="checkbox"
              checked={chosen.includes(employee.id)}
              onChange={() => setChosen(toggle(chosen, employee.id))}
            />
            <Avatar employeeId={employee.id} name={employee.fullName} size="sm" />
            <span>
              <strong>{employee.fullName}</strong>
              <span className="muted sm">{positionText(employee)}</span>
            </span>
          </label>
        ))}
      </div>

      <div className="lbl">{t('team.plan.template')}</div>
      <TemplateChips templates={templates} value={templateId} onChange={setTemplateId} />

      <div className="form-grid">
        <Field label={t('team.plan.from')} error={length < 1 ? problem : null}>
          {(id) => (
            <input
              id={id}
              type="date"
              className="field"
              value={range.from}
              onChange={(event) => setRange({ ...range, from: event.target.value })}
            />
          )}
        </Field>
        <Field label={t('team.plan.to')} error={length >= 1 ? problem : null}>
          {(id) => (
            <input
              id={id}
              type="date"
              className="field"
              min={range.from}
              value={range.to}
              onChange={(event) => setRange({ ...range, to: event.target.value })}
            />
          )}
        </Field>
        <div className="span2">
          <div className="lbl">{t('team.plan.pattern')}</div>
          <div className="btn-row">
            <Seg<Mode>
              label={t('team.plan.pattern')}
              value={mode}
              onChange={setMode}
              options={[
                { value: 'weekdays', label: t('team.plan.weekdays') },
                { value: 'rotation', label: t('team.plan.rotation') },
              ]}
            />
            {mode === 'weekdays' ? (
              <div className="seg" role="group" aria-label={t('team.plan.weekdays')}>
                {weekdays.map((name, index) => (
                  <button
                    key={name}
                    type="button"
                    className={days.includes(index + 1) ? 'on' : undefined}
                    aria-pressed={days.includes(index + 1)}
                    onClick={() => setDays(toggle(days, index + 1))}
                  >
                    {name}
                  </button>
                ))}
              </div>
            ) : (
              <select
                className="field jm-rotation"
                aria-label={t('team.plan.rotation')}
                value={rotation}
                onChange={(event) => setRotation(event.target.value)}
              >
                {ROTATIONS.map((item) => (
                  <option key={`${item.on}-${item.off}`} value={`${item.on}-${item.off}`}>
                    {t('team.plan.rotationOption', item)}
                  </option>
                ))}
              </select>
            )}
          </div>
          {mode === 'rotation' && chosen.length > 1 ? (
            <label className="check jm-stagger">
              <input
                type="checkbox"
                checked={stagger}
                onChange={(event) => setStagger(event.target.checked)}
              />
              {t('team.plan.stagger')}
            </label>
          ) : null}
        </div>
        <Field label={t('team.shift.post')} hint={t('team.plan.postHint')} span>
          {(id) => <PostSelect id={id} value={post} onChange={setPost} />}
        </Field>
      </div>

      {chosen.length > 0 && previewDays.length > 0 && template ? (
        <div className="table-wrap jm-preview">
          <table>
            <caption>{t('team.plan.preview')}</caption>
            <thead>
              <tr>
                <th />
                {previewDays.map((day) => (
                  <th key={day} scope="col">
                    {formatShortWeekday(dateFromKey(day), language)}
                    <br />
                    {Number(day.slice(8))}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {employees
                .filter((employee) => chosen.includes(employee.id))
                .map((employee) => (
                  <tr key={employee.id}>
                    <th scope="row">{employee.fullName}</th>
                    {previewDays.map((day) => {
                      const busy = works.has(`${employee.id} ${day}`)
                      return (
                        <td key={day}>
                          {busy ? (
                            <i
                              style={{ background: seriesColor(template.colorSlot) }}
                              role="img"
                              aria-label={t('team.plan.works')}
                            />
                          ) : (
                            <span aria-label={t('team.plan.rests')}>·</span>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </Modal>
  )
}

// ── Smena turlari ───────────────────────────────────────────────────────────

type TemplateDraft = Omit<ShiftTemplate, 'id'> & { id: string | null }

export function TemplatesModal({
  templates,
  onClose,
}: {
  templates: readonly ShiftTemplate[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveTemplate()
  const remove = useDeleteTemplate()
  const [draft, setDraft] = useState<TemplateDraft | null>(null)
  const fail = (error: Error) => toast(t(`errors.${toAppError(error).code}`), true)

  function submit() {
    if (!draft) return
    const { id, ...input } = draft
    save.mutate(
      { id, input: { ...input, name: input.name.trim() } },
      {
        onSuccess: () => {
          setDraft(null)
          toast(t('admin.crud.updated'))
        },
        onError: fail,
      },
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('team.templates.title')}
      sub={t('team.templates.sub')}
      footer={
        <button type="button" className="btn" onClick={onClose}>
          {t('common.close')}
        </button>
      }
    >
      <ul className="jm-lines">
        {templates.map((template) => (
          <li key={template.id} className={template.isActive ? undefined : 'off'}>
            <span>
              <strong>
                <i className="dot" style={{ background: seriesColor(template.colorSlot) }} />
                {template.name}
              </strong>
              <span className="muted sm num">
                {template.startsAt}–{template.endsAt}
                {template.endsAt <= template.startsAt ? ` · ${t('team.plan.nextDay')}` : ''}
              </span>
            </span>
            <button
              type="button"
              className="btn btn-sm btn-icon"
              onClick={() => setDraft(template)}
              aria-label={`${t('common.edit')}: ${template.name}`}
            >
              <Pencil aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn btn-sm btn-icon btn-danger"
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(template.id, {
                  onSuccess: () => toast(t('admin.crud.deleted')),
                  onError: fail,
                })
              }
              aria-label={`${t('common.delete')}: ${template.name}`}
            >
              <Trash2 aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      {draft ? (
        <div className="box jm-template">
          <div className="form-grid">
            <Field label={t('team.templates.name')} required span>
              {(id) => (
                <input
                  id={id}
                  className="field"
                  maxLength={40}
                  data-autofocus
                  placeholder={t('team.templates.placeholder')}
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
              )}
            </Field>
            <Field label={t('team.plan.startsAt')}>
              {(id) => (
                <input
                  id={id}
                  type="time"
                  className="field"
                  value={draft.startsAt}
                  onChange={(event) => setDraft({ ...draft, startsAt: event.target.value })}
                />
              )}
            </Field>
            <Field
              label={t('team.plan.endsAt')}
              hint={draft.endsAt <= draft.startsAt ? t('team.plan.nextDay') : undefined}
            >
              {(id) => (
                <input
                  id={id}
                  type="time"
                  className="field"
                  value={draft.endsAt}
                  onChange={(event) => setDraft({ ...draft, endsAt: event.target.value })}
                />
              )}
            </Field>
            <div className="span2">
              <div className="lbl">{t('team.templates.color')}</div>
              <div className="jm-colors" role="group" aria-label={t('team.templates.color')}>
                {SERIES_COLORS.map((color, index) => (
                  <button
                    key={color}
                    type="button"
                    style={{ background: color }}
                    className={draft.colorSlot === index + 1 ? 'on' : undefined}
                    aria-pressed={draft.colorSlot === index + 1}
                    aria-label={t('team.templates.colorN', { n: index + 1 })}
                    onClick={() => setDraft({ ...draft, colorSlot: index + 1 })}
                  />
                ))}
              </div>
            </div>
            {draft.id ? (
              <div className="span2 jm-switch">
                <Switch
                  checked={draft.isActive}
                  onChange={(isActive) => setDraft({ ...draft, isActive })}
                  label={t('team.templates.active')}
                />
                <span>{t('team.templates.active')}</span>
              </div>
            ) : null}
          </div>
          <div className="btn-row">
            <button type="button" className="btn btn-sm" onClick={() => setDraft(null)}>
              {t('common.cancel')}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={submit}
              disabled={!draft.name.trim() || !draft.startsAt || !draft.endsAt || save.isPending}
            >
              {t('common.save')}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="btn btn-sm"
          onClick={() =>
            setDraft({
              id: null,
              name: '',
              startsAt: '08:00',
              endsAt: '20:00',
              colorSlot: (templates.length % SERIES_COLORS.length) + 1,
              sortOrder: templates.length + 1,
              isActive: true,
            })
          }
        >
          <Plus aria-hidden="true" />
          {t('team.templates.add')}
        </button>
      )}
    </Modal>
  )
}

// ── Kuzatuvchi kameralar ────────────────────────────────────────────────────

const EVERY = [2, 5, 10, 15, 30, 60] as const

function WatchRow({ camera }: { camera: CameraWatch }) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveCameraWatch()
  const change = (patch: Partial<Pick<CameraWatch, 'post' | 'every'>>) =>
    save.mutate(
      { id: camera.id, post: camera.post, every: camera.every, ...patch },
      {
        onSuccess: () => toast(t('admin.crud.updated')),
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  return (
    <li className={camera.isActive ? undefined : 'off'}>
      <span>
        <strong>
          <Camera aria-hidden="true" />
          {camera.name}
        </strong>
        <span className="muted sm">{camera.post ? t('team.watch.on') : t('team.watch.off')}</span>
      </span>
      <select
        className="field"
        aria-label={`${t('team.watch.post')}: ${camera.name}`}
        disabled={save.isPending}
        value={camera.post ?? ''}
        onChange={(event) => change({ post: (event.target.value || null) as Post | null })}
      >
        <option value="">{t('team.watch.none')}</option>
        {POSTS.map((item) => (
          <option key={item} value={item}>
            {t(`team.post.${item}`)}
          </option>
        ))}
      </select>
      <select
        className="field"
        aria-label={`${t('team.watch.every')}: ${camera.name}`}
        disabled={save.isPending || !camera.post}
        value={camera.every}
        onChange={(event) => change({ every: Number(event.target.value) })}
      >
        {[...new Set([...EVERY, camera.every])]
          .sort((a, b) => a - b)
          .map((minutes) => (
            <option key={minutes} value={minutes}>
              {t('team.watch.everyN', { n: minutes })}
            </option>
          ))}
      </select>
    </li>
  )
}

/** Qaysi kamera qaysi ish joyini kuzatadi va necha daqiqada bir marta AI'ga ko'rsatiladi */
export function WatchModal({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const cameras = useCameraWatch()
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={t('team.watch.title')}
      sub={t('team.watch.sub')}
      footer={
        <button type="button" className="btn" onClick={onClose}>
          {t('common.close')}
        </button>
      }
    >
      {cameras.isPending ? (
        <Skel height={140} />
      ) : cameras.isError ? (
        <div className="alert">{t(`errors.${toAppError(cameras.error).code}`)}</div>
      ) : cameras.data.length === 0 ? (
        <p className="muted">{t('team.watch.empty')}</p>
      ) : (
        <ul className="jm-lines jm-watch">
          {cameras.data.map((camera) => (
            <WatchRow key={camera.id} camera={camera} />
          ))}
        </ul>
      )}
      <div className="alert info jm-rules">
        <Info aria-hidden="true" />
        <div>
          <strong>{t('team.watch.rulesTitle')}</strong>
          <ul>
            <li>{t('team.watch.rule1')}</li>
            <li>{t('team.watch.rule2')}</li>
            <li>{t('team.watch.rule3')}</li>
            <li>{t('team.watch.rule4')}</li>
          </ul>
        </div>
      </div>
    </Modal>
  )
}
