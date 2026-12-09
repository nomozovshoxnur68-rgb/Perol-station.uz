import {
  Crosshair,
  Download,
  Eye,
  Gauge,
  MapPinned,
  Pencil,
  Plus,
  Star,
  Trash2,
} from 'lucide-react'
import { useId, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { CUSTOMER_PATH } from '@/app/navigation'
import { BranchMeta, StatusBadge } from '@/features/customer/components'
import { useBranchText, useTimeAgo } from '@/features/customer/hooks'
import { parseCoordinates } from '@/features/customer/geo'
import {
  useDeleteBranch,
  useDeleteBranchFuel,
  useBranches,
  useInsertBranchFuels,
  useQuickUpdateFuel,
  useSaveBranch,
  useSaveBranchFuel,
  useSetBranchStatus,
} from '@/features/customer/queries'
import {
  WEEKDAYS,
  type Branch,
  type BranchFuel,
  type BranchFuelInput,
  type BranchInput,
  type BranchStatusMode,
  type Weekday,
} from '@/features/customer/types'
import type { FuelKind } from '@/features/dashboard/types'
import { fetchFuelCategories } from '@/features/fuel/api'
import { useLanguage } from '@/i18n/useLanguage'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatUnit, type FuelUnit } from '@/lib/format'
import {
  decimalToInput,
  parseDecimal,
  validateDecimal,
  validateOptional,
  validatePhone,
  validateRequired,
} from '@/lib/validation'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { BranchStaffSection } from './BranchStaffBoxes'
import { ConfirmModal, Modal, Seg, Switch } from './kit'
import { useToast } from './toast'
import '@/features/customer/customer.css'
import '@/features/panels/panels.css'

const KINDS: readonly FuelKind[] = ['methane', 'propane', 'petrol', 'diesel']
const UNITS: readonly FuelUnit[] = ['m3', 'l', 'kg']
const DEFAULT_UNIT: Record<FuelKind, FuelUnit> = {
  methane: 'm3',
  propane: 'l',
  petrol: 'l',
  diesel: 'l',
}

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}

/* ───────────── Filial formasi ───────────── */

function BranchModal({
  branch,
  onClose,
}: {
  /** null — yangi filial */
  branch: Branch | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveBranch()
  const ids = {
    nameUz: useId(),
    nameRu: useId(),
    addressUz: useId(),
    addressRu: useId(),
    phone: useId(),
    location: useId(),
    opens: useId(),
    closes: useId(),
    mode: useId(),
    note: useId(),
    order: useId(),
  }
  const [nameUz, setNameUz] = useState(branch?.name.uz ?? '')
  const [nameRu, setNameRu] = useState(
    branch && branch.name.ru !== branch.name.uz ? branch.name.ru : '',
  )
  const [addressUz, setAddressUz] = useState(branch?.address.uz ?? '')
  const [addressRu, setAddressRu] = useState(branch?.address.ru ?? '')
  const [phone, setPhone] = useState(branch?.phone ?? '')
  const [location, setLocation] = useState(
    branch?.latitude !== null && branch?.latitude !== undefined && branch.longitude !== null
      ? `${branch.latitude}, ${branch.longitude}`
      : '',
  )
  const [is24h, setIs24h] = useState(branch?.is24h ?? false)
  const [opensAt, setOpensAt] = useState(branch?.opensAt ?? '07:00')
  const [closesAt, setClosesAt] = useState(branch?.closesAt ?? '23:00')
  const [daysOff, setDaysOff] = useState<Weekday[]>(branch?.daysOff ?? [])
  const [mode, setMode] = useState<BranchStatusMode>(branch?.statusMode ?? 'auto')
  const [note, setNote] = useState(branch?.statusNote ?? '')
  const [isMain, setIsMain] = useState(branch?.isMain ?? false)
  const [isActive, setIsActive] = useState(branch?.isActive ?? true)
  const [order, setOrder] = useState(String(branch?.sortOrder ?? 0))
  const [locating, setLocating] = useState(false)
  const [shown, setShown] = useState(false)

  const point = parseCoordinates(location)
  const errors = {
    nameUz: validateRequired(nameUz, 80),
    nameRu: validateOptional(nameRu, 80),
    addressUz: validateOptional(addressUz, 300),
    addressRu: validateOptional(addressRu, 300),
    phone: validatePhone(phone),
    location: location.trim() && !point ? ('locationInvalid' as const) : null,
    hours: !is24h && opensAt === closesAt ? ('hoursSame' as const) : null,
    note: validateOptional(note, 200),
    order: validateDecimal(order, { required: false, decimals: 0, max: 100_000 }),
  }
  const hasError = Object.values(errors).some(Boolean)

  function toggleDay(day: Weekday) {
    setDaysOff((current) =>
      current.includes(day) ? current.filter((item) => item !== day) : [...current, day],
    )
  }

  function useMyLocation() {
    if (!('geolocation' in navigator)) return toast(t('admin.branches.geoUnavailable'), true)
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false)
        setLocation(
          `${position.coords.latitude.toFixed(6)}, ${position.coords.longitude.toFixed(6)}`,
        )
      },
      () => {
        setLocating(false)
        toast(t('admin.branches.geoDenied'), true)
      },
      { enableHighAccuracy: true, timeout: 20_000 },
    )
  }

  async function submit() {
    setShown(true)
    if (hasError) return
    const input: BranchInput = {
      nameUz,
      nameRu,
      addressUz: addressUz || null,
      addressRu: addressRu || null,
      phone: phone || null,
      latitude: point?.lat ?? null,
      longitude: point?.lng ?? null,
      is24h,
      opensAt,
      closesAt,
      daysOff,
      statusMode: mode,
      statusNote: note || null,
      isMain,
      isActive,
      sortOrder: parseDecimal(order) ?? 0,
    }
    try {
      await save.mutateAsync({ id: branch?.id ?? null, input })
      toast(branch ? t('admin.branches.saved') : t('admin.branches.created'))
      onClose()
    } catch (error) {
      const code = toAppError(error).code
      toast(code === 'duplicate' ? t('admin.branches.duplicate') : t(`errors.${code}`), true)
    }
  }

  const err = (key: keyof typeof errors) =>
    shown && errors[key] ? (
      <div className="err">
        {errors[key] === 'locationInvalid'
          ? t('admin.branches.locationInvalid')
          : errors[key] === 'hoursSame'
            ? t('admin.branches.hoursSame')
            : t(`validation.${errors[key]}`)}
      </div>
    ) : null

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={branch ? t('admin.branches.edit') : t('admin.branches.add')}
      sub={t('admin.branches.formSub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void submit()}
            disabled={save.isPending}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div>
          <label className="lbl" htmlFor={ids.nameUz}>
            {t('admin.branches.nameUz')}
            <span className="req">*</span>
          </label>
          <input
            id={ids.nameUz}
            className="field"
            maxLength={80}
            value={nameUz}
            placeholder={t('admin.branches.namePlaceholder')}
            onChange={(event) => setNameUz(event.target.value)}
            aria-invalid={shown && Boolean(errors.nameUz)}
            data-autofocus
          />
          {err('nameUz')}
        </div>
        <div>
          <label className="lbl" htmlFor={ids.nameRu}>
            {t('admin.branches.nameRu')}
          </label>
          <input
            id={ids.nameRu}
            className="field"
            maxLength={80}
            value={nameRu}
            onChange={(event) => setNameRu(event.target.value)}
          />
          {err('nameRu')}
        </div>
        <div>
          <label className="lbl" htmlFor={ids.addressUz}>
            {t('admin.branches.addressUz')}
          </label>
          <input
            id={ids.addressUz}
            className="field"
            maxLength={300}
            value={addressUz}
            onChange={(event) => setAddressUz(event.target.value)}
          />
          {err('addressUz')}
        </div>
        <div>
          <label className="lbl" htmlFor={ids.addressRu}>
            {t('admin.branches.addressRu')}
          </label>
          <input
            id={ids.addressRu}
            className="field"
            maxLength={300}
            value={addressRu}
            onChange={(event) => setAddressRu(event.target.value)}
          />
          {err('addressRu')}
        </div>
        <div className="span2">
          <label className="lbl" htmlFor={ids.location}>
            {t('admin.branches.location')}
          </label>
          <div className="cu-inline">
            <input
              id={ids.location}
              className="field"
              value={location}
              placeholder={t('admin.branches.locationPlaceholder')}
              onChange={(event) => setLocation(event.target.value)}
              aria-invalid={shown && Boolean(errors.location)}
            />
            <button type="button" className="btn" onClick={useMyLocation} disabled={locating}>
              <Crosshair aria-hidden="true" />
              <span className="hide-sm">{t('admin.branches.myLocation')}</span>
            </button>
          </div>
          {err('location') ?? (
            <div className="hint">
              {point ? (
                <>
                  {t('admin.branches.locationOk', { coords: `${point.lat}, ${point.lng}` })}{' '}
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${point.lat}&mlon=${point.lng}#map=17/${point.lat}/${point.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {t('admin.branches.checkOnMap')}
                  </a>
                </>
              ) : (
                t('admin.branches.locationHint')
              )}
            </div>
          )}
        </div>
        <div>
          <label className="lbl" htmlFor={ids.phone}>
            {t('admin.branches.phone')}
          </label>
          <input
            id={ids.phone}
            className="field"
            inputMode="tel"
            placeholder="+998 71 200 00 00"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            aria-invalid={shown && Boolean(errors.phone)}
          />
          {err('phone')}
        </div>
        <div>
          <label className="lbl" htmlFor={ids.order}>
            {t('admin.branches.order')}
          </label>
          <input
            id={ids.order}
            className="field"
            inputMode="numeric"
            value={order}
            onChange={(event) => setOrder(event.target.value)}
            aria-invalid={shown && Boolean(errors.order)}
          />
          {err('order')}
        </div>

        <div className="span2 switch-line">
          <Switch checked={is24h} onChange={setIs24h} label={t('admin.branches.is24h')} />
          <div>
            <strong>{t('admin.branches.is24h')}</strong>
            <div className="muted sm">{t('admin.branches.is24hHint')}</div>
          </div>
        </div>
        {!is24h ? (
          <>
            <div>
              <label className="lbl" htmlFor={ids.opens}>
                {t('admin.branches.opensAt')}
              </label>
              <input
                id={ids.opens}
                type="time"
                className="field"
                value={opensAt}
                onChange={(event) => setOpensAt(event.target.value)}
              />
            </div>
            <div>
              <label className="lbl" htmlFor={ids.closes}>
                {t('admin.branches.closesAt')}
              </label>
              <input
                id={ids.closes}
                type="time"
                className="field"
                value={closesAt}
                onChange={(event) => setClosesAt(event.target.value)}
                aria-invalid={shown && Boolean(errors.hours)}
              />
              {err('hours') ?? <div className="hint">{t('admin.branches.overnightHint')}</div>}
            </div>
          </>
        ) : null}
        <div className="span2">
          <span className="lbl">{t('admin.branches.daysOff')}</span>
          <div className="cu-days" role="group" aria-label={t('admin.branches.daysOff')}>
            {WEEKDAYS.map((day) => (
              <label key={day} className="cu-day">
                <input
                  type="checkbox"
                  checked={daysOff.includes(day)}
                  onChange={() => toggleDay(day)}
                />
                {t(`customer.weekdays.${day}`)}
              </label>
            ))}
          </div>
          <div className="hint">{t('admin.branches.daysOffHint')}</div>
        </div>
        <div>
          <label className="lbl" htmlFor={ids.mode}>
            {t('admin.branches.statusMode')}
          </label>
          <select
            id={ids.mode}
            className="field"
            value={mode}
            onChange={(event) => setMode(event.target.value as BranchStatusMode)}
          >
            {(['auto', 'open', 'closed'] as const).map((value) => (
              <option key={value} value={value}>
                {t(`admin.branches.modes.${value}`)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="lbl" htmlFor={ids.note}>
            {t('admin.branches.note')}
          </label>
          <input
            id={ids.note}
            className="field"
            maxLength={200}
            value={note}
            placeholder={t('admin.branches.notePlaceholder')}
            onChange={(event) => setNote(event.target.value)}
          />
          {err('note')}
        </div>
        <div className="span2 switch-line">
          <Switch checked={isMain} onChange={setIsMain} label={t('admin.branches.isMain')} />
          <div>
            <strong>{t('admin.branches.isMain')}</strong>
            <div className="muted sm">{t('admin.branches.isMainHint')}</div>
          </div>
        </div>
        <div className="span2 switch-line">
          <Switch checked={isActive} onChange={setIsActive} label={t('admin.branches.isActive')} />
          <div>
            <strong>{t('admin.branches.isActive')}</strong>
            <div className="muted sm">{t('admin.branches.isActiveHint')}</div>
          </div>
        </div>
      </div>
    </Modal>
  )
}

/* ───────────── Yoqilg'i formasi ───────────── */

function FuelModal({
  branchId,
  fuel,
  onClose,
}: {
  branchId: string
  fuel: BranchFuel | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const save = useSaveBranchFuel()
  const ids = {
    kind: useId(),
    unit: useId(),
    nameUz: useId(),
    nameRu: useId(),
    price: useId(),
    pressure: useId(),
    order: useId(),
  }
  const [kind, setKind] = useState<FuelKind>(fuel?.kind ?? 'methane')
  const [unit, setUnit] = useState<FuelUnit>(fuel?.unit ?? 'm3')
  const [nameUz, setNameUz] = useState(fuel?.name.uz ?? '')
  const [nameRu, setNameRu] = useState(fuel && fuel.name.ru !== fuel.name.uz ? fuel.name.ru : '')
  const [price, setPrice] = useState(fuel ? decimalToInput(fuel.price, 2) : '')
  const [pressure, setPressure] = useState(
    fuel?.pressure !== null && fuel?.pressure !== undefined ? decimalToInput(fuel.pressure, 1) : '',
  )
  const [available, setAvailable] = useState(fuel?.isAvailable ?? true)
  const [order, setOrder] = useState(String(fuel?.sortOrder ?? 0))
  const [shown, setShown] = useState(false)

  const errors = {
    nameUz: validateRequired(nameUz, 60),
    nameRu: validateOptional(nameRu, 60),
    price: price.trim() ? validateDecimal(price, { decimals: 2, max: 10_000_000 }) : 'required',
    pressure: validateDecimal(pressure, { required: false, decimals: 1, max: 400 }),
    order: validateDecimal(order, { required: false, decimals: 0, max: 100_000 }),
  }
  const hasError = Object.values(errors).some(Boolean)

  function chooseKind(value: FuelKind) {
    setKind(value)
    if (!fuel) {
      setUnit(DEFAULT_UNIT[value])
      if (
        !nameUz.trim() ||
        KINDS.some((item) => t(`fuelKinds.${item}`, { lng: 'uz' }) === nameUz)
      ) {
        setNameUz(t(`fuelKinds.${value}`, { lng: 'uz' }))
        setNameRu(t(`fuelKinds.${value}`, { lng: 'ru' }))
      }
    }
  }

  async function submit() {
    setShown(true)
    if (hasError) return
    const input: BranchFuelInput = {
      branchId,
      kind,
      nameUz,
      nameRu,
      unit,
      price: parseDecimal(price) ?? 0,
      pressure: pressure.trim() ? parseDecimal(pressure) : null,
      isAvailable: available,
      sortOrder: parseDecimal(order) ?? 0,
    }
    try {
      await save.mutateAsync({ id: fuel?.id ?? null, input })
      toast(t('admin.branches.fuelSaved'))
      onClose()
    } catch (error) {
      const code = toAppError(error).code
      toast(code === 'duplicate' ? t('admin.branches.fuelDuplicate') : t(`errors.${code}`), true)
    }
  }

  const err = (key: keyof typeof errors) =>
    shown && errors[key] ? (
      <div className="err">{t(`validation.${errors[key]}`, { max: 400 })}</div>
    ) : null

  return (
    <Modal
      open
      onClose={onClose}
      title={fuel ? t('admin.branches.fuelEdit') : t('admin.branches.fuelAdd')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void submit()}
            disabled={save.isPending}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div>
          <label className="lbl" htmlFor={ids.kind}>
            {t('admin.f.kind')}
          </label>
          <select
            id={ids.kind}
            className="field"
            value={kind}
            onChange={(event) => chooseKind(event.target.value as FuelKind)}
            data-autofocus
          >
            {KINDS.map((value) => (
              <option key={value} value={value}>
                {t(`fuelKinds.${value}`)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="lbl" htmlFor={ids.unit}>
            {t('admin.f.unit')}
          </label>
          <select
            id={ids.unit}
            className="field"
            value={unit}
            onChange={(event) => setUnit(event.target.value as FuelUnit)}
          >
            {UNITS.map((value) => (
              <option key={value} value={value}>
                {formatUnit(value, language)}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="lbl" htmlFor={ids.nameUz}>
            {t('admin.f.nameUz')}
            <span className="req">*</span>
          </label>
          <input
            id={ids.nameUz}
            className="field"
            maxLength={60}
            value={nameUz}
            placeholder="AI-92"
            onChange={(event) => setNameUz(event.target.value)}
            aria-invalid={shown && Boolean(errors.nameUz)}
          />
          {err('nameUz')}
        </div>
        <div>
          <label className="lbl" htmlFor={ids.nameRu}>
            {t('admin.f.nameRu')}
          </label>
          <input
            id={ids.nameRu}
            className="field"
            maxLength={60}
            value={nameRu}
            onChange={(event) => setNameRu(event.target.value)}
          />
          {err('nameRu')}
        </div>
        <div>
          <label className="lbl" htmlFor={ids.price}>
            {t('admin.branches.price', { unit: formatUnit(unit, language) })}
            <span className="req">*</span>
          </label>
          <input
            id={ids.price}
            className="field"
            inputMode="decimal"
            value={price}
            placeholder="4500"
            onChange={(event) => setPrice(event.target.value)}
            aria-invalid={shown && Boolean(errors.price)}
          />
          {err('price')}
        </div>
        <div>
          <label className="lbl" htmlFor={ids.pressure}>
            {t('admin.branches.pressure')}
          </label>
          <input
            id={ids.pressure}
            className="field"
            inputMode="decimal"
            value={pressure}
            placeholder={kind === 'methane' ? '200' : ''}
            onChange={(event) => setPressure(event.target.value)}
            aria-invalid={shown && Boolean(errors.pressure)}
          />
          {err('pressure') ?? <div className="hint">{t('admin.branches.pressureHint')}</div>}
        </div>
        <div>
          <label className="lbl" htmlFor={ids.order}>
            {t('admin.branches.order')}
          </label>
          <input
            id={ids.order}
            className="field"
            inputMode="numeric"
            value={order}
            onChange={(event) => setOrder(event.target.value)}
          />
          {err('order')}
        </div>
        <div className="switch-line" style={{ alignSelf: 'end' }}>
          <Switch
            checked={available}
            onChange={setAvailable}
            label={t('admin.branches.available')}
          />
          <div>
            <strong>{t('admin.branches.available')}</strong>
            <div className="muted sm">{t('admin.branches.availableHint')}</div>
          </div>
        </div>
      </div>
    </Modal>
  )
}

/* ───────────── Narx va bosimni tez yangilash ───────────── */

function QuickFuelModal({ fuel, onClose }: { fuel: BranchFuel; onClose: () => void }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const update = useQuickUpdateFuel()
  const priceId = useId()
  const pressureId = useId()
  const [price, setPrice] = useState(decimalToInput(fuel.price, 2))
  const [pressure, setPressure] = useState(
    fuel.pressure === null ? '' : decimalToInput(fuel.pressure, 1),
  )
  const [available, setAvailable] = useState(fuel.isAvailable)
  const [shown, setShown] = useState(false)
  const priceError = price.trim()
    ? validateDecimal(price, { decimals: 2, max: 10_000_000 })
    : 'required'
  const pressureError = validateDecimal(pressure, { required: false, decimals: 1, max: 400 })

  async function submit() {
    setShown(true)
    if (priceError || pressureError) return
    try {
      await update.mutateAsync({
        id: fuel.id,
        values: {
          price: parseDecimal(price) ?? 0,
          pressure: pressure.trim() ? parseDecimal(pressure) : null,
          isAvailable: available,
        },
      })
      toast(t('admin.branches.fuelSaved'))
      onClose()
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('admin.branches.quickTitle', { name: fuel.name[language] })}
      sub={t('admin.branches.quickSub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void submit()}
            disabled={update.isPending}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div>
          <label className="lbl" htmlFor={priceId}>
            {t('admin.branches.price', { unit: formatUnit(fuel.unit, language) })}
          </label>
          <input
            id={priceId}
            className="field"
            inputMode="decimal"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            aria-invalid={shown && Boolean(priceError)}
            data-autofocus
          />
          {shown && priceError ? <div className="err">{t(`validation.${priceError}`)}</div> : null}
        </div>
        <div>
          <label className="lbl" htmlFor={pressureId}>
            {t('admin.branches.pressure')}
          </label>
          <input
            id={pressureId}
            className="field"
            inputMode="decimal"
            value={pressure}
            onChange={(event) => setPressure(event.target.value)}
            aria-invalid={shown && Boolean(pressureError)}
          />
          {shown && pressureError ? (
            <div className="err">{t(`validation.${pressureError}`)}</div>
          ) : (
            <div className="hint">{t('admin.branches.pressureHint')}</div>
          )}
        </div>
        <div className="span2 switch-line">
          <Switch
            checked={available}
            onChange={setAvailable}
            label={t('admin.branches.available')}
          />
          <div>
            <strong>{t('admin.branches.available')}</strong>
            <div className="muted sm">{t('admin.branches.availableHint')}</div>
          </div>
        </div>
      </div>
    </Modal>
  )
}

/* ───────────── Filial kartasi ───────────── */

type Dialog =
  | { kind: 'branch'; branch: Branch | null }
  | { kind: 'fuel'; branchId: string; fuel: BranchFuel | null }
  | { kind: 'quick'; fuel: BranchFuel }
  | { kind: 'deleteBranch'; branch: Branch }
  | { kind: 'deleteFuel'; fuel: BranchFuel }

/** Bo'lim berilgan xodimning huquqlari (admin — hammasi) */
interface BranchPerms {
  edit: boolean
  remove: boolean
}

function BranchCard({
  branch,
  open,
  perms,
}: {
  branch: Branch
  open: (dialog: Dialog) => void
  perms: BranchPerms
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const text = useBranchText()
  const ago = useTimeAgo()
  const demo = useDemo()
  const setStatus = useSetBranchStatus()
  const insertFuels = useInsertBranchFuels()

  async function changeMode(mode: BranchStatusMode) {
    try {
      await setStatus.mutateAsync({ id: branch.id, mode, note: branch.statusNote })
      toast(t(`admin.branches.modeSet.${mode}`))
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    }
  }

  /** Asosiy "Yoqilg'i turlari"dagi (kassa ishlatadigan) nom va narxlarni shu filialga ko'chiradi */
  async function importFuels() {
    if (demo) return toast(t('errors.demo'), true)
    try {
      const categories = await fetchFuelCategories()
      const existing = new Set(branch.fuels.map((fuel) => fuel.name.uz.trim().toLowerCase()))
      const inputs: BranchFuelInput[] = categories
        .filter((category) => category.isActive)
        .filter((category) => !existing.has(category.name.uz.trim().toLowerCase()))
        .map((category, index) => ({
          branchId: branch.id,
          kind: category.kind,
          nameUz: category.name.uz,
          nameRu: category.name.ru,
          unit: category.unit,
          price: category.price,
          pressure: null,
          isAvailable: true,
          sortOrder: branch.fuels.length + index,
        }))
      if (inputs.length === 0) return toast(t('admin.branches.importNothing'))
      await insertFuels.mutateAsync(inputs)
      toast(t('admin.branches.imported', { n: inputs.length }))
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    }
  }

  return (
    <section className="card" aria-label={text.name(branch)}>
      <div className="section-head" style={{ flexWrap: 'wrap' }}>
        <div style={{ display: 'grid', gap: 6 }}>
          <div className="cu-status">
            <h2 className="section-title" style={{ fontSize: 16 }}>
              {branch.name.uz}
            </h2>
            {branch.isMain ? (
              <span className="badge badge-info">
                <Star aria-hidden="true" />
                {t('customer.main')}
              </span>
            ) : null}
            {!branch.isActive ? (
              <span className="badge badge-warn">{t('admin.branches.hidden')}</span>
            ) : null}
          </div>
          {branch.name.ru !== branch.name.uz ? (
            <div className="muted sm" style={{ fontWeight: 400 }}>
              {branch.name.ru}
            </div>
          ) : null}
          <StatusBadge branch={branch} />
        </div>
        <div className="btn-row">
          {perms.edit ? (
            <>
              <Seg
                label={t('admin.branches.statusMode')}
                value={branch.statusMode}
                onChange={(mode) => void changeMode(mode)}
                options={[
                  { value: 'auto', label: t('admin.branches.modes.auto') },
                  { value: 'open', label: t('admin.branches.modes.open') },
                  { value: 'closed', label: t('admin.branches.modes.closed') },
                ]}
              />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => open({ kind: 'branch', branch })}
              >
                <Pencil aria-hidden="true" />
                {t('common.edit')}
              </button>
            </>
          ) : null}
          {perms.remove ? (
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => open({ kind: 'deleteBranch', branch })}
              aria-label={t('admin.branches.deleteTitle', { name: branch.name.uz })}
            >
              <Trash2 aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>

      <div style={{ marginTop: 14 }}>
        {branch.statusNote ? (
          <div className="cu-note" style={{ marginBottom: 10 }}>
            {branch.statusNote}
          </div>
        ) : null}
        <BranchMeta branch={branch}>
          {branch.latitude === null ? (
            <div className="muted">
              <MapPinned aria-hidden="true" />
              <span>{t('admin.branches.noLocation')}</span>
            </div>
          ) : null}
        </BranchMeta>
      </div>

      <BranchStaffSection branchId={branch.id} branchTitle={text.name(branch)} />

      <div className="section-head" style={{ margin: '18px 0 10px' }}>
        <h3 className="section-title">{t('admin.branches.fuels')}</h3>
        <div className="btn-row" hidden={!perms.edit}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void importFuels()}
            disabled={insertFuels.isPending}
            title={t('admin.branches.importHint')}
          >
            <Download aria-hidden="true" />
            <span className="hide-sm">{t('admin.branches.import')}</span>
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => open({ kind: 'fuel', branchId: branch.id, fuel: null })}
          >
            <Plus aria-hidden="true" />
            {t('admin.branches.fuelAdd')}
          </button>
        </div>
      </div>

      {branch.fuels.length === 0 ? (
        <div className="empty">{t('admin.branches.noFuels')}</div>
      ) : (
        <div className="table-wrap">
          <table className="tbl" style={{ minWidth: 720 }}>
            <thead>
              <tr>
                <th>{t('admin.f.name')}</th>
                <th className="right">{t('admin.branches.priceCol')}</th>
                <th className="right">{t('admin.branches.pressureCol')}</th>
                <th>{t('admin.f.status')}</th>
                <th>{t('admin.branches.updatedCol')}</th>
                <th className="right">{t('common.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {branch.fuels.map((fuel) => (
                <tr key={fuel.id}>
                  <td>
                    <span className={`cu-fuel-name k-${fuel.kind}`}>
                      <span className="cu-dot" aria-hidden="true" />
                      {fuel.name[language]}
                    </span>
                  </td>
                  <td className="right nowrap">
                    <strong>{formatNumber(fuel.price)}</strong>{' '}
                    <span className="muted sm">
                      {t('customer.perUnit', { unit: formatUnit(fuel.unit, language) })}
                    </span>
                  </td>
                  <td className="right nowrap">
                    {fuel.pressure === null
                      ? '—'
                      : t('customer.pressureValue', { value: formatNumber(fuel.pressure, 1) })}
                  </td>
                  <td>
                    {fuel.isAvailable ? (
                      <span className="badge badge-ok">{t('admin.branches.inStock')}</span>
                    ) : (
                      <span className="badge badge-bad">{t('customer.unavailable')}</span>
                    )}
                  </td>
                  <td className="nowrap muted sm">
                    {ago(
                      fuel.pressureUpdatedAt && fuel.pressureUpdatedAt > fuel.priceUpdatedAt
                        ? fuel.pressureUpdatedAt
                        : fuel.priceUpdatedAt,
                    )}
                  </td>
                  <td className="right nowrap">
                    <div
                      className="btn-row"
                      style={{ justifyContent: 'flex-end' }}
                      hidden={!perms.edit}
                    >
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => open({ kind: 'quick', fuel })}
                      >
                        <Gauge aria-hidden="true" />
                        {t('admin.branches.quick')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => open({ kind: 'fuel', branchId: branch.id, fuel })}
                        aria-label={t('common.edit')}
                        title={t('common.edit')}
                      >
                        <Pencil aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm btn-danger"
                        onClick={() => open({ kind: 'deleteFuel', fuel })}
                        aria-label={t('common.delete')}
                        title={t('common.delete')}
                      >
                        <Trash2 aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}

/* ───────────── Sahifa ───────────── */

/**
 * Admin → Filiallar va narxlar: yangi filial (manzil, xaritadagi joy, telefon),
 * ish vaqti, ochiq/yopiq holati, har bir yoqilg'ining narxi, bosimi va borligi.
 * Mijozlar buni /mijoz panelida ko'radi. O'zgartirish faqat admin uchun (bazada ham).
 */
export function AdminBranchesPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const demo = useDemo()
  const branches = useBranches()
  const removeBranch = useDeleteBranch()
  const removeFuel = useDeleteBranchFuel()
  const profile = useCurrentProfile()
  const canCreate = can(profile, 'branches', 'create')
  const perms: BranchPerms = {
    edit: can(profile, 'branches', 'edit'),
    remove: can(profile, 'branches', 'delete'),
  }
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const list = branches.data ?? []
  const close = () => setDialog(null)

  async function confirmDelete() {
    if (!dialog) return
    try {
      if (dialog.kind === 'deleteBranch') {
        await removeBranch.mutateAsync(dialog.branch.id)
        toast(t('admin.branches.deleted'))
      } else if (dialog.kind === 'deleteFuel') {
        await removeFuel.mutateAsync(dialog.fuel.id)
        toast(t('admin.branches.fuelDeleted'))
      }
      close()
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    }
  }

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head">
          <div className="res-ico" style={{ '--k': 'var(--c3)' } as CSSProperties}>
            <MapPinned aria-hidden="true" />
          </div>
          <div>
            <div className="eyebrow">{t('admin.title')}</div>
            <h1>{t('admin.pages.branches')}</h1>
            <p>{t('admin.branches.sub')}</p>
          </div>
        </div>
        <div className="btn-row">
          <Link className="btn" to={`${CUSTOMER_PATH}/narxlar`}>
            <Eye aria-hidden="true" />
            {t('admin.branches.preview')}
          </Link>
          {canCreate ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setDialog({ kind: 'branch', branch: null })}
            >
              <Plus aria-hidden="true" />
              {t('admin.branches.add')}
            </button>
          ) : null}
        </div>
      </div>

      {demo ? <div className="alert warn">{t('admin.crud.demoNote')}</div> : null}

      {branches.isError ? (
        <div className="alert">{t(`errors.${toAppError(branches.error).code}`)}</div>
      ) : branches.isPending ? (
        <div className="card skeleton" style={{ height: 320 }} />
      ) : list.length === 0 ? (
        <div className="card empty">
          <p>{t('admin.branches.empty')}</p>
          {canCreate ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setDialog({ kind: 'branch', branch: null })}
            >
              <Plus aria-hidden="true" />
              {t('admin.branches.add')}
            </button>
          ) : null}
        </div>
      ) : (
        list.map((branch) => (
          <BranchCard key={branch.id} branch={branch} open={setDialog} perms={perms} />
        ))
      )}

      {dialog?.kind === 'branch' ? <BranchModal branch={dialog.branch} onClose={close} /> : null}
      {dialog?.kind === 'fuel' ? (
        <FuelModal branchId={dialog.branchId} fuel={dialog.fuel} onClose={close} />
      ) : null}
      {dialog?.kind === 'quick' ? <QuickFuelModal fuel={dialog.fuel} onClose={close} /> : null}
      <ConfirmModal
        open={dialog?.kind === 'deleteBranch' || dialog?.kind === 'deleteFuel'}
        title={
          dialog?.kind === 'deleteBranch'
            ? t('admin.branches.deleteTitle', { name: dialog.branch.name.uz })
            : dialog?.kind === 'deleteFuel'
              ? t('admin.branches.fuelDeleteTitle', { name: dialog.fuel.name.uz })
              : ''
        }
        body={
          dialog?.kind === 'deleteBranch'
            ? t('admin.branches.deleteBody')
            : t('admin.branches.fuelDeleteBody')
        }
        confirmLabel={t('common.delete')}
        danger
        pending={removeBranch.isPending || removeFuel.isPending}
        onConfirm={() => void confirmDelete()}
        onClose={close}
      />
    </div>
  )
}
