import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Seg } from '@/features/admin/kit'
import { priceAt } from '@/features/narx/calc'
import { useFuelPrices } from '@/features/narx/queries'
import { fromTashkentInputValue } from '@/lib/dates'
import { formatNumber, formatUnit } from '@/lib/format'
import { decimalToInput, parseDecimal, roundTo } from '@/lib/validation'
import type { SaleRow } from '../rows'
import type { FormValues, ResourceFormProps } from '../types'
import { fuelLeft, useFormTanks } from './formTanks'
import { FuelPicker } from './FuelPicker'

type SaleBy = 'quantity' | 'amount'

const QUICK: Record<SaleBy, readonly number[]> = {
  quantity: [10, 20, 30, 40, 50],
  amount: [50_000, 100_000, 150_000, 200_000, 300_000],
}

/**
 * Sotuv: mijoz "30 litr" desa — hajm bo'yicha, "200 mingga" desa — summa bo'yicha.
 * Ikkinchisi narxdan o'zi hisoblanadi (chegirma bo'lsa, summani tuzatish mumkin).
 * Narx — sotuv vaqtidagi narx: vaqt o'zgartirilsa, summa ham qayta hisoblanadi.
 */
export function SaleForm({ row, values, set, errors, field, ctx }: ResourceFormProps<SaleRow>) {
  const { t } = useTranslation()
  const tanks = useFormTanks()
  const [by, setBy] = useState<SaleBy>('quantity')
  const fuelId = String(values.categoryId ?? '')
  const fuel = ctx.names.fuelItem(fuelId)
  const history = useFuelPrices()
  const soldAt = fromTashkentInputValue(String(values.recordedAt ?? ''))
  const priceOf = (id: string) =>
    (row && row.categoryId === id ? row.unitPrice : null) ??
    (soldAt ? priceAt(history.data?.items ?? [], id, soldAt) : null) ??
    ctx.names.fuelItem(id)?.price_per_unit ??
    0
  const price = priceOf(fuelId)
  const quantity = parseDecimal(String(values.quantity ?? ''))
  const left = fuelLeft(tanks?.fuels.find((item) => item.id === fuelId))

  /** Bittasi o'zgarsa — ikkinchisi hisoblanadi */
  function derive(source: SaleBy, text: string, unitPrice: number): FormValues {
    const number = parseDecimal(text)
    if (source === 'quantity') {
      const amount = number !== null && unitPrice > 0 ? roundTo(number * unitPrice, 2) : null
      return { quantity: text, amount: decimalToInput(amount, 2) }
    }
    const litres = number !== null && unitPrice > 0 ? roundTo(number / unitPrice, 3) : null
    return { amount: text, quantity: decimalToInput(litres, 3) }
  }

  // Vaqt o'zgarib, o'sha paytdagi narx boshqacha bo'lsa — hisoblangan maydon yangilanadi
  const shownPrice = useRef({ fuelId, price })
  useEffect(() => {
    const last = shownPrice.current
    shownPrice.current = { fuelId, price }
    if (last.fuelId === fuelId && last.price !== price && String(values[by] ?? '').trim()) {
      set(derive(by, String(values[by]), price))
    }
  })

  const input = (name: SaleBy, label: string) => {
    const id = `sale-${name}`
    const main = name === by
    return (
      <div>
        <label className="lbl" htmlFor={id}>
          {label}
          {main ? (
            <span className="req" aria-hidden="true">
              *
            </span>
          ) : null}
        </label>
        <input
          id={id}
          className={main ? 'field tk-big' : 'field'}
          inputMode="decimal"
          value={String(values[name] ?? '')}
          data-autofocus={main || undefined}
          aria-invalid={errors[name] ? true : undefined}
          onChange={(event) =>
            set(main ? derive(name, event.target.value, price) : { [name]: event.target.value })
          }
        />
        {errors[name] ? (
          <div className="err">{errors[name]}</div>
        ) : main ? null : (
          <div className="hint">{t('tank.sale.auto')}</div>
        )}
      </div>
    )
  }
  const quantityInput = input(
    'quantity',
    fuel
      ? `${t('admin.f.quantity')} (${formatUnit(fuel.unit, ctx.language)})`
      : t('admin.f.quantity'),
  )
  const amountInput = input('amount', t('admin.f.amount'))

  return (
    <div className="form-grid">
      <FuelPicker
        ctx={ctx}
        value={fuelId}
        error={errors.categoryId}
        fuels={tanks?.fuels ?? []}
        priceOf={priceOf}
        onChange={(id) =>
          set({ categoryId: id, ...derive(by, String(values[by] ?? ''), priceOf(id)) })
        }
      />
      <div className="span2 tk-form-row">
        <Seg<SaleBy>
          label={t('tank.sale.by')}
          value={by}
          onChange={setBy}
          options={[
            { value: 'quantity', label: t('tank.sale.byQuantity') },
            { value: 'amount', label: t('tank.sale.byAmount') },
          ]}
        />
      </div>
      {by === 'quantity' ? (
        <>
          {quantityInput}
          {amountInput}
        </>
      ) : (
        <>
          {amountInput}
          {quantityInput}
        </>
      )}
      <div className="span2 tk-quick" role="group" aria-label={t('tank.sale.quick')}>
        {QUICK[by].map((value) => (
          <button
            key={value}
            type="button"
            className="btn btn-sm"
            onClick={() => set(derive(by, String(value), price))}
          >
            {formatNumber(value)}
          </button>
        ))}
      </div>
      {left !== null && fuel && quantity !== null && quantity > left && !row ? (
        <div className="alert warn span2" role="status">
          {t('tank.sale.notEnough', { value: ctx.qty(left, fuel.unit) })}
        </div>
      ) : null}
      {field('plate')}
      {field('vehicleType')}
      {field('paymentMethod')}
      {field('recordedAt')}
      {field('notes')}
    </div>
  )
}
