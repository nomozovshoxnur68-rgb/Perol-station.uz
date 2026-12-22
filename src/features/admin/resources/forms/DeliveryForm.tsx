import { History, Radio, Wand2 } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Seg } from '@/features/admin/kit'
import { isEarlier } from '@/features/admin/when'
import { fillFraction, levelFromFraction } from '@/features/rezervuar/geometry'
import { refillPrefill } from '@/features/rezervuar/prefill'
import { useTankVolumeAt } from '@/features/rezervuar/queries'
import { TankScheme } from '@/features/rezervuar/TankScheme'
import type { Tank } from '@/features/rezervuar/types'
import { seriesColor } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import { formatDateTime, fromTashkentInputValue } from '@/lib/dates'
import { formatNumber, formatUnit } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { decimalToInput, parseDecimal, roundTo } from '@/lib/validation'
import type { DeliveryEntryMethod } from '@/types/database'
import type { DeliveryRow } from '../rows'
import type { FormValues, ResourceFormProps } from '../types'
import { useFormTanks } from './formTanks'
import { FuelPicker } from './FuelPicker'

type LevelUnit = 'volume' | 'percent' | 'mm'

const text = (value: string | boolean | undefined) => (typeof value === 'string' ? value : '')

/** O'lchov (hajm, % yoki mm) → hajm */
function toVolume(value: string, unit: LevelUnit, tank: Tank | undefined): number | null {
  const number = parseDecimal(value)
  if (number === null) return null
  if (unit === 'volume') return number
  if (!tank) return null
  if (unit === 'percent') return (tank.capacity * number) / 100
  return tank.heightMm ? tank.capacity * fillFraction(tank.shape, number / tank.heightMm) : null
}

/**
 * Yoqilg'i qabuli — uch usulda:
 *  - miqdor: yuk xatidagi yoki hisoblagichdagi son yoziladi;
 *  - o'lchov: quyishdan oldingi va keyingi daraja, miqdor o'zi hisoblanadi;
 *  - sensor: rezervuar sensori topgan qabul tanlanadi, hammasi tayyor keladi.
 * Chapdagi sxema quyilgandan keyin rezervuar qanday bo'lishini ko'rsatadi.
 * Eski sana (o'tgan oy ham — Administrator / Rahbar) tanlansa, "qabuldan oldin" rezervuarning
 * joriy holatidan emas, o'sha paytdagi holatidan olinadi.
 */
export function DeliveryForm({
  row,
  rows,
  values,
  set,
  errors,
  field,
  ctx,
}: ResourceFormProps<DeliveryRow>) {
  const { t } = useTranslation()
  const formId = useId()
  const overview = useFormTanks()
  const fuelId = text(values.fuel_category_id)
  const fuel = ctx.names.fuelItem(fuelId)
  const unit = fuel ? formatUnit(fuel.unit, ctx.language) : ''
  const tanks = (overview?.tanks ?? []).filter(
    (item) => item.fuelId === fuelId && (item.isActive || item.id === values.tank_id),
  )
  const tank = tanks.find((item) => item.id === values.tank_id)
  const method = text(values.entry_method) as DeliveryEntryMethod
  const fromSensor = row?.entry_method === 'sensor'
  const refills = (overview?.refills ?? []).filter((item) => item.status === 'pending')
  const levelUnit = (text(values.level_unit) || 'volume') as LevelUnit
  const now = useNow(60_000)
  const atText = text(values.delivered_at)
  const atDate = fromTashkentInputValue(atText)
  // Yangi qabul o'tgan paytga yozilyapti — rezervuar o'sha paytda qancha bo'lgani so'raladi
  const earlier = !row && method !== 'sensor' && atDate !== null && isEarlier(atText, now)
  const then = useTankVolumeAt(
    earlier && tank ? tank.id : null,
    earlier && atDate ? atDate.toISOString() : null,
  )
  const startVolume = earlier ? (then.data?.volume ?? null) : (tank?.state.volume ?? null)

  const quantity = parseDecimal(text(values.quantity))
  const documented = parseDecimal(text(values.document_quantity))
  const before =
    method === 'quantity' && !row ? startVolume : parseDecimal(text(values.volume_before))
  const after =
    method === 'quantity' && !row
      ? before !== null && quantity !== null
        ? before + quantity
        : null
      : parseDecimal(text(values.volume_after))
  const limit = tank ? (tank.capacity * tank.maxPercent) / 100 : null
  const gap = documented !== null && quantity !== null ? roundTo(quantity - documented, 3) : null
  const unitCost = parseDecimal(text(values.unit_cost))
  const salePrice = parseDecimal(text(values.sale_price)) ?? fuel?.price_per_unit ?? null
  const profit =
    unitCost !== null && salePrice !== null && quantity !== null
      ? roundTo((salePrice - unitCost) * quantity, 0)
      : null

  /** Miqdor o'zgarsa, jami yoki birlik narxi ham qayta hisoblanadi (oxirgi yozilgani asos) */
  function costs(next: FormValues): FormValues {
    const merged = { ...values, ...next }
    const amount = parseDecimal(text(merged.quantity))
    const perUnit = parseDecimal(text(merged.unit_cost))
    const total = parseDecimal(text(merged.total_cost))
    if (!amount) return next
    if (merged.cost_by === 'total') {
      return total === null
        ? { ...next, unit_cost: '' }
        : { ...next, unit_cost: decimalToInput(roundTo(total / amount, 2), 2) }
    }
    return perUnit === null
      ? next
      : { ...next, total_cost: decimalToInput(roundTo(perUnit * amount, 2), 2) }
  }

  /** Oldin/keyin o'lchovidan hajm va miqdor */
  function levels(next: FormValues, currentTank = tank): FormValues {
    const merged = { ...values, ...next }
    const scale = (text(merged.level_unit) || 'volume') as LevelUnit
    const from = toVolume(text(merged.before_raw), scale, currentTank)
    const to = toVolume(text(merged.after_raw), scale, currentTank)
    return costs({
      ...next,
      volume_before: from === null ? '' : decimalToInput(roundTo(from, 3)),
      volume_after: to === null ? '' : decimalToInput(roundTo(to, 3)),
      quantity:
        from !== null && to !== null && to > from ? decimalToInput(roundTo(to - from, 3)) : '',
    })
  }

  function chooseMethod(next: DeliveryEntryMethod) {
    set({
      entry_method: next,
      refill_id: '',
      volume_before: '',
      volume_after: '',
      before_raw: '',
      after_raw: '',
      ...(next === 'quantity' ? {} : { quantity: '' }),
    })
  }

  function chooseFuel(id: string) {
    const own = (overview?.tanks ?? []).filter((item) => item.fuelId === id && item.isActive)
    const next = { fuel_category_id: id, tank_id: own.length === 1 ? (own[0]?.id ?? '') : '' }
    set(
      method === 'levels'
        ? levels({ ...next, level_unit: 'volume', before_raw: '', after_raw: '' })
        : next,
    )
  }

  const numberInput = (
    name: string,
    label: string,
    onChange: (value: string) => void,
    options: { required?: boolean; hint?: string; big?: boolean; readOnly?: boolean } = {},
  ) => {
    const id = `${formId}-${name}`
    return (
      <div>
        <label className="lbl" htmlFor={id}>
          {label}
          {options.required ? (
            <span className="req" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
        <input
          id={id}
          className={cn('field', options.big && 'tk-big')}
          inputMode="decimal"
          readOnly={options.readOnly}
          value={text(values[name])}
          aria-invalid={errors[name] ? true : undefined}
          onChange={(event) => onChange(event.target.value)}
        />
        {errors[name] ? (
          <div className="err">{errors[name]}</div>
        ) : options.hint ? (
          <div className="hint">{options.hint}</div>
        ) : null}
      </div>
    )
  }

  const levelUnits: LevelUnit[] = tank
    ? tank.heightMm && tank.shape !== 'cascade'
      ? ['volume', 'mm', 'percent']
      : ['volume', 'percent']
    : ['volume']
  const suppliers = [...new Set(rows.map((item) => item.supplier).filter(Boolean))] as string[]
  const fraction = (volume: number | null) =>
    tank && volume !== null ? levelFromFraction(tank.shape, volume / tank.capacity) : 0

  return (
    <div className="tk-form">
      <aside className="tk-form-view">
        <TankScheme
          shape={tank?.shape ?? 'horizontal'}
          level={fraction(after ?? before)}
          before={before === null ? null : fraction(before)}
          min={tank ? levelFromFraction(tank.shape, tank.minPercent / 100) : undefined}
          max={tank ? levelFromFraction(tank.shape, tank.maxPercent / 100) : undefined}
          color={seriesColor(fuel?.color_slot ?? 1)}
          label={tank?.name ?? t('tank.one')}
        />
        <div className="tk-form-total" aria-live="polite">
          <span>{t('tank.delivery.accepted')}</span>
          <strong>{quantity !== null && fuel ? ctx.qty(quantity, fuel.unit) : '—'}</strong>
          {before !== null && after !== null ? (
            <span>
              {t('tank.delivery.change', {
                before: formatNumber(before),
                after: formatNumber(after),
                unit,
              })}
            </span>
          ) : null}
          {tank && after !== null && after > tank.capacity ? (
            <span className="bad">
              {t('tank.delivery.overflow', { value: ctx.qty(tank.capacity, fuel?.unit) })}
            </span>
          ) : limit !== null && after !== null && after > limit ? (
            <span className="bad">
              {t('tank.delivery.overMax', { percent: formatNumber(tank?.maxPercent ?? 0) })}
            </span>
          ) : null}
          {earlier && tank ? (
            <span className="muted sm tk-then">
              <History aria-hidden="true" />
              {then.isFetching && !then.data
                ? t('common.loading')
                : then.data?.volume != null
                  ? t('tank.delivery.then', {
                      when: atDate ? formatDateTime(atDate, ctx.language, now) : '',
                      value: ctx.qty(then.data.volume, fuel?.unit),
                    })
                  : t('tank.delivery.thenUnknown')}
            </span>
          ) : null}
        </div>
        {gap !== null && documented ? (
          <div className="tk-form-total">
            <span>{t('tank.delivery.gap')}</span>
            <strong className={cn(gap / documented < -0.005 && 'bad')}>
              {gap > 0 ? '+' : gap < 0 ? '−' : ''}
              {formatNumber(Math.abs(gap))} {unit}
            </strong>
            <span>
              {gap === 0
                ? t('tank.delivery.gapNone')
                : t(gap < 0 ? 'tank.delivery.gapShort' : 'tank.delivery.gapMore', {
                    percent: formatNumber((Math.abs(gap) / documented) * 100, 2),
                  })}
            </span>
          </div>
        ) : null}
        {profit !== null ? (
          <div className="tk-form-total">
            <span>{t('tank.delivery.profit')}</span>
            <strong className={cn(profit < 0 && 'bad')}>{ctx.money(profit)}</strong>
          </div>
        ) : null}
      </aside>

      <div className="form-grid">
        {!fromSensor ? (
          <div className="span2 tk-form-row">
            <Seg<DeliveryEntryMethod>
              label={t('tank.delivery.method')}
              value={method}
              onChange={chooseMethod}
              options={[
                { value: 'quantity', label: t('tank.delivery.by.quantity') },
                { value: 'levels', label: t('tank.delivery.by.levels') },
                // Tahrirlashda sensorga o'tkazib bo'lmaydi: bog'lanish faqat qabul yozilganda tuziladi
                ...(row
                  ? []
                  : [
                      {
                        value: 'sensor' as const,
                        label: `${t('tank.delivery.by.sensor')}${refills.length ? ` (${refills.length})` : ''}`,
                      },
                    ]),
              ]}
            />
            <span className="muted sm">{t(`tank.delivery.hint.${method}`)}</span>
          </div>
        ) : null}

        {method === 'sensor' && !row ? (
          <div className="span2">
            {refills.length === 0 ? (
              <div className="alert info">{t('tank.delivery.noRefills')}</div>
            ) : (
              <div className="tk-refills">
                {refills.map((refill) => {
                  const own = overview?.tanks.find((item) => item.id === refill.tankId)
                  const ownFuel = overview?.fuels.find((item) => item.id === own?.fuelId)
                  return (
                    <button
                      key={refill.id}
                      type="button"
                      className={cn(values.refill_id === refill.id && 'on')}
                      aria-pressed={values.refill_id === refill.id}
                      onClick={() => set(costs(refillPrefill(refill, own)))}
                    >
                      <Radio aria-hidden="true" />
                      <strong>
                        {own?.name} · +{ctx.qty(refill.quantity, ownFuel?.unit)}
                      </strong>
                      <span className="muted sm">{ctx.when(refill.finishedAt)}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        ) : (
          <>
            <FuelPicker
              ctx={ctx}
              value={fuelId}
              error={errors.fuel_category_id}
              fuels={overview?.fuels ?? []}
              onChange={chooseFuel}
            />
            {tanks.length > 0 ? (
              <div className="span2">
                <label className="lbl" htmlFor={`${formId}-tank`}>
                  {t('tank.delivery.tank')}
                </label>
                <select
                  id={`${formId}-tank`}
                  className="field"
                  value={text(values.tank_id)}
                  disabled={fromSensor}
                  onChange={(event) => {
                    const next = { tank_id: event.target.value }
                    const chosen = tanks.find((item) => item.id === event.target.value)
                    set(method === 'levels' ? levels(next, chosen) : next)
                  }}
                >
                  {tanks.length > 1 || !values.tank_id ? (
                    <option value="">{t('common.select')}</option>
                  ) : null}
                  {tanks.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.state.volume !== null
                        ? ` — ${ctx.qty(item.state.volume, fuel?.unit)} / ${ctx.qty(item.capacity, fuel?.unit)}`
                        : ''}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </>
        )}

        {method === 'levels' ? (
          <>
            {levelUnits.length > 1 ? (
              <div className="span2 tk-form-row">
                <Seg<LevelUnit>
                  label={t('tank.delivery.levelUnit')}
                  value={levelUnits.includes(levelUnit) ? levelUnit : 'volume'}
                  onChange={(next) =>
                    set(levels({ level_unit: next, before_raw: '', after_raw: '' }))
                  }
                  options={levelUnits.map((item) => ({
                    value: item,
                    label: item === 'volume' ? unit : item === 'mm' ? t('tank.mm') : '%',
                  }))}
                />
                {tank && startVolume !== null && !row ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      set(
                        levels({
                          level_unit: 'volume',
                          before_raw: decimalToInput(startVolume),
                          after_raw: '',
                        }),
                      )
                    }
                  >
                    <Wand2 aria-hidden="true" />
                    {earlier ? t('tank.delivery.useThen') : t('tank.delivery.useCurrent')}
                  </button>
                ) : null}
              </div>
            ) : null}
            {numberInput(
              'before_raw',
              t('tank.delivery.before'),
              (value) => set(levels({ before_raw: value })),
              { required: true, big: true },
            )}
            {numberInput(
              'after_raw',
              t('tank.delivery.after'),
              (value) => set(levels({ after_raw: value })),
              { required: true, big: true },
            )}
            {errors.quantity ? <div className="err span2">{t('errors.deliveryLevels')}</div> : null}
          </>
        ) : (
          numberInput(
            'quantity',
            `${t('tank.delivery.accepted')}${unit ? ` (${unit})` : ''}`,
            (value) => set(costs({ quantity: value })),
            {
              required: true,
              big: true,
              hint: method === 'sensor' ? t('tank.delivery.sensorQuantity') : undefined,
            },
          )
        )}
        {numberInput(
          'document_quantity',
          `${t('tank.delivery.document')}${unit ? ` (${unit})` : ''}`,
          (value) => set({ document_quantity: value }),
          { hint: t('tank.delivery.documentHint') },
        )}

        {numberInput('unit_cost', t('admin.f.unitCost'), (value) =>
          set(
            costs({
              unit_cost: value,
              cost_by: 'unit',
              ...(value.trim() ? {} : { total_cost: '' }),
            }),
          ),
        )}
        {numberInput(
          'total_cost',
          t('admin.f.totalCost'),
          (value) => set(costs({ total_cost: value, cost_by: 'total' })),
          { hint: t('admin.f.totalCostHint') },
        )}
        {field('sale_price')}
        {field('delivered_at')}
        <div>
          <label className="lbl" htmlFor={`${formId}-supplier`}>
            {t('admin.f.supplier')}
          </label>
          <input
            id={`${formId}-supplier`}
            className="field"
            list={`${formId}-suppliers`}
            maxLength={120}
            value={text(values.supplier)}
            onChange={(event) => set({ supplier: event.target.value })}
          />
          <datalist id={`${formId}-suppliers`}>
            {suppliers.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </div>
        {field('document_number')}
        {field('notes')}
      </div>
    </div>
  )
}
