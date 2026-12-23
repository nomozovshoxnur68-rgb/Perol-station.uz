import { Banknote, ChevronLeft, ChevronRight, Download, Gift, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmModal, Modal, SectionHead, Seg, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { Field } from '@/features/panels/components/Field'
import { ReasonModal } from '@/features/panels/components/shared'
import { useLanguage } from '@/i18n/useLanguage'
import { dateFromKey, formatDateTime, monthStartKey, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { decimalToInput, parseDecimal, validateDecimal } from '@/lib/validation'
import { Avatar } from './Avatar'
import {
  useAddPayItem,
  useAddRate,
  useDeletePayItem,
  useDeletePayment,
  useDeleteRate,
  usePaySalary,
  usePayroll,
  useRates,
} from './queries'
import { useDateText, useMonthText, usePositionText, useRateText } from './texts'
import { PAY_ITEM_KINDS, RATE_KINDS, type PayItemKind, type PayRow, type RateKind } from './types'

const signed = (value: number) => `${value < 0 ? '−' : ''}${formatNumber(Math.abs(value))}`

/** Oyni oldinga-orqaga surish; kelajakdagi oy ochilmaydi */
export function MonthNav({
  month,
  onChange,
}: {
  month: string
  onChange: (month: string) => void
}) {
  const { t } = useTranslation()
  const text = useMonthText()
  const current = monthStartKey(useNow())
  return (
    <div className="jm-nav" role="group" aria-label={t('team.pay.month')}>
      <button
        type="button"
        className="btn btn-sm btn-icon"
        onClick={() => onChange(monthStartKey(dateFromKey(month), 1))}
        aria-label={t('team.pay.prevMonth')}
      >
        <ChevronLeft aria-hidden="true" />
      </button>
      <strong>{text(month)}</strong>
      <button
        type="button"
        className="btn btn-sm btn-icon"
        disabled={month >= current}
        onClick={() => onChange(monthStartKey(dateFromKey(month), -1))}
        aria-label={t('team.pay.nextMonth')}
      >
        <ChevronRight aria-hidden="true" />
      </button>
    </div>
  )
}

// ── Oynalar ─────────────────────────────────────────────────────────────────

type Method = 'cash' | 'card' | 'transfer'

/** Oylik yoki avans berish — "Ish haqi" xarajati bo'lib yoziladi */
export function PayModal({
  row,
  month,
  onClose,
}: {
  row: PayRow
  month: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const monthText = useMonthText()
  const pay = usePaySalary()
  const running = month === monthStartKey(useNow())
  const offer = Math.max(0, running ? row.leftNow : row.leftFull)
  const [amount, setAmount] = useState(offer > 0 ? decimalToInput(offer, 0) : '')
  const [method, setMethod] = useState<Method>('cash')
  const [note, setNote] = useState('')
  const [shown, setShown] = useState(false)
  const error = validateDecimal(amount, {
    required: true,
    positive: true,
    max: 1_000_000_000,
    decimals: 2,
  })
  const value = parseDecimal(amount) ?? 0
  // Oy tugamagan bo'lsa ham, oy oxirigacha chiqadiganidan ko'p berilsa — ogohlantiramiz
  const over = !error && value > Math.max(0, row.leftFull)

  function submit() {
    setShown(true)
    if (error) return
    pay.mutate(
      { employeeId: row.employeeId, month, amount: value, method, note: note.trim() || null },
      {
        onSuccess: () => {
          toast(t('team.pay.paidToast', { name: row.fullName, amount: formatNumber(value) }))
          onClose()
        },
        onError: (err) => toast(t(`errors.${toAppError(err).code}`), true),
      },
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('team.pay.payTitle', { name: row.fullName })}
      sub={t('team.pay.paySub', { month: monthText(month) })}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={pay.isPending}
          >
            <Banknote aria-hidden="true" />
            {pay.isPending ? t('common.loading') : t('team.pay.pay')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field
          label={t('team.pay.amount')}
          required
          span
          error={shown && error ? t(`validation.${error}`) : null}
          hint={
            <span className="jm-offers">
              {offer > 0 ? (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setAmount(decimalToInput(offer, 0))}
                >
                  {t(running ? 'team.pay.offerNow' : 'team.pay.offerLeft', {
                    amount: formatNumber(offer),
                  })}
                </button>
              ) : null}
              {row.leftFull > offer ? (
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => setAmount(decimalToInput(row.leftFull, 0))}
                >
                  {t('team.pay.offerFull', { amount: formatNumber(row.leftFull) })}
                </button>
              ) : null}
            </span>
          }
        >
          {(id) => (
            <input
              id={id}
              className="field jm-amount"
              inputMode="decimal"
              data-autofocus
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          )}
        </Field>
        <div className="span2">
          <div className="lbl">{t('team.pay.method')}</div>
          <Seg<Method>
            label={t('team.pay.method')}
            value={method}
            onChange={setMethod}
            options={(['cash', 'card', 'transfer'] as const).map((item) => ({
              value: item,
              label: t(`paymentMethods.${item}`),
            }))}
          />
        </div>
        <Field label={t('team.pay.note')} span>
          {(id) => (
            <input
              id={id}
              className="field"
              maxLength={300}
              placeholder={t(running ? 'team.pay.noteAdvance' : 'team.pay.noteSalary')}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
        {over ? <div className="alert warn span2">{t('team.pay.over')}</div> : null}
      </div>
    </Modal>
  )
}

export function PayItemModal({
  row,
  month,
  onClose,
}: {
  row: PayRow
  month: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const monthText = useMonthText()
  const add = useAddPayItem()
  const [kind, setKind] = useState<PayItemKind>('bonus')
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [shown, setShown] = useState(false)
  const error = validateDecimal(amount, {
    required: true,
    positive: true,
    max: 1_000_000_000,
    decimals: 2,
  })
  const noteError = note.trim().length < 2

  function submit() {
    setShown(true)
    if (error || noteError) return
    add.mutate(
      {
        employeeId: row.employeeId,
        month,
        kind,
        amount: parseDecimal(amount) ?? 0,
        note: note.trim(),
      },
      {
        onSuccess: () => {
          toast(t('team.pay.itemAdded'))
          onClose()
        },
        onError: (err) => toast(t(`errors.${toAppError(err).code}`), true),
      },
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('team.pay.itemTitle', { name: row.fullName })}
      sub={monthText(month)}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={add.isPending}
          >
            {add.isPending ? t('common.loading') : t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div className="span2">
          <Seg<PayItemKind>
            label={t('team.pay.itemKind')}
            value={kind}
            onChange={setKind}
            options={PAY_ITEM_KINDS.map((value) => ({ value, label: t(`team.pay.kind.${value}`) }))}
          />
          <div className="hint">{t(`team.pay.kindHint.${kind}`)}</div>
        </div>
        <Field
          label={t('team.pay.amount')}
          required
          span
          error={shown && error ? t(`validation.${error}`) : null}
        >
          {(id) => (
            <input
              id={id}
              className="field jm-amount"
              inputMode="decimal"
              data-autofocus
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          )}
        </Field>
        <Field
          label={t('team.pay.reason')}
          required
          span
          error={shown && noteError ? t('validation.required') : null}
        >
          {(id) => (
            <input
              id={id}
              className="field"
              maxLength={300}
              placeholder={t(`team.pay.reasonPlaceholder.${kind}`)}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
      </div>
    </Modal>
  )
}

export function RateModal({
  employeeId,
  name,
  current = null,
  onClose,
}: {
  employeeId: string
  name?: string
  /** Hozirgi stavka — maydonlar shu bilan to'ladi */
  current?: PayRow['rate']
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const add = useAddRate()
  const now = useNow()
  const [kind, setKind] = useState<RateKind>(current?.kind ?? 'month')
  const [amount, setAmount] = useState(() =>
    current?.amount ? decimalToInput(current.amount) : '',
  )
  const [percent, setPercent] = useState(() =>
    current?.salesPercent ? decimalToInput(current.salesPercent) : '',
  )
  const [overtime, setOvertime] = useState(() =>
    current?.overtimeRate ? decimalToInput(current.overtimeRate) : '',
  )
  const [workDays, setWorkDays] = useState(() =>
    current?.workDays ? String(current.workDays) : '',
  )
  const [startsOn, setStartsOn] = useState(() => toDateKey(now))
  const [shown, setShown] = useState(false)
  const value = parseDecimal(amount) ?? 0
  const share = parseDecimal(percent) ?? 0
  const extra = parseDecimal(overtime) ?? 0
  const errors = {
    amount:
      validateDecimal(amount, { required: false, max: 1_000_000_000, decimals: 2 }) ??
      (value === 0 && share === 0 ? 'required' : null),
    percent: validateDecimal(percent, { required: false, max: 20, decimals: 2 }),
    overtime: validateDecimal(overtime, { required: false, max: 10_000_000, decimals: 2 }),
    workDays:
      kind === 'month'
        ? validateDecimal(workDays, { required: false, max: 31, decimals: 0 })
        : null,
    startsOn: startsOn ? null : ('required' as const),
  }
  // Oylik maoshda soatlik narx: ortiqcha soat ustamasini tanlashga yordam
  const hourly = kind === 'month' && value > 0 ? Math.round(value / 26 / 12) : null

  function submit() {
    setShown(true)
    if (errors.amount || errors.percent || errors.overtime || errors.workDays || errors.startsOn)
      return
    add.mutate(
      {
        employeeId,
        rate: {
          startsOn,
          kind,
          amount: value,
          salesPercent: share,
          overtimeRate: extra,
          workDays: kind === 'month' ? parseDecimal(workDays) || null : null,
          note: null,
        },
      },
      {
        onSuccess: () => {
          toast(t('team.rate.added'))
          onClose()
        },
        onError: (err) => toast(t(`errors.${toAppError(err).code}`), true),
      },
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('team.rate.newTitle')}
      sub={name ? `${name} · ${t('team.rate.newSub')}` : t('team.rate.newSub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={add.isPending}
          >
            {add.isPending ? t('common.loading') : t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div className="span2">
          <Seg<RateKind>
            label={t('team.rate.newTitle')}
            value={kind}
            onChange={setKind}
            options={RATE_KINDS.map((item) => ({ value: item, label: t(`team.rate.${item}`) }))}
          />
        </div>
        <Field
          label={t(`team.rate.amount.${kind}`)}
          error={shown && errors.amount ? t(`validation.${errors.amount}`) : null}
        >
          {(id) => (
            <input
              id={id}
              className="field"
              inputMode="decimal"
              data-autofocus
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          )}
        </Field>
        <Field
          label={t('team.rate.percent')}
          hint={t('team.rate.percentHint')}
          error={shown && errors.percent ? t(`validation.${errors.percent}`) : null}
        >
          {(id) => (
            <input
              id={id}
              className="field"
              inputMode="decimal"
              value={percent}
              onChange={(event) => setPercent(event.target.value)}
            />
          )}
        </Field>
        <Field
          label={t('team.rate.overtime')}
          hint={
            hourly
              ? t('team.rate.overtimeHintMonth', { amount: formatNumber(hourly) })
              : t('team.rate.overtimeHint')
          }
          span
          error={shown && errors.overtime ? t(`validation.${errors.overtime}`) : null}
        >
          {(id) => (
            <input
              id={id}
              className="field"
              inputMode="decimal"
              placeholder="0"
              value={overtime}
              onChange={(event) => setOvertime(event.target.value)}
            />
          )}
        </Field>
        {kind === 'month' ? (
          <Field
            label={t('team.rate.workDays')}
            hint={t('team.rate.workDaysHint')}
            span
            error={shown && errors.workDays ? t(`validation.${errors.workDays}`) : null}
          >
            {(id) => (
              <input
                id={id}
                className="field"
                inputMode="numeric"
                placeholder="26"
                value={workDays}
                onChange={(event) => setWorkDays(event.target.value)}
              />
            )}
          </Field>
        ) : null}
        <Field
          label={t('team.rate.startsOn')}
          hint={t('team.rate.startsOnHint')}
          required
          span
          error={shown && errors.startsOn ? t('validation.required') : null}
        >
          {(id) => (
            <input
              id={id}
              type="date"
              className="field"
              value={startsOn}
              onChange={(event) => setStartsOn(event.target.value)}
            />
          )}
        </Field>
      </div>
    </Modal>
  )
}

// ── Bitta xodimning oyligi ──────────────────────────────────────────────────

/** Hisob qanday chiqqani: stavka + foiz + bonus − ushlab qolish − berilgani */
export function PaySheet({
  row,
  month,
  showOpen = true,
}: {
  row: PayRow
  month: string
  /** "N ta smena yopilmagan" eslatmasi (oylik panelida o'rniga batafsili chiqadi) */
  showOpen?: boolean
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const profile = useCurrentProfile()
  const rateText = useRateText()
  const dateText = useDateText()
  const running = month === monthStartKey(useNow())
  const rates = useRates(row.employeeId)
  const removeItem = useDeletePayItem()
  const removePayment = useDeletePayment()
  const removeRate = useDeleteRate()
  const [paying, setPaying] = useState(false)
  const [adding, setAdding] = useState(false)
  const [rateOpen, setRateOpen] = useState(false)
  const [deleting, setDeleting] = useState<{
    kind: 'item' | 'payment' | 'rate'
    id: string
    text: string
  } | null>(null)
  const canAdd = can(profile, 'payroll', 'create')
  const canDelete = can(profile, 'payroll', 'delete')
  // To'lov xarajatlar jadvalida turadi — o'sha bo'limning ruxsati kerak
  const canDeletePayment = can(profile, 'finance', 'delete')

  const rate = row.rate
  const monthly = row.monthFull > 0 || rate?.kind === 'month'
  const perShift = row.shiftPay > 0 || (rate !== null && rate.kind !== 'month')
  const lines: { name: string; value: number; hint?: string; tone?: 'plus' | 'minus' }[] = [
    // Oylik maosh — kunlar bo'yicha; smena/soat puli — yopilgan smenalar bo'yicha
    ...(monthly
      ? [
          {
            name: t('team.pay.monthPart'),
            value: running ? row.monthNow : row.monthFull,
            hint: running
              ? t('team.pay.baseFull', { amount: formatNumber(row.monthFull) })
              : undefined,
          },
        ]
      : []),
    ...(perShift
      ? [
          {
            name: t(
              rate?.kind === 'hour'
                ? 'team.pay.hourPart'
                : rate?.kind === 'day'
                  ? 'team.pay.dayPart'
                  : 'team.pay.shiftPart',
            ),
            value: row.shiftPay,
            hint:
              rate?.kind === 'hour'
                ? t('team.pay.hourHint', { hours: formatNumber(row.hours, 2) })
                : rate?.kind === 'day'
                  ? t('team.pay.dayHint', { n: row.days })
                  : t('team.pay.shiftHint', { n: row.shifts }),
          },
        ]
      : []),
    ...(row.absence > 0
      ? [
          {
            name: t('team.pay.absence'),
            value: -row.absence,
            hint: t('team.pay.absenceHint', { n: row.missedDays }),
            tone: 'minus' as const,
          },
        ]
      : []),
    ...(!monthly && !perShift
      ? [{ name: t('team.pay.base'), value: running ? row.baseNow : row.baseFull }]
      : []),
    ...(row.overtimePay > 0 || (rate?.overtimeRate ?? 0) > 0
      ? [
          {
            name: t('team.pay.overtime'),
            value: row.overtimePay,
            hint: t('team.pay.overtimeHint', {
              hours: formatNumber(row.overtimeHours, 2),
              amount: formatNumber(rate?.overtimeRate ?? 0),
            }),
            tone: 'plus' as const,
          },
        ]
      : []),
    ...(row.percent > 0 || (row.rate?.salesPercent ?? 0) > 0
      ? [
          {
            name: t('team.pay.percent'),
            value: row.percent,
            hint: t('team.pay.percentOf', { amount: formatNumber(row.sales) }),
            tone: 'plus' as const,
          },
        ]
      : []),
    ...(row.bonus > 0
      ? [{ name: t('team.pay.kind.bonus'), value: row.bonus, tone: 'plus' as const }]
      : []),
    ...(row.allowance > 0
      ? [{ name: t('team.pay.kind.allowance'), value: row.allowance, tone: 'plus' as const }]
      : []),
    ...(row.fine > 0
      ? [{ name: t('team.pay.kind.fine'), value: -row.fine, tone: 'minus' as const }]
      : []),
  ]

  const done = (message: string) => ({
    onSuccess: () => {
      setDeleting(null)
      toast(message)
    },
    onError: (err: Error) => toast(t(`errors.${toAppError(err).code}`), true),
  })

  function remove() {
    if (!deleting || deleting.kind === 'payment') return
    const action = deleting.kind === 'item' ? removeItem : removeRate
    action.mutate(deleting.id, done(t('admin.crud.deleted')))
  }

  // To'lov pul yozuvi — o'chirilmaydi, sabab bilan bekor qilinadi
  function voidPayment(reason: string) {
    if (deleting?.kind !== 'payment') return
    removePayment.mutate({ id: deleting.id, reason }, done(t('void.done')))
  }
  const trash = (kind: 'item' | 'payment' | 'rate', id: string, text: string) => (
    <button
      type="button"
      className="btn btn-sm btn-icon btn-danger"
      onClick={() => setDeleting({ kind, id, text })}
      aria-label={`${t('common.delete')}: ${text}`}
    >
      <Trash2 aria-hidden="true" />
    </button>
  )

  return (
    <div className="jm-sheet">
      <dl className="jm-ledger">
        {lines.map((line) => (
          <div key={line.name} className={line.tone}>
            <dt>
              {line.name}
              {line.hint ? <small>{line.hint}</small> : null}
            </dt>
            <dd className="num">{signed(line.value)}</dd>
          </div>
        ))}
        <div className="total">
          <dt>{t(running ? 'team.pay.totalNow' : 'team.pay.total')}</dt>
          <dd className="num">{signed(running ? row.totalNow : row.totalFull)}</dd>
        </div>
        <div className="minus">
          <dt>{t('team.pay.paid')}</dt>
          <dd className="num">{signed(-row.paid)}</dd>
        </div>
        <div className="total">
          <dt>{t('team.pay.left')}</dt>
          <dd className="num">{signed(running ? row.leftNow : row.leftFull)}</dd>
        </div>
      </dl>
      <p className="muted sm">
        {t('team.pay.worked', {
          shifts: row.shifts,
          hours: formatNumber(row.hours, 1),
          late: row.late,
        })}
      </p>
      {showOpen && row.openShifts > 0 ? (
        <div className="alert info">{t('team.pay.openShifts', { n: row.openShifts })}</div>
      ) : null}
      {row.rate ? null : <div className="alert warn">{t('team.pay.noRate')}</div>}

      {canAdd ? (
        <div className="btn-row jm-sheet-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setPaying(true)}>
            <Banknote aria-hidden="true" />
            {t('team.pay.pay')}
          </button>
          <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}>
            <Gift aria-hidden="true" />
            {t('team.pay.addItem')}
          </button>
        </div>
      ) : null}

      {row.items.length > 0 ? (
        <>
          <h4>{t('team.pay.items')}</h4>
          <ul className="jm-lines">
            {row.items.map((item) => (
              <li key={item.id}>
                <span>
                  <strong>{t(`team.pay.kind.${item.kind}`)}</strong>
                  <span className="muted sm">{item.note}</span>
                </span>
                <b className={`num ${item.kind === 'fine' ? 'minus' : 'plus'}`}>
                  {item.kind === 'fine' ? '−' : '+'}
                  {formatNumber(item.amount)}
                </b>
                {canDelete ? trash('item', item.id, item.note) : null}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <h4>{t('team.pay.payments')}</h4>
      {row.payments.length === 0 ? (
        <p className="muted sm">{t('team.pay.noPayments')}</p>
      ) : (
        <ul className="jm-lines">
          {row.payments.map((item) => (
            <li key={item.id}>
              <span>
                <strong>{formatDateTime(new Date(item.at), language)}</strong>
                <span className="muted sm">
                  {t(`paymentMethods.${item.method}`)}
                  {item.note ? ` · ${item.note}` : ''}
                </span>
              </span>
              <b className="num">{formatNumber(item.amount)}</b>
              {canDeletePayment ? trash('payment', item.id, formatNumber(item.amount)) : null}
            </li>
          ))}
        </ul>
      )}

      <div className="jm-sub-head">
        <h4>{t('team.rate.title')}</h4>
        {canAdd ? (
          <button type="button" className="btn btn-sm" onClick={() => setRateOpen(true)}>
            <Plus aria-hidden="true" />
            {t('team.rate.change')}
          </button>
        ) : null}
      </div>
      {rates.isPending ? (
        <Skel height={44} />
      ) : (rates.data ?? []).length === 0 ? (
        <p className="muted sm">{t('team.rate.none')}</p>
      ) : (
        <ul className="jm-lines">
          {rates.data?.map((rate) => (
            <li key={rate.id}>
              <span>
                <strong>{rateText(rate)}</strong>
                <span className="muted sm">
                  {t('team.rate.from', { date: dateText(rate.startsOn) })}
                </span>
              </span>
              {canDelete ? trash('rate', rate.id, rateText(rate)) : null}
            </li>
          ))}
        </ul>
      )}

      {paying ? <PayModal row={row} month={month} onClose={() => setPaying(false)} /> : null}
      {adding ? <PayItemModal row={row} month={month} onClose={() => setAdding(false)} /> : null}
      {rateOpen ? (
        <RateModal
          employeeId={row.employeeId}
          name={row.fullName}
          current={row.rate}
          onClose={() => setRateOpen(false)}
        />
      ) : null}
      <ConfirmModal
        open={deleting !== null && deleting.kind !== 'payment'}
        title={t('team.pay.deleteTitle')}
        body={t('team.pay.deleteBody', { text: deleting?.text ?? '' })}
        confirmLabel={t('common.delete')}
        danger
        pending={removeItem.isPending || removeRate.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={remove}
      />
      <ReasonModal
        open={deleting?.kind === 'payment'}
        title={t('void.title')}
        sub={t('void.body', { name: deleting?.text ?? '' })}
        confirmLabel={t('void.confirm')}
        danger
        pending={removePayment.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={voidPayment}
      />
    </div>
  )
}

// ── Oylik vedomosti ─────────────────────────────────────────────────────────

export function PayrollTab({ onOpen }: { onOpen: (employeeId: string, month: string) => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const profile = useCurrentProfile()
  const positionText = usePositionText()
  const rateText = useRateText()
  const monthText = useMonthText()
  const current = monthStartKey(useNow())
  const [month, setMonth] = useState(current)
  const payroll = usePayroll(month)
  const [paying, setPaying] = useState<PayRow | null>(null)
  const [adding, setAdding] = useState<PayRow | null>(null)
  const running = month === current
  const rows = payroll.data?.rows ?? []
  const canAdd = can(profile, 'payroll', 'create')
  const sum = (pick: (row: PayRow) => number) => rows.reduce((total, row) => total + pick(row), 0)

  async function exportExcel() {
    try {
      const { exportXlsx } = await import('@/lib/xlsx')
      const money = { width: 15, numFmt: '#,##0' }
      await exportXlsx(`oylik_${month.slice(0, 7)}.xlsx`, [
        {
          name: t('team.tabs.pay'),
          columns: [
            { header: t('team.col.employee'), width: 28 },
            { header: t('team.form.position'), width: 18 },
            { header: t('team.rate.title'), width: 30 },
            { header: t('team.col.shifts'), width: 10, numFmt: '#,##0' },
            { header: t('team.col.hours'), width: 10, numFmt: '#,##0.0' },
            { header: t('team.pay.base'), ...money },
            { header: t('team.pay.percent'), ...money },
            { header: t('team.pay.kind.bonus'), ...money },
            { header: t('team.pay.kind.allowance'), ...money },
            { header: t('team.pay.kind.fine'), ...money },
            { header: t('team.pay.total'), ...money },
            { header: t('team.pay.paid'), ...money },
            { header: t('team.pay.left'), ...money },
          ],
          rows: rows.map((row) => [
            row.fullName,
            positionText(row),
            rateText(row.rate),
            row.shifts,
            row.hours,
            row.baseFull,
            row.percent,
            row.bonus,
            row.allowance,
            row.fine,
            row.totalFull,
            row.paid,
            row.leftFull,
          ]),
        },
      ])
    } catch {
      toast(t('excel.exportError'), true)
    }
  }

  if (payroll.isPending) return <Skel height={360} />
  if (payroll.isError) {
    return <div className="alert">{t(`errors.${toAppError(payroll.error).code}`)}</div>
  }

  // Oylik ruxsati yo'q xodim faqat o'zinikini ko'radi
  if (!payroll.data.all) {
    const mine = rows[0]
    return (
      <section className="card jm-mine">
        <SectionHead
          title={t('team.pay.mine')}
          sub={t('team.pay.mineSub')}
          actions={<MonthNav month={month} onChange={setMonth} />}
        />
        {mine ? (
          <PaySheet row={mine} month={month} />
        ) : (
          <p className="muted">{t('team.pay.mineEmpty')}</p>
        )}
      </section>
    )
  }

  const stats = [
    {
      label: t('team.pay.fund'),
      value: formatNumber(sum((row) => row.totalFull)),
      hint: running ? t('team.pay.fundHint') : undefined,
    },
    { label: t('team.pay.paid'), value: formatNumber(sum((row) => row.paid)) },
    {
      label: t('team.pay.left'),
      value: signed(sum((row) => (running ? row.leftNow : row.leftFull))),
      hint: running ? t('team.pay.leftHint') : undefined,
    },
    {
      label: t('team.pay.bonusFine'),
      value: `+${formatNumber(sum((row) => row.bonus + row.allowance))} / −${formatNumber(sum((row) => row.fine))}`,
    },
  ]

  return (
    <>
      <div className="ad-grid mini-stats">
        {stats.map((item) => (
          <div key={item.label} className="card">
            <div className="stat-label">{item.label}</div>
            <div className="stat-value num">{item.value}</div>
            {item.hint ? <div className="muted sm">{item.hint}</div> : null}
          </div>
        ))}
      </div>
      <section className="card">
        <SectionHead
          title={t('team.pay.title', { month: monthText(month) })}
          sub={t('team.pay.sub')}
          actions={
            <div className="btn-row">
              <MonthNav month={month} onChange={setMonth} />
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void exportExcel()}
                disabled={rows.length === 0}
              >
                <Download aria-hidden="true" />
                Excel
              </button>
            </div>
          }
        />
        {rows.length === 0 ? (
          <p className="muted">{t('team.pay.empty')}</p>
        ) : (
          <div className="table-wrap">
            <table className="tbl" style={{ minWidth: 980 }}>
              <thead>
                <tr>
                  <th>{t('team.col.employee')}</th>
                  <th>{t('team.rate.title')}</th>
                  <th className="right">{t('team.col.worked')}</th>
                  <th className="right">{t('team.pay.bonusFine')}</th>
                  <th className="right">{t(running ? 'team.pay.totalNow' : 'team.pay.total')}</th>
                  <th className="right">{t('team.pay.paid')}</th>
                  <th className="right">{t('team.pay.left')}</th>
                  <th aria-label={t('common.actions')} />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const left = running ? row.leftNow : row.leftFull
                  return (
                    <tr key={row.employeeId} className={row.isActive ? undefined : 'off'}>
                      <td>
                        <button
                          type="button"
                          className="jm-person"
                          onClick={() => onOpen(row.employeeId, month)}
                        >
                          <Avatar employeeId={row.employeeId} name={row.fullName} size="sm" />
                          <span>
                            <strong>{row.fullName}</strong>
                            <span className="muted sm">{positionText(row)}</span>
                          </span>
                        </button>
                      </td>
                      <td className="sm">{rateText(row.rate)}</td>
                      <td className="right num nowrap">
                        {t('team.pay.workedShort', {
                          shifts: row.shifts,
                          hours: formatNumber(row.hours, 1),
                        })}
                        {row.late > 0 ? (
                          <div className="sm jm-late">
                            {t('team.pay.lateShort', { n: row.late })}
                          </div>
                        ) : null}
                      </td>
                      <td className="right num nowrap">
                        {row.bonus + row.allowance > 0 ? (
                          <div className="plus">+{formatNumber(row.bonus + row.allowance)}</div>
                        ) : null}
                        {row.fine > 0 ? (
                          <div className="minus">−{formatNumber(row.fine)}</div>
                        ) : null}
                        {row.bonus + row.allowance + row.fine === 0 ? '—' : null}
                      </td>
                      <td className="right num nowrap">
                        <strong>{signed(running ? row.totalNow : row.totalFull)}</strong>
                        {running && row.totalFull !== row.totalNow ? (
                          <div className="muted sm">
                            {t('team.pay.monthEnd', { amount: signed(row.totalFull) })}
                          </div>
                        ) : null}
                      </td>
                      <td className="right num nowrap">{formatNumber(row.paid)}</td>
                      <td className="right num nowrap">
                        <strong>{signed(left)}</strong>
                      </td>
                      <td className="right">
                        {canAdd ? (
                          <div className="actions">
                            <button
                              type="button"
                              className="btn btn-sm btn-icon"
                              onClick={() => setAdding(row)}
                              aria-label={`${t('team.pay.addItem')}: ${row.fullName}`}
                              title={t('team.pay.addItem')}
                            >
                              <Gift aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => setPaying(row)}
                            >
                              <Banknote aria-hidden="true" />
                              {t('team.pay.pay')}
                            </button>
                          </div>
                        ) : null}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {paying ? <PayModal row={paying} month={month} onClose={() => setPaying(null)} /> : null}
      {adding ? <PayItemModal row={adding} month={month} onClose={() => setAdding(null)} /> : null}
    </>
  )
}
