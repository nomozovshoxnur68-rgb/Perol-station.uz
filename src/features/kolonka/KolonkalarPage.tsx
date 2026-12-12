import {
  CircleGauge,
  Copy,
  Cpu,
  Eye,
  KeyRound,
  Pencil,
  Plus,
  Settings2,
  Thermometer,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react'
import { useId, useMemo, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useCurrentStationId } from '@/components/layout/branch'
import { adminItemsFor, adminPath } from '@/features/admin/admin-nav'
import { ConfirmModal, Modal, Seg, Skel, Tabs } from '@/features/admin/kit'
import { useAdminUsers } from '@/features/admin/queries'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useTimeAgo } from '@/features/customer/hooks'
import type { FuelCategory } from '@/features/fuel/types'
import { PumpModal } from '@/features/panels/PumpModal'
import { usePanelFuels } from '@/features/panels/queries'
import type { Pump } from '@/features/panels/types'
import { useLanguage } from '@/i18n/useLanguage'
import {
  formatDateTime,
  fromTashkentInputValue,
  getTashkentDayRange,
  getTashkentLastDaysRange,
  toTashkentInputValue,
} from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatQuantity, formatUnit } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { decimalToInput, parseDecimal, validateDecimal } from '@/lib/validation'
import { Money, ReasonModal } from '@/features/panels/components/shared'
import './kolonka.css'
import {
  useAddPumpEditor,
  useDeleteReading,
  useIssuePumpKey,
  usePumpOverview,
  usePumpReadings,
  usePumpSales,
  useRemovePumpEditor,
  useRevokePumpKey,
  useSaveReading,
} from './queries'
import { deviceState, type PumpOverview, type PumpReading } from './types'

type Range = 'today' | 'week' | 'month'
type DetailTab = 'data' | 'kassa'
type SetupTab = 'device' | 'access'

function rangeOf(range: Range, now: Date) {
  if (range === 'today') return getTashkentDayRange(now)
  return getTashkentLastDaysRange(range === 'week' ? 7 : 30, now)
}

function toPump(pump: PumpOverview): Pump {
  return {
    id: pump.id,
    name: pump.name,
    fuelId: pump.fuelId,
    hasMeter: pump.hasMeter,
    initialMeter: pump.initialMeter,
    tankId: pump.tankId,
    sortOrder: pump.sortOrder,
    isActive: pump.isActive,
  }
}

/** Bosim: "199,5 bar" */
function usePressure() {
  const { t } = useTranslation()
  return (value: number | null) =>
    value === null ? '—' : `${formatNumber(value, 1)} ${t('kolonka.unit.pressure')}`
}

// ── Qurilma holati ──────────────────────────────────────────────────────────

function DeviceBadge({ pump }: { pump: PumpOverview }) {
  const { t } = useTranslation()
  const now = useNow(30_000)
  const ago = useTimeAgo()
  const state = deviceState(pump.deviceLastSeenAt, now)
  return (
    <span className={`kl-device ${state}`}>
      <span className="dot" aria-hidden="true" />
      {state === 'never'
        ? t('kolonka.device.never')
        : t(`kolonka.device.${state}`, { ago: ago(pump.deviceLastSeenAt) })}
    </span>
  )
}

// ── Ma'lumot qo'shish / tuzatish ────────────────────────────────────────────

function ReadingModal({
  open,
  pump,
  fuel,
  reading,
  onClose,
}: {
  open: boolean
  pump: PumpOverview
  fuel: FuelCategory | undefined
  reading: PumpReading | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveReading()
  const ids = {
    at: useId(),
    volume: useId(),
    price: useId(),
    pressure: useId(),
    temperature: useId(),
    meter: useId(),
    note: useId(),
  }
  const [wasOpen, setWasOpen] = useState(false)
  const [at, setAt] = useState('')
  const [volume, setVolume] = useState('')
  const [price, setPrice] = useState('')
  const [pressure, setPressure] = useState('')
  const [temperature, setTemperature] = useState('')
  const [meter, setMeter] = useState('')
  const [note, setNote] = useState('')
  const [shown, setShown] = useState(false)
  const now = useNow(30_000)
  if (wasOpen !== open) {
    setWasOpen(open)
    if (open) {
      setAt(toTashkentInputValue(reading ? new Date(reading.recordedAt) : now))
      setVolume(decimalToInput(reading?.volume ?? null))
      setPrice(decimalToInput(reading?.unitPrice ?? fuel?.price ?? null, 2))
      setPressure(decimalToInput(reading?.pressure ?? null, 1))
      setTemperature(decimalToInput(reading?.temperature ?? null, 1))
      setMeter(decimalToInput(reading?.meterTotal ?? null))
      setNote(reading?.note ?? '')
      setShown(false)
    }
  }

  const when = fromTashkentInputValue(at)
  const errors = {
    at: !when
      ? 'dateInvalid'
      : when.getTime() > now.getTime() + 10 * 60_000
        ? 'dateInFuture'
        : null,
    volume: validateDecimal(volume, { required: false, max: 100_000, decimals: 3 }),
    price: validateDecimal(price, { required: false, max: 100_000_000, decimals: 2 }),
    pressure: validateDecimal(pressure, { required: false, max: 400, decimals: 1 }),
    temperature: null as string | null,
    meter: validateDecimal(meter, { required: false, max: 99_999_999_999, decimals: 3 }),
  }
  // Harorat manfiy ham bo'ladi: -60 … 90
  const tempNumber = temperature.trim() ? parseDecimal(temperature.replace(/^[-−]/, '')) : null
  if (temperature.trim()) {
    if (tempNumber === null) errors.temperature = 'numberInvalid'
    else if (tempNumber > (temperature.trim().startsWith('-') ? 60 : 90))
      errors.temperature = 'numberTooLarge'
  }
  const empty = ![volume, pressure, temperature, meter].some((value) => value.trim())
  const invalid = Object.values(errors).some(Boolean) || empty
  const volumeNumber = parseDecimal(volume)
  const priceNumber = parseDecimal(price)
  const amount =
    volumeNumber !== null && priceNumber !== null ? Math.round(volumeNumber * priceNumber) : null

  function submit() {
    setShown(true)
    if (invalid || !when) return
    const signedTemp =
      tempNumber === null ? null : temperature.trim().startsWith('-') ? -tempNumber : tempNumber
    save.mutate(
      {
        id: reading?.id ?? null,
        input: {
          pumpId: pump.id,
          recordedAt: when.toISOString(),
          volume: volumeNumber,
          unitPrice: volumeNumber !== null ? priceNumber : null,
          amount: volumeNumber !== null ? amount : null,
          pressure: parseDecimal(pressure),
          temperature: signedTemp,
          meterTotal: parseDecimal(meter),
          note: note.trim() || null,
        },
      },
      {
        onSuccess: () => {
          toast(t(reading ? 'kolonka.reading.updated' : 'kolonka.reading.added'))
          onClose()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  const unit = fuel ? formatUnit(fuel.unit, 'uz') : ''
  const field = (
    key: keyof typeof errors,
    id: string,
    label: string,
    value: string,
    set: (value: string) => void,
    hint?: string,
  ) => (
    <div>
      <label className="lbl" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="field"
        inputMode="decimal"
        value={value}
        onChange={(event) => set(event.target.value)}
        aria-invalid={shown && Boolean(errors[key])}
      />
      {shown && errors[key] ? (
        <div className="err">{t(`validation.${errors[key] as 'numberInvalid'}`)}</div>
      ) : hint ? (
        <div className="hint">{hint}</div>
      ) : null}
    </div>
  )

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t(reading ? 'kolonka.reading.editTitle' : 'kolonka.reading.addTitle', {
        name: pump.name,
      })}
      sub={t('kolonka.reading.sub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={save.isPending}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div className="span2">
          <label className="lbl" htmlFor={ids.at}>
            {t('kolonka.reading.at')}
          </label>
          <input
            id={ids.at}
            type="datetime-local"
            className="field"
            value={at}
            onChange={(event) => setAt(event.target.value)}
            aria-invalid={shown && Boolean(errors.at)}
          />
          {shown && errors.at ? (
            <div className="err">{t(`validation.${errors.at as 'dateInvalid'}`)}</div>
          ) : null}
        </div>
        {field(
          'volume',
          ids.volume,
          `${t('kolonka.reading.volume')}${unit ? ` (${unit})` : ''}`,
          volume,
          setVolume,
        )}
        {field(
          'price',
          ids.price,
          t('kolonka.reading.price'),
          price,
          setPrice,
          amount !== null ? t('kolonka.reading.amountIs', { amount: formatNumber(amount) }) : '',
        )}
        {field(
          'pressure',
          ids.pressure,
          `${t('kolonka.reading.pressure')} (${t('kolonka.unit.pressure')})`,
          pressure,
          setPressure,
        )}
        {field(
          'temperature',
          ids.temperature,
          t('kolonka.reading.temperature'),
          temperature,
          setTemperature,
        )}
        {field('meter', ids.meter, t('kolonka.reading.meter'), meter, setMeter)}
        <div className="span2">
          <label className="lbl" htmlFor={ids.note}>
            {t('kolonka.reading.note')}
          </label>
          <input
            id={ids.note}
            className="field"
            maxLength={300}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>
      </div>
      {shown && empty ? (
        <div className="alert warn" style={{ marginTop: 12 }}>
          {t('kolonka.reading.empty')}
        </div>
      ) : null}
    </Modal>
  )
}

// ── Kolonka tafsilotlari ────────────────────────────────────────────────────

function DataTab({ pump, fuel }: { pump: PumpOverview; fuel: FuelCategory | undefined }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const profile = useCurrentProfile()
  const pressureText = usePressure()
  const [range, setRange] = useState<Range>('today')
  const now = useNow(60_000)
  const span = useMemo(() => rangeOf(range, now), [range, now])
  const readings = usePumpReadings(pump.id, span)
  const remove = useDeleteReading()
  const [editing, setEditing] = useState<PumpReading | null>(null)
  const [adding, setAdding] = useState(false)
  const [deleting, setDeleting] = useState<PumpReading | null>(null)
  const isAdmin = profile.role === 'admin'
  const rows = readings.data ?? []
  const pressures = rows.flatMap((row) => (row.pressure === null ? [] : [row.pressure]))
  const totals = {
    volume: rows.reduce((sum, row) => sum + (row.volume ?? 0), 0),
    amount: rows.reduce((sum, row) => sum + (row.amount ?? 0), 0),
  }
  const qty = (value: number | null) =>
    value === null
      ? '—'
      : fuel
        ? formatQuantity(value, fuel.unit, language)
        : formatNumber(value, 3)

  async function confirmDelete(reason: string) {
    if (!deleting) return
    try {
      await remove.mutateAsync({ id: deleting.id, reason })
      toast(t('kolonka.reading.deleted'))
      setDeleting(null)
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    }
  }

  return (
    <>
      <div className="section-head" style={{ flexWrap: 'wrap', gap: 10 }}>
        <Seg<Range>
          label={t('kolonka.range.label')}
          value={range}
          onChange={setRange}
          options={[
            { value: 'today', label: t('kolonka.range.today') },
            { value: 'week', label: t('kolonka.range.week') },
            { value: 'month', label: t('kolonka.range.month') },
          ]}
        />
        {pump.canEdit ? (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => setAdding(true)}>
            <Plus aria-hidden="true" />
            {t('kolonka.reading.add')}
          </button>
        ) : null}
      </div>

      <div className="kl-summary">
        <div>
          <span>{t('kolonka.summary.volume')}</span>
          <strong>{qty(totals.volume)}</strong>
        </div>
        <div>
          <span>{t('kolonka.summary.amount')}</span>
          <strong>
            <Money value={totals.amount} /> {t('common.currency')}
          </strong>
        </div>
        <div>
          <span>{t('kolonka.summary.pressure')}</span>
          <strong>
            {pressures.length
              ? `${formatNumber(Math.min(...pressures), 1)} – ${pressureText(Math.max(...pressures))}`
              : '—'}
          </strong>
        </div>
        <div>
          <span>{t('kolonka.summary.count')}</span>
          <strong>{formatNumber(rows.length)}</strong>
        </div>
      </div>

      {readings.isPending ? (
        <Skel height={220} />
      ) : readings.isError ? (
        <div className="alert">{t(`errors.${toAppError(readings.error).code}`)}</div>
      ) : rows.length === 0 ? (
        <div className="empty">{t('kolonka.reading.none')}</div>
      ) : (
        <div className="table-wrap">
          <table className="tbl" style={{ minWidth: 820 }}>
            <thead>
              <tr>
                <th scope="col">{t('kolonka.reading.at')}</th>
                <th scope="col">{t('kolonka.reading.source')}</th>
                <th scope="col" className="right">
                  {t('kolonka.reading.volume')}
                </th>
                <th scope="col" className="right">
                  {t('kolonka.reading.amount')}
                </th>
                <th scope="col" className="right">
                  {t('kolonka.reading.pressure')}
                </th>
                <th scope="col" className="right">
                  {t('kolonka.reading.temperatureShort')}
                </th>
                <th scope="col" className="right">
                  {t('kolonka.reading.meter')}
                </th>
                <th scope="col">{t('kolonka.reading.note')}</th>
                <th scope="col">
                  <span className="sr-only">{t('common.actions')}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const manual = row.source === 'manual'
                const mayEdit = manual && pump.canEdit
                const mayDelete = (manual && pump.canEdit) || isAdmin
                return (
                  <tr key={row.id}>
                    <td className="nowrap">{formatDateTime(new Date(row.recordedAt), language)}</td>
                    <td>
                      <span className={manual ? 'badge' : 'badge badge-info'}>
                        {t(`kolonka.source.${row.source}`)}
                      </span>
                    </td>
                    <td className="right num">{qty(row.volume)}</td>
                    <td className="right">
                      <Money value={row.amount} />
                    </td>
                    <td className="right num">{pressureText(row.pressure)}</td>
                    <td className="right num">
                      {row.temperature === null ? '—' : `${formatNumber(row.temperature, 1)}°`}
                    </td>
                    <td className="right num">
                      {row.meterTotal === null ? '—' : formatNumber(row.meterTotal, 3)}
                    </td>
                    <td className="kl-note">
                      {row.note ? <span>{row.note}</span> : null}
                      {manual && row.createdByName ? (
                        <span className="muted sm">{row.createdByName}</span>
                      ) : null}
                    </td>
                    <td className="right nowrap">
                      <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                        {mayEdit ? (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setEditing(row)}
                            aria-label={t('common.edit')}
                            title={t('common.edit')}
                          >
                            <Pencil aria-hidden="true" />
                          </button>
                        ) : null}
                        {mayDelete ? (
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            onClick={() => setDeleting(row)}
                            aria-label={t('common.delete')}
                            title={t('common.delete')}
                          >
                            <Trash2 aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {!pump.canEdit ? <p className="muted sm kl-foot">{t('kolonka.readOnly')}</p> : null}

      <ReadingModal
        open={adding || editing !== null}
        pump={pump}
        fuel={fuel}
        reading={editing}
        onClose={() => {
          setAdding(false)
          setEditing(null)
        }}
      />
      <ReasonModal
        open={deleting !== null}
        title={t('kolonka.reading.deleteTitle')}
        sub={t(
          deleting?.source === 'device'
            ? 'kolonka.reading.deleteDeviceBody'
            : 'kolonka.reading.deleteBody',
        )}
        confirmLabel={t('void.confirm')}
        danger
        pending={remove.isPending}
        onConfirm={(reason) => void confirmDelete(reason)}
        onClose={() => setDeleting(null)}
      />
    </>
  )
}

function KassaTab({ pump, fuel }: { pump: PumpOverview; fuel: FuelCategory | undefined }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const [range, setRange] = useState<Range>('today')
  const now = useNow(60_000)
  const span = useMemo(() => rangeOf(range, now), [range, now])
  const sales = usePumpSales(pump.id, span)
  const readings = usePumpReadings(pump.id, span)
  const rows = sales.data ?? []
  const kassa = rows.reduce((sum, row) => sum + row.quantity, 0)
  const device = (readings.data ?? [])
    .filter((row) => row.source === 'device')
    .reduce((sum, row) => sum + (row.volume ?? 0), 0)
  const qty = (value: number) =>
    fuel ? formatQuantity(value, fuel.unit, language) : formatNumber(value, 3)

  return (
    <>
      <div className="section-head">
        <Seg<Range>
          label={t('kolonka.range.label')}
          value={range}
          onChange={setRange}
          options={[
            { value: 'today', label: t('kolonka.range.today') },
            { value: 'week', label: t('kolonka.range.week') },
            { value: 'month', label: t('kolonka.range.month') },
          ]}
        />
      </div>
      <div className="kl-summary">
        <div>
          <span>{t('kolonka.kassa.entered')}</span>
          <strong>{qty(kassa)}</strong>
        </div>
        <div>
          <span>{t('kolonka.kassa.device')}</span>
          <strong>{pump.deviceLastSeenAt ? qty(device) : '—'}</strong>
        </div>
        <div>
          <span>{t('kolonka.kassa.diff')}</span>
          <strong>{pump.deviceLastSeenAt ? qty(device - kassa) : '—'}</strong>
        </div>
      </div>
      <p className="muted sm kl-foot">{t('kolonka.kassa.hint')}</p>
      {sales.isPending ? (
        <Skel height={160} />
      ) : sales.isError ? (
        <div className="alert">{t(`errors.${toAppError(sales.error).code}`)}</div>
      ) : rows.length === 0 ? (
        <div className="empty">{t('kolonka.kassa.none')}</div>
      ) : (
        <div className="table-wrap">
          <table className="tbl">
            <thead>
              <tr>
                <th scope="col">{t('kolonka.reading.at')}</th>
                <th scope="col" className="right">
                  {t('kolonka.kassa.meter')}
                </th>
                <th scope="col" className="right">
                  {t('kolonka.reading.volume')}
                </th>
                <th scope="col" className="right">
                  {t('kolonka.reading.amount')}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="nowrap">{formatDateTime(new Date(row.soldAt), language)}</td>
                  <td className="right num">
                    {row.meterStart === null || row.meterEnd === null
                      ? '—'
                      : `${formatNumber(row.meterStart, 3)} → ${formatNumber(row.meterEnd, 3)}`}
                  </td>
                  <td className="right num">{qty(row.quantity)}</td>
                  <td className="right">
                    <Money value={row.amount} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}

/** Kolonkaga biriktirilgan odamlar: admin qo'shadi va olib tashlaydi, qolganlar ko'radi */
function AccessTab({ pump }: { pump: PumpOverview }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const isAdmin = profile.role === 'admin'
  return (
    <>
      <p className="muted sm" style={{ marginTop: 0 }}>
        {t('kolonka.access.hint')}
      </p>
      {pump.editors.length === 0 ? (
        <div className="empty">{t('kolonka.access.none')}</div>
      ) : (
        <ul className="kl-editors">
          {pump.editors.map((editor) => (
            <EditorRow key={editor.id} pumpId={pump.id} editor={editor} removable={isAdmin} />
          ))}
        </ul>
      )}
      {isAdmin ? <AddEditor pump={pump} /> : null}
    </>
  )
}

function EditorRow({
  pumpId,
  editor,
  removable,
}: {
  pumpId: string
  editor: PumpOverview['editors'][number]
  removable: boolean
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const remove = useRemovePumpEditor()
  return (
    <li>
      <span className="avatar sm" aria-hidden="true">
        {editor.fullName.trim().charAt(0).toUpperCase() || '?'}
      </span>
      <span className="fill">
        <strong>{editor.fullName || '—'}</strong>
        <span className="muted sm">{t(`roles.${editor.role}`)}</span>
      </span>
      {removable ? (
        <button
          type="button"
          className="btn btn-sm"
          disabled={remove.isPending}
          onClick={() =>
            remove.mutate(
              { pumpId, userId: editor.id },
              {
                onSuccess: () => toast(t('kolonka.access.removed', { name: editor.fullName })),
                onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
              },
            )
          }
          aria-label={t('kolonka.access.remove', { name: editor.fullName })}
          title={t('kolonka.access.remove', { name: editor.fullName })}
        >
          <X aria-hidden="true" />
        </button>
      ) : null}
    </li>
  )
}

function AddEditor({ pump }: { pump: PumpOverview }) {
  const { t } = useTranslation()
  const toast = useToast()
  const users = useAdminUsers()
  const add = useAddPumpEditor()
  const selectId = useId()
  const [userId, setUserId] = useState('')
  const taken = new Set(pump.editors.map((editor) => editor.id))
  const stationId = useCurrentStationId()
  // Faqat kolonka turgan (hozir tanlangan) zapravkaning xodimlari
  const candidates = (users.data ?? []).filter(
    (user) =>
      user.isActive &&
      (stationId === null || user.stationId === stationId) &&
      (user.role === 'owner' || user.role === 'cashier' || user.role === 'operator') &&
      !taken.has(user.id),
  )

  function submit() {
    if (!userId) return
    const name = candidates.find((user) => user.id === userId)?.fullName ?? ''
    add.mutate(
      { pumpId: pump.id, userId },
      {
        onSuccess: () => {
          toast(t('kolonka.access.added', { name }))
          setUserId('')
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  return (
    <div className="kl-add-editor">
      <label className="lbl" htmlFor={selectId}>
        {t('kolonka.access.choose')}
      </label>
      <div className="input-row">
        <select
          id={selectId}
          className="field"
          value={userId}
          onChange={(event) => setUserId(event.target.value)}
        >
          <option value="">{t('kolonka.access.placeholder')}</option>
          {candidates.map((user) => (
            <option key={user.id} value={user.id}>
              {user.fullName} — {t(`roles.${user.role}`)}
            </option>
          ))}
        </select>
        <button
          type="button"
          className="btn btn-primary"
          onClick={submit}
          disabled={!userId || add.isPending}
        >
          <UserPlus aria-hidden="true" />
          {t('kolonka.access.add')}
        </button>
      </div>
      {users.data && candidates.length === 0 ? (
        <div className="hint">{t('kolonka.access.noCandidates')}</div>
      ) : null}
    </div>
  )
}

/** Qurilmani ulash: kalit (faqat admin) va yo'riqnoma */
function DeviceTab({ pump }: { pump: PumpOverview }) {
  const { t } = useTranslation()
  const toast = useToast()
  const profile = useCurrentProfile()
  const issue = useIssuePumpKey()
  const revoke = useRevokePumpKey()
  const [key, setKey] = useState<string | null>(null)
  const [confirm, setConfirm] = useState<'issue' | 'revoke' | null>(null)
  const isAdmin = profile.role === 'admin'
  const endpoint = `${window.location.origin}/api/kolonka`
  const sample = JSON.stringify(
    {
      time: '2026-12-14T08:30:00+05:00',
      volume: 12.5,
      price: 4500,
      pressure: 198.5,
      temperature: 18.2,
      meter: 123456.7,
      id: 'evt-1001',
    },
    null,
    2,
  )

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text)
      toast(t('kolonka.device.copied'))
    } catch {
      toast(t('kolonka.device.copyFailed'), true)
    }
  }

  function run() {
    const action = confirm
    setConfirm(null)
    if (action === 'issue') {
      issue.mutate(pump.id, {
        onSuccess: (value) => setKey(value),
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      })
    } else if (action === 'revoke') {
      revoke.mutate(pump.id, {
        onSuccess: () => {
          setKey(null)
          toast(t('kolonka.device.revoked'))
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      })
    }
  }

  return (
    <>
      <div className="kl-device-head">
        <DeviceBadge pump={pump} />
        {isAdmin && pump.deviceKeyHint ? (
          <span className="muted sm">
            {t('kolonka.device.keyHint', { hint: pump.deviceKeyHint })}
          </span>
        ) : null}
      </div>

      {isAdmin ? (
        <>
          {key ? (
            <div className="kl-key" role="status">
              <div className="alert warn">{t('kolonka.device.keyOnce')}</div>
              <div className="input-row">
                <code className="kl-code">{key}</code>
                <button type="button" className="btn" onClick={() => void copy(key)}>
                  <Copy aria-hidden="true" />
                  {t('kolonka.device.copy')}
                </button>
              </div>
            </div>
          ) : null}
          <div className="btn-row" style={{ margin: '12px 0' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setConfirm('issue')}
              disabled={issue.isPending}
            >
              <KeyRound aria-hidden="true" />
              {pump.hasKey ? t('kolonka.device.reissue') : t('kolonka.device.issue')}
            </button>
            {pump.hasKey ? (
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setConfirm('revoke')}
                disabled={revoke.isPending}
              >
                <Trash2 aria-hidden="true" />
                {t('kolonka.device.revoke')}
              </button>
            ) : null}
          </div>
        </>
      ) : (
        <p className="muted sm">{t('kolonka.device.adminOnly')}</p>
      )}

      <h4 className="kl-h4">{t('kolonka.device.howTitle')}</h4>
      <ol className="kl-steps">
        <li>{t('kolonka.device.step1')}</li>
        <li>
          {t('kolonka.device.step2')}
          <div className="input-row">
            <code className="kl-code">POST {endpoint}</code>
            <button type="button" className="btn btn-sm" onClick={() => void copy(endpoint)}>
              <Copy aria-hidden="true" />
            </button>
          </div>
        </li>
        <li>
          {t('kolonka.device.step3')}
          <code className="kl-code">Authorization: Bearer zk_…</code>
        </li>
        <li>
          {t('kolonka.device.step4')}
          <pre className="kl-pre">{sample}</pre>
        </li>
      </ol>
      <p className="muted sm">{t('kolonka.device.fields')}</p>

      <ConfirmModal
        open={confirm !== null}
        title={confirm === 'revoke' ? t('kolonka.device.revoke') : t('kolonka.device.issueTitle')}
        body={
          confirm === 'revoke'
            ? t('kolonka.device.revokeBody')
            : pump.hasKey
              ? t('kolonka.device.reissueBody')
              : t('kolonka.device.issueBody')
        }
        confirmLabel={
          confirm === 'revoke' ? t('kolonka.device.revoke') : t('kolonka.device.issueConfirm')
        }
        danger={confirm === 'revoke' || Boolean(pump.hasKey)}
        onConfirm={run}
        onClose={() => setConfirm(null)}
      />
    </>
  )
}

function PumpDetail({
  pump,
  fuel,
  onClose,
}: {
  pump: PumpOverview
  fuel: FuelCategory | undefined
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const [tab, setTab] = useState<DetailTab>('data')
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={pump.name}
      sub={fuel ? `${fuel.name[language]} · ${formatUnit(fuel.unit, language)}` : undefined}
      footer={
        <button type="button" className="btn" onClick={onClose}>
          {t('common.close')}
        </button>
      }
    >
      <Tabs<DetailTab>
        label={pump.name}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'data', label: t('kolonka.tabs.data') },
          { value: 'kassa', label: t('kolonka.tabs.kassa') },
        ]}
      />
      <div className="kl-tab">
        {tab === 'data' ? (
          <DataTab pump={pump} fuel={fuel} />
        ) : (
          <KassaTab pump={pump} fuel={fuel} />
        )}
      </div>
    </Modal>
  )
}

// ── Kolonka kartasi ─────────────────────────────────────────────────────────

function PumpCard({
  pump,
  fuel,
  onOpen,
}: {
  pump: PumpOverview
  fuel: FuelCategory | undefined
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const ago = useTimeAgo()
  const pressureText = usePressure()
  const qty = (value: number) =>
    fuel ? formatQuantity(value, fuel.unit, language) : formatNumber(value, 3)

  return (
    <article className={pump.isActive ? 'card kl-card' : 'card kl-card off'}>
      <header className="kl-card-head">
        <div>
          <h3>{pump.name}</h3>
          <span className="muted sm">{fuel ? fuel.name[language] : '—'}</span>
        </div>
        <div className="kl-badges">
          {!pump.isActive ? <span className="badge badge-warn">{t('kolonka.off')}</span> : null}
          {pump.canEdit ? <span className="badge badge-ok">{t('kolonka.youCanEdit')}</span> : null}
        </div>
      </header>

      <DeviceBadge pump={pump} />

      <div className="kl-pressure">
        <CircleGauge aria-hidden="true" />
        <div>
          <span className="muted sm">{t('kolonka.pressure')}</span>
          <strong>{pressureText(pump.lastPressure?.value ?? null)}</strong>
          <span className="muted sm">
            {pump.lastPressure ? ago(pump.lastPressure.at) : t('kolonka.noData')}
          </span>
        </div>
        {pump.last?.temperature != null ? (
          <span className="kl-temp" title={t('kolonka.reading.temperature')}>
            <Thermometer aria-hidden="true" />
            {formatNumber(pump.last.temperature, 1)}°
          </span>
        ) : null}
      </div>

      <dl className="kl-stats">
        <div>
          <dt>{t('kolonka.todayVolume')}</dt>
          <dd>{qty(pump.today.volume)}</dd>
        </div>
        <div>
          <dt>{t('kolonka.todayAmount')}</dt>
          <dd>
            <Money value={pump.today.amount} />
          </dd>
        </div>
        <div>
          <dt>{t('kolonka.kassaToday')}</dt>
          <dd>{qty(pump.kassaToday.quantity)}</dd>
        </div>
        <div>
          <dt>{t('kolonka.records')}</dt>
          <dd>{formatNumber(pump.today.count)}</dd>
        </div>
      </dl>

      <div className="kl-people">
        <Users aria-hidden="true" />
        <span>
          {pump.editors.length === 0
            ? t('kolonka.access.none')
            : pump.editors.map((editor) => editor.fullName).join(', ')}
        </span>
      </div>

      <footer className="btn-row">
        <button type="button" className="btn btn-primary btn-sm" onClick={onOpen}>
          <Eye aria-hidden="true" />
          {t('kolonka.open')}
        </button>
      </footer>
    </article>
  )
}

/**
 * Kolonkalar paneli (kassir, ega, operator va admin): har bir kolonkaning bosimi, bugun
 * qancha quyilgani, qurilma ulanganmi, kim ma'lumot kirita oladi. Kolonkani admin va ega
 * qo'shadi; ma'lumotni faqat admin biriktirgan odam kiritadi (bazada ham shunday).
 */
export function KolonkalarPage() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const overview = usePumpOverview()
  const fuels = usePanelFuels()
  const now = useNow(30_000)
  const [openId, setOpenId] = useState<string | null>(null)
  const list = overview.data ?? []
  const fuelList = fuels.data ?? []
  const fuelOf = (id: string) => fuelList.find((fuel) => fuel.id === id)
  // Kolonka qo'shish, sozlash va qurilma ulash — admin panelda (Qurilmalar)
  const canManage = adminItemsFor(profile).some((item) => item.key === 'devices')
  const opened = list.find((pump) => pump.id === openId) ?? null
  const online = list.filter((pump) => deviceState(pump.deviceLastSeenAt, now) === 'online').length
  const pressures = list.flatMap((pump) =>
    pump.lastPressure && pump.isActive ? [pump.lastPressure.value] : [],
  )
  const editable = list.filter((pump) => pump.canEdit).length
  const pressureText = usePressure()

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c2)' } as CSSProperties}>
          <div className="res-ico">
            <CircleGauge aria-hidden="true" />
          </div>
          <div>
            <h1>{t('nav.kolonka')}</h1>
            <p>{t('kolonka.sub')}</p>
          </div>
        </div>
        {canManage ? (
          <div className="btn-row">
            <Link className="btn" to={`${adminPath('devices')}?tab=pumps`}>
              <Settings2 aria-hidden="true" />
              {t('admin.devices.manage')}
            </Link>
          </div>
        ) : null}
      </div>

      <div className="ad-grid mini-stats">
        <div className="card">
          <div className="stat-label">{t('kolonka.kpi.pumps')}</div>
          <div className="stat-value">
            {formatNumber(list.filter((pump) => pump.isActive).length)}
          </div>
          <div className="stat-sub">{t('kolonka.kpi.pumpsSub', { n: list.length })}</div>
        </div>
        <div className="card">
          <div className="stat-label">{t('kolonka.kpi.online')}</div>
          <div className="stat-value">{formatNumber(online)}</div>
          <div className="stat-sub">{t('kolonka.kpi.onlineSub')}</div>
        </div>
        <div className="card">
          <div className="stat-label">{t('kolonka.kpi.pressure')}</div>
          <div className="stat-value">
            {pressures.length
              ? pressures.length === 1
                ? pressureText(pressures[0] ?? null)
                : `${formatNumber(Math.min(...pressures), 1)}–${formatNumber(Math.max(...pressures), 1)}`
              : '—'}
          </div>
          <div className="stat-sub">{t('kolonka.kpi.pressureSub')}</div>
        </div>
        <div className="card">
          <div className="stat-label">{t('kolonka.kpi.mine')}</div>
          <div className="stat-value">{formatNumber(editable)}</div>
          <div className="stat-sub">{t('kolonka.kpi.mineSub')}</div>
        </div>
      </div>

      {profile.role !== 'admin' && editable === 0 && list.length > 0 ? (
        <div className="alert info">{t('kolonka.readOnly')}</div>
      ) : null}

      {overview.isPending ? (
        <Skel height={320} />
      ) : overview.isError ? (
        <div className="alert">{t(`errors.${toAppError(overview.error).code}`)}</div>
      ) : list.length === 0 ? (
        <div className="card empty">
          <Cpu aria-hidden="true" />
          <p>{t('kolonka.empty')}</p>
        </div>
      ) : (
        <div className="kl-grid">
          {list.map((pump) => (
            <PumpCard
              key={pump.id}
              pump={pump}
              fuel={fuelOf(pump.fuelId)}
              onOpen={() => setOpenId(pump.id)}
            />
          ))}
        </div>
      )}

      {opened ? (
        <PumpDetail pump={opened} fuel={fuelOf(opened.fuelId)} onClose={() => setOpenId(null)} />
      ) : null}
    </div>
  )
}

/**
 * Admin panel → Qurilmalar → Kolonkalar: kolonka qo'shish va sozlash, qurilmani ulash
 * (kalit) va kim ma'lumot kiritishi. Natijalar (bosim, quyilgan, kassa) — saytdagi Kolonkalar.
 */
export function PumpDevicesPanel({ initialOpenId = null }: { initialOpenId?: string | null } = {}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const overview = usePumpOverview()
  const fuels = usePanelFuels()
  const [setup, setSetup] = useState<{ pump: Pump | null } | null>(null)
  // Umumiy ko'rinishdagi sxemadan kelinsa — o'sha kolonkaning "Qurilma" oynasi darhol ochiladi
  const [opened, setOpened] = useState<{ id: string; tab: SetupTab } | null>(
    initialOpenId ? { id: initialOpenId, tab: 'device' } : null,
  )
  const list = overview.data ?? []
  const fuelList = fuels.data ?? []
  const canCreate = can(profile, 'kolonka', 'create')
  const canSetup = can(profile, 'kolonka', 'edit')
  const pump = list.find((item) => item.id === opened?.id) ?? null

  return (
    <>
      <div className="section-head" style={{ marginBottom: 12 }}>
        <p className="muted sm" style={{ margin: 0 }}>
          {t('admin.devices.pumpsHint')}
        </p>
        {canCreate ? (
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => setSetup({ pump: null })}
            disabled={fuels.isPending}
          >
            <Plus aria-hidden="true" />
            {t('panels.rahbar.pumps.add')}
          </button>
        ) : null}
      </div>

      {overview.isPending ? (
        <Skel height={240} />
      ) : overview.isError ? (
        <div className="alert">{t(`errors.${toAppError(overview.error).code}`)}</div>
      ) : list.length === 0 ? (
        <div className="card empty">
          <Cpu aria-hidden="true" />
          <p>{t('kolonka.empty')}</p>
        </div>
      ) : (
        <div className="card" style={{ padding: 0 }}>
          <div className="table-wrap">
            <table className="tbl" style={{ minWidth: 760 }}>
              <thead>
                <tr>
                  <th>{t('admin.f.name')}</th>
                  <th>{t('admin.devices.fuel')}</th>
                  <th>{t('admin.devices.device')}</th>
                  <th>{t('kolonka.tabs.access')}</th>
                  <th className="right">{t('common.actions')}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((item) => {
                  const fuel = fuelList.find((row) => row.id === item.fuelId)
                  return (
                    <tr key={item.id}>
                      <td>
                        <strong>{item.name}</strong>{' '}
                        {!item.isActive ? (
                          <span className="badge badge-warn">{t('kolonka.off')}</span>
                        ) : null}
                      </td>
                      <td>{fuel ? fuel.name[language] : '—'}</td>
                      <td>
                        <DeviceBadge pump={item} />
                      </td>
                      <td className="muted sm">
                        {item.editors.length === 0
                          ? t('kolonka.access.none')
                          : item.editors.map((editor) => editor.fullName).join(', ')}
                      </td>
                      <td className="right nowrap">
                        <div className="btn-row" style={{ justifyContent: 'flex-end' }}>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            onClick={() => setOpened({ id: item.id, tab: 'device' })}
                          >
                            <KeyRound aria-hidden="true" />
                            {t('admin.devices.connect')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setOpened({ id: item.id, tab: 'access' })}
                          >
                            <Users aria-hidden="true" />
                            <span className="hide-sm">{t('kolonka.tabs.access')}</span>
                          </button>
                          {canSetup ? (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setSetup({ pump: toPump(item) })}
                              aria-label={t('kolonka.setup')}
                              title={t('kolonka.setup')}
                            >
                              <Pencil aria-hidden="true" />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {pump && opened ? (
        <Modal
          open
          wide
          onClose={() => setOpened(null)}
          title={pump.name}
          footer={
            <button type="button" className="btn" onClick={() => setOpened(null)}>
              {t('common.close')}
            </button>
          }
        >
          <Tabs<SetupTab>
            label={pump.name}
            value={opened.tab}
            onChange={(tab) => setOpened({ id: pump.id, tab })}
            options={[
              { value: 'device', label: t('kolonka.tabs.device') },
              { value: 'access', label: t('kolonka.tabs.access') },
            ]}
          />
          <div className="kl-tab">
            {opened.tab === 'device' ? <DeviceTab pump={pump} /> : <AccessTab pump={pump} />}
          </div>
        </Modal>
      ) : null}
      <PumpModal
        open={setup !== null}
        pump={setup?.pump ?? null}
        pumps={list.map(toPump)}
        fuels={fuelList}
        onClose={() => setSetup(null)}
      />
    </>
  )
}
