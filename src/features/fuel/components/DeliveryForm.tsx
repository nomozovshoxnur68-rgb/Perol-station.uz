import { useMutation, useQueryClient } from '@tanstack/react-query'
import { LoaderCircle } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field'
import { Switch } from '@/components/ui/Switch'
import { canManageFuel } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { fromTashkentInputValue, toTashkentInputValue } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatUnit } from '@/lib/format'
import {
  decimalToInput,
  emptyToNull,
  parseDecimal,
  roundTo,
  validateDateTimeInput,
  validateDecimal,
  validateOptional,
  type ValidationCode,
} from '@/lib/validation'
import { useNow } from '@/lib/useNow'
import { createDelivery, updateDelivery, updateFuelCategory } from '../api'
import { refreshFuelData } from '../queries'
import type { FuelCategory, FuelDelivery } from '../types'

interface DeliveryFormProps {
  /** Tanlash mumkin bo'lgan turlar (faollari + tahrirlanayotgan yozuvning turi) */
  categories: FuelCategory[]
  /** Berilsa — mavjud yozuvni o'zgartirish */
  initial?: FuelDelivery
  onSaved: () => void
  onCancel: () => void
}

/**
 * Yoqilg'i qabul qilish formasi — har bir qabul alohida partiya:
 * qachon keldi, qancha, nechpuldan olindi (birlik narxi yoki umumiy summa — biridan ikkinchisi
 * hisoblanadi) va qanchadan sotiladi. Qachon tugagani Rahbar panelidagi "Partiyalar"da ko'rinadi.
 */
export function DeliveryForm({ categories, initial, onSaved, onCancel }: DeliveryFormProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const queryClient = useQueryClient()
  const profile = useCurrentProfile()

  const [categoryId, setCategoryId] = useState(initial?.categoryId ?? categories[0]?.id ?? '')
  const [quantity, setQuantity] = useState(decimalToInput(initial?.quantity, 3))
  const [unitCost, setUnitCost] = useState(decimalToInput(initial?.unitCost, 2))
  const [totalCost, setTotalCost] = useState(decimalToInput(initial?.totalCost, 2))
  const [salePrice, setSalePrice] = useState(decimalToInput(initial?.salePrice, 2))
  const [updatePrice, setUpdatePrice] = useState(false)
  const [supplier, setSupplier] = useState(initial?.supplier ?? '')
  const [documentNumber, setDocumentNumber] = useState(initial?.documentNumber ?? '')
  const [deliveredAt, setDeliveredAt] = useState(() =>
    toTashkentInputValue(initial ? new Date(initial.deliveredAt) : new Date()),
  )
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [showErrors, setShowErrors] = useState(false)

  const category = categories.find((item) => item.id === categoryId)
  const unit = category ? formatUnit(category.unit, language) : ''

  const errors = {
    categoryId: categoryId ? null : ('required' as const),
    quantity: validateDecimal(quantity, { positive: true, max: 1e9, decimals: 3 }),
    unitCost: validateDecimal(unitCost, { required: false, max: 1e9, decimals: 2 }),
    totalCost: validateDecimal(totalCost, { required: false, max: 1e13, decimals: 2 }),
    salePrice: validateDecimal(salePrice, { required: false, max: 1e9, decimals: 2 }),
    supplier: validateOptional(supplier, 120),
    documentNumber: validateOptional(documentNumber, 60),
    deliveredAt: validateDateTimeInput(deliveredAt, now),
    notes: validateOptional(notes, 1000),
  }
  const hasErrors = Object.values(errors).some(Boolean)
  const message = (code: ValidationCode | null) =>
    showErrors && code ? t(`validation.${code}`) : null

  // Birlik narxi yoki umumiy summa — biri yozilsa, ikkinchisi hisoblanadi
  const quantityValue = parseDecimal(quantity)
  const unitCostValue = parseDecimal(unitCost)
  const totalValue = parseDecimal(totalCost)
  const computedTotal =
    quantityValue !== null && unitCostValue !== null
      ? roundTo(quantityValue * unitCostValue, 2)
      : null
  const computedUnitCost =
    unitCostValue === null && totalValue !== null && quantityValue !== null && quantityValue > 0
      ? roundTo(totalValue / quantityValue, 2)
      : null
  const costPerUnit = unitCostValue ?? computedUnitCost

  // Sotuv narxi bo'sh qolsa — yoqilg'i turining hozirgi narxi
  const salePriceValue = parseDecimal(salePrice)
  const currentPrice = category && category.price > 0 ? category.price : null
  const effectiveSalePrice = salePriceValue ?? currentPrice
  const margin =
    effectiveSalePrice !== null && costPerUnit !== null ? effectiveSalePrice - costPerUnit : null
  const priceChanged =
    canManageFuel(profile) &&
    category !== undefined &&
    salePriceValue !== null &&
    salePriceValue > 0 &&
    salePriceValue !== category.price

  const mutation = useMutation({
    mutationFn: () => {
      const input = {
        categoryId,
        quantity: quantityValue ?? 0,
        unitCost: costPerUnit,
        totalCost: totalValue ?? computedTotal,
        salePrice: effectiveSalePrice,
        supplier: emptyToNull(supplier),
        documentNumber: emptyToNull(documentNumber),
        deliveredAt: fromTashkentInputValue(deliveredAt)?.toISOString() ?? '',
        notes: emptyToNull(notes),
      }
      return (initial ? updateDelivery(initial.id, input) : createDelivery(input)).then(() =>
        // "Narxni ham o'zgartirish" belgilangan bo'lsa — kassada yangi narx ishlatiladi
        priceChanged && updatePrice && category && salePriceValue !== null
          ? updateFuelCategory(category.id, {
              kind: category.kind,
              nameUz: category.name.uz,
              nameRu: category.name.ru,
              unit: category.unit,
              price: salePriceValue,
              capacity: category.capacity,
              isActive: category.isActive,
            })
          : undefined,
      )
    },
    onSuccess: async () => {
      await refreshFuelData(queryClient)
      onSaved()
    },
  })

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setShowErrors(true)
    if (hasErrors) return
    mutation.mutate()
  }

  if (categories.length === 0) return <Alert tone="info">{t('vehicles.form.noFuel')}</Alert>

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-4">
      <SelectField
        label={t('fuel.deliveries.fuel')}
        value={categoryId}
        onChange={(event) => setCategoryId(event.target.value)}
        options={categories.map((item) => ({
          value: item.id,
          label: item.isActive
            ? item.name[language]
            : t('vehicles.form.inactiveFuel', { name: item.name[language] }),
        }))}
        error={message(errors.categoryId)}
      />
      <TextField
        label={t('fuel.deliveries.quantity', { unit })}
        inputMode="decimal"
        autoComplete="off"
        value={quantity}
        onChange={(event) => setQuantity(event.target.value)}
        error={message(errors.quantity)}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t('fuel.deliveries.unitCost')}
          inputMode="decimal"
          autoComplete="off"
          value={unitCost}
          placeholder={computedUnitCost !== null ? formatNumber(computedUnitCost, 2) : undefined}
          onChange={(event) => setUnitCost(event.target.value)}
          error={message(errors.unitCost)}
        />
        <TextField
          label={t('fuel.deliveries.totalCost')}
          inputMode="decimal"
          autoComplete="off"
          value={totalCost}
          placeholder={computedTotal !== null ? formatNumber(computedTotal, 2) : undefined}
          onChange={(event) => setTotalCost(event.target.value)}
          hint={t('fuel.deliveries.totalHint')}
          error={message(errors.totalCost)}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t('fuel.deliveries.salePrice', { unit })}
          inputMode="decimal"
          autoComplete="off"
          value={salePrice}
          placeholder={currentPrice !== null ? formatNumber(currentPrice, 2) : undefined}
          onChange={(event) => setSalePrice(event.target.value)}
          hint={
            currentPrice !== null
              ? t('fuel.deliveries.salePriceHint', { price: formatNumber(currentPrice, 2) })
              : undefined
          }
          error={message(errors.salePrice)}
        />
        <div className="rounded-xl border border-line bg-panel-2 p-3.5 text-sm" aria-live="polite">
          <div className="text-xs text-ink-muted">{t('fuel.deliveries.marginTitle')}</div>
          {margin !== null ? (
            <>
              <div
                className={
                  margin < 0
                    ? 'mt-1 font-semibold text-danger tabular-nums'
                    : 'mt-1 font-semibold text-ink tabular-nums'
                }
              >
                {t('fuel.deliveries.marginPerUnit', {
                  value: `${margin < 0 ? '−' : '+'}${formatNumber(Math.abs(margin), 2)}`,
                  unit,
                })}
              </div>
              {quantityValue !== null && quantityValue > 0 ? (
                <div className="text-xs text-ink-muted tabular-nums">
                  {t('fuel.deliveries.marginTotal', {
                    value: `${margin < 0 ? '−' : ''}${formatNumber(Math.abs(margin * quantityValue))}`,
                  })}
                </div>
              ) : null}
            </>
          ) : (
            <div className="mt-1 text-xs text-ink-faint">{t('fuel.deliveries.marginEmpty')}</div>
          )}
        </div>
      </div>
      {priceChanged ? (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-panel-2 p-3.5">
          <span className="text-sm text-ink">
            <span className="block font-medium">
              {t('fuel.deliveries.updatePrice', { price: formatNumber(salePriceValue ?? 0, 2) })}
            </span>
            <span className="block text-xs text-ink-muted">
              {t('fuel.deliveries.updatePriceHint', {
                price: formatNumber(category?.price ?? 0, 2),
              })}
            </span>
          </span>
          <Switch
            checked={updatePrice}
            onChange={setUpdatePrice}
            label={t('fuel.deliveries.updatePrice', {
              price: formatNumber(salePriceValue ?? 0, 2),
            })}
          />
        </div>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t('fuel.deliveries.supplier')}
          value={supplier}
          maxLength={120}
          onChange={(event) => setSupplier(event.target.value)}
          error={message(errors.supplier)}
        />
        <TextField
          label={t('fuel.deliveries.document')}
          value={documentNumber}
          maxLength={60}
          onChange={(event) => setDocumentNumber(event.target.value)}
          error={message(errors.documentNumber)}
        />
      </div>
      <TextField
        label={t('fuel.deliveries.deliveredAt')}
        type="datetime-local"
        value={deliveredAt}
        max={toTashkentInputValue(now)}
        onChange={(event) => setDeliveredAt(event.target.value)}
        error={message(errors.deliveredAt)}
      />
      <TextAreaField
        label={t('common.notes')}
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
