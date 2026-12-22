import { useId, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Seg, Switch } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { isEarlier, useCanBackdate } from '@/features/admin/when'
import { WhenInput } from '@/features/admin/WhenInput'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { recordStockCount } from '@/features/fuel/api'
import { useLanguage } from '@/i18n/useLanguage'
import { seriesColor } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import {
  formatDateTime,
  fromTashkentInputValue,
  toDateKey,
  toTashkentInputValue,
} from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatQuantity, formatUnit } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { decimalToInput, parseDecimal, roundTo, validateDecimal } from '@/lib/validation'
import {
  capacityFromSize,
  levelFromFraction,
  volumeFromLevel,
  volumeFromPressure,
} from './geometry'
import { useAddTankReading, useSaveTank, useTankVolumeAt } from './queries'
import { TankScheme } from './TankScheme'
import { TANK_SHAPES, type Tank, type TankFuel, type TankPlacement, type TankShape } from './types'

/** Manfiy bo'lishi mumkin bo'lgan son (harorat): "-5,5" */
function parseSigned(value: string): number | null {
  const text = value.trim().replace('−', '-')
  const number = parseDecimal(text.replace(/^-/, ''))
  return number === null ? null : text.startsWith('-') ? -number : number
}

function Field({
  label,
  error,
  hint,
  required,
  span,
  children,
}: {
  label: string
  error?: string | null
  hint?: ReactNode
  required?: boolean
  span?: boolean
  children: (id: string) => ReactNode
}) {
  const id = useId()
  return (
    <div className={cn(span && 'span2')}>
      <label className="lbl" htmlFor={id}>
        {label}
        {required ? (
          <span className="req" aria-hidden="true">
            *
          </span>
        ) : null}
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

// ── Rezervuar qo'shish / sozlash ────────────────────────────────────────────

/** Propan (suyultirilgan gaz) idishi 85% dan ko'p to'ldirilmaydi — isiganda kengayadi */
const maxFor = (fuel: TankFuel | undefined) => (fuel?.kind === 'propane' ? '85' : '95')

interface TankDraft {
  name: string
  fuelId: string
  shape: TankShape
  placement: TankPlacement
  method: 'size' | 'manual'
  capacity: string
  height: string
  length: string
  width: string
  cylinders: string
  bottle: string
  min: string
  max: string
  pressureMin: string
  pressureMax: string
  auto: boolean
  inspection: string
  note: string
  active: boolean
}

function draftOf(tank: Tank | null, fuels: readonly TankFuel[]): TankDraft {
  const first = fuels.find((fuel) => fuel.tanks === 0) ?? fuels[0]
  if (!tank) {
    const gas = first?.kind === 'methane'
    return {
      name: '',
      fuelId: first?.id ?? '',
      shape: gas ? 'cascade' : 'horizontal',
      placement: 'above',
      method: 'size',
      capacity: '',
      height: '',
      length: '',
      width: '',
      cylinders: gas ? '10' : '',
      bottle: '80',
      min: '15',
      max: maxFor(first),
      pressureMin: gas ? '100' : '',
      pressureMax: gas ? '250' : '',
      auto: false,
      inspection: '',
      note: '',
      active: true,
    }
  }
  return {
    name: tank.name,
    fuelId: tank.fuelId,
    shape: tank.shape,
    placement: tank.placement,
    // Sig'im allaqachon ma'lum — qayta hisoblab, o'zgartirib yubormaymiz
    method: 'manual',
    capacity: decimalToInput(tank.capacity),
    height: decimalToInput(tank.heightMm, 1),
    length: decimalToInput(tank.lengthMm, 1),
    width: decimalToInput(tank.widthMm, 1),
    cylinders: decimalToInput(tank.cylinders, 0),
    bottle: '80',
    min: decimalToInput(tank.minPercent, 2),
    max: decimalToInput(tank.maxPercent, 2),
    pressureMin: decimalToInput(tank.pressureMin, 1),
    pressureMax: decimalToInput(tank.pressureMax, 1),
    auto: tank.autoDelivery,
    inspection: tank.inspectionDue ?? '',
    note: tank.note ?? '',
    active: tank.isActive,
  }
}

/** O'lchamlardan (yoki ballonlar sonidan) sig'im — yoqilg'i birligida */
function computedCapacity(draft: TankDraft, fuel: TankFuel | undefined): number | null {
  if (!fuel || fuel.unit === 'kg') return null
  if (draft.shape === 'cascade') {
    const count = parseDecimal(draft.cylinders)
    const bottle = parseDecimal(draft.bottle)
    const pressure = parseDecimal(draft.pressureMax)
    if (!count || !bottle || !pressure) return null
    // 80 litrlik ballonda 250 bar bosimda ~20 m³ gaz bo'ladi
    const litres = count * bottle * (pressure + 1)
    return roundTo(fuel.unit === 'm3' ? litres / 1000 : litres, 0)
  }
  const litres = capacityFromSize(draft.shape, {
    height: parseDecimal(draft.height),
    length: parseDecimal(draft.length),
    width: parseDecimal(draft.width),
  })
  if (litres === null) return null
  return fuel.unit === 'm3' ? roundTo(litres / 1000, 2) : roundTo(litres, 0)
}

export function TankModal({
  tank,
  fuels,
  onClose,
}: {
  /** null — yangi rezervuar */
  tank: Tank | null
  fuels: readonly TankFuel[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const save = useSaveTank()
  const [draft, setDraft] = useState(() => draftOf(tank, fuels))
  const [shown, setShown] = useState(false)
  const set = (patch: Partial<TankDraft>) => setDraft((old) => ({ ...old, ...patch }))

  const fuel = fuels.find((item) => item.id === draft.fuelId)
  const cascade = draft.shape === 'cascade'
  const byWeight = fuel?.unit === 'kg'
  const method = byWeight ? 'manual' : draft.method
  const computed = computedCapacity(draft, fuel)
  const capacity = method === 'size' ? computed : parseDecimal(draft.capacity)
  const unit = fuel ? formatUnit(fuel.unit, language) : ''
  const needsLength = draft.shape === 'horizontal' || draft.shape === 'rect'
  const needsWidth = draft.shape === 'vertical' || draft.shape === 'rect'

  const size = (value: string, required: boolean, min = 100, max = 100_000) =>
    validateDecimal(value, { required, max, decimals: 1 }) ??
    (value.trim() && (parseDecimal(value) ?? 0) < min ? 'numberInvalid' : null)
  const percentMin = parseDecimal(draft.min)
  const percentMax = parseDecimal(draft.max)
  const pMin = parseDecimal(draft.pressureMin)
  const pMax = parseDecimal(draft.pressureMax)
  const errors = {
    name: draft.name.trim() ? null : 'required',
    fuel: fuel ? null : 'required',
    capacity:
      method === 'manual'
        ? validateDecimal(draft.capacity, {
            required: true,
            positive: true,
            max: 10_000_000,
            decimals: 3,
          })
        : null,
    height: cascade ? null : size(draft.height, method === 'size', 100, 40_000),
    length: needsLength ? size(draft.length, method === 'size') : null,
    width: needsWidth ? size(draft.width, method === 'size') : null,
    cylinders: cascade
      ? validateDecimal(draft.cylinders, { required: true, positive: true, max: 200, decimals: 0 })
      : null,
    bottle:
      cascade && method === 'size'
        ? validateDecimal(draft.bottle, { required: true, positive: true, max: 5_000, decimals: 1 })
        : null,
    min: validateDecimal(draft.min, { required: true, max: 100, decimals: 2 }),
    max:
      validateDecimal(draft.max, { required: true, max: 100, decimals: 2 }) ??
      (percentMin !== null && percentMax !== null && percentMin >= percentMax
        ? 'numberInvalid'
        : null),
    pressureMin: validateDecimal(draft.pressureMin, { required: false, max: 400, decimals: 1 }),
    pressureMax:
      validateDecimal(draft.pressureMax, {
        required: cascade,
        positive: true,
        max: 400,
        decimals: 1,
      }) ?? (pMin !== null && pMax !== null && pMin >= pMax ? 'numberInvalid' : null),
  }
  const invalid = Object.values(errors).some(Boolean) || !capacity
  const errorOf = (key: keyof typeof errors) =>
    shown && errors[key]
      ? errors[key] === 'onlyToday'
        ? t('errors.onlyToday')
        : t(`validation.${errors[key] as 'required'}`)
      : null

  function chooseFuel(id: string) {
    const next = fuels.find((item) => item.id === id)
    const gas = next?.kind === 'methane'
    set({
      fuelId: id,
      max: draft.max === '95' || draft.max === '85' ? maxFor(next) : draft.max,
      ...(gas && !tank
        ? { shape: 'cascade' as const, pressureMin: '100', pressureMax: '250', cylinders: '10' }
        : draft.shape === 'cascade' && !tank
          ? { shape: 'horizontal' as const, pressureMin: '', pressureMax: '' }
          : {}),
    })
  }

  function submit() {
    setShown(true)
    if (invalid || !capacity) return
    save.mutate(
      {
        id: tank?.id ?? null,
        input: {
          name: draft.name.trim(),
          fuelId: draft.fuelId,
          shape: draft.shape,
          placement: draft.placement,
          capacity,
          heightMm: cascade ? null : parseDecimal(draft.height),
          lengthMm: needsLength ? parseDecimal(draft.length) : null,
          widthMm: needsWidth ? parseDecimal(draft.width) : null,
          cylinders: cascade ? parseDecimal(draft.cylinders) : null,
          minPercent: percentMin ?? 15,
          maxPercent: percentMax ?? 95,
          pressureMin: pMin,
          pressureMax: pMax,
          autoDelivery: !cascade && draft.auto,
          inspectionDue: draft.inspection || null,
          note: draft.note.trim() || null,
          isActive: draft.active,
        },
      },
      {
        onSuccess: () => {
          toast(t(tank ? 'tank.form.updated' : 'tank.form.added'))
          onClose()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  const input = (
    key: keyof typeof errors & keyof TankDraft,
    label: string,
    options: { required?: boolean; hint?: string; span?: boolean } = {},
  ) => (
    <Field label={label} error={errorOf(key)} {...options}>
      {(id) => (
        <input
          id={id}
          className="field"
          inputMode="decimal"
          value={String(draft[key])}
          onChange={(event) => set({ [key]: event.target.value })}
          aria-invalid={Boolean(errorOf(key)) || undefined}
        />
      )}
    </Field>
  )
  const metres = (value: string) => {
    const mm = parseDecimal(value)
    return mm ? t('tank.metres', { value: formatNumber(mm / 1000, 2) }) : undefined
  }

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={t(tank ? 'tank.form.editTitle' : 'tank.form.newTitle')}
      sub={t('tank.form.sub')}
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
            {save.isPending ? t('common.loading') : t('common.save')}
          </button>
        </>
      }
    >
      <div className="tk-form">
        <aside className="tk-form-view">
          <TankScheme
            shape={draft.shape}
            level={levelFromFraction(draft.shape, (percentMax ?? 95) / 100)}
            min={levelFromFraction(draft.shape, (percentMin ?? 15) / 100)}
            max={levelFromFraction(draft.shape, (percentMax ?? 95) / 100)}
            color={seriesColor(fuel?.colorSlot ?? 1)}
            label={t(`tank.shape.${draft.shape}`)}
            sizes={{
              height: metres(draft.height),
              length: metres(needsLength ? draft.length : needsWidth ? draft.width : ''),
            }}
          />
          <div className="tk-form-total">
            <span>{t('tank.form.capacity')}</span>
            <strong>
              {capacity && fuel ? formatQuantity(capacity, fuel.unit, language) : '—'}
            </strong>
            {capacity && fuel ? (
              <span className="muted sm">
                {t('tank.form.usable', {
                  value: formatQuantity(
                    roundTo((capacity * ((percentMax ?? 95) - (percentMin ?? 15))) / 100, 0),
                    fuel.unit,
                    language,
                  ),
                })}
              </span>
            ) : null}
          </div>
        </aside>

        <div>
          <div className="lbl">{t('tank.form.shape')}</div>
          <div className="tk-shapes" role="group" aria-label={t('tank.form.shape')}>
            {TANK_SHAPES.map((shape) => (
              <button
                key={shape}
                type="button"
                className={cn(draft.shape === shape && 'on')}
                aria-pressed={draft.shape === shape}
                onClick={() =>
                  set({
                    shape,
                    ...(shape === 'cascade' && !draft.pressureMax
                      ? { pressureMin: '100', pressureMax: '250', cylinders: '10' }
                      : {}),
                  })
                }
              >
                <TankScheme shape={shape} level={0.55} color="var(--faint)" label="" />
                {t(`tank.shape.${shape}`)}
              </button>
            ))}
          </div>

          <div className="form-grid">
            <Field label={t('tank.form.name')} error={errorOf('name')} required>
              {(id) => (
                <input
                  id={id}
                  className="field"
                  data-autofocus
                  maxLength={60}
                  value={draft.name}
                  placeholder={t('tank.form.namePlaceholder')}
                  onChange={(event) => set({ name: event.target.value })}
                />
              )}
            </Field>
            <Field label={t('admin.f.fuel')} error={errorOf('fuel')} required>
              {(id) => (
                <select
                  id={id}
                  className="field"
                  value={draft.fuelId}
                  onChange={(event) => chooseFuel(event.target.value)}
                >
                  {fuels.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name[language]}
                    </option>
                  ))}
                </select>
              )}
            </Field>

            {!byWeight ? (
              <div className="span2 tk-form-row">
                <Seg<'size' | 'manual'>
                  label={t('tank.form.method')}
                  value={draft.method}
                  onChange={(value) =>
                    set({
                      method: value,
                      capacity:
                        value === 'manual' && computed ? decimalToInput(computed) : draft.capacity,
                    })
                  }
                  options={[
                    {
                      value: 'size',
                      label: t(cascade ? 'tank.form.byBottles' : 'tank.form.bySize'),
                    },
                    { value: 'manual', label: t('tank.form.byHand') },
                  ]}
                />
              </div>
            ) : null}

            {cascade ? (
              <>
                {input('cylinders', t('tank.form.cylinders'), { required: true })}
                {method === 'size'
                  ? input('bottle', t('tank.form.bottle'), { required: true })
                  : null}
              </>
            ) : (
              <>
                {input(
                  'height',
                  t(
                    draft.shape === 'horizontal' || draft.shape === 'sphere'
                      ? 'tank.form.diameter'
                      : 'tank.form.height',
                  ),
                  { required: method === 'size', hint: t('tank.form.heightHint') },
                )}
                {needsLength
                  ? input('length', t('tank.form.length'), { required: method === 'size' })
                  : null}
                {needsWidth
                  ? input(
                      'width',
                      t(draft.shape === 'vertical' ? 'tank.form.diameter' : 'tank.form.width'),
                      { required: method === 'size' },
                    )
                  : null}
              </>
            )}
            {method === 'manual'
              ? input('capacity', `${t('tank.form.capacity')} (${unit})`, { required: true })
              : null}

            {input('min', t('tank.form.min'), { required: true, hint: t('tank.form.minHint') })}
            {input('max', t('tank.form.max'), { required: true, hint: t('tank.form.maxHint') })}
            {input('pressureMin', t('tank.form.pressureMin'))}
            {input('pressureMax', t('tank.form.pressureMax'), {
              required: cascade,
              hint: cascade ? t('tank.form.pressureGas') : t('tank.form.pressureHint'),
            })}

            <div>
              <div className="lbl">{t('tank.form.placement')}</div>
              <Seg<TankPlacement>
                label={t('tank.form.placement')}
                value={draft.placement}
                onChange={(placement) => set({ placement })}
                options={[
                  { value: 'above', label: t('tank.placement.above') },
                  { value: 'under', label: t('tank.placement.under') },
                ]}
              />
            </div>
            <Field label={t('tank.form.inspection')} hint={t('tank.form.inspectionHint')}>
              {(id) => (
                <input
                  id={id}
                  type="date"
                  className="field"
                  value={draft.inspection}
                  onChange={(event) => set({ inspection: event.target.value })}
                />
              )}
            </Field>

            {!cascade ? (
              <div className="span2 tk-switch">
                <Switch
                  checked={draft.auto}
                  onChange={(auto) => set({ auto })}
                  label={t('tank.form.auto')}
                />
                <div>
                  <strong>{t('tank.form.auto')}</strong>
                  <div className="muted sm">{t('tank.form.autoHint')}</div>
                </div>
              </div>
            ) : null}
            <Field label={t('tank.form.note')} span>
              {(id) => (
                <input
                  id={id}
                  className="field"
                  maxLength={300}
                  value={draft.note}
                  onChange={(event) => set({ note: event.target.value })}
                />
              )}
            </Field>
            {tank ? (
              <label className="check span2">
                <input
                  type="checkbox"
                  checked={draft.active}
                  onChange={(event) => set({ active: event.target.checked })}
                />
                {t('tank.form.active')}
              </label>
            ) : null}
          </div>
        </div>
      </div>
    </Modal>
  )
}

// ── O'lchov kiritish ────────────────────────────────────────────────────────

type Method = 'mm' | 'percent' | 'volume' | 'pressure'

export function ReadingModal({
  tanks,
  fuels,
  tankId,
  onClose,
}: {
  tanks: readonly Tank[]
  fuels: readonly TankFuel[]
  tankId: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const profile = useCurrentProfile()
  const now = useNow(30_000)
  const backdate = useCanBackdate()
  const save = useAddTankReading()
  const [chosen, setChosen] = useState(tankId)
  const tank = tanks.find((item) => item.id === chosen) ?? tanks[0]
  const fuel = fuels.find((item) => item.id === tank?.fuelId)
  const cascade = tank?.shape === 'cascade'
  const methods: Method[] = cascade
    ? ['pressure', 'volume']
    : tank?.heightMm
      ? ['mm', 'percent', 'volume']
      : ['percent', 'volume']
  const [wanted, setWanted] = useState<Method>('mm')
  const method = methods.includes(wanted) ? wanted : methods[0]!
  const [value, setValue] = useState('')
  const [at, setAt] = useState(() => toTashkentInputValue(new Date()))
  const [pressure, setPressure] = useState('')
  const [temperature, setTemperature] = useState('')
  const [water, setWater] = useState('')
  const [note, setNote] = useState('')
  const [sync, setSync] = useState(false)
  const [shown, setShown] = useState(false)
  const [busy, setBusy] = useState(false)
  const when = fromTashkentInputValue(at)
  // Eski o'lchov (o'tgan kun, o'tgan oy — Administrator / Rahbar): taqqoslash o'sha paytdagi hisob bilan
  const earlier = when !== null && isEarlier(at, now)
  const then = useTankVolumeAt(
    earlier && tank && !cascade ? tank.id : null,
    earlier && when ? when.toISOString() : null,
  )

  if (!tank) return null
  const unit = fuel ? formatUnit(fuel.unit, language) : ''
  const main = parseDecimal(value)
  const temp = parseSigned(temperature)
  const volume =
    main === null
      ? null
      : method === 'mm'
        ? volumeFromLevel(tank, main)
        : method === 'percent'
          ? (tank.capacity * main) / 100
          : method === 'volume'
            ? main
            : volumeFromPressure(tank, main, temp)
  const share = volume === null ? null : volume / tank.capacity
  const beforeVolume = earlier ? (then.data?.volume ?? null) : tank.state.volume
  const limit = {
    mm: tank.heightMm ?? 40_000,
    percent: 100,
    volume: tank.capacity * 1.1,
    pressure: 400,
  }[method]
  const extra = [pressure, temperature, water].some((item) => item.trim())
  const errors = {
    // Faqat bosim yoki harorat o'lchangan bo'lsa, darajasiz ham saqlash mumkin
    value: validateDecimal(value, { required: !extra, max: limit, decimals: 3 }),
    at: !when
      ? 'dateInvalid'
      : when.getTime() > now.getTime() + 10 * 60_000
        ? 'dateInFuture'
        : !backdate && toDateKey(when) < toDateKey(now)
          ? 'onlyToday'
          : null,
    pressure: validateDecimal(pressure, { required: false, max: 400, decimals: 1 }),
    temperature:
      temperature.trim() && (temp === null || temp < -60 || temp > 90) ? 'numberInvalid' : null,
    water: validateDecimal(water, { required: false, max: 5_000, decimals: 1 }),
  }
  const errorOf = (key: keyof typeof errors) =>
    shown && errors[key] ? t(`validation.${errors[key] as 'required'}`) : null
  // Hisobdagi qoldiq yoqilg'i turi bo'yicha yuritiladi: boshqa rezervuarlari ham o'lchangan bo'lishi kerak
  const others = tanks.filter(
    (item) => item.fuelId === tank.fuelId && item.id !== tank.id && item.isActive,
  )
  const total = others.reduce<number | null>(
    (sum, item) => (sum === null || item.state.volume === null ? null : sum + item.state.volume),
    volume,
  )
  // Boshqa rezervuarlarning hozirgi holati bilan qo'shiladi — eski o'lchovda qoldiq tuzatilmaydi
  const canSync = can(profile, 'fuel', 'edit') && total !== null && !cascade && !earlier

  async function submit() {
    setShown(true)
    if (Object.values(errors).some(Boolean) || !when || !tank) return
    setBusy(true)
    try {
      await save.mutateAsync({
        tankId: tank.id,
        recordedAt: when.toISOString(),
        levelMm: method === 'mm' ? main : null,
        volume:
          (method === 'percent' || method === 'volume') && volume !== null
            ? roundTo(volume, 3)
            : null,
        pressure: method === 'pressure' ? main : parseDecimal(pressure),
        temperature: temp,
        waterMm: cascade ? null : parseDecimal(water),
        note: note.trim() || null,
      })
      if (sync && canSync && total !== null) {
        await recordStockCount({
          categoryId: tank.fuelId,
          measured: roundTo(total, 3),
          countedAt: when.toISOString(),
          notes: note.trim() || null,
        })
      }
      toast(t('tank.reading.added'))
      onClose()
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={t('tank.reading.title')}
      sub={t('tank.reading.sub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void submit()}
            disabled={busy}
          >
            {busy ? t('common.loading') : t('common.save')}
          </button>
        </>
      }
    >
      <div className="tk-form">
        <aside className="tk-form-view">
          <TankScheme
            shape={tank.shape}
            level={levelFromFraction(tank.shape, share ?? (beforeVolume ?? 0) / tank.capacity)}
            water={(parseDecimal(water) ?? 0) / (tank.heightMm ?? 2000)}
            min={levelFromFraction(tank.shape, tank.minPercent / 100)}
            max={levelFromFraction(tank.shape, tank.maxPercent / 100)}
            color={seriesColor(fuel?.colorSlot ?? 1)}
            label={tank.name}
          />
          <div className="tk-form-total" aria-live="polite">
            <span>{t('tank.reading.result')}</span>
            <strong>
              {volume !== null && fuel ? formatQuantity(volume, fuel.unit, language) : '—'}
            </strong>
            <span className="muted sm">
              {share !== null
                ? t('tank.reading.share', {
                    percent: formatNumber(share * 100, 1),
                    capacity: formatNumber(tank.capacity),
                    unit,
                  })
                : t(earlier ? 'tank.reading.beforeThen' : 'tank.reading.before', {
                    value:
                      beforeVolume !== null && fuel
                        ? formatQuantity(beforeVolume, fuel.unit, language)
                        : '—',
                  })}
            </span>
            {earlier && share !== null && beforeVolume !== null && fuel && volume !== null ? (
              <span className="muted sm">
                {t('tank.reading.vsThen', {
                  when: when ? formatDateTime(when, language, now) : '',
                  value: formatQuantity(beforeVolume, fuel.unit, language),
                  diff: `${volume - beforeVolume >= 0 ? '+' : '−'}${formatQuantity(Math.abs(volume - beforeVolume), fuel.unit, language)}`,
                })}
              </span>
            ) : null}
          </div>
        </aside>

        <div className="form-grid">
          {tanks.length > 1 ? (
            <Field label={t('tank.one')} span>
              {(id) => (
                <select
                  id={id}
                  className="field"
                  value={tank.id}
                  onChange={(event) => setChosen(event.target.value)}
                >
                  {tanks.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
                </select>
              )}
            </Field>
          ) : null}
          <div className="span2 tk-form-row">
            <Seg<Method>
              label={t('tank.reading.method')}
              value={method}
              onChange={(next) => {
                setWanted(next)
                setValue('')
              }}
              options={methods.map((item) => ({
                value: item,
                label: t(`tank.reading.by.${item}`),
              }))}
            />
          </div>
          <Field
            label={t(`tank.reading.value.${method}`, { unit })}
            error={errorOf('value')}
            hint={method === 'mm' ? t('tank.reading.mmHint') : undefined}
            span
          >
            {(id) => (
              <input
                id={id}
                className="field tk-big"
                inputMode="decimal"
                data-autofocus
                value={value}
                onChange={(event) => setValue(event.target.value)}
                aria-invalid={Boolean(errorOf('value')) || undefined}
              />
            )}
          </Field>
          {method !== 'pressure' ? (
            <Field label={t('tank.reading.pressure')} error={errorOf('pressure')}>
              {(id) => (
                <input
                  id={id}
                  className="field"
                  inputMode="decimal"
                  value={pressure}
                  onChange={(event) => setPressure(event.target.value)}
                />
              )}
            </Field>
          ) : null}
          <Field label={t('tank.reading.temperature')} error={errorOf('temperature')}>
            {(id) => (
              <input
                id={id}
                className="field"
                value={temperature}
                onChange={(event) => setTemperature(event.target.value)}
              />
            )}
          </Field>
          {!cascade ? (
            <Field
              label={t('tank.reading.water')}
              error={errorOf('water')}
              hint={t('tank.reading.waterHint')}
            >
              {(id) => (
                <input
                  id={id}
                  className="field"
                  inputMode="decimal"
                  value={water}
                  onChange={(event) => setWater(event.target.value)}
                />
              )}
            </Field>
          ) : null}
          <Field label={t('admin.f.when')} error={errorOf('at')}>
            {(id) => (
              <WhenInput id={id} value={at} invalid={Boolean(errorOf('at'))} onChange={setAt} />
            )}
          </Field>
          <Field label={t('tank.form.note')} span>
            {(id) => (
              <input
                id={id}
                className="field"
                maxLength={300}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            )}
          </Field>
          {canSync ? (
            <label className="check span2">
              <input
                type="checkbox"
                checked={sync}
                onChange={(event) => setSync(event.target.checked)}
              />
              <span>
                {t('tank.reading.sync', {
                  value: fuel ? formatQuantity(total ?? 0, fuel.unit, language) : '',
                })}
              </span>
            </label>
          ) : null}
        </div>
      </div>
    </Modal>
  )
}
