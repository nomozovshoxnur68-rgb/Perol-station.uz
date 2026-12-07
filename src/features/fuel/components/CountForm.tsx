import { useMutation, useQueryClient } from '@tanstack/react-query'
import { LoaderCircle } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field'
import { useLanguage } from '@/i18n/useLanguage'
import { fromTashkentInputValue, toTashkentInputValue } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatQuantity, formatUnit } from '@/lib/format'
import {
  emptyToNull,
  parseDecimal,
  validateDateTimeInput,
  validateDecimal,
  validateOptional,
  type ValidationCode,
} from '@/lib/validation'
import { useNow } from '@/lib/useNow'
import { recordStockCount } from '../api'
import { refreshFuelData } from '../queries'
import type { FuelCategory, FuelStock } from '../types'

interface CountFormProps {
  categories: FuelCategory[]
  stock: FuelStock[]
  initialCategoryId?: string
  onSaved: () => void
  onCancel: () => void
}

/** Rezervuar o'lchovi: haqiqatda o'lchangan miqdorni yozish */
export function CountForm({
  categories,
  stock,
  initialCategoryId,
  onSaved,
  onCancel,
}: CountFormProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const now = useNow()
  const queryClient = useQueryClient()
  const [categoryId, setCategoryId] = useState(initialCategoryId ?? categories[0]?.id ?? '')
  const [measured, setMeasured] = useState('')
  const [countedAt, setCountedAt] = useState(() => toTashkentInputValue(new Date()))
  const [notes, setNotes] = useState('')
  const [showErrors, setShowErrors] = useState(false)

  const category = categories.find((item) => item.id === categoryId)
  const bookNow = stock.find((item) => item.categoryId === categoryId)?.stock

  const errors = {
    categoryId: categoryId ? null : ('required' as const),
    measured: validateDecimal(measured, { max: 1e9, decimals: 3 }),
    countedAt: validateDateTimeInput(countedAt, now),
    notes: validateOptional(notes, 1000),
  }
  const hasErrors = Object.values(errors).some(Boolean)
  const message = (code: ValidationCode | null) =>
    showErrors && code ? t(`validation.${code}`) : null

  const mutation = useMutation({
    mutationFn: () =>
      recordStockCount({
        categoryId,
        measured: parseDecimal(measured) ?? 0,
        countedAt: fromTashkentInputValue(countedAt)?.toISOString() ?? null,
        notes: emptyToNull(notes),
      }),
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
      <SelectField
        label={t('fuel.stock.fuel')}
        value={categoryId}
        onChange={(event) => setCategoryId(event.target.value)}
        options={categories.map((item) => ({ value: item.id, label: item.name[language] }))}
        error={message(errors.categoryId)}
      />
      {category && bookNow !== undefined && (
        <Alert tone="info">
          {t('fuel.stock.bookNow', {
            amount: formatQuantity(bookNow, category.unit, language),
          })}
        </Alert>
      )}
      <TextField
        label={t('fuel.stock.measuredLabel', {
          unit: category ? formatUnit(category.unit, language) : '',
        })}
        inputMode="decimal"
        autoComplete="off"
        value={measured}
        onChange={(event) => setMeasured(event.target.value)}
        hint={t('fuel.stock.countHint')}
        error={message(errors.measured)}
      />
      <TextField
        label={t('fuel.stock.countedAt')}
        type="datetime-local"
        value={countedAt}
        max={toTashkentInputValue(now)}
        onChange={(event) => setCountedAt(event.target.value)}
        error={message(errors.countedAt)}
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
