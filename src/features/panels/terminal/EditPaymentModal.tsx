import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Seg, Switch } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { fromTashkentInputValue, toTashkentInputValue } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { decimalToInput, parseDecimal, validateDecimal } from '@/lib/validation'
import { ReasonModal } from '../components/shared'
import { useUpdatePayment } from '../queries'
import { TERMINAL_KINDS, type TerminalKind, type TerminalPayment } from '../types'
import type { Bank } from './banks'

/** Ega/admin: to'lovni tuzatish (sabab bilan) */
export function EditPaymentModal({
  payment,
  banks,
  onClose,
}: {
  payment: TerminalPayment | null
  banks: readonly Bank[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const update = useUpdatePayment()
  const [kind, setKind] = useState<TerminalKind>('uzcard')
  const [amount, setAmount] = useState('')
  const [paidAt, setPaidAt] = useState('')
  const [refund, setRefund] = useState(false)
  const [receiptNo, setReceiptNo] = useState('')
  const [bankId, setBankId] = useState<string | null>(null)
  const [shownFor, setShownFor] = useState<string | null>(null)
  if (payment && shownFor !== payment.id) {
    setShownFor(payment.id)
    setKind(payment.kind)
    setAmount(decimalToInput(payment.amount, 2))
    setPaidAt(toTashkentInputValue(new Date(payment.paidAt)))
    setRefund(payment.isRefund)
    setReceiptNo(payment.receiptNo ?? '')
    setBankId(payment.bankId)
  }
  if (!payment && shownFor !== null) setShownFor(null)
  const amountError = validateDecimal(amount, { positive: true, max: 1e12, decimals: 2 })
  const when = fromTashkentInputValue(paidAt)
  // Faqat shu kartani qabul qiladigan banklar
  const fits = banks.filter(
    (bank) => bank.kinds.includes(kind) && (bank.isActive || bank.id === payment?.bankId),
  )
  const bank = fits.some((item) => item.id === bankId) ? bankId : null

  return (
    <ReasonModal
      open={payment !== null}
      title={t('panels.terminal.editTitle')}
      sub={payment ? t('panels.terminal.editSub') : null}
      confirmLabel={t('common.save')}
      pending={update.isPending}
      canSubmit={!amountError && when !== null}
      error={update.isError ? t(`errors.${toAppError(update.error).code}`) : null}
      onClose={onClose}
      onConfirm={(reason) => {
        const value = parseDecimal(amount)
        if (!payment || value === null || !when) return
        update.mutate(
          {
            id: payment.id,
            reason,
            input: {
              kind,
              amount: value,
              isRefund: refund,
              receiptNo: receiptNo.trim() || null,
              note: payment.note,
              paidAt: when.toISOString(),
              bankId: bank,
            },
          },
          {
            onSuccess: () => {
              toast(t('panels.corrected'))
              onClose()
            },
          },
        )
      }}
    >
      <div className="span2">
        <span className="lbl">{t('panels.terminal.kind')}</span>
        <Seg<TerminalKind>
          label={t('panels.terminal.kind')}
          value={kind}
          onChange={setKind}
          options={TERMINAL_KINDS.map((value) => ({ value, label: t(`panels.kinds.${value}`) }))}
        />
      </div>
      <div>
        <label className="lbl" htmlFor="pay-edit-amount">
          {t('panels.terminal.amount')}
        </label>
        <input
          id="pay-edit-amount"
          className="field"
          inputMode="decimal"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
        />
        {amountError ? <div className="err">{t(`validation.${amountError}`)}</div> : null}
      </div>
      <div>
        <label className="lbl" htmlFor="pay-edit-time">
          {t('panels.terminal.time')}
        </label>
        <input
          id="pay-edit-time"
          type="datetime-local"
          className="field"
          value={paidAt}
          onChange={(event) => setPaidAt(event.target.value)}
        />
      </div>
      <div>
        <label className="lbl" htmlFor="pay-edit-receipt">
          {t('panels.terminal.receipt')}
        </label>
        <input
          id="pay-edit-receipt"
          className="field"
          maxLength={40}
          value={receiptNo}
          onChange={(event) => setReceiptNo(event.target.value)}
        />
      </div>
      {banks.length > 0 ? (
        <div>
          <label className="lbl" htmlFor="pay-edit-bank">
            {t('banks.pickBank')}
          </label>
          <select
            id="pay-edit-bank"
            className="field"
            value={bank ?? ''}
            onChange={(event) => setBankId(event.target.value || null)}
          >
            <option value="">{t('banks.noBank')}</option>
            {fits.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="span2 pay-refund">
        <span className="lbl">{t('panels.terminal.refund')}</span>
        <Switch checked={refund} onChange={setRefund} label={t('panels.terminal.refund')} />
      </div>
    </ReasonModal>
  )
}
