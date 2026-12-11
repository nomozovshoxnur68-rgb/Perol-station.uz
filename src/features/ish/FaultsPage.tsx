import { Plus, Wrench } from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmModal, Modal, Skel, Tabs } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { Field } from '@/features/panels/components/Field'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatUZS } from '@/lib/format'
import { parseDecimal } from '@/lib/validation'
import { cn } from '@/lib/cn'
import './ish.css'
import { useDeleteFault, useFaults, useMoveFault, useSaveFault } from './queries'
import {
  EQUIPMENT,
  FAULT_PRIORITIES,
  type Equipment,
  type Fault,
  type FaultPriority,
  type FaultsPanel,
  type FaultStatus,
} from './types'

type View = 'active' | 'done'

/**
 * Nosozliklar jurnali: kolonka, rezervuar, kompressor, terminal, kamera, elektr...
 * Operator yoki kassir yozadi, mas'ul "ishda" → "tuzatildi" qiladi. "Ishlamayapti" belgisi
 * qo'yilgan kolonka 3D ko'rinishda qizil bo'ladi; tuzatish narxi xarajatlarga o'zi yoziladi.
 */
export function FaultsPage() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const faults = useFaults()
  const [view, setView] = useState<View>('active')
  const [editing, setEditing] = useState<{ fault: Fault | null } | null>(() =>
    new URLSearchParams(window.location.search).get('new') ? { fault: null } : null,
  )
  const [closing, setClosing] = useState<Fault | null>(null)
  const canCreate = can(profile, 'faults', 'create')
  const canEdit = can(profile, 'faults', 'edit')

  const list = useMemo(() => {
    const all = faults.data?.faults ?? []
    const order: Record<FaultPriority, number> = { stop: 0, normal: 1, low: 2 }
    return all
      .filter((fault) => (view === 'done' ? fault.status === 'done' : fault.status !== 'done'))
      .sort((a, b) =>
        view === 'done'
          ? (b.fixedAt ?? '').localeCompare(a.fixedAt ?? '')
          : order[a.priority] - order[b.priority] || a.createdAt.localeCompare(b.createdAt),
      )
  }, [faults.data, view])
  const counts = useMemo(() => {
    const all = faults.data?.faults ?? []
    return {
      active: all.filter((fault) => fault.status !== 'done').length,
      done: all.filter((fault) => fault.status === 'done').length,
      stop: all.filter((fault) => fault.status !== 'done' && fault.priority === 'stop').length,
    }
  }, [faults.data])

  return (
    <div className="view ish">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c5)' } as CSSProperties}>
          <div className="res-ico">
            <Wrench aria-hidden="true" />
          </div>
          <div>
            <h1>{t('faults.title')}</h1>
            <p>{t('faults.sub')}</p>
          </div>
        </div>
        {canCreate ? (
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setEditing({ fault: null })}
          >
            <Plus aria-hidden="true" />
            {t('faults.add')}
          </button>
        ) : null}
      </div>

      {faults.isPending ? (
        <Skel height={300} />
      ) : faults.isError ? (
        <div className="alert warn" role="alert">
          {t(`errors.${toAppError(faults.error).code}`)}
        </div>
      ) : (
        <>
          {counts.stop > 0 ? (
            <div className="alert warn" role="status">
              {t('faults.stopNote', { count: counts.stop })}
            </div>
          ) : null}
          <Tabs
            label={t('faults.title')}
            value={view}
            onChange={setView}
            options={[
              { value: 'active', label: t('faults.tabs.active'), count: counts.active },
              { value: 'done', label: t('faults.tabs.done'), count: counts.done },
            ]}
          />
          {list.length === 0 ? (
            <div className="card empty">
              {view === 'active' ? t('faults.emptyActive') : t('faults.emptyDone')}
            </div>
          ) : (
            <div className="ish-cards" style={{ marginTop: 14 }}>
              {list.map((fault) => (
                <FaultCard
                  key={fault.id}
                  fault={fault}
                  canEdit={canEdit}
                  onEdit={() => setEditing({ fault })}
                  onClose={() => setClosing(fault)}
                />
              ))}
            </div>
          )}
        </>
      )}

      {editing && faults.data ? (
        <FaultModal
          fault={editing.fault}
          panel={faults.data}
          canDelete={canEdit}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {closing ? <DoneModal fault={closing} onClose={() => setClosing(null)} /> : null}
    </div>
  )
}

function FaultCard({
  fault,
  canEdit,
  onEdit,
  onClose,
}: {
  fault: Fault
  canEdit: boolean
  onEdit: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const move = useMoveFault()
  const where = fault.pump ?? fault.tank
  const shift = (status: FaultStatus) =>
    move.mutate(
      { id: fault.id, status, result: null, cost: null, method: 'cash' },
      { onError: (error) => toast(t(`errors.${toAppError(error).code}`), true) },
    )
  return (
    <article className={cn('card ish-fault', fault.status === 'done' ? 'done' : fault.priority)}>
      <div className="ish-fault-head">
        <span className="ish-row-main">
          <strong>{fault.title}</strong>
          <small>
            {t(`faults.equipment.${fault.equipment}`)}
            {where ? ` · ${where}` : ''}
          </small>
        </span>
        <span
          className={cn(
            'badge',
            fault.status === 'done'
              ? 'badge-ok'
              : fault.priority === 'stop'
                ? 'badge-bad'
                : fault.status === 'work'
                  ? 'badge-info'
                  : 'badge-warn',
          )}
        >
          {fault.status === 'done'
            ? t('faults.status.done')
            : fault.priority === 'stop'
              ? t('faults.priority.stop')
              : t(`faults.status.${fault.status}`)}
        </span>
      </div>
      {fault.note ? (
        <p className="sm" style={{ margin: 0 }}>
          {fault.note}
        </p>
      ) : null}
      <small className="muted">
        {t('faults.created', {
          time: formatDateTime(new Date(fault.createdAt), language),
          name: fault.by ?? '—',
        })}
        {fault.status === 'work' && fault.startedAt
          ? ` · ${t('faults.started', { time: formatDateTime(new Date(fault.startedAt), language) })}`
          : ''}
      </small>
      {fault.status === 'done' ? (
        <small className="muted">
          {t('faults.fixed', {
            time: fault.fixedAt ? formatDateTime(new Date(fault.fixedAt), language) : '',
            name: fault.fixedBy ?? '—',
          })}
          {fault.result ? ` · ${fault.result}` : ''}
          {fault.cost ? ` · ${formatUZS(fault.cost, language)}` : ''}
          {fault.inExpenses ? ` · ${t('faults.inExpenses')}` : ''}
        </small>
      ) : null}
      {canEdit ? (
        <div className="btn-row">
          {fault.status === 'open' ? (
            <button
              type="button"
              className="btn btn-sm"
              disabled={move.isPending}
              onClick={() => shift('work')}
            >
              {t('faults.toWork')}
            </button>
          ) : null}
          {fault.status !== 'done' ? (
            <button type="button" className="btn btn-sm btn-primary" onClick={onClose}>
              {t('faults.toDone')}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-sm"
              disabled={move.isPending}
              onClick={() => shift('open')}
            >
              {t('faults.reopen')}
            </button>
          )}
          {fault.status !== 'done' ? (
            <button type="button" className="btn btn-sm btn-ghost" onClick={onEdit}>
              {t('common.edit')}
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  )
}

function FaultModal({
  fault,
  panel,
  canDelete,
  onClose,
}: {
  fault: Fault | null
  panel: FaultsPanel
  canDelete: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveFault()
  const remove = useDeleteFault()
  const [title, setTitle] = useState(fault?.title ?? '')
  const [note, setNote] = useState(fault?.note ?? '')
  const [equipment, setEquipment] = useState<Equipment>(fault?.equipment ?? 'pump')
  const [pumpId, setPumpId] = useState(fault?.pumpId ?? '')
  const [tankId, setTankId] = useState(fault?.tankId ?? '')
  const [priority, setPriority] = useState<FaultPriority>(fault?.priority ?? 'normal')
  const [shown, setShown] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const error = title.trim().length < 3 ? t('faults.form.titleRequired') : null

  function submit() {
    setShown(true)
    if (error) return
    save.mutate(
      {
        id: fault?.id ?? null,
        title,
        note,
        equipment,
        pumpId: equipment === 'pump' && pumpId ? pumpId : null,
        tankId: equipment === 'tank' && tankId ? tankId : null,
        priority,
      },
      {
        onSuccess: () => {
          toast(t('faults.form.saved'))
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
      title={t(fault ? 'faults.form.editTitle' : 'faults.form.newTitle')}
      sub={t('faults.form.sub')}
      footer={
        <>
          {fault && canDelete ? (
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
        <Field label={t('faults.form.equipment')}>
          {(id) => (
            <select
              id={id}
              className="field"
              value={equipment}
              onChange={(event) => setEquipment(event.target.value as Equipment)}
            >
              {EQUIPMENT.map((item) => (
                <option key={item} value={item}>
                  {t(`faults.equipment.${item}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        {equipment === 'pump' ? (
          <Field label={t('faults.form.pump')}>
            {(id) => (
              <select
                id={id}
                className="field"
                value={pumpId}
                onChange={(event) => setPumpId(event.target.value)}
              >
                <option value="">{t('faults.form.notChosen')}</option>
                {panel.pumps.map((pump) => (
                  <option key={pump.id} value={pump.id}>
                    {pump.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : equipment === 'tank' ? (
          <Field label={t('faults.form.tank')}>
            {(id) => (
              <select
                id={id}
                className="field"
                value={tankId}
                onChange={(event) => setTankId(event.target.value)}
              >
                <option value="">{t('faults.form.notChosen')}</option>
                {panel.tanks.map((tank) => (
                  <option key={tank.id} value={tank.id}>
                    {tank.name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : (
          <div />
        )}
        <Field label={t('faults.form.title')} required error={shown ? error : null} span>
          {(id) => (
            <input
              id={id}
              className="field"
              value={title}
              maxLength={160}
              autoFocus
              placeholder={t('faults.form.titlePlaceholder')}
              onChange={(event) => setTitle(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('faults.form.note')} span>
          {(id) => (
            <textarea
              id={id}
              className="field"
              rows={3}
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('faults.form.priority')} span>
          {(id) => (
            <select
              id={id}
              className="field"
              value={priority}
              onChange={(event) => setPriority(event.target.value as FaultPriority)}
            >
              {FAULT_PRIORITIES.map((item) => (
                <option key={item} value={item}>
                  {t(`faults.priority.${item}`)} — {t(`faults.priorityHint.${item}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <ConfirmModal
        open={confirm}
        title={t('faults.form.deleteTitle')}
        body={t('faults.form.deleteText', { title: fault?.title ?? '' })}
        confirmLabel={t('common.delete')}
        danger
        pending={remove.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={() =>
          fault &&
          remove.mutate(fault.id, {
            onSuccess: () => {
              toast(t('faults.form.deleted'))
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

/** Tuzatildi: nima qilindi va qancha ketdi (xarajatga o'zi yoziladi) */
function DoneModal({ fault, onClose }: { fault: Fault; onClose: () => void }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const toast = useToast()
  const move = useMoveFault()
  const [result, setResult] = useState('')
  const [cost, setCost] = useState('')
  const [method, setMethod] = useState<'cash' | 'card' | 'transfer'>('cash')
  const [shown, setShown] = useState(false)
  const amount = cost.trim() === '' ? null : parseDecimal(cost)
  const error =
    cost.trim() !== '' && (amount === null || amount < 0) ? t('validation.numberInvalid') : null
  const toExpense = can(profile, 'finance', 'create')

  function submit() {
    setShown(true)
    if (error) return
    move.mutate(
      { id: fault.id, status: 'done', result, cost: amount, method },
      {
        onSuccess: () => {
          toast(t('faults.doneSaved'))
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
      title={t('faults.doneTitle')}
      sub={fault.title}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={move.isPending}
          >
            {move.isPending ? t('common.loading') : t('faults.toDone')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label={t('faults.result')} span>
          {(id) => (
            <textarea
              id={id}
              className="field"
              rows={2}
              maxLength={1000}
              value={result}
              autoFocus
              placeholder={t('faults.resultPlaceholder')}
              onChange={(event) => setResult(event.target.value)}
            />
          )}
        </Field>
        <Field
          label={t('faults.cost')}
          error={shown ? error : null}
          hint={toExpense ? t('faults.costHint') : t('faults.costNoExpense')}
        >
          {(id) => (
            <input
              id={id}
              className="field"
              inputMode="decimal"
              value={cost}
              onChange={(event) => setCost(event.target.value)}
            />
          )}
        </Field>
        {toExpense && amount ? (
          <Field label={t('faults.method')}>
            {(id) => (
              <select
                id={id}
                className="field"
                value={method}
                onChange={(event) => setMethod(event.target.value as typeof method)}
              >
                {(['cash', 'card', 'transfer'] as const).map((item) => (
                  <option key={item} value={item}>
                    {t(`faults.methods.${item}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : null}
      </div>
    </Modal>
  )
}
