import { useMutation, useQueryClient } from '@tanstack/react-query'
import { LoaderCircle } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import type { PaymentMethod } from '@/features/dashboard/types'
import { refreshFuelData } from '@/features/fuel/queries'
import type { FuelCategory } from '@/features/fuel/types'
import { useLanguage } from '@/i18n/useLanguage'
import { fromTashkentInputValue, toTashkentInputValue } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatUnit, formatUZS } from '@/lib/format'
import {
  decimalToInput,
  emptyToNull,
  normalizePlate,
  parseDecimal,
  roundTo,
  validateDateTimeInput,
  validateDecimal,
  validateOptional,
  validatePlate,
  type ValidationCode,
} from '@/lib/validation'
import { useNow } from '@/lib/useNow'
import {
  PAYMENT_METHODS,
  saveVehicleSale,
  VEHICLE_TYPES,
  type VehicleSale,
  type VehicleType,
} from '../api'

/** Bitta sotuvda eng ko'p miqdor (xato bilan 1 000 000 yozib yuborilmasin) */
const MAX_QUANTITY = 100_000

interface SaleFormProps {
  /** Tanlash mumkin bo'lgan turlar (faollari + tahrirlanayotgan sotuvning turi) */
  categories: FuelCategory[]
  initial?: VehicleSale
  /** again: true — "Saqlab, yana qo'shish" bosilgan, forma ochiq qoladi */
  onSaved: (again: boolean) => void
  onCancel: () => void
}

/** Narx bo'yicha summa (so'm, butun son) */
function expectedAmount(quantity: number | null, price: number): number | null {
  return quantity !== null && price > 0 ? Math.round(quantity * price) : null
}

/** Mashina kelishi va yoqilg'i sotuvi formasi */
export function SaleForm({ categories, initial, onSaved, onCancel }: SaleFormProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const queryClient = useQueryClient()
  const plateRef = useRef<HTMLInputElement>(null)

  const [recordedAt, setRecordedAt] = useState(() =>
    toTashkentInputValue(initial ? new Date(initial.recordedAt) : new Date()),
  )
  const [plate, setPlate] = useState(initial?.plate ?? '')
  const [vehicleType, setVehicleType] = useState<VehicleType>(initial?.vehicleType ?? 'car')
  const [categoryId, setCategoryId] = useState(
    initial ? (initial.categoryId ?? '') : (categories[0]?.id ?? ''),
  )
  const [quantity, setQuantity] = useState(decimalToInput(initial?.quantity, 3))
  const [amount, setAmount] = useState(decimalToInput(initial?.amount, 2))
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    initial?.paymentMethod ?? 'cash',
  )
  const [notes, setNotes] = useState(initial?.notes ?? '')
  // Miqdor va summa bir-birini to'ldiradi — faqat foydalanuvchi ikkinchisiga tegmagan bo'lsa
  const [quantityTouched, setQuantityTouched] = useState(Boolean(initial))
  const [amountTouched, setAmountTouched] = useState(Boolean(initial))
  const [showErrors, setShowErrors] = useState(false)
  const [savedAgain, setSavedAgain] = useState(false)

  const category = categories.find((item) => item.id === categoryId)
  // O'zgartirishda yoqilg'i turi o'zgarmasa, sotuv paytidagi narx saqlanadi (serverda ham shunday)
  const price =
    initial && initial.categoryId === categoryId && initial.unitPrice !== null
      ? initial.unitPrice
      : (category?.price ?? 0)
  const unit = category ? formatUnit(category.unit, language) : ''

  const errors = {
    recordedAt: validateDateTimeInput(recordedAt, now),
    plate: validatePlate(plate),
    categoryId: categoryId ? null : ('required' as const),
    quantity: validateDecimal(quantity, { positive: true, max: MAX_QUANTITY, decimals: 3 }),
    amount: validateDecimal(amount, { max: 1e11, decimals: 2 }),
    notes: validateOptional(notes, 1000),
  }
  const hasErrors = Object.values(errors).some(Boolean)
  const message = (code: ValidationCode | null) =>
    showErrors && code ? t(`validation.${code}`) : null

  function deriveAmount(nextQuantity: string, nextPrice: number) {
    const value = expectedAmount(parseDecimal(nextQuantity), nextPrice)
    setAmount(value === null ? '' : String(value))
  }

  function deriveQuantity(nextAmount: string, nextPrice: number) {
    const value = parseDecimal(nextAmount)
    setQuantity(
      value !== null && nextPrice > 0 ? decimalToInput(roundTo(value / nextPrice, 3), 3) : '',
    )
  }

  function changeQuantity(value: string) {
    setQuantity(value)
    setQuantityTouched(true)
    if (!amountTouched) deriveAmount(value, price)
  }

  function changeAmount(value: string) {
    setAmount(value)
    setAmountTouched(true)
    if (!quantityTouched) deriveQuantity(value, price)
  }

  function changeCategory(id: string) {
    setCategoryId(id)
    const nextPrice =
      initial && initial.categoryId === id && initial.unitPrice !== null
        ? initial.unitPrice
        : (categories.find((item) => item.id === id)?.price ?? 0)
    if (!amountTouched && quantity) deriveAmount(quantity, nextPrice)
    else if (!quantityTouched && amount) deriveQuantity(amount, nextPrice)
  }

  const quantityValue = parseDecimal(quantity)
  const amountValue = parseDecimal(amount)
  const expected = expectedAmount(quantityValue, price)
  const mismatch =
    expected !== null && amountValue !== null && Math.abs(amountValue - expected) >= 1

  const mutation = useMutation({
    mutationFn: (_again: boolean) =>
      saveVehicleSale({
        id: initial?.id ?? null,
        recordedAt: fromTashkentInputValue(recordedAt)?.toISOString() ?? '',
        plate: normalizePlate(plate),
        vehicleType,
        categoryId,
        quantity: quantityValue ?? 0,
        amount: amountValue ?? 0,
        paymentMethod,
        notes: emptyToNull(notes),
      }),
    onSuccess: async (_id, again) => {
      await refreshFuelData(queryClient)
      if (again) {
        // Keyingi mashina uchun: yoqilg'i, to'lov va mashina turi qoladi, qolgani tozalanadi
        setPlate('')
        setQuantity('')
        setAmount('')
        setNotes('')
        setQuantityTouched(false)
        setAmountTouched(false)
        setRecordedAt(toTashkentInputValue(new Date()))
        setShowErrors(false)
        setSavedAgain(true)
        plateRef.current?.focus()
      }
      onSaved(again)
    },
  })

  function submit(again: boolean) {
    setShowErrors(true)
    setSavedAgain(false)
    if (hasErrors) return
    mutation.mutate(again)
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    submit(false)
  }

  if (categories.length === 0) return <Alert tone="info">{t('vehicles.form.noFuel')}</Alert>

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-4">
      {savedAgain && <Alert tone="success">{t('vehicles.saved')}</Alert>}

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t('vehicles.form.recordedAt')}
          type="datetime-local"
          value={recordedAt}
          max={toTashkentInputValue(now)}
          onChange={(event) => setRecordedAt(event.target.value)}
          error={message(errors.recordedAt)}
        />
        <TextField
          label={t('vehicles.form.plate')}
          inputRef={plateRef}
          value={plate}
          maxLength={20}
          autoCapitalize="characters"
          autoComplete="off"
          placeholder="01 A 123 BC"
          onChange={(event) => setPlate(event.target.value)}
          hint={t('vehicles.form.plateHint')}
          error={message(errors.plate)}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label={t('vehicles.form.fuel')}
          value={categoryId}
          onChange={(event) => changeCategory(event.target.value)}
          placeholder={categoryId ? undefined : t('common.select')}
          options={categories.map((item) => ({
            value: item.id,
            label: item.isActive
              ? item.name[language]
              : t('vehicles.form.inactiveFuel', { name: item.name[language] }),
          }))}
          error={message(errors.categoryId)}
        />
        <SelectField
          label={t('vehicles.form.type')}
          value={vehicleType}
          onChange={(event) => setVehicleType(event.target.value as VehicleType)}
          options={VEHICLE_TYPES.map((value) => ({ value, label: t(`vehicleTypes.${value}`) }))}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t('vehicles.form.quantity', { unit })}
          inputMode="decimal"
          autoComplete="off"
          value={quantity}
          onChange={(event) => changeQuantity(event.target.value)}
          hint={
            price > 0
              ? t('vehicles.form.price', { price: formatUZS(price, language), unit })
              : undefined
          }
          error={message(errors.quantity)}
        />
        <TextField
          label={t('vehicles.form.amount')}
          inputMode="decimal"
          autoComplete="off"
          value={amount}
          onChange={(event) => changeAmount(event.target.value)}
          hint={
            expected !== null && !mismatch
              ? t('vehicles.form.expected', { amount: formatUZS(expected, language) })
              : undefined
          }
          error={message(errors.amount)}
        />
      </div>
      {mismatch && expected !== null && (
        <Alert tone="warning">
          {t('vehicles.form.mismatch', { amount: formatUZS(expected, language) })}
        </Alert>
      )}

      <div>
        <p className="mb-1.5 text-sm font-medium text-ink">{t('vehicles.form.payment')}</p>
        <SegmentedControl
          label={t('vehicles.form.payment')}
          className="grid w-full grid-cols-3"
          value={paymentMethod}
          onChange={setPaymentMethod}
          options={PAYMENT_METHODS.map((value) => ({
            value,
            label: t(`paymentMethods.${value}`),
          }))}
        />
      </div>

      <TextAreaField
        label={t('vehicles.form.notes')}
        value={notes}
        maxLength={1000}
        onChange={(event) => setNotes(event.target.value)}
        error={message(errors.notes)}
      />

      {mutation.isError && (
        <Alert tone="error">{t(`errors.${toAppError(mutation.error).code}`)}</Alert>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel} disabled={mutation.isPending}>
          {t('common.cancel')}
        </Button>
        {!initial && (
          <Button variant="secondary" onClick={() => submit(true)} disabled={mutation.isPending}>
            {t('vehicles.form.saveAndNew')}
          </Button>
        )}
        <Button type="submit" disabled={mutation.isPending}>
          {mutation.isPending && (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          )}
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
