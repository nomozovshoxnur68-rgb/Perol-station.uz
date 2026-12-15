import { CreditCard, LoaderCircle, Plus, Undo2 } from 'lucide-react'
import { useId, useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Switch } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { cn } from '@/lib/cn'
import { formatTime, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { emptyToNull, parseDecimal, validateDecimal } from '@/lib/validation'
import { KIND_COLOR } from '../kindColors'
import { useAddPayment } from '../queries'
import { TERMINAL_KINDS, type TerminalKind } from '../types'
import { useTerminalBanks } from './queries'
import './terminal.css'

const BANK_KEY = 'zapravka.terminal.bank'

/**
 * Yangi terminal to'lovi: bank, karta turi, summa, chek raqami; vaqtni server qo'yadi.
 * Terminal panelida karta ko'rinishida, Kunlik sotuvda — "+ Terminal" oynasi ichida (bare).
 */
export function PaymentForm({
  bare = false,
  onDone,
}: {
  /** Sarlavhasiz va kartasiz (oyna ichida) */
  bare?: boolean
  /** Saqlangach (masalan, oynani yopish) */
  onDone?: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const add = useAddPayment()
  const amountId = useId()
  const receiptId = useId()
  const today = toDateKey(useNow())
  const banksQuery = useTerminalBanks({ from: today, to: today })
  const banks = (banksQuery.data?.banks ?? []).filter((bank) => bank.isActive)
  const [pickedBank, setPickedBank] = useState<string | null>(() => {
    try {
      return localStorage.getItem(BANK_KEY)
    } catch {
      return null
    }
  })
  const bank = banks.find((item) => item.id === pickedBank) ?? banks[0] ?? null
  const kinds = bank ? TERMINAL_KINDS.filter((item) => bank.kinds.includes(item)) : TERMINAL_KINDS
  const [pickedKind, setKind] = useState<TerminalKind>('uzcard')
  const kind = kinds.includes(pickedKind) ? pickedKind : (kinds[0] ?? 'other')
  const [amount, setAmount] = useState('')
  const [receipt, setReceipt] = useState('')
  const [refund, setRefund] = useState(false)
  const [shown, setShown] = useState(false)
  const error = validateDecimal(amount, { positive: true, max: 1e12, decimals: 2 })

  function submit() {
    setShown(true)
    const value = parseDecimal(amount)
    if (error || value === null) return
    add.mutate(
      {
        kind,
        amount: value,
        isRefund: refund,
        receiptNo: emptyToNull(receipt)?.slice(0, 40) ?? null,
        note: null,
        paidAt: null,
        bankId: bank?.id ?? null,
      },
      {
        onSuccess: () => {
          toast(
            t(refund ? 'panels.terminal.refundAdded' : 'panels.terminal.added', {
              amount: formatNumber(value),
              time: formatTime(new Date()),
            }),
          )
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
                try {
                  localStorage.setItem(BANK_KEY, item.id)
                } catch {
                  // Saqlab bo'lmasa — keyingi safar birinchi bank tanlanadi
                }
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
      <div className="muted sm">{t('panels.terminal.timeNote')}</div>
    </div>
  )
}
