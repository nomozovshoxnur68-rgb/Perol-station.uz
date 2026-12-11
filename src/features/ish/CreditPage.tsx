import { Ban, HandCoins, History, Plus, Wallet } from 'lucide-react'
import { useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { CloseButton, ConfirmModal, Drawer, Modal, Seg, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { Field } from '@/features/panels/components/Field'
import { useLanguage } from '@/i18n/useLanguage'
import { dateFromKey, formatDateTime, formatDayMonth } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatUnit, formatUZS } from '@/lib/format'
import { parseDecimal } from '@/lib/validation'
import './ish.css'
import {
  useCreditCancel,
  useCreditHistory,
  useCreditPanel,
  useCreditPay,
  useCreditSell,
  useDeleteCreditClient,
  useSaveCreditClient,
} from './queries'
import {
  TERMINAL_KINDS,
  type CreditClient,
  type CreditClientInput,
  type CreditPanel,
} from './types'

type Filter = 'all' | 'debt' | 'overdue'

/**
 * Nasiya (qarzga yoqilg'i): korxona va doimiy mijozlar. Kassir yozadi, limitni rahbar qo'yadi,
 * muddati o'tgan qarz bosh sahifada va AI nazoratda ko'rinadi. Kassadagi naqd hisobi
 * nasiyani o'zi hisobga oladi (qarzga berilgani kassada yo'q, qaytarilgani — bor).
 */
export function CreditPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const panel = useCreditPanel()
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<{ client: CreditClient | null } | null>(null)
  const [selling, setSelling] = useState<{ clientId: string | null } | null>(() =>
    new URLSearchParams(window.location.search).get('new') ? { clientId: null } : null,
  )
  const [paying, setPaying] = useState<CreditClient | null>(null)
  const [history, setHistory] = useState<CreditClient | null>(null)
  const canCreate = can(profile, 'credit', 'create')
  const canEdit = can(profile, 'credit', 'edit')

  const clients = useMemo(() => {
    const query = search.trim().toLowerCase()
    return (panel.data?.clients ?? []).filter(
      (client) =>
        (filter === 'all' || (filter === 'debt' ? client.balance > 0 : client.overdue > 0)) &&
        (!query ||
          [client.name, client.phone, client.plates, client.taxId]
            .filter(Boolean)
            .some((value) => value?.toLowerCase().includes(query))),
    )
  }, [panel.data, filter, search])

  const totals = useMemo(() => {
    const list = panel.data?.clients ?? []
    return {
      debt: list.reduce((sum, client) => sum + Math.max(client.balance, 0), 0),
      overdue: list.reduce((sum, client) => sum + client.overdue, 0),
      overdueCount: list.filter((client) => client.overdue > 0).length,
    }
  }, [panel.data])

  return (
    <div className="view ish">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c4)' } as CSSProperties}>
          <div className="res-ico">
            <HandCoins aria-hidden="true" />
          </div>
          <div>
            <h1>{t('credit.title')}</h1>
            <p>{t('credit.sub')}</p>
          </div>
        </div>
        <div className="btn-row">
          {canCreate ? (
            <button type="button" className="btn" onClick={() => setEditing({ client: null })}>
              <Plus aria-hidden="true" />
              {t('credit.addClient')}
            </button>
          ) : null}
          {canCreate ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setSelling({ clientId: null })}
              disabled={!panel.data || panel.data.clients.length === 0}
            >
              <HandCoins aria-hidden="true" />
              {t('credit.sell')}
            </button>
          ) : null}
        </div>
      </div>

      {panel.isPending ? (
        <Skel height={320} />
      ) : panel.isError ? (
        <div className="alert warn" role="alert">
          {t(`errors.${toAppError(panel.error).code}`)}
        </div>
      ) : (
        <>
          <div className="ad-grid mini-stats">
            <div className="card">
              <div className="stat-label">{t('credit.stats.debt')}</div>
              <div className="stat-value">{formatUZS(totals.debt, language)}</div>
            </div>
            <div className="card">
              <div className="stat-label">{t('credit.stats.overdue')}</div>
              <div className="stat-value">{formatUZS(totals.overdue, language)}</div>
              <div className="stat-sub">
                {t('credit.stats.clients', { count: totals.overdueCount })}
              </div>
            </div>
            {panel.data.givenToday === null ? null : (
              <div className="card">
                <div className="stat-label">{t('credit.stats.givenToday')}</div>
                <div className="stat-value">{formatUZS(panel.data.givenToday, language)}</div>
              </div>
            )}
            {panel.data.backToday === null ? null : (
              <div className="card">
                <div className="stat-label">{t('credit.stats.backToday')}</div>
                <div className="stat-value">{formatUZS(panel.data.backToday, language)}</div>
              </div>
            )}
          </div>

          <div className="card">
            <div className="toolbar">
              <input
                className="field wide"
                type="search"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder={t('credit.search')}
                aria-label={t('credit.search')}
              />
              <Seg
                label={t('credit.filter')}
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: t('credit.filters.all') },
                  { value: 'debt', label: t('credit.filters.debt') },
                  { value: 'overdue', label: t('credit.filters.overdue') },
                ]}
              />
            </div>
            {clients.length === 0 ? (
              <div className="empty">
                {panel.data.clients.length === 0 ? t('credit.empty') : t('credit.noMatch')}
              </div>
            ) : (
              <div className="table-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t('credit.col.client')}</th>
                      <th className="right">{t('credit.col.limit')}</th>
                      <th className="right">{t('credit.col.balance')}</th>
                      <th>{t('credit.col.overdue')}</th>
                      <th className="right">{t('credit.col.actions')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {clients.map((client) => (
                      <tr key={client.id}>
                        <td>
                          <button
                            type="button"
                            className="link-btn ish-row-main"
                            onClick={() => setHistory(client)}
                          >
                            <strong>
                              {client.name}
                              {client.isActive ? null : (
                                <span className="badge badge-warn"> {t('credit.off')}</span>
                              )}
                            </strong>
                            <small>
                              {[
                                t(`credit.kind.${client.kind}`),
                                client.taxId ? t('credit.taxId', { value: client.taxId }) : null,
                                client.phone,
                                client.plates,
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </small>
                          </button>
                        </td>
                        <td className="right ish-money">
                          {client.creditLimit === null
                            ? t('credit.noLimit')
                            : formatUZS(client.creditLimit, language)}
                        </td>
                        <td
                          className={client.balance > 0 ? 'right ish-money' : 'right ish-money ok'}
                        >
                          {client.balance < 0
                            ? t('credit.prepaid', { amount: formatUZS(-client.balance, language) })
                            : formatUZS(client.balance, language)}
                        </td>
                        <td>
                          {client.overdue > 0 ? (
                            <span className="ish-money bad">
                              {formatUZS(client.overdue, language)}
                              {client.overdueSince ? (
                                <small className="muted">
                                  {' '}
                                  ·{' '}
                                  {t('credit.since', {
                                    date: formatDayMonth(
                                      dateFromKey(client.overdueSince),
                                      language,
                                    ),
                                  })}
                                </small>
                              ) : null}
                            </span>
                          ) : (
                            <span className="muted">{t('credit.onTime')}</span>
                          )}
                        </td>
                        <td className="right">
                          <div className="btn-row ish-actions">
                            {canCreate && client.isActive ? (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => setSelling({ clientId: client.id })}
                              >
                                {t('credit.give')}
                              </button>
                            ) : null}
                            {canCreate ? (
                              <button
                                type="button"
                                className="btn btn-sm"
                                onClick={() => setPaying(client)}
                              >
                                <Wallet aria-hidden="true" />
                                {t('credit.pay')}
                              </button>
                            ) : null}
                            <button
                              type="button"
                              className="btn btn-sm btn-ghost"
                              onClick={() => setHistory(client)}
                              aria-label={t('credit.history', { name: client.name })}
                            >
                              <History aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="muted sm" style={{ marginTop: 12 }}>
              {t('credit.cashNote')}
            </p>
          </div>
        </>
      )}

      {editing ? (
        <ClientModal
          client={editing.client}
          canEditLimit={canEdit}
          onClose={() => setEditing(null)}
        />
      ) : null}
      {selling && panel.data ? (
        <SellModal
          panel={panel.data}
          clientId={selling.clientId}
          canForce={canEdit}
          onClose={() => setSelling(null)}
        />
      ) : null}
      {paying ? <PayModal client={paying} onClose={() => setPaying(null)} /> : null}
      <HistoryDrawer
        client={history}
        panel={panel.data}
        canEdit={canEdit}
        onEdit={(client) => {
          setHistory(null)
          setEditing({ client })
        }}
        onClose={() => setHistory(null)}
      />
    </div>
  )
}

function ClientModal({
  client,
  canEditLimit,
  onClose,
}: {
  client: CreditClient | null
  canEditLimit: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveCreditClient()
  const remove = useDeleteCreditClient()
  const [confirm, setConfirm] = useState(false)
  const [form, setForm] = useState({
    name: client?.name ?? '',
    kind: client?.kind ?? ('person' as CreditClientInput['kind']),
    phone: client?.phone ?? '',
    taxId: client?.taxId ?? '',
    plates: client?.plates ?? '',
    limit: client?.creditLimit === null || client === null ? '' : String(client.creditLimit),
    dueDays: String(client?.dueDays ?? 30),
    note: client?.note ?? '',
    isActive: client?.isActive ?? true,
  })
  const [shown, setShown] = useState(false)
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((current) => ({ ...current, [key]: value }))
  const limit = form.limit.trim() === '' ? null : parseDecimal(form.limit)
  const dueDays = Number.parseInt(form.dueDays, 10)
  const errors = {
    name: form.name.trim().length < 2 ? t('credit.form.nameRequired') : null,
    taxId:
      form.kind === 'company' && form.taxId.trim() !== '' && !/^\d{9}$/.test(form.taxId.trim())
        ? t('credit.form.taxIdInvalid')
        : null,
    limit:
      form.limit.trim() !== '' && (limit === null || limit < 0)
        ? t('validation.numberInvalid')
        : null,
    dueDays: !(dueDays >= 1 && dueDays <= 365) ? t('credit.form.dueInvalid') : null,
  }
  const valid = Object.values(errors).every((value) => value === null)

  function submit() {
    setShown(true)
    if (!valid) return
    save.mutate(
      {
        id: client?.id ?? null,
        name: form.name,
        kind: form.kind,
        phone: form.phone,
        taxId: form.taxId,
        plates: form.plates,
        creditLimit: limit,
        dueDays,
        note: form.note,
        isActive: form.isActive,
      },
      {
        onSuccess: () => {
          toast(t('credit.form.saved'))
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
      title={t(client ? 'credit.form.editTitle' : 'credit.form.newTitle')}
      sub={canEditLimit ? undefined : t('credit.form.limitByBoss')}
      footer={
        <>
          {client && canEditLimit ? (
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
        <Field label={t('credit.form.name')} required error={shown ? errors.name : null} span>
          {(id) => (
            <input
              id={id}
              className="field"
              value={form.name}
              maxLength={120}
              onChange={(event) => set('name', event.target.value)}
            />
          )}
        </Field>
        <Field label={t('credit.form.kind')}>
          {(id) => (
            <select
              id={id}
              className="field"
              value={form.kind}
              onChange={(event) => set('kind', event.target.value as CreditClientInput['kind'])}
            >
              <option value="person">{t('credit.kind.person')}</option>
              <option value="company">{t('credit.kind.company')}</option>
            </select>
          )}
        </Field>
        <Field label={t('credit.form.phone')}>
          {(id) => (
            <input
              id={id}
              className="field"
              type="tel"
              value={form.phone}
              maxLength={30}
              onChange={(event) => set('phone', event.target.value)}
            />
          )}
        </Field>
        {form.kind === 'company' ? (
          <Field label={t('credit.form.taxId')} error={shown ? errors.taxId : null}>
            {(id) => (
              <input
                id={id}
                className="field"
                inputMode="numeric"
                value={form.taxId}
                maxLength={9}
                onChange={(event) => set('taxId', event.target.value.replace(/\D/g, ''))}
              />
            )}
          </Field>
        ) : null}
        <Field
          label={t('credit.form.plates')}
          hint={t('credit.form.platesHint')}
          span={form.kind !== 'company'}
        >
          {(id) => (
            <input
              id={id}
              className="field"
              value={form.plates}
              maxLength={300}
              onChange={(event) => set('plates', event.target.value)}
            />
          )}
        </Field>
        <Field
          label={t('credit.form.limit')}
          hint={canEditLimit ? t('credit.form.limitHint') : t('credit.form.limitByBoss')}
          error={shown ? errors.limit : null}
        >
          {(id) => (
            <input
              id={id}
              className="field"
              inputMode="decimal"
              value={form.limit}
              disabled={!canEditLimit}
              onChange={(event) => set('limit', event.target.value)}
            />
          )}
        </Field>
        <Field label={t('credit.form.dueDays')} error={shown ? errors.dueDays : null}>
          {(id) => (
            <input
              id={id}
              className="field"
              inputMode="numeric"
              value={form.dueDays}
              onChange={(event) => set('dueDays', event.target.value.replace(/\D/g, ''))}
            />
          )}
        </Field>
        <Field label={t('credit.form.note')} span>
          {(id) => (
            <textarea
              id={id}
              className="field"
              rows={2}
              maxLength={500}
              value={form.note}
              onChange={(event) => set('note', event.target.value)}
            />
          )}
        </Field>
        {client && canEditLimit ? (
          <label className="check span2">
            <input
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => set('isActive', event.target.checked)}
            />
            {t('credit.form.active')}
          </label>
        ) : null}
      </div>
      <ConfirmModal
        open={confirm}
        title={t('credit.form.deleteTitle')}
        body={t('credit.form.deleteText', { name: client?.name ?? '' })}
        confirmLabel={t('common.delete')}
        danger
        pending={remove.isPending}
        onClose={() => setConfirm(false)}
        onConfirm={() =>
          client &&
          remove.mutate(client.id, {
            onSuccess: () => {
              toast(t('credit.form.deleted'))
              onClose()
            },
            onError: (error) => {
              setConfirm(false)
              toast(t(`errors.${toAppError(error).code}`), true)
            },
          })
        }
      />
    </Modal>
  )
}

function SellModal({
  panel,
  clientId,
  canForce,
  onClose,
}: {
  panel: CreditPanel
  clientId: string | null
  canForce: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const sell = useCreditSell()
  const active = panel.clients.filter((client) => client.isActive)
  const [client, setClient] = useState(clientId ?? active[0]?.id ?? '')
  const [fuelId, setFuelId] = useState(panel.fuels[0]?.id ?? '')
  const [by, setBy] = useState<'quantity' | 'amount'>('quantity')
  const [value, setValue] = useState('')
  const [plate, setPlate] = useState('')
  const [note, setNote] = useState('')
  const [force, setForce] = useState(false)
  const [shown, setShown] = useState(false)
  const chosen = panel.clients.find((item) => item.id === client)
  const fuel = panel.fuels.find((item) => item.id === fuelId)
  const number = parseDecimal(value)
  const amount =
    number === null ? null : by === 'amount' ? number : fuel?.price ? number * fuel.price : null
  const room =
    chosen?.creditLimit === null || !chosen
      ? null
      : chosen.creditLimit - Math.max(chosen.balance, 0)
  const over = room !== null && amount !== null && amount > room
  const error = number === null || number <= 0 ? t('validation.numberInvalid') : null

  function submit() {
    setShown(true)
    if (error || !chosen) return
    sell.mutate(
      {
        clientId: chosen.id,
        fuelId: fuelId || null,
        quantity: by === 'quantity' ? number : null,
        amount: by === 'amount' ? number : null,
        plate,
        note,
        force,
      },
      {
        onSuccess: () => {
          toast(t('credit.sold'))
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
      title={t('credit.sellTitle')}
      sub={t('credit.sellSub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={sell.isPending || (over && !force)}
          >
            {sell.isPending ? t('common.loading') : t('credit.give')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label={t('credit.col.client')} span>
          {(id) => (
            <select
              id={id}
              className="field"
              value={client}
              onChange={(event) => setClient(event.target.value)}
            >
              {active.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('credit.fuel')}>
          {(id) => (
            <select
              id={id}
              className="field"
              value={fuelId}
              onChange={(event) => setFuelId(event.target.value)}
            >
              {panel.fuels.map((item) => (
                <option key={item.id} value={item.id}>
                  {language === 'ru' ? item.nameRu : item.nameUz}
                  {item.price ? ` — ${formatNumber(item.price)}` : ''}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field label={t('credit.by')}>
          {() => (
            <Seg
              label={t('credit.by')}
              value={by}
              onChange={setBy}
              options={[
                {
                  value: 'quantity',
                  label: fuel ? formatUnit(fuel.unit, language) : t('credit.quantity'),
                },
                { value: 'amount', label: t('common.currency') },
              ]}
            />
          )}
        </Field>
        <Field
          label={by === 'amount' ? t('credit.amount') : t('credit.quantity')}
          required
          error={shown ? error : null}
          hint={
            amount !== null && by === 'quantity' ? `= ${formatUZS(amount, language)}` : undefined
          }
        >
          {(id) => (
            <input
              id={id}
              className="field"
              inputMode="decimal"
              value={value}
              autoFocus
              onChange={(event) => setValue(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('credit.plate')}>
          {(id) => (
            <input
              id={id}
              className="field"
              value={plate}
              maxLength={30}
              onChange={(event) => setPlate(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('credit.form.note')} span>
          {(id) => (
            <input
              id={id}
              className="field"
              value={note}
              maxLength={300}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
      </div>
      {chosen ? (
        <p className="muted sm" style={{ marginTop: 12 }}>
          {t('credit.balanceNow', { amount: formatUZS(chosen.balance, language) })}
          {room !== null
            ? ` · ${t('credit.room', { amount: formatUZS(Math.max(room, 0), language) })}`
            : ''}
          {` · ${t('credit.dueIn', { days: chosen.dueDays })}`}
        </p>
      ) : null}
      {over ? (
        <div className="alert warn" role="alert">
          {t('credit.overLimit')}
          {canForce ? (
            <label className="check" style={{ marginTop: 8 }}>
              <input
                type="checkbox"
                checked={force}
                onChange={(event) => setForce(event.target.checked)}
              />
              {t('credit.force')}
            </label>
          ) : null}
        </div>
      ) : null}
    </Modal>
  )
}

function PayModal({ client, onClose }: { client: CreditClient; onClose: () => void }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const pay = useCreditPay()
  const [value, setValue] = useState(client.balance > 0 ? String(client.balance) : '')
  const [method, setMethod] = useState<'cash' | 'terminal' | 'transfer'>('cash')
  const [kind, setKind] = useState<(typeof TERMINAL_KINDS)[number]>('uzcard')
  const [note, setNote] = useState('')
  const [shown, setShown] = useState(false)
  const amount = parseDecimal(value)
  const error = amount === null || amount <= 0 ? t('validation.numberInvalid') : null

  function submit() {
    setShown(true)
    if (error || amount === null) return
    pay.mutate(
      { clientId: client.id, amount, method, kind: method === 'terminal' ? kind : null, note },
      {
        onSuccess: () => {
          toast(t('credit.paid'))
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
      title={t('credit.payTitle', { name: client.name })}
      sub={t('credit.balanceNow', { amount: formatUZS(client.balance, language) })}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={pay.isPending}
          >
            {pay.isPending ? t('common.loading') : t('credit.pay')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field label={t('credit.amount')} required error={shown ? error : null}>
          {(id) => (
            <input
              id={id}
              className="field"
              inputMode="decimal"
              value={value}
              autoFocus
              onChange={(event) => setValue(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('credit.method')}>
          {(id) => (
            <select
              id={id}
              className="field"
              value={method}
              onChange={(event) => setMethod(event.target.value as typeof method)}
            >
              {(['cash', 'terminal', 'transfer'] as const).map((item) => (
                <option key={item} value={item}>
                  {t(`credit.methods.${item}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        {method === 'terminal' ? (
          <Field label={t('credit.terminalKind')}>
            {(id) => (
              <select
                id={id}
                className="field"
                value={kind}
                onChange={(event) => setKind(event.target.value as typeof kind)}
              >
                {TERMINAL_KINDS.map((item) => (
                  <option key={item} value={item}>
                    {t(`panels.kinds.${item}`)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        ) : null}
        <Field label={t('credit.form.note')} span>
          {(id) => (
            <input
              id={id}
              className="field"
              value={note}
              maxLength={300}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
      </div>
      {method === 'terminal' ? <p className="muted sm">{t('credit.terminalNote')}</p> : null}
    </Modal>
  )
}

function HistoryDrawer({
  client,
  panel,
  canEdit,
  onEdit,
  onClose,
}: {
  client: CreditClient | null
  panel: CreditPanel | undefined
  canEdit: boolean
  onEdit: (client: CreditClient) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const history = useCreditHistory(client?.id ?? null)
  const cancel = useCreditCancel()
  const [cancelling, setCancelling] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const fuelName = (id: string | null) => {
    const fuel = panel?.fuels.find((item) => item.id === id)
    return fuel ? (language === 'ru' ? fuel.nameRu : fuel.nameUz) : ''
  }
  return (
    <Drawer open={client !== null} onClose={onClose} label={client?.name ?? ''}>
      {client ? (
        <div>
          <div className="drawer-head">
            <div className="fill">
              <h2>{client.name}</h2>
              <div className="muted sm">
                {t('credit.balanceNow', { amount: formatUZS(client.balance, language) })}
              </div>
            </div>
            <CloseButton onClick={onClose} />
          </div>
          {canEdit ? (
            <div className="btn-row" style={{ marginBottom: 12 }}>
              <button type="button" className="btn btn-sm" onClick={() => onEdit(client)}>
                {t('common.edit')}
              </button>
            </div>
          ) : null}
          {history.isPending ? (
            <Skel height={200} />
          ) : history.isError ? (
            <div className="alert warn">{t(`errors.${toAppError(history.error).code}`)}</div>
          ) : history.data.length === 0 ? (
            <div className="empty">{t('credit.noHistory')}</div>
          ) : (
            <ul className="ish-task-list">
              {history.data.map((entry) => (
                <li key={entry.id} className={entry.cancelledAt ? 'done' : undefined}>
                  <div className="ish-fault-head">
                    <span className="ish-row-main">
                      <strong>
                        {entry.type === 'sale'
                          ? t('credit.entry.sale', {
                              fuel: fuelName(entry.fuelId) || t('credit.fuel'),
                            })
                          : t('credit.entry.payment', {
                              method: t(`credit.methods.${entry.method ?? 'cash'}`),
                            })}
                      </strong>
                      <small>
                        {formatDateTime(new Date(entry.happenedAt), language)}
                        {entry.by ? ` · ${entry.by}` : ''}
                        {entry.plate ? ` · ${entry.plate}` : ''}
                        {entry.quantity !== null ? ` · ${formatNumber(entry.quantity, 2)}` : ''}
                        {entry.dueOn
                          ? ` · ${t('credit.dueOn', { date: formatDayMonth(dateFromKey(entry.dueOn), language) })}`
                          : ''}
                      </small>
                      {entry.cancelledAt ? (
                        <small>{t('credit.cancelled', { reason: entry.cancelReason ?? '' })}</small>
                      ) : null}
                    </span>
                    <span className={entry.type === 'payment' ? 'ish-money ok' : 'ish-money'}>
                      {entry.type === 'payment' ? '−' : '+'}
                      {formatUZS(entry.amount, language)}
                    </span>
                  </div>
                  {canEdit && !entry.cancelledAt ? (
                    cancelling === entry.id ? (
                      <div className="btn-row" style={{ marginTop: 6 }}>
                        <input
                          className="field"
                          value={reason}
                          placeholder={t('panels.reason.placeholder')}
                          aria-label={t('panels.reason.label')}
                          onChange={(event) => setReason(event.target.value)}
                        />
                        <button
                          type="button"
                          className="btn btn-sm btn-danger"
                          disabled={cancel.isPending || reason.trim().length < 3}
                          onClick={() =>
                            cancel.mutate(
                              { id: entry.id, reason },
                              {
                                onSuccess: () => {
                                  setCancelling(null)
                                  setReason('')
                                  toast(t('credit.cancelDone'))
                                },
                                onError: (error) =>
                                  toast(t(`errors.${toAppError(error).code}`), true),
                              },
                            )
                          }
                        >
                          {t('credit.cancel')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="link-btn sm"
                        onClick={() => {
                          setCancelling(entry.id)
                          setReason('')
                        }}
                      >
                        <Ban aria-hidden="true" /> {t('credit.cancel')}
                      </button>
                    )
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </Drawer>
  )
}
