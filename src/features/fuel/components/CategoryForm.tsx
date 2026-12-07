import { useMutation, useQueryClient } from '@tanstack/react-query'
import { LoaderCircle } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { SelectField, TextField } from '@/components/ui/Field'
import { Switch } from '@/components/ui/Switch'
import type { FuelKind } from '@/features/dashboard/types'
import { useLanguage } from '@/i18n/useLanguage'
import { toAppError } from '@/lib/errors'
import { formatUnit, type FuelUnit } from '@/lib/format'
import {
  decimalToInput,
  parseDecimal,
  validateDecimal,
  validateRequired,
  type ValidationCode,
} from '@/lib/validation'
import { createFuelCategory, updateFuelCategory } from '../api'
import { refreshFuelData } from '../queries'
import type { FuelCategory } from '../types'

const KINDS: readonly FuelKind[] = ['methane', 'propane', 'petrol', 'diesel']
const UNITS: readonly FuelUnit[] = ['l', 'm3', 'kg']
/** Har bir yoqilg'i uchun odatiy o'lchov birligi */
const DEFAULT_UNIT: Record<FuelKind, FuelUnit> = {
  methane: 'm3',
  propane: 'l',
  petrol: 'l',
  diesel: 'l',
}

interface CategoryFormProps {
  /** Hozirgi barcha turlar (yangi turga rang va tartib raqami tanlash uchun) */
  existing: FuelCategory[]
  initial?: FuelCategory
  onSaved: () => void
  onCancel: () => void
}

/** Yoqilg'i turi: nomi (ikki tilda), birligi, narxi, rezervuar sig'imi */
export function CategoryForm({ existing, initial, onSaved, onCancel }: CategoryFormProps) {
  const { t, i18n } = useTranslation()
  const language = useLanguage()
  const queryClient = useQueryClient()

  // Yangi tur uchun: hali qo'shilmagan birinchi yoqilg'i (metan → propan → benzin → dizel)
  const startKind: FuelKind =
    initial?.kind ??
    KINDS.find((value) => !existing.some((item) => item.kind === value)) ??
    'petrol'
  const presetName = (value: FuelKind, lng: 'uz' | 'ru') =>
    i18n.t(`fuel.types.presets.${value}`, { lng })

  const [kind, setKind] = useState<FuelKind>(startKind)
  const [nameUz, setNameUz] = useState(() => initial?.name.uz ?? presetName(startKind, 'uz'))
  const [nameRu, setNameRu] = useState(() => initial?.name.ru ?? presetName(startKind, 'ru'))
  const [unit, setUnit] = useState<FuelUnit>(initial?.unit ?? DEFAULT_UNIT[startKind])
  const [price, setPrice] = useState(decimalToInput(initial?.price, 2))
  const [capacity, setCapacity] = useState(decimalToInput(initial?.capacity, 3))
  const [isActive, setIsActive] = useState(initial?.isActive ?? true)
  // Foydalanuvchi o'zi yozgan nomni yoqilg'i turini almashtirganda o'chirib yubormaymiz
  const [namesTouched, setNamesTouched] = useState(Boolean(initial))
  const [showErrors, setShowErrors] = useState(false)

  const errors = {
    nameUz: validateRequired(nameUz, 60),
    nameRu: validateRequired(nameRu, 60),
    price: validateDecimal(price, { max: 1e9, decimals: 2 }),
    capacity: validateDecimal(capacity, {
      required: false,
      positive: true,
      max: 1e9,
      decimals: 3,
    }),
  }
  const hasErrors = Object.values(errors).some(Boolean)
  const message = (code: ValidationCode | null) =>
    showErrors && code ? t(`validation.${code}`) : null

  function changeKind(next: FuelKind) {
    setKind(next)
    if (initial) return
    setUnit(DEFAULT_UNIT[next])
    if (!namesTouched) {
      setNameUz(presetName(next, 'uz'))
      setNameRu(presetName(next, 'ru'))
    }
  }

  const mutation = useMutation({
    mutationFn: () => {
      const input = {
        kind,
        nameUz: nameUz.trim(),
        nameRu: nameRu.trim(),
        unit,
        price: parseDecimal(price) ?? 0,
        capacity: parseDecimal(capacity),
        isActive,
      }
      return initial ? updateFuelCategory(initial.id, input) : createFuelCategory(input, existing)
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

  return (
    <form noValidate onSubmit={handleSubmit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label={t('fuel.types.kind')}
          value={kind}
          onChange={(event) => changeKind(event.target.value as FuelKind)}
          options={KINDS.map((value) => ({ value, label: t(`fuelKinds.${value}`) }))}
        />
        <SelectField
          label={t('fuel.types.unit')}
          value={unit}
          onChange={(event) => setUnit(event.target.value as FuelUnit)}
          options={UNITS.map((value) => ({ value, label: t(`fuelUnits.${value}`) }))}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={t('fuel.types.nameUz')}
          value={nameUz}
          maxLength={60}
          onChange={(event) => {
            setNameUz(event.target.value)
            setNamesTouched(true)
          }}
          error={message(errors.nameUz)}
        />
        <TextField
          label={t('fuel.types.nameRu')}
          value={nameRu}
          maxLength={60}
          onChange={(event) => {
            setNameRu(event.target.value)
            setNamesTouched(true)
          }}
          error={message(errors.nameRu)}
        />
      </div>
      <TextField
        label={t('fuel.types.price')}
        inputMode="decimal"
        autoComplete="off"
        value={price}
        onChange={(event) => setPrice(event.target.value)}
        hint={t('fuel.types.priceHint')}
        error={message(errors.price)}
      />
      <TextField
        label={`${t('fuel.types.capacity')} (${formatUnit(unit, language)})`}
        inputMode="decimal"
        autoComplete="off"
        value={capacity}
        onChange={(event) => setCapacity(event.target.value)}
        hint={t('fuel.types.capacityHint')}
        error={message(errors.capacity)}
      />
      <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-panel-2 p-3.5">
        <span className="text-sm font-medium text-ink">{t('fuel.types.active')}</span>
        <Switch checked={isActive} onChange={setIsActive} label={t('fuel.types.active')} />
      </div>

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
