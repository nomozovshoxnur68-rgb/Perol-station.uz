import {
  ArrowLeftRight,
  Banknote,
  Camera,
  CreditCard,
  ImagePlus,
  LoaderCircle,
  ScanText,
  Sparkles,
  Trash2,
  type LucideIcon,
} from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { Modal } from '@/features/admin/kit'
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
import { toDocumentImage, toReceiptImage } from '@/lib/image'
import { useNow } from '@/lib/useNow'
import { decimalToInput, parseDecimal, validateDecimal } from '@/lib/validation'
import { useExpenseReceipt, useReadReceipt, useRecipients, useSaveMoney } from './queries'
import type { MoneyEntry, MoneyKind, Receipt } from './types'

const STEPS = [10_000, 50_000, 100_000, 500_000] as const
const METHOD_ICON: Record<Method, LucideIcon> = {
  cash: Banknote,
  card: CreditCard,
  transfer: ArrowLeftRight,
}

/**
 * Kirim yoki xarajat yozish.
 * Xarajatda: avval qanday berilgani (naqd / karta / o'tkazma), kartada — chek yoki o'tkazma
 * skrinshotini rasmga olish (AI summani, kimga, vaqtni o'zi to'ldiradi, rasm xarajatga
 * biriktiriladi), keyin summa, kimga, toifa, sana va soat.
 */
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
  const expense = kind === 'expense'
  const scanFile = useRef<HTMLInputElement>(null)
  const cameraFile = useRef<HTMLInputElement>(null)
  const galleryFile = useRef<HTMLInputElement>(null)
  const amountRef = useRef<HTMLInputElement>(null)
  const listId = useId()
  const options = categories.filter((item) => item.isActive || item.id === entry?.categoryId)
  const [categoryId, setCategoryId] = useState(entry?.categoryId ?? initialCategory)
  const [amount, setAmount] = useState(entry ? decimalToInput(entry.amount, 2) : '')
  const [method, setMethod] = useState<Method>(entry?.method ?? 'cash')
  /** Bo'sh — "hozir" */
  const [at, setAt] = useState(entry ? toTashkentInputValue(new Date(entry.at)) : '')
  const [description, setDescription] = useState(entry?.description ?? '')
  const [recipient, setRecipient] = useState(entry?.recipient ?? '')
  /** undefined — rasmga tegilmagan, null — o'chirildi, matn — yangi rasm */
  const [photo, setPhoto] = useState<string | null | undefined>(undefined)
  const [photoAsked, setPhotoAsked] = useState(false)
  const [scan, setScan] = useState<number | null>(null)
  const [shown, setShown] = useState(false)
  const category = options.find((item) => item.id === categoryId)
  const today = toDateKey(useNow())
  const recipients = useRecipients(expense, today)
  const saved = useExpenseReceipt(expense && entry?.hasReceipt ? entry.id : null)
  const shownPhoto = photo === undefined ? (saved.data ?? null) : photo
  // Kartaga yoki o'tkazma bilan berilganda chek rasmi so'raladi; naqdda — ixtiyoriy
  const wantsPhoto = expense && (method !== 'cash' || photoAsked || shownPhoto !== null)

  const moment = at ? fromTashkentInputValue(at) : null
  const errors = {
    category: category ? null : ('required' as const),
    amount: validateDecimal(amount, {
      required: true,
      positive: true,
      max: 10_000_000_000,
      decimals: 2,
    }),
    recipient: recipient.trim().length > 120 ? ('tooLong' as const) : null,
  }
  // Kelajakdagi vaqt: tekshiruv tugma bosilganda (soat o'tib turadi)
  const [timeError, setTimeError] = useState(false)

  function submit(again: boolean) {
    setShown(true)
    const now = new Date()
    const future = moment !== null && moment.getTime() > now.getTime() + 60_000
    setTimeError(future || (at !== '' && moment === null))
    if (
      errors.category ||
      errors.amount ||
      errors.recipient ||
      future ||
      (at !== '' && moment === null)
    ) {
      return
    }
    // Vaqt tegilmagan bo'lsa, eski soniyalari saqlanadi
    const unchanged = entry && at === toTashkentInputValue(new Date(entry.at))
    const value = parseDecimal(amount) ?? 0
    save.mutate(
      {
        id: entry?.id ?? null,
        input: {
          categoryId,
          amount: value,
          method,
          at: unchanged ? entry.at : (moment ?? now).toISOString(),
          description: description.trim() || null,
          ...(expense ? { recipient: recipient.trim() || null, receiptImage: photo } : {}),
        },
      },
      {
        onSuccess: (result) => {
          if (result.receiptFailed) toast(t('money.photo.failed'), true)
          else toast(t(`money.${kind}.saved`, { amount: formatNumber(value) }))
          if (!again) {
            onClose()
            return
          }
          // Keyingi yozuv: toifa va to'lov turi qoladi
          setAmount('')
          setDescription('')
          setRecipient('')
          setPhoto(undefined)
          setPhotoAsked(false)
          setScan(null)
          setShown(false)
          amountRef.current?.focus()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  /** AI o'qiganini formaga qo'yadi (odam tekshiradi) */
  function fill(data: Receipt) {
    if (data.amount === null) {
      toast(t('money.receipt.notFound'), true)
      return
    }
    setAmount(decimalToInput(data.amount, 2))
    if (data.categoryId && options.some((item) => item.id === data.categoryId)) {
      setCategoryId(data.categoryId)
    }
    if (data.method && !(expense && method !== 'cash' && data.method === 'cash')) {
      setMethod(data.method)
    }
    if (data.description) setDescription(data.description)
    if (expense && data.recipient) setRecipient(data.recipient)
    // Chekdagi sana va soat; kelajakda bo'lsa (soati noto'g'ri o'qilgan) — "hozir"
    const day = data.date ?? today
    const time = data.time ?? (day < today ? '12:00' : null)
    if (time) {
      const value = `${day}T${time}`
      const when = fromTashkentInputValue(value)
      if (when && when.getTime() <= new Date().getTime() + 60_000) setAt(value)
    }
    setScan(data.confidence ?? 0)
  }

  /** Rasm tanlandi: xarajatda biriktiriladi, keyin AI o'qiydi */
  async function read(chosen: File | undefined, attach: boolean) {
    if (!chosen) return
    try {
      const image = attach ? await toReceiptImage(chosen) : await toDocumentImage(chosen)
      if (attach) setPhoto(image)
      const result = await receipt.mutateAsync(image)
      if (!result.ok) {
        toast(t(`aiTask.${result.error}`), true)
        return
      }
      fill(result.data)
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    }
  }

  const fileInput = (ref: typeof scanFile, attach: boolean, capture: boolean) => (
    <input
      ref={ref}
      type="file"
      accept="image/*"
      hidden
      {...(capture ? { capture: 'environment' as const } : {})}
      onChange={(event) => {
        void read(event.target.files?.[0], attach)
        event.target.value = ''
      }}
    />
  )

  const amountField = (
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
  )

  const methodPicker = (
    <div className="span2">
      <div className="lbl">{t(expense ? 'money.form.howGiven' : 'money.form.method')}</div>
      <div className="ml-methods" role="group" aria-label={t('money.form.method')}>
        {METHODS.map((item) => {
          const Icon = METHOD_ICON[item]
          return (
            <button
              key={item}
              type="button"
              className={item === method ? 'on' : undefined}
              aria-pressed={item === method}
              onClick={() => setMethod(item)}
            >
              <Icon aria-hidden="true" />
              {t(`paymentMethods.${item}`)}
            </button>
          )
        })}
      </div>
      {expense && method === 'cash' ? (
        <div className="hint ml-cash-note">
          <Banknote aria-hidden="true" />
          {t('money.photo.cashNote')}
          {wantsPhoto ? null : (
            <button type="button" className="link-btn" onClick={() => setPhotoAsked(true)}>
              {t('money.photo.addAnyway')}
            </button>
          )}
        </div>
      ) : null}
    </div>
  )

  const photoBox = wantsPhoto ? (
    <div className="span2 ml-photo">
      <div className="lbl">{t('money.photo.title')}</div>
      {shownPhoto ? (
        <div className="ml-photo-card">
          <img src={shownPhoto} alt={t('money.photo.alt')} />
          <div>
            {receipt.isPending ? (
              <span className="ml-photo-status">
                <LoaderCircle className="animate-spin" aria-hidden="true" />
                {t('money.receipt.reading')}
              </span>
            ) : scan !== null ? (
              <span className={scan >= 70 ? 'ml-photo-status ok' : 'ml-photo-status warn'}>
                <Sparkles aria-hidden="true" />
                {t(scan >= 70 ? 'money.receipt.filled' : 'money.receipt.unsure')}
              </span>
            ) : (
              <span className="ml-photo-status">{t('money.photo.attached')}</span>
            )}
            <div className="btn-row">
              <button
                type="button"
                className="btn btn-sm"
                disabled={receipt.isPending}
                onClick={() => cameraFile.current?.click()}
              >
                <Camera aria-hidden="true" />
                {t('money.photo.retake')}
              </button>
              <button
                type="button"
                className="btn btn-sm btn-icon"
                disabled={receipt.isPending}
                aria-label={t('money.photo.remove')}
                title={t('money.photo.remove')}
                onClick={() => {
                  setPhoto(null)
                  setScan(null)
                }}
              >
                <Trash2 aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      ) : saved.isFetching ? (
        <div className="ml-photo-empty">
          <LoaderCircle className="animate-spin" aria-hidden="true" />
        </div>
      ) : (
        <div className="ml-photo-pick">
          <button
            type="button"
            className="ml-photo-main"
            disabled={receipt.isPending}
            onClick={() => cameraFile.current?.click()}
          >
            <Camera aria-hidden="true" />
            <span>
              <strong>{t('money.photo.take')}</strong>
              <span className="muted sm">{t('money.photo.takeHint')}</span>
            </span>
          </button>
          <button
            type="button"
            className="btn"
            disabled={receipt.isPending}
            onClick={() => galleryFile.current?.click()}
          >
            <ImagePlus aria-hidden="true" />
            {t('money.photo.gallery')}
          </button>
        </div>
      )}
      {fileInput(cameraFile, true, true)}
      {fileInput(galleryFile, true, false)}
    </div>
  ) : null

  const categoryPicker = (
    <>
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
              if (!amount) amountRef.current?.focus()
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
    </>
  )

  const descriptionField = (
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
  )

  const timeField = (
    <Field
      label={t('money.form.time')}
      hint={at === '' ? t('money.form.now') : undefined}
      error={timeError ? t('validation.dateInFuture') : null}
      span
    >
      {(id) => (
        <div className="ml-time">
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
          {at !== '' ? (
            <button type="button" className="btn btn-sm" onClick={() => setAt('')}>
              {t('money.form.setNow')}
            </button>
          ) : null}
        </div>
      )}
    </Field>
  )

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
              disabled={save.isPending || receipt.isPending}
            >
              {t('money.form.saveMore')}
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => submit(false)}
            disabled={save.isPending || receipt.isPending}
          >
            {save.isPending ? t('common.loading') : t('common.save')}
          </button>
        </>
      }
    >
      {expense ? (
        <div className="form-grid ml-grid">
          {methodPicker}
          {photoBox}
          {amountField}
          <Field
            label={t('money.form.recipient')}
            span
            hint={t('money.form.recipientHint')}
            error={shown && errors.recipient ? t(`validation.${errors.recipient}`) : null}
          >
            {(id) => (
              <>
                <input
                  id={id}
                  className="field"
                  list={listId}
                  maxLength={120}
                  autoComplete="off"
                  placeholder={t('money.form.recipientPlaceholder')}
                  value={recipient}
                  onChange={(event) => setRecipient(event.target.value)}
                />
                <datalist id={listId}>
                  {recipients.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </>
            )}
          </Field>
          <div className="span2">{categoryPicker}</div>
          {descriptionField}
          {timeField}
        </div>
      ) : (
        <>
          {entry ? null : (
            <button
              type="button"
              className="ml-scan"
              onClick={() => scanFile.current?.click()}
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
          {fileInput(scanFile, false, false)}
          {scan !== null ? (
            <div className={scan >= 70 ? 'alert info' : 'alert warn'}>
              {t(scan >= 70 ? 'money.receipt.filled' : 'money.receipt.unsure')}
            </div>
          ) : null}
          {categoryPicker}
          <div className="form-grid ml-grid">
            {amountField}
            {methodPicker}
            {descriptionField}
            {timeField}
          </div>
        </>
      )}
    </Modal>
  )
}
