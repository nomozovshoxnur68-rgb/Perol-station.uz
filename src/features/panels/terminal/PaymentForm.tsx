import { CalendarClock, CreditCard, LoaderCircle, Plus, Undo2 } from 'lucide-react'
import { useId, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Seg, Switch } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatDateTime, formatTime, fromTashkentInputValue, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { emptyToNull, parseDecimal, validateDecimal } from '@/lib/validation'
import { KIND_COLOR } from '../kindColors'
import { useAddPayment } from '../queries'
import { TERMINAL_KINDS, type TerminalKind } from '../types'
import { useTerminalBanks } from './queries'
import { draftError, earliestDay } from './receipts'
import { rememberBank, usualBank } from './usualBank'
import './terminal.css'

/**
 * Yangi terminal to'lovi: bank, karta turi, summa, chek raqami va vaqti. Vaqt — hozir (server
 * soati) yoki chekdagi eski sana va soat. Sahifada o'tgan kun ochiq bo'lsa, shu kunga yoziladi.
 * Terminal panelida karta ko'rinishida, Kunlik sotuvda — "+ Terminal" oynasi ichida (bare).
 */
export function PaymentForm({
  bare = false,
  day,
  preset = null,
  manager = false,
  onDay,
  onDone,
}: {
  /** Sarlavhasiz va kartasiz (oyna ichida) */
  bare?: boolean
  /** Sahifada ochiq kun; berilmasa — bugun */
  day?: string
  /** Ochiq karta paneli: forma shu kartaga tayyor turadi */
  preset?: TerminalKind | null
  /** Ega/admin istalgan o'tgan kunni kirita oladi, kassir — bugun va kechani */
  manager?: boolean
  /** Boshqa kunga yozildi — sahifa shu kunni ko'rsatsin */
  onDay?: (day: string) => void
  /** Saqlangach (masalan, oynani yopish) */
  onDone?: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const add = useAddPayment()
  const amountId = useId()
  const receiptId = useId()
  const dateId = useId()
  const timeId = useId()
  const now = useNow()
  const today = toDateKey(now)
  const pageDay = day ?? today
  const past = pageDay !== today
  const [custom, setCustom] = useState(false)
  const [when, setWhen] = useState({ page: pageDay, date: pageDay, time: '' })
  // Sahifada kun almashsa — formadagi sana ham almashadi
  if (when.page !== pageDay) setWhen({ page: pageDay, date: pageDay, time: '' })
  const dated = past || custom
  const banksQuery = useTerminalBanks({ from: today, to: today })
  const banks = (banksQuery.data?.banks ?? []).filter((bank) => bank.isActive)
  const [pickedBank, setPickedBank] = useState<string | null>(usualBank)
  // Karta tanlangan bo'lsa — shu kartani qabul qiladigan bank
  const fits = (item: (typeof banks)[number]) => preset === null || item.kinds.includes(preset)
  const bank =
    banks.find((item) => item.id === pickedBank && fits(item)) ??
    banks.find(fits) ??
    banks[0] ??
    null
  const kinds = bank ? TERMINAL_KINDS.filter((item) => bank.kinds.includes(item)) : TERMINAL_KINDS
  const [pickedKind, setKind] = useState<TerminalKind>(preset ?? 'uzcard')
  const kind = kinds.includes(pickedKind) ? pickedKind : (kinds[0] ?? 'other')
  const [amount, setAmount] = useState('')
  const [receipt, setReceipt] = useState('')
  const [refund, setRefund] = useState(false)
  const [shown, setShown] = useState(false)
  const error = validateDecimal(amount, { positive: true, max: 1e12, decimals: 2 })

  const at = dated ? `${when.date}T${when.time}` : ''
  const problem = dated
    ? draftError(
        { kind, bankId: null, amount: '1', at, receiptNo: '', isRefund: false },
        now,
        manager,
      )
    : null
  const whenError = problem === 'kind' || problem === 'amount' ? null : problem

  function submit() {
    setShown(true)
    const value = parseDecimal(amount)
    if (error || whenError || value === null) return
    const paidAt = dated ? fromTashkentInputValue(at) : null
    add.mutate(
      {
        kind,
        amount: value,
        isRefund: refund,
        receiptNo: emptyToNull(receipt)?.slice(0, 40) ?? null,
        note: null,
        paidAt: paidAt?.toISOString() ?? null,
        bankId: bank?.id ?? null,
      },
      {
        onSuccess: () => {
          toast(
            t(refund ? 'panels.terminal.refundAdded' : 'panels.terminal.added', {
              amount: formatNumber(value),
              time: paidAt ? formatDateTime(paidAt, language) : formatTime(new Date()),
            }),
          )
          // Sana qoladi (ketma-ket kiritish uchun), soat esa har chekda boshqa
          setWhen((current) => ({ ...current, time: '' }))
          if (paidAt && toDateKey(paidAt) !== pageDay) onDay?.(toDateKey(paidAt))
          setAmount('')
          setReceipt('')
          setRefund(false)
          setShown(false)
          onDone?.()
        },
        onError: (err) => toast(t(`errors.${toAppError(err).code}`), true),
      },
    )
  }

  return (
    <div className={bare ? 'pay-form bare' : 'card pay-form'}>
      {bare ? null : (
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('panels.terminal.addTitle')}</h2>
            <div className="muted sm">{t('panels.terminal.addSub')}</div>
          </div>
        </div>
      )}
      {banks.length > 0 ? (
        <div className="bank-tiles" role="radiogroup" aria-label={t('banks.pickBank')}>
          {banks.map((item) => (
            <button
              key={item.id}
              type="button"
              role="radio"
              aria-checked={bank?.id === item.id}
              className={cn('bank-tile', bank?.id === item.id && 'on')}
              style={{ '--bk': `var(--bk-${item.color})` } as CSSProperties}
              onClick={() => {
                setPickedBank(item.id)
                rememberBank(item.id)
              }}
            >
              <span className="bk-logo" aria-hidden="true">
                {(item.shortName ?? item.name.slice(0, 2)).toUpperCase()}
              </span>
              {item.name}
            </button>
          ))}
        </div>
      ) : null}
      <div className="kind-tiles" role="radiogroup" aria-label={t('panels.terminal.kind')}>
        {kinds.map((value) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={kind === value}
            className={cn('kind-tile', kind === value && 'on')}
            style={{ '--k': KIND_COLOR[value] } as CSSProperties}
            onClick={() => setKind(value)}
          >
            <CreditCard aria-hidden="true" />
            <span>{t(`panels.kinds.${value}`)}</span>
          </button>
        ))}
      </div>
      <div className={cn('pay-when', dated && 'on')}>
        <CalendarClock aria-hidden="true" />
        {past ? (
          <strong>{t('panels.terminal.when.past')}</strong>
        ) : (
          <Seg
            label={t('panels.terminal.when.label')}
            value={custom ? 'other' : 'now'}
            onChange={(next) => setCustom(next === 'other')}
            options={[
              { value: 'now', label: t('panels.terminal.when.now') },
              { value: 'other', label: t('panels.terminal.when.other') },
            ]}
          />
        )}
        {dated ? (
          <div className="pay-when-fields">
            <label htmlFor={dateId} className="sr-only">
              {t('panels.terminal.when.date')}
            </label>
            <input
              id={dateId}
              type="date"
              className="field"
              value={when.date}
              min={earliestDay(now, manager) ?? undefined}
              max={today}
              onChange={(event) => setWhen({ ...when, date: event.target.value })}
            />
            <label htmlFor={timeId} className="sr-only">
              {t('panels.terminal.when.time')}
            </label>
            <input
              id={timeId}
              type="time"
              className="field"
              value={when.time}
              aria-invalid={shown && whenError !== null}
              onChange={(event) => setWhen({ ...when, time: event.target.value })}
            />
          </div>
        ) : null}
        {shown && whenError ? <div className="err">{t(`cheques.invalid.${whenError}`)}</div> : null}
      </div>
      <div className="pay-row">
        <div className="pay-amount">
          <label className="lbl" htmlFor={amountId}>
            {t('panels.terminal.amount')}
          </label>
          <input
            id={amountId}
            className="field"
            inputMode="decimal"
            autoComplete="off"
            value={amount}
            aria-invalid={shown && Boolean(error)}
            onChange={(event) => setAmount(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') submit()
            }}
          />
          {shown && error ? <div className="err">{t(`validation.${error}`)}</div> : null}
        </div>
        <div>
          <label className="lbl" htmlFor={receiptId}>
            {t('panels.terminal.receipt')}
          </label>
          <input
            id={receiptId}
            className="field"
            maxLength={40}
            autoComplete="off"
            value={receipt}
            onChange={(event) => setReceipt(event.target.value)}
          />
        </div>
        <div className="pay-refund">
          <span className="lbl">{t('panels.terminal.refund')}</span>
          <Switch checked={refund} onChange={setRefund} label={t('panels.terminal.refund')} />
        </div>
        <button
          type="button"
          className={refund ? 'btn btn-danger' : 'btn btn-primary'}
          onClick={submit}
          disabled={add.isPending || !amount.trim()}
        >
          {add.isPending ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : refund ? (
            <Undo2 aria-hidden="true" />
          ) : (
            <Plus aria-hidden="true" />
          )}
          {refund ? t('panels.terminal.addRefund') : t('panels.terminal.add')}
        </button>
      </div>
      <div className="muted sm">
        {t(
          !dated
            ? 'panels.terminal.timeNote'
            : manager
              ? 'panels.terminal.when.noteManager'
              : 'panels.terminal.when.noteCashier',
        )}
      </div>
    </div>
  )
}
