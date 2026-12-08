import { LoaderCircle } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '@/components/ui/Alert'
import { Button } from '@/components/ui/Button'
import { SelectField, TextAreaField, TextField } from '@/components/ui/Field'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { useLanguage } from '@/i18n/useLanguage'
import { fromTashkentInputValue, toTashkentInputValue } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatUZS } from '@/lib/format'
import {
  decimalToInput,
  emptyToNull,
  parseDecimal,
  validateDateTimeInput,
  validateDecimal,
  validateOptional,
} from '@/lib/validation'
import {
  CASH_TYPES,
  type CashType,
  type FinanceCategory,
  type MoneyRecord,
  type RecordKind,
} from './api'
import { METHODS, type Method } from './calc'
import { useSaveRecord } from './queries'

interface RecordFormProps {
  kind: RecordKind
  /** Tahrirlanayotgan yozuv (yangi bo'lsa — yo'q) */
  record?: MoneyRecord
  /** Yangi kassa yozuvi uchun boshlang'ich tur (masalan, "kun oxiridagi sanoq") */
  cashType?: CashType
  categories: FinanceCategory[]
  /** Yangi yozuvda kirim ↔ chiqim almashtirish mumkin */
  onKindChange?: (kind: RecordKind) => void
  onSaved: () => void
  onCancel: () => void
}

/** Kirim, chiqim yoki kassa yozuvi formasi */
export function RecordForm({
  kind,
  record,
  cashType: initialCashType,
  categories,
  onKindChange,
  onSaved,
  onCancel,
}: RecordFormProps) {
  const { t } = useTranslation()
  const language = useLanguage()
  const save = useSaveRecord()
  const options = categories
    .filter((item) => item.type === kind && (item.isActive || item.id === record?.categoryId))
    .map((item) => ({ value: item.id, label: language === 'ru' ? item.nameRu : item.nameUz }))

  const [categoryId, setCategoryId] = useState(record?.categoryId ?? '')
  const [cashType, setCashType] = useState<CashType>(
    record?.cashType ?? initialCashType ?? 'closing',
  )
  const [amount, setAmount] = useState(decimalToInput(record?.amount, 2))
  const [method, setMethod] = useState<Method>(record?.method ?? 'cash')
  const [at, setAt] = useState(() =>
    toTashkentInputValue(record ? new Date(record.at) : new Date()),
  )
  const [description, setDescription] = useState(record?.description ?? '')
  const [showErrors, setShowErrors] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Toifa tanlanmagan bo'lsa — birinchisi
  const category = options.some((item) => item.value === categoryId)
    ? categoryId
    : (options[0]?.value ?? '')

  const amountError = validateDecimal(amount, { positive: true, decimals: 2, max: 1e11 })
  const timeError = validateDateTimeInput(at)
  const descriptionError = validateOptional(description, 500)
  const categoryError = kind !== 'cash' && !category ? 'required' : null
  const invalid = Boolean(amountError || timeError || descriptionError || categoryError)
  const parsed = parseDecimal(amount)

  function submit(event: FormEvent) {
    event.preventDefault()
    setShowErrors(true)
    setError(null)
    const date = fromTashkentInputValue(at)
    if (invalid || parsed === null || !date) return
    save.mutate(
      {
        id: record?.id ?? null,
        input: {
          kind,
          categoryId: kind === 'cash' ? '' : category,
          cashType: kind === 'cash' ? cashType : null,
          amount: parsed,
          method: kind === 'cash' ? 'cash' : method,
          at: date.toISOString(),
          description: emptyToNull(description),
        },
      },
      {
        onSuccess: onSaved,
        onError: (failure) => setError(t(`errors.${toAppError(failure).code}`)),
      },
    )
  }

  const shown = (code: string | null) =>
    showErrors && code ? t(`validation.${code as 'required'}`) : null

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {!record && onKindChange && kind !== 'cash' ? (
        <SegmentedControl<RecordKind>
          label={t('finance.form.kind')}
          value={kind}
          onChange={onKindChange}
          className="w-full [&>button]:flex-1"
          options={[
            { value: 'income', label: t('finance.income') },
            { value: 'expense', label: t('finance.expense') },
          ]}
        />
      ) : null}

      {kind === 'cash' ? (
        <SelectField
          label={t('finance.form.cashType')}
          value={cashType}
          onChange={(event) => setCashType(event.target.value as CashType)}
          options={CASH_TYPES.map((value) => ({
            value,
            label: t(`admin.enums.cash.${value}`),
          }))}
          hint={t(`finance.cashHints.${cashType}`)}
        />
      ) : options.length === 0 ? (
        <Alert tone="warning">{t('finance.form.noCategories')}</Alert>
      ) : (
        <SelectField
          label={t('finance.form.category')}
          value={category}
          onChange={(event) => setCategoryId(event.target.value)}
          options={options}
          error={shown(categoryError)}
        />
      )}

      <TextField
        label={t('finance.form.amount')}
        inputMode="decimal"
        autoComplete="off"
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
        placeholder="0"
        error={shown(amountError)}
        hint={parsed !== null && parsed > 0 ? formatUZS(parsed, language) : undefined}
        autoFocus={!record}
      />

      {kind !== 'cash' ? (
        <div>
          <p className="mb-1.5 text-sm font-medium text-ink">{t('finance.form.method')}</p>
          <SegmentedControl<Method>
            label={t('finance.form.method')}
            value={method}
            onChange={setMethod}
            className="w-full [&>button]:flex-1"
            options={METHODS.map((value) => ({ value, label: t(`paymentMethods.${value}`) }))}
          />
        </div>
      ) : null}

      <TextField
        label={t('finance.form.time')}
        type="datetime-local"
        value={at}
        onChange={(event) => setAt(event.target.value)}
        error={shown(timeError)}
      />

      <TextAreaField
        label={t('finance.form.description')}
        value={description}
        maxLength={500}
        rows={2}
        onChange={(event) => setDescription(event.target.value)}
        placeholder={t('finance.form.descriptionHint')}
        error={shown(descriptionError)}
      />

      {error && <Alert tone="error">{error}</Alert>}

      <div className="flex flex-col-reverse gap-2 pt-1 sm:flex-row sm:justify-end">
        <Button variant="secondary" onClick={onCancel} disabled={save.isPending}>
          {t('common.cancel')}
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending && <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />}
          {t('common.save')}
        </Button>
      </div>
    </form>
  )
}
