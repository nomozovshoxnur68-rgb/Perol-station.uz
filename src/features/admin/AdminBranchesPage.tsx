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
  useFuelSources,
  useImportBranchFuels,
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
import { useCurrentBranch } from '@/components/layout/branch'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { BranchStaffSection } from './BranchStaffBoxes'
import { ConfirmModal, Modal, Seg, Skel, Switch } from './kit'
import { StationModal, StationSection, type StationAction } from './StationBoxes'
import { useDeleteStation, useStations, type Station } from './stations'
import { CreateUserModal } from './UserAccessBoxes'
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
  stationId,
  onClose,
}: {
  /** null — yangi filial */
  branch: Branch | null
  /** Qaysi zapravkaning shoxobchasi */
  stationId: string | null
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
      stationId,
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

/** Bog'langan narx shu yerda o'zgarmaydi: qayerda o'zgarishi va (shu shoxobcha tanlangan bo'lsa) havola */
function LinkedPriceHint({ branchId }: { branchId: string }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const here = useCurrentBranch()?.id === branchId
  return (
    <div className="hint">
      {t('admin.branches.linkedPrice')}{' '}
      {here && can(profile, 'fuel', 'edit') ? (
        <Link
          className="link-btn"
          to={profile.role === 'admin' ? '/admin/fuel' : '/yoqilgi-turlari'}
        >
          {t('admin.branches.linkedOpen')}
        </Link>
      ) : null}
    </div>
  )
}

/**
 * Mijozlar ro'yxatidagi yoqilg'i. Narx ikki xil: yoqilg'i turiga bog'langan (narx, birlik va tur
 * o'shandan, o'zi yangilanadi) yoki qo'lda. Yangi qatorda birinchi bo'sh yoqilg'i turi tanlangan turadi.
 */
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
  const sources = useFuelSources(branchId)
  const ids = {
    source: useId(),
    kind: useId(),
    unit: useId(),
    nameUz: useId(),
    nameRu: useId(),
    price: useId(),
    pressure: useId(),
    order: useId(),
  }
  // undefined — admin hali tanlamagan (yangi qator); null — qo'lda
  const [picked, setPicked] = useState<string | null | undefined>(fuel ? fuel.sourceId : undefined)
  const free = (sources.data ?? []).filter(
    (item) => item.rowId === null || (fuel !== null && item.rowId === fuel.id),
  )
  const sourceId = picked === undefined ? (free.find((item) => item.isActive)?.id ?? null) : picked
  const source = free.find((item) => item.id === sourceId) ?? null
  const linked = sourceId !== null

  const [ownKind, setOwnKind] = useState<FuelKind>(fuel?.kind ?? 'methane')
  const [ownUnit, setOwnUnit] = useState<FuelUnit>(fuel?.unit ?? 'm3')
  const [ownPrice, setOwnPrice] = useState(fuel ? decimalToInput(fuel.price, 2) : '')
  const kind = source?.kind ?? ownKind
  const unit = source?.unit ?? ownUnit
  const price = source ? decimalToInput(source.price, 2) : ownPrice
  // null — nomga hali tegilmagan: tanlangan yoqilg'i turining nomi turadi
  const [typedUz, setNameUz] = useState<string | null>(fuel ? fuel.name.uz : null)
  const [typedRu, setNameRu] = useState<string | null>(
    fuel ? (fuel.name.ru !== fuel.name.uz ? fuel.name.ru : '') : null,
  )
  const nameUz = typedUz ?? source?.name.uz ?? ''
  const nameRu = typedRu ?? (source && source.name.ru !== source.name.uz ? source.name.ru : '')
  const [pressure, setPressure] = useState(
    fuel?.pressure !== null && fuel?.pressure !== undefined ? decimalToInput(fuel.pressure, 1) : '',
  )
  const [available, setAvailable] = useState(fuel?.isAvailable ?? true)
  const [order, setOrder] = useState(String(fuel?.sortOrder ?? 0))
  const [shown, setShown] = useState(false)

  const errors = {
    nameUz: validateRequired(nameUz, 60),
    nameRu: validateOptional(nameRu, 60),
    price: linked
      ? null
      : price.trim()
        ? validateDecimal(price, { decimals: 2, max: 10_000_000 })
        : 'required',
    pressure: validateDecimal(pressure, { required: false, decimals: 1, max: 400 }),
    order: validateDecimal(order, { required: false, decimals: 0, max: 100_000 }),
  }
  const hasError = Object.values(errors).some(Boolean)

  function chooseKind(value: FuelKind) {
    setOwnKind(value)
    if (!fuel) {
      setOwnUnit(DEFAULT_UNIT[value])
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
      sourceId,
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
            disabled={save.isPending || sources.isPending}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div className="span2">
          <label className="lbl" htmlFor={ids.source}>
            {t('admin.branches.source')}
          </label>
          {sources.isPending ? (
            <Skel height={40} />
          ) : (
            <select
              id={ids.source}
              className="field"
              value={sourceId ?? ''}
              onChange={(event) => setPicked(event.target.value || null)}
              data-autofocus
            >
              {/* Ro'yxat ochilmasa ham hozirgi bog'lanish ko'rinib tursin */}
              {linked && !source && fuel ? (
                <option value={sourceId}>
                  {t('admin.branches.sourceOwn', { name: fuel.name[language] })}
                </option>
              ) : null}
              {free.map((item) => (
                <option key={item.id} value={item.id}>
                  {t('admin.branches.sourceOption', {
                    name: item.name[language],
                    price: formatNumber(item.price, 2),
                  })}
                </option>
              ))}
              <option value="">{t('admin.branches.sourceManual')}</option>
            </select>
          )}
          <div className="hint">
            {sources.isError
              ? t('admin.branches.sourceError')
              : linked
                ? t('admin.branches.sourceLinkedHint')
                : free.length > 0
                  ? t('admin.branches.sourceManualHint')
                  : t('admin.branches.sourceNoneHint')}
          </div>
        </div>
        <div>
          <label className="lbl" htmlFor={ids.kind}>
            {t('admin.f.kind')}
          </label>
          <select
            id={ids.kind}
            className="field"
            value={kind}
            onChange={(event) => chooseKind(event.target.value as FuelKind)}
            disabled={linked}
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
            onChange={(event) => setOwnUnit(event.target.value as FuelUnit)}
            disabled={linked}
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
            {linked ? null : <span className="req">*</span>}
          </label>
          <input
            id={ids.price}
            className="field"
            inputMode="decimal"
            value={price}
            placeholder="4500"
            onChange={(event) => setOwnPrice(event.target.value)}
            disabled={linked}
            aria-invalid={shown && Boolean(errors.price)}
          />
          {linked ? <LinkedPriceHint branchId={branchId} /> : err('price')}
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
  const linked = fuel.sourceId !== null
  const priceError = linked
    ? null
    : price.trim()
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
          price: linked ? null : (parseDecimal(price) ?? 0),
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
      sub={t(linked ? 'admin.branches.quickLinkedSub' : 'admin.branches.quickSub')}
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
            value={linked ? decimalToInput(fuel.price, 2) : price}
            onChange={(event) => setPrice(event.target.value)}
            disabled={linked}
            aria-invalid={shown && Boolean(priceError)}
            data-autofocus={linked ? undefined : true}
          />
          {linked ? <LinkedPriceHint branchId={fuel.branchId} /> : null}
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
            data-autofocus={linked ? true : undefined}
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
  | { kind: 'station'; station: Station | null }
  | { kind: 'deleteStation'; station: Station }
  | { kind: 'staff'; stationId: string }
  | { kind: 'branch'; branch: Branch | null; stationId: string | null }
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
  const setStatus = useSetBranchStatus()
  const importFuels = useImportBranchFuels()

  async function changeMode(mode: BranchStatusMode) {
    try {
      await setStatus.mutateAsync({ id: branch.id, mode, note: branch.statusNote })
      toast(t(`admin.branches.modeSet.${mode}`))
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    }
  }

  /** Shu shoxobchaning "Yoqilg'i turlari"ga (kassa ishlatadigan narxlarga) bog'laydi, yo'qlarini qo'shadi */
  async function copyFuels() {
    try {
      const added = await importFuels.mutateAsync(branch.id)
      toast(
        added > 0 ? t('admin.branches.imported', { n: added }) : t('admin.branches.importNothing'),
      )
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
                onClick={() => open({ kind: 'branch', branch, stationId: branch.stationId })}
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
        <BranchMeta branch={branch} showStation={false}>
          {branch.latitude === null ? (
            <div className="muted">
              <MapPinned aria-hidden="true" />
              <span>{t('admin.branches.noLocation')}</span>
            </div>
          ) : null}
        </BranchMeta>
      </div>

      <BranchStaffSection
        branchId={branch.id}
        stationId={branch.stationId}
        branchTitle={text.name(branch)}
      />

      <div className="section-head" style={{ margin: '18px 0 10px' }}>
        <h3 className="section-title">{t('admin.branches.fuels')}</h3>
        <div className="btn-row" hidden={!perms.edit}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void copyFuels()}
            disabled={importFuels.isPending}
            title={t('admin.branches.importHint')}
          >
            <Download aria-hidden="true" />
            {t('admin.branches.import')}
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
                    <strong>{fuel.price > 0 ? formatNumber(fuel.price) : '—'}</strong>{' '}
                    <span className="muted sm">
                      {t('customer.perUnit', { unit: formatUnit(fuel.unit, language) })}
                    </span>
                    <div style={{ marginTop: 4 }}>
                      {fuel.sourceId ? (
                        <span className="badge badge-ok" title={t('admin.branches.autoHint')}>
                          {t('admin.branches.auto')}
                        </span>
                      ) : (
                        <span className="badge badge-warn">{t('admin.branches.manual')}</span>
                      )}
                    </div>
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
      {perms.edit && branch.fuels.some((fuel) => fuel.sourceId === null) ? (
        <div className="hint">{t('admin.branches.manualNote')}</div>
      ) : null}
    </section>
  )
}

/* ───────────── Sahifa ───────────── */

/**
 * Admin → Shoxobchalar.
 * Yuqori bosqich — zapravka (alohida korxona: STIR, egasi, xodimlari; qo'shish faqat admin uchun).
 * Uning ichida shoxobchalar: manzil, ish vaqti, ochiq/yopiq holati, har bir yoqilg'ining narxi,
 * bosimi va borligi — mijozlar buni /mijoz panelida ko'radi.
 * Admin hamma zapravkani, boshqa xodim faqat o'zinikini ko'radi (bazada ham shunday).
 */
export function AdminBranchesPage() {
  const { t } = useTranslation()
  const toast = useToast()
  const demo = useDemo()
  const branches = useBranches()
  const stations = useStations()
  const removeStation = useDeleteStation()
  const removeBranch = useDeleteBranch()
  const removeFuel = useDeleteBranchFuel()
  const profile = useCurrentProfile()
  const currentStation = useCurrentBranch()?.stationId
  const isAdmin = profile.role === 'admin'
  const canCreate = can(profile, 'branches', 'create')
  const perms: BranchPerms = {
    edit: can(profile, 'branches', 'edit'),
    remove: can(profile, 'branches', 'delete'),
  }
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const list = branches.data ?? []
  const stationList = stations.data ?? []
  const close = () => setDialog(null)

  function act(station: Station, action: StationAction) {
    if (action === 'edit') setDialog({ kind: 'station', station })
    else if (action === 'delete') setDialog({ kind: 'deleteStation', station })
    else if (action === 'addStaff') setDialog({ kind: 'staff', stationId: station.id })
    else setDialog({ kind: 'branch', branch: null, stationId: station.id })
  }

  const card = (branch: Branch) => (
    <BranchCard key={branch.id} branch={branch} open={setDialog} perms={perms} />
  )

  async function confirmDelete() {
    if (!dialog) return
    try {
      if (dialog.kind === 'deleteStation') {
        await removeStation.mutateAsync(dialog.station.id)
        toast(t('admin.stations.deleted'))
      } else if (dialog.kind === 'deleteBranch') {
        await removeBranch.mutateAsync(dialog.branch.id)
        toast(t('admin.branches.deleted'))
      } else if (dialog.kind === 'deleteFuel') {
        await removeFuel.mutateAsync(dialog.fuel.id)
        toast(t('admin.branches.fuelDeleted'))
      }
      close()
    } catch (error) {
      const { code } = toAppError(error)
      toast(
        code === 'inUse' && dialog.kind === 'deleteStation'
          ? t('admin.stations.inUse')
          : t(`errors.${code}`),
        true,
      )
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
          {isAdmin ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setDialog({ kind: 'station', station: null })}
            >
              <Plus aria-hidden="true" />
              {t('admin.stations.add')}
            </button>
          ) : null}
        </div>
      </div>

      {demo ? <div className="alert warn">{t('admin.crud.demoNote')}</div> : null}

      {branches.isError ? (
        <div className="alert">{t(`errors.${toAppError(branches.error).code}`)}</div>
      ) : branches.isPending || stations.isPending ? (
        <div className="card skeleton" style={{ height: 320 }} />
      ) : stations.isError ? (
        // Baza hali yangilanmagan: zapravkalar yo'q, shoxobchalar avvalgidek ko'rinadi
        <>
          <div className="alert">{t(`errors.${toAppError(stations.error).code}`)}</div>
          {list.map(card)}
        </>
      ) : stationList.length === 0 ? (
        <div className="card empty">
          <p>{t('admin.stations.empty')}</p>
        </div>
      ) : (
        stationList.map((station) => {
          const own = list.filter((branch) => branch.stationId === station.id)
          return (
            <StationSection
              key={station.id}
              station={station}
              branches={own}
              canAddBranch={canCreate}
              defaultOpen={stationList.length === 1 || station.id === currentStation}
              onAction={(action) => act(station, action)}
            >
              {own.length > 0 ? (
                own.map(card)
              ) : (
                <div className="empty">{t('admin.branches.empty')}</div>
              )}
            </StationSection>
          )
        })
      )}

      {dialog?.kind === 'station' ? (
        <StationModal station={dialog.station} onClose={close} />
      ) : null}
      {dialog?.kind === 'staff' ? (
        <CreateUserModal open stationId={dialog.stationId} onClose={close} onCreated={close} />
      ) : null}
      {dialog?.kind === 'branch' ? (
        <BranchModal branch={dialog.branch} stationId={dialog.stationId} onClose={close} />
      ) : null}
      {dialog?.kind === 'fuel' ? (
        <FuelModal branchId={dialog.branchId} fuel={dialog.fuel} onClose={close} />
      ) : null}
      {dialog?.kind === 'quick' ? <QuickFuelModal fuel={dialog.fuel} onClose={close} /> : null}
      <ConfirmModal
        open={
          dialog?.kind === 'deleteStation' ||
          dialog?.kind === 'deleteBranch' ||
          dialog?.kind === 'deleteFuel'
        }
        title={
          dialog?.kind === 'deleteStation'
            ? t('admin.stations.deleteTitle', { name: dialog.station.name })
            : dialog?.kind === 'deleteBranch'
              ? t('admin.branches.deleteTitle', { name: dialog.branch.name.uz })
              : dialog?.kind === 'deleteFuel'
                ? t('admin.branches.fuelDeleteTitle', { name: dialog.fuel.name.uz })
                : ''
        }
        body={
          dialog?.kind === 'deleteStation'
            ? t('admin.stations.deleteBody')
            : dialog?.kind === 'deleteBranch'
              ? t('admin.branches.deleteBody')
              : t('admin.branches.fuelDeleteBody')
        }
        confirmLabel={t('common.delete')}
        danger
        pending={removeStation.isPending || removeBranch.isPending || removeFuel.isPending}
        onConfirm={() => void confirmDelete()}
        onClose={close}
      />
    </div>
  )
}
