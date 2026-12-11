import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Seg } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import type { CashType } from '@/features/finance/api'
import { Field } from '@/features/panels/components/Field'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { decimalToInput, parseDecimal, validateDecimal } from '@/lib/validation'
import { BANKNOTES, cashTime, cleanBanknotes, sumBanknotes } from './calc'
import { useAddCash } from './queries'
import type { DayReport } from './types'

/** Kassani sanash yoki pul qo'shish/olish. Kupyuralar sonini yozsangiz, summasi o'zi chiqadi */
export function CashModal({
  type,
  report,
  onClose,
}: {
  type: CashType
  report: DayReport
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const add = useAddCash()
  const counting = type === 'opening' || type === 'closing'
  const [mode, setMode] = useState<'notes' | 'sum'>(counting ? 'notes' : 'sum')
  const [counts, setCounts] = useState<Record<string, string>>({})
  const [rest, setRest] = useState('')
  const [sum, setSum] = useState('')
  const [description, setDescription] = useState('')
  const [shown, setShown] = useState(false)

  const numbers = Object.fromEntries(
    Object.entries(counts).map(([note, value]) => [
      note,
      /^\d{1,5}$/.test(value) ? Number(value) : 0,
    ]),
  )
  const wrongCount = Object.values(counts).some((value) => value !== '' && !/^\d{1,5}$/.test(value))
  const restError = validateDecimal(rest, { required: false, max: 1_000_000, decimals: 2 })
  // Sanoqda 0 bo'lishi mumkin (kassa bo'sh), qo'shish va olishda — yo'q
  const sumError = validateDecimal(sum, {
    required: true,
    positive: !counting,
    max: 100_000_000_000,
    decimals: 2,
  })
  const amount =
    mode === 'notes' ? sumBanknotes(numbers) + (parseDecimal(rest) ?? 0) : (parseDecimal(sum) ?? 0)
  const invalid = mode === 'notes' ? wrongCount || restError !== null : sumError !== null
  const expected = type === 'closing' ? report.cash.expected : null
  const gap = expected === null ? null : amount - expected
  const touched =
    mode === 'sum' ? sum !== '' : rest !== '' || Object.values(counts).some((value) => value !== '')

  function submit() {
    setShown(true)
    if (invalid || !touched) return
    add.mutate(
      {
        type,
        amount,
        at: cashTime(report.day, type, new Date()),
        description: description.trim() || null,
        banknotes: mode === 'notes' ? cleanBanknotes(numbers) : null,
      },
      {
        onSuccess: () => {
          toast(t('money.cash.saved'))
          onClose()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t(`money.cash.title.${type}`)}
      sub={t(`money.cash.sub.${type}`)}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={add.isPending || !touched}
          >
            {add.isPending ? t('common.loading') : t('common.save')}
          </button>
        </>
      }
    >
      {type === 'opening' && report.yesterday.closing !== null ? (
        <button
          type="button"
          className="btn ml-yesterday"
          onClick={() => {
            setMode('sum')
            setSum(decimalToInput(report.yesterday.closing, 2))
          }}
        >
          {t('money.cash.yesterday', { amount: formatNumber(report.yesterday.closing) })}
        </button>
      ) : null}
      {counting ? (
        <Seg<'notes' | 'sum'>
          label={t('money.cash.how')}
          value={mode}
          onChange={setMode}
          options={[
            { value: 'notes', label: t('money.cash.byNotes') },
            { value: 'sum', label: t('money.cash.bySum') },
          ]}
        />
      ) : null}
      {mode === 'notes' ? (
        <div className="ml-notes">
          {BANKNOTES.map((note, index) => (
            <label key={note}>
              <span className="num">{formatNumber(note)}</span>
              <span aria-hidden="true">×</span>
              <input
                className="field num"
                inputMode="numeric"
                placeholder="0"
                data-autofocus={index === 0 || undefined}
                aria-invalid={
                  (counts[note] ?? '') !== '' && !/^\d{1,5}$/.test(counts[note] ?? '')
                    ? true
                    : undefined
                }
                value={counts[note] ?? ''}
                onChange={(event) => setCounts({ ...counts, [note]: event.target.value.trim() })}
              />
              <b className="num">{formatNumber(note * (numbers[note] ?? 0))}</b>
            </label>
          ))}
          <label>
            <span>{t('money.cash.coins')}</span>
            <span aria-hidden="true">=</span>
            <input
              className="field num"
              inputMode="decimal"
              placeholder="0"
              aria-invalid={restError !== null || undefined}
              value={rest}
              onChange={(event) => setRest(event.target.value)}
            />
            <b className="num">{formatNumber(parseDecimal(rest) ?? 0)}</b>
          </label>
        </div>
      ) : (
        <div className="ml-one">
          <Field
            label={t('money.form.amount')}
            required
            error={shown && sumError ? t(`validation.${sumError}`) : null}
          >
            {(id) => (
              <input
                id={id}
                className="field ml-amount"
                inputMode="decimal"
                data-autofocus
                value={sum}
                onChange={(event) => setSum(event.target.value)}
              />
            )}
          </Field>
        </div>
      )}
      <Field label={t('money.form.description')}>
        {(id) => (
          <input
            id={id}
            className="field"
            maxLength={500}
            placeholder={t(`money.cash.note.${type}`)}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        )}
      </Field>
      <div className="ml-count" aria-live="polite">
        <div>
          <span className="muted">{t('money.cash.counted')}</span>
          <strong className="num">{formatNumber(amount)}</strong>
        </div>
        {expected !== null ? (
          <div>
            <span className="muted">{t('money.cash.expected')}</span>
            <strong className="num">{formatNumber(expected)}</strong>
          </div>
        ) : null}
        {gap !== null && touched ? (
          <div className={Math.abs(gap) < 1000 ? 'ok' : gap < 0 ? 'bad' : 'warn'}>
            <span>
              {t(
                Math.abs(gap) < 1000
                  ? 'money.cash.equal'
                  : gap < 0
                    ? 'money.cash.short'
                    : 'money.cash.over',
              )}
            </span>
            <strong className="num">
              {gap < 0 ? '−' : gap > 0 ? '+' : ''}
              {formatNumber(Math.abs(gap))}
            </strong>
          </div>
        ) : null}
      </div>
    </Modal>
  )
}
