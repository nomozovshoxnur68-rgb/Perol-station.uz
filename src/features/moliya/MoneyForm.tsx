import { ScanText } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { Modal, Seg } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import type { FinanceCategory } from '@/features/finance/api'
import { METHODS, type Method } from '@/features/finance/calc'
import { Field } from '@/features/panels/components/Field'
import { useLanguage } from '@/i18n/useLanguage'
import { fromTashkentInputValue, toDateKey, toTashkentInputValue } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { toDocumentImage } from '@/lib/image'
import { decimalToInput, parseDecimal, validateDecimal } from '@/lib/validation'
import { useReadReceipt, useSaveMoney } from './queries'
import type { MoneyEntry, MoneyKind } from './types'

const STEPS = [10_000, 50_000, 100_000, 500_000] as const

/** Kirim yoki xarajat yozish: toifa tugmasi, summa, to'lov turi. Chekni AI o'qib to'ldirib beradi */
export function MoneyForm({
  kind,
  entry,
  categories,
  initialCategory = '',
  onClose,
}: {
  kind: MoneyKind
  /** null — yangi yozuv */
  entry: MoneyEntry | null
  /** Shu turdagi hamma toifalar */
  categories: readonly FinanceCategory[]
  initialCategory?: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const profile = useCurrentProfile()
  const save = useSaveMoney(kind)
  const receipt = useReadReceipt(kind)
  const file = useRef<HTMLInputElement>(null)
  const amountRef = useRef<HTMLInputElement>(null)
  const options = categories.filter((item) => item.isActive || item.id === entry?.categoryId)
  const [categoryId, setCategoryId] = useState(entry?.categoryId ?? initialCategory)
  const [amount, setAmount] = useState(entry ? decimalToInput(entry.amount, 2) : '')
  const [method, setMethod] = useState<Method>(entry?.method ?? 'cash')
  /** Bo'sh — "hozir" */
  const [at, setAt] = useState(entry ? toTashkentInputValue(new Date(entry.at)) : '')
  const [description, setDescription] = useState(entry?.description ?? '')
  const [scan, setScan] = useState<number | null>(null)
  const [shown, setShown] = useState(false)
  const category = options.find((item) => item.id === categoryId)

  const moment = at ? fromTashkentInputValue(at) : null
  const errors = {
    category: category ? null : ('required' as const),
    amount: validateDecimal(amount, {
      required: true,
      positive: true,
      max: 10_000_000_000,
      decimals: 2,
    }),
  }
  // Kelajakdagi vaqt: tekshiruv tugma bosilganda (soat o'tib turadi)
  const [timeError, setTimeError] = useState(false)

  function submit(again: boolean) {
    setShown(true)
    const now = new Date()
    const future = moment !== null && moment.getTime() > now.getTime() + 60_000
    setTimeError(future || (at !== '' && moment === null))
    if (errors.category || errors.amount || future || (at !== '' && moment === null)) return
    // Vaqt tegilmagan bo'lsa, eski soniyalari saqlanadi
    const unchanged = entry && at === toTashkentInputValue(new Date(entry.at))
    save.mutate(
      {
        id: entry?.id ?? null,
        input: {
          categoryId,
          amount: parseDecimal(amount) ?? 0,
          method,
          at: unchanged ? entry.at : (moment ?? now).toISOString(),
          description: description.trim() || null,
        },
      },
      {
        onSuccess: () => {
          toast(t(`money.${kind}.saved`, { amount: formatNumber(parseDecimal(amount) ?? 0) }))
          if (!again) {
            onClose()
            return
          }
          // Keyingi yozuv: toifa va to'lov turi qoladi
          setAmount('')
          setDescription('')
          setScan(null)
          setShown(false)
          amountRef.current?.focus()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  async function read(chosen: File | undefined) {
    if (!chosen) return
    try {
      const image = await toDocumentImage(chosen)
      const result = await receipt.mutateAsync(image)
      if (!result.ok) {
        toast(t(`aiTask.${result.error}`), true)
        return
      }
      const { data } = result
      if (data.amount === null) {
        toast(t('money.receipt.notFound'), true)
        return
      }
      setAmount(decimalToInput(data.amount, 2))
      if (data.categoryId && options.some((item) => item.id === data.categoryId)) {
        setCategoryId(data.categoryId)
      }
      if (data.method) setMethod(data.method)
      if (data.description) setDescription(data.description)
      // Bugungi chek — "hozir"; eski chek — o'sha kunning tushi
      if (data.date && data.date < toDateKey(new Date())) setAt(`${data.date}T12:00`)
      setScan(data.confidence ?? 0)
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t(entry ? `money.${kind}.editTitle` : `money.${kind}.newTitle`)}
      sub={entry && entry.source !== 'manual' ? t('money.form.autoEdit') : undefined}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          {entry ? null : (
            <button
              type="button"
              className="btn"
              onClick={() => submit(true)}
              disabled={save.isPending}
            >
              {t('money.form.saveMore')}
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => submit(false)}
            disabled={save.isPending}
          >
            {save.isPending ? t('common.loading') : t('common.save')}
          </button>
        </>
      }
    >
      {entry ? null : (
        <button
          type="button"
          className="ml-scan"
          onClick={() => file.current?.click()}
          disabled={receipt.isPending}
        >
          <ScanText aria-hidden="true" />
          <span>
            <strong>
              {t(receipt.isPending ? 'money.receipt.reading' : 'money.receipt.title')}
            </strong>
            <span className="muted sm">{t('money.receipt.hint')}</span>
          </span>
        </button>
      )}
      <input
        ref={file}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          void read(event.target.files?.[0])
          event.target.value = ''
        }}
      />
      {scan !== null ? (
        <div className={scan >= 70 ? 'alert info' : 'alert warn'}>
          {t(scan >= 70 ? 'money.receipt.filled' : 'money.receipt.unsure')}
        </div>
      ) : null}

      <div className="lbl">{t('money.form.category')}</div>
      <div className="ml-chips" role="group" aria-label={t('money.form.category')}>
        {options.map((item) => (
          <button
            key={item.id}
            type="button"
            className={item.id === categoryId ? 'on' : undefined}
            aria-pressed={item.id === categoryId}
            onClick={() => {
              setCategoryId(item.id)
              amountRef.current?.focus()
            }}
          >
            {language === 'ru' ? item.nameRu : item.nameUz}
          </button>
        ))}
      </div>
      {shown && errors.category ? (
        <div className="err">{t('money.form.chooseCategory')}</div>
      ) : null}
      {!entry && category?.code === 'salary' && can(profile, 'payroll', 'create') ? (
        <div className="alert info">
          {t('money.form.salaryNote')}{' '}
          <Link className="link-btn" to={getNavItem('employees').path}>
            {t('nav.employees')}
          </Link>
        </div>
      ) : null}
      {!entry && category?.code === 'fuel_purchase' ? (
        <div className="alert info">
          {t('money.form.fuelNote')}{' '}
          <Link className="link-btn" to={getNavItem('qabul').path}>
            {t('nav.qabul')}
          </Link>
        </div>
      ) : null}

      <div className="form-grid ml-grid">
        <Field
          label={t('money.form.amount')}
          required
          span
          error={shown && errors.amount ? t(`validation.${errors.amount}`) : null}
          hint={
            <span className="ml-steps">
              {STEPS.map((step) => (
                <button
                  key={step}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setAmount(decimalToInput((parseDecimal(amount) ?? 0) + step, 2))}
                >
                  +{formatNumber(step)}
                </button>
              ))}
            </span>
          }
        >
          {(id) => (
            <input
              id={id}
              ref={amountRef}
              className="field ml-amount"
              inputMode="decimal"
              autoComplete="off"
              data-autofocus
              placeholder="0"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          )}
        </Field>
        <div className="span2">
          <div className="lbl">{t('money.form.method')}</div>
          <Seg<Method>
            label={t('money.form.method')}
            value={method}
            onChange={setMethod}
            options={METHODS.map((item) => ({
              value: item,
              label: t(`paymentMethods.${item}`),
            }))}
          />
        </div>
        <Field label={t('money.form.description')} span>
          {(id) => (
            <input
              id={id}
              className="field"
              maxLength={500}
              placeholder={t(`money.${kind}.placeholder`)}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          )}
        </Field>
        <Field
          label={t('money.form.time')}
          hint={at === '' ? t('money.form.now') : undefined}
          error={timeError ? t('validation.dateInFuture') : null}
          span
        >
          {(id) => (
            <input
              id={id}
              type="datetime-local"
              className="field"
              value={at}
              onChange={(event) => {
                setAt(event.target.value)
                setTimeError(false)
              }}
            />
          )}
        </Field>
      </div>
    </Modal>
  )
}
