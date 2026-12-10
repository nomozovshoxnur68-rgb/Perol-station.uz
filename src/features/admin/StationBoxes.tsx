import {
  ArrowRightLeft,
  ChevronDown,
  Fuel,
  LoaderCircle,
  Pencil,
  Plus,
  Trash2,
  UserPlus,
} from 'lucide-react'
import { useId, useState, type CSSProperties, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { useCurrentBranch } from '@/components/layout/branch'
import { cleanTaxId } from '@/features/auth/stationEntry'
import { useAuth, useCurrentProfile } from '@/features/auth/useAuth'
import type { Branch } from '@/features/customer/types'
import type { FuelKind } from '@/features/dashboard/types'
import { useLanguage } from '@/i18n/useLanguage'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatUnit, type FuelUnit } from '@/lib/format'
import {
  decimalToInput,
  emptyToNull,
  parseDecimal,
  validateDecimal,
  validateOptional,
  validatePhone,
  validateRequired,
  validateTaxId,
  type ValidationCode,
} from '@/lib/validation'
import { focusFirstError } from './focusError'
import { Modal } from './kit'
import { useAdminUsers } from './queries'
import {
  ownerName,
  useCreateStation,
  useUpdateStation,
  type Station,
  type StationInput,
} from './stations'
import { useToast } from './toast'

/* ───────────── Yangi zapravka / o'zgartirish ───────────── */

interface FuelPreset {
  key: string
  kind: FuelKind
  unit: FuelUnit
  uz: string
  ru: string
}

/** Formadagi tayyor yoqilg'i turlari (boshqasini keyin shoxobcha kartasidan qo'shsa bo'ladi) */
const FUEL_PRESETS: readonly FuelPreset[] = [
  { key: 'methane', kind: 'methane', unit: 'm3', uz: 'Metan', ru: 'Метан' },
  { key: 'propane', kind: 'propane', unit: 'l', uz: 'Propan', ru: 'Пропан' },
  { key: 'ai80', kind: 'petrol', unit: 'l', uz: 'AI-80', ru: 'АИ-80' },
  { key: 'ai92', kind: 'petrol', unit: 'l', uz: 'AI-92', ru: 'АИ-92' },
  { key: 'ai95', kind: 'petrol', unit: 'l', uz: 'AI-95', ru: 'АИ-95' },
  { key: 'ai98', kind: 'petrol', unit: 'l', uz: 'AI-98', ru: 'АИ-98' },
  { key: 'diesel', kind: 'diesel', unit: 'l', uz: 'Dizel', ru: 'Дизель' },
]

function FormField({
  label,
  required,
  error,
  hint,
  wide,
  children,
}: {
  label: string
  required?: boolean
  error: string | null
  hint?: string
  wide?: boolean
  children: (id: string) => ReactNode
}) {
  const id = useId()
  return (
    <div className={wide ? 'span2' : undefined}>
      <label className="lbl" htmlFor={id}>
        {label}
        {required ? <span className="req">*</span> : null}
      </label>
      {children(id)}
      {error ? (
        <div className="err">{error}</div>
      ) : hint ? (
        <div className="hint">{hint}</div>
      ) : null}
    </div>
  )
}

/**
 * Zapravka formasi. Yangi zapravkada hamma maydon majburiy va sotiladigan yoqilg'ilar
 * belgilanadi; saqlanganda birinchi shoxobchasi ham o'zi yaratiladi.
 */
export function StationModal({
  station,
  onClose,
}: {
  /** null — yangi zapravka */
  station: Station | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const create = useCreateStation()
  const update = useUpdateStation()
  const isNew = station === null
  const pending = create.isPending || update.isPending
  const [name, setName] = useState(station?.name ?? '')
  const [address, setAddress] = useState(station?.address ?? '')
  const [firstName, setFirstName] = useState(station?.ownerFirstName ?? '')
  const [lastName, setLastName] = useState(station?.ownerLastName ?? '')
  const [phone, setPhone] = useState(station?.ownerPhone ?? '')
  const [staffCount, setStaffCount] = useState(decimalToInput(station?.staffCount, 0))
  const [taxId, setTaxId] = useState(station?.taxId ?? '')
  // Belgilangan yoqilg'i → narxi (bo'sh — keyin kiritiladi)
  const [prices, setPrices] = useState<Record<string, string>>({})
  const [shown, setShown] = useState(false)
  // Baza "bunday STIR bor" degan qiymat
  const [takenTaxId, setTakenTaxId] = useState<string | null>(null)

  const text = (value: string, max: number): ValidationCode | null =>
    isNew ? validateRequired(value, max) : validateOptional(value, max)
  // Kiritilgan STIRni o'chirib bo'lmaydi: xodimlar u bilan kiradi
  const taxIdRequired = isNew || station.taxId !== null
  const chosen = FUEL_PRESETS.filter((preset) => preset.key in prices)
  const priceError = (key: string) =>
    validateDecimal(prices[key] ?? '', { required: false, decimals: 2, max: 10_000_000 })
  const errors: Record<string, ValidationCode | null> = {
    name: validateRequired(name, 80),
    address: text(address, 300),
    firstName: text(firstName, 60),
    lastName: text(lastName, 60),
    phone: isNew && !phone.trim() ? 'required' : validatePhone(phone),
    staffCount: validateDecimal(staffCount, { required: isNew, decimals: 0, max: 100_000 }),
    taxId: taxIdRequired && !taxId ? 'required' : validateTaxId(taxId),
  }
  const fuelsMissing = isNew && chosen.length === 0
  const hasError =
    Object.values(errors).some(Boolean) ||
    fuelsMissing ||
    chosen.some((preset) => priceError(preset.key))
  const message = (key: string) => {
    const code = errors[key]
    return shown && code ? t(`validation.${code}`) : null
  }
  const taxIdMessage =
    takenTaxId !== null && takenTaxId === taxId ? t('errors.taxIdTaken') : message('taxId')

  function toggleFuel(key: string) {
    setPrices((current) => {
      const next = { ...current }
      if (key in next) delete next[key]
      else next[key] = ''
      return next
    })
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    setShown(true)
    if (hasError) focusFirstError(form)
    if (hasError || pending) return
    const input: StationInput = {
      name: name.trim(),
      address: emptyToNull(address),
      ownerFirstName: firstName.trim(),
      ownerLastName: lastName.trim(),
      ownerPhone: emptyToNull(phone),
      staffCount: parseDecimal(staffCount),
      taxId: emptyToNull(taxId),
    }
    try {
      if (isNew) {
        await create.mutateAsync({
          input,
          fuels: chosen.map((preset) => ({
            kind: preset.kind,
            nameUz: preset.uz,
            nameRu: preset.ru,
            unit: preset.unit,
            price: parseDecimal(prices[preset.key] ?? '') ?? 0,
          })),
        })
        toast(t('admin.stations.created', { name: input.name }))
      } else {
        await update.mutateAsync({ id: station.id, input })
        toast(t('admin.stations.saved'))
      }
      onClose()
    } catch (error) {
      const { code } = toAppError(error)
      if (code === 'taxIdTaken') {
        setTakenTaxId(taxId)
        focusFirstError(form)
      } else toast(t(`errors.${code}`), true)
    }
  }

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={isNew ? t('admin.stations.add') : t('admin.stations.edit')}
      sub={isNew ? t('admin.stations.addSub') : undefined}
    >
      <form onSubmit={(event) => void submit(event)} noValidate>
        <div className="form-grid">
          <FormField label={t('admin.stations.name')} required error={message('name')}>
            {(id) => (
              <input
                id={id}
                className="field"
                maxLength={80}
                value={name}
                placeholder={t('admin.stations.namePlaceholder')}
                onChange={(event) => setName(event.target.value)}
                aria-invalid={message('name') !== null}
                data-autofocus
              />
            )}
          </FormField>
          <FormField
            label={t('admin.stations.taxId')}
            required={taxIdRequired}
            error={taxIdMessage}
            hint={t('admin.stations.taxIdHint')}
          >
            {(id) => (
              <input
                id={id}
                className="field"
                inputMode="numeric"
                autoComplete="off"
                value={taxId}
                placeholder="123456789"
                onChange={(event) => setTaxId(cleanTaxId(event.target.value))}
                aria-invalid={taxIdMessage !== null}
              />
            )}
          </FormField>
          <FormField
            label={t('admin.stations.address')}
            required={isNew}
            wide
            error={message('address')}
          >
            {(id) => (
              <input
                id={id}
                className="field"
                maxLength={300}
                value={address}
                placeholder={t('admin.stations.addressPlaceholder')}
                onChange={(event) => setAddress(event.target.value)}
                aria-invalid={message('address') !== null}
              />
            )}
          </FormField>
          <FormField
            label={t('admin.stations.ownerFirstName')}
            required={isNew}
            error={message('firstName')}
          >
            {(id) => (
              <input
                id={id}
                className="field"
                maxLength={60}
                autoComplete="off"
                value={firstName}
                onChange={(event) => setFirstName(event.target.value)}
                aria-invalid={message('firstName') !== null}
              />
            )}
          </FormField>
          <FormField
            label={t('admin.stations.ownerLastName')}
            required={isNew}
            error={message('lastName')}
          >
            {(id) => (
              <input
                id={id}
                className="field"
                maxLength={60}
                autoComplete="off"
                value={lastName}
                onChange={(event) => setLastName(event.target.value)}
                aria-invalid={message('lastName') !== null}
              />
            )}
          </FormField>
          <FormField
            label={t('admin.stations.ownerPhone')}
            required={isNew}
            error={message('phone')}
            hint={t('admin.stations.ownerPhoneHint')}
          >
            {(id) => (
              <input
                id={id}
                className="field"
                type="tel"
                maxLength={30}
                autoComplete="off"
                value={phone}
                placeholder="+998 90 123 45 67"
                onChange={(event) => setPhone(event.target.value)}
                aria-invalid={message('phone') !== null}
              />
            )}
          </FormField>
          <FormField
            label={t('admin.stations.staffCount')}
            required={isNew}
            error={message('staffCount')}
          >
            {(id) => (
              <input
                id={id}
                className="field"
                inputMode="numeric"
                value={staffCount}
                placeholder="10"
                onChange={(event) => setStaffCount(event.target.value)}
                aria-invalid={message('staffCount') !== null}
              />
            )}
          </FormField>
          {isNew ? (
            <fieldset className="span2 st-fuels">
              <legend className="lbl">
                {t('admin.stations.fuels')}
                <span className="req">*</span>
              </legend>
              <div className="pick-list">
                {FUEL_PRESETS.map((preset) => (
                  <label key={preset.key} className="pick">
                    <input
                      type="checkbox"
                      checked={preset.key in prices}
                      onChange={() => toggleFuel(preset.key)}
                    />
                    {preset[language]}
                  </label>
                ))}
              </div>
              {shown && fuelsMissing ? (
                <div className="err">{t('admin.stations.fuelsRequired')}</div>
              ) : null}
              {chosen.length > 0 ? (
                <div className="st-prices">
                  {chosen.map((preset) => {
                    const code = priceError(preset.key)
                    return (
                      <FormField
                        key={preset.key}
                        label={t('admin.stations.fuelPrice', {
                          name: preset[language],
                          unit: formatUnit(preset.unit, language),
                        })}
                        error={shown && code ? t(`validation.${code}`) : null}
                      >
                        {(id) => (
                          <input
                            id={id}
                            className="field"
                            inputMode="decimal"
                            value={prices[preset.key]}
                            onChange={(event) => {
                              const { value } = event.target
                              setPrices((current) => ({ ...current, [preset.key]: value }))
                            }}
                            aria-invalid={shown && code !== null}
                          />
                        )}
                      </FormField>
                    )
                  })}
                </div>
              ) : null}
              <div className="hint">{t('admin.stations.fuelsHint')}</div>
            </fieldset>
          ) : null}
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn btn-primary" disabled={pending}>
            {pending ? <LoaderCircle className="animate-spin" aria-hidden="true" /> : null}
            {t('common.save')}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/* ───────────── Zapravka bo'limi: ma'lumotlari va shoxobchalari ───────────── */

export type StationAction = 'edit' | 'addBranch' | 'addStaff' | 'delete'

export function StationSection({
  station,
  branches,
  canAddBranch,
  defaultOpen,
  onAction,
  children,
}: {
  station: Station
  /** Faqat shu zapravkaning shoxobchalari */
  branches: Branch[]
  canAddBranch: boolean
  /** Shoxobchalari boshida ochiq tursinmi */
  defaultOpen: boolean
  onAction: (action: StationAction) => void
  /** Shoxobcha kartalari */
  children: ReactNode
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const { switchBranch } = useAuth()
  const isAdmin = useCurrentProfile().role === 'admin'
  const isCurrent = useCurrentBranch()?.stationId === station.id
  const users = useAdminUsers()
  const panelId = useId()
  const [open, setOpen] = useState(defaultOpen)
  const [switching, setSwitching] = useState(false)
  const accounts = (users.data ?? []).filter((user) => user.stationId === station.id).length
  const main = branches.find((branch) => branch.isMain) ?? branches[0]

  async function enter() {
    if (!main) return
    setSwitching(true)
    try {
      await switchBranch(main.id)
      toast(t('admin.stations.entered', { name: station.name }))
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    } finally {
      setSwitching(false)
    }
  }

  return (
    <section className="st-station" aria-label={station.name}>
      <div className="card">
        <div className="section-head">
          <div className="res-head">
            <div className="res-ico" style={{ '--k': 'var(--c1)' } as CSSProperties}>
              <Fuel aria-hidden="true" />
            </div>
            <div className="cu-status">
              <h2 className="section-title" style={{ fontSize: 17 }}>
                {station.name}
              </h2>
              {isCurrent ? (
                <span className="badge badge-info">{t('admin.stations.current')}</span>
              ) : null}
            </div>
          </div>
          {isAdmin ? (
            <div className="btn-row">
              {!isCurrent && main ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => void enter()}
                  disabled={switching}
                  title={t('admin.stations.enterHint')}
                >
                  {switching ? (
                    <LoaderCircle className="animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowRightLeft aria-hidden="true" />
                  )}
                  {t('admin.stations.enter')}
                </button>
              ) : null}
              <button type="button" className="btn btn-sm" onClick={() => onAction('addStaff')}>
                <UserPlus aria-hidden="true" />
                {t('admin.stations.addStaff')}
              </button>
              <button type="button" className="btn btn-sm" onClick={() => onAction('edit')}>
                <Pencil aria-hidden="true" />
                {t('common.edit')}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => onAction('delete')}
                aria-label={t('admin.stations.deleteTitle', { name: station.name })}
                title={t('common.delete')}
              >
                <Trash2 aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </div>

        <div className="kv st-kv">
          <div>
            <small>{t('admin.stations.taxId')}</small>
            <b className="num">{station.taxId ?? '—'}</b>
          </div>
          <div>
            <small>{t('admin.stations.owner')}</small>
            <b>{ownerName(station) ?? '—'}</b>
          </div>
          <div>
            <small>{t('admin.stations.ownerPhone')}</small>
            <b className="num">{station.ownerPhone ?? '—'}</b>
          </div>
          <div>
            <small>{t('admin.stations.staffCount')}</small>
            <b>{station.staffCount === null ? '—' : formatNumber(station.staffCount)}</b>{' '}
            {users.data ? (
              <span className="muted sm">{t('admin.stations.accounts', { n: accounts })}</span>
            ) : null}
          </div>
          <div className="wide">
            <small>{t('admin.stations.address')}</small>
            <b>{station.address ?? '—'}</b>
          </div>
        </div>

        {station.taxId === null ? (
          <div className="alert warn">{t('admin.stations.noTaxId')}</div>
        ) : null}

        <div className="st-actions">
          <button
            type="button"
            className="btn btn-sm"
            aria-expanded={open}
            aria-controls={panelId}
            onClick={() => setOpen(!open)}
          >
            <ChevronDown
              aria-hidden="true"
              style={{ transform: open ? 'rotate(180deg)' : undefined }}
            />
            {t('admin.stations.branches', { n: branches.length })}
          </button>
          {canAddBranch ? (
            <button
              type="button"
              className="btn btn-sm btn-primary"
              onClick={() => onAction('addBranch')}
            >
              <Plus aria-hidden="true" />
              {t('admin.branches.add')}
            </button>
          ) : null}
        </div>
      </div>
      <div id={panelId} className="st-branches" hidden={!open}>
        {open ? children : null}
      </div>
    </section>
  )
}
