import { Camera, CreditCard, Landmark, Pencil, ReceiptText, Settings2, Trash2 } from 'lucide-react'
import { useState, type CSSProperties, type Dispatch, type SetStateAction } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { adminItemsFor, adminPath } from '@/features/admin/admin-nav'
import { Modal, Seg, Skel, Switch, Tabs } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can, canSeeAll } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import {
  addDays,
  dateFromKey,
  formatDateTime,
  formatDayMonth,
  formatLongDate,
  formatTime,
  fromTashkentInputValue,
  monthStartKey,
  toDateKey,
  toTashkentInputValue,
} from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { decimalToInput, parseDecimal, validateDecimal } from '@/lib/validation'
import { Diff, KindBadge, Money, ReasonModal } from './components/shared'
import type { Bank } from './terminal/banks'
import { BanksTab } from './terminal/BanksTab'
import { FlowTab } from './terminal/FlowTab'
import { PayCard } from './terminal/PayCard'
import { PaymentForm } from './terminal/PaymentForm'
import { useReceipts, useTerminalBanks } from './terminal/queries'
import { isLate } from './terminal/receiptDoc'
import { ReceiptModal } from './terminal/ReceiptModal'
import { canEnterDay } from './terminal/receipts'
import { ReceiptScanner } from './terminal/ReceiptScanner'
import { ReceiptsTab } from './terminal/ReceiptsTab'
import type { ScanEntry } from './terminal/ScanItem'
import { CheckTab, TerminalHero } from './terminal/TerminalAuto'
import './terminal/terminal.css'
import {
  useBankArrivals,
  useDeleteBankArrival,
  useDeletePayment,
  useKassaDay,
  useSaveBankArrival,
  useSaveZReport,
  useTerminalDays,
  useTerminalPayments,
  useUpdatePayment,
  type Span,
} from './queries'
import {
  TERMINAL_KINDS,
  type BankArrival,
  type TerminalDayRow,
  type TerminalKind,
  type TerminalPayment,
  type ZReport,
} from './types'

type Tab = 'flow' | 'banks' | 'payments' | 'receipts' | 'check' | 'zreport' | 'days'

/** Ega/admin: to'lovni tuzatish (sabab bilan) */
function EditPaymentModal({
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

function PaymentsTab({
  day,
  manager,
  canCreate,
  scans,
  setScans,
  onDay,
  onZReport,
}: {
  day: string
  manager: boolean
  canCreate: boolean
  /** Suratga olingan cheklar navbati (bo'lim almashsa ham saqlanadi) */
  scans: readonly ScanEntry[]
  setScans: Dispatch<SetStateAction<ScanEntry[]>>
  onDay: (day: string) => void
  onZReport: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const span: Span = { from: day, to: day }
  const payments = useTerminalPayments(span)
  const remove = useDeletePayment()
  const [editing, setEditing] = useState<TerminalPayment | null>(null)
  const [deleting, setDeleting] = useState<TerminalPayment | null>(null)
  const rows = payments.data ?? []
  const now = useNow()
  const todayKey = toDateKey(now)
  const banks = useTerminalBanks({ from: todayKey, to: todayKey }).data?.banks ?? []
  const bankName = (id: string | null) => banks.find((bank) => bank.id === id)?.name ?? null

  // Ochilgan chek boshqa kunniki bo'lishi mumkin (eski chek suratdan yozilgan)
  const [opened, setOpened] = useState<{ id: string; day: string } | null>(null)
  const openSpan: Span = opened ? { from: opened.day, to: opened.day } : span
  const openPayments = useTerminalPayments(openSpan)
  const receipts = useReceipts(span)
  const openReceipts = useReceipts(openSpan)
  const openRow = opened ? openPayments.data?.find((row) => row.id === opened.id) : undefined

  // Har bir bankning har bir kartasi — alohida karta
  const cards = [...banks.map((bank) => bank.id), null].flatMap((bankId) =>
    TERMINAL_KINDS.flatMap((kind) => {
      const own = rows.filter(
        (row) =>
          row.kind === kind &&
          (bankId === null ? bankName(row.bankId) === null : row.bankId === bankId),
      )
      if (own.length === 0) return []
      const paid = own.filter((row) => !row.isRefund)
      const total = paid.reduce((sum, row) => sum + row.amount, 0)
      const refunded = own.reduce((sum, row) => sum + (row.isRefund ? row.amount : 0), 0)
      return [{ bankId, kind, count: paid.length, net: total - refunded, refunded }]
    }),
  )
  const net = cards.reduce((sum, card) => sum + card.net, 0)
  const enterable = canEnterDay(day, now, manager)

  return (
    <>
      {canCreate ? (
        <>
          {enterable ? null : (
            <div className="alert warn">{t('panels.terminal.when.cashierOld')}</div>
          )}
          <div className={enterable ? 'pay-entry' : 'pay-entry one'}>
            {enterable ? <PaymentForm day={day} manager={manager} onDay={onDay} /> : null}
            <ReceiptScanner
              items={scans}
              setItems={setScans}
              manager={manager}
              onOpen={(id, openDay) => setOpened({ id, day: openDay })}
              onZReport={onZReport}
            />
          </div>
        </>
      ) : null}
      {cards.length > 0 ? (
        <section className="card pc-wall" aria-label={t('panels.terminal.cardsTitle')}>
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('panels.terminal.cardsTitle')}</h2>
              <div className="muted sm">{t('panels.terminal.cardsSub')}</div>
            </div>
            <div className="pc-total">
              <span>{t('panels.terminal.dayNet')}</span>
              <strong className="num">
                {formatNumber(net)} <small>{t('common.currency')}</small>
              </strong>
            </div>
          </div>
          <div className="pc-grid">
            {cards.map((card) => (
              <PayCard
                key={`${card.bankId ?? 'none'}-${card.kind}`}
                kind={card.kind}
                bank={bankName(card.bankId)}
                amount={card.net}
                count={card.count}
                refunded={card.refunded}
              />
            ))}
          </div>
        </section>
      ) : null}
      <div className="card">
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('panels.terminal.listTitle')}</h2>
            <div className="muted sm">{t('panels.terminal.listSub')}</div>
          </div>
        </div>
        {payments.isPending ? (
          <Skel height={200} />
        ) : payments.isError ? (
          <div className="alert">{t(`errors.${toAppError(payments.error).code}`)}</div>
        ) : rows.length === 0 ? (
          <div className="empty">{t('panels.terminal.empty')}</div>
        ) : (
          <div className="table-wrap">
            <table className="tbl" style={{ minWidth: 860 }}>
              <thead>
                <tr>
                  <th scope="col">{t('panels.terminal.time')}</th>
                  <th scope="col">{t('banks.cols.bank')}</th>
                  <th scope="col">{t('panels.terminal.kind')}</th>
                  <th scope="col" className="right">
                    {t('panels.terminal.amount')}
                  </th>
                  <th scope="col">{t('panels.terminal.receipt')}</th>
                  <th scope="col">{t('panels.kassa.columns.by')}</th>
                  <th scope="col">{t('cheques.column')}</th>
                  {manager ? (
                    <th scope="col" className="right">
                      <span className="sr-only">{t('common.actions')}</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="nowrap num">{formatTime(new Date(row.paidAt))}</td>
                    <td className="sm">{bankName(row.bankId) ?? '—'}</td>
                    <td>
                      <KindBadge kind={row.kind} />
                      {row.isRefund ? (
                        <span className="badge badge-bad" style={{ marginLeft: 6 }}>
                          {t('panels.terminal.refundBadge')}
                        </span>
                      ) : null}
                      {row.editReason ? (
                        <span
                          className="badge badge-warn"
                          style={{ marginLeft: 6 }}
                          title={row.editReason}
                        >
                          {t('panels.corrected')}
                        </span>
                      ) : null}
                      {isLate(row) && row.createdAt ? (
                        <span
                          className="badge badge-warn"
                          style={{ marginLeft: 6 }}
                          title={formatDateTime(new Date(row.createdAt), language)}
                        >
                          {t('cheques.late')}
                        </span>
                      ) : null}
                    </td>
                    <td className="right">
                      <Money value={row.isRefund ? -row.amount : row.amount} strong />
                    </td>
                    <td className="sm">{row.receiptNo ?? '—'}</td>
                    <td className="sm">
                      {row.createdByName ?? '—'}
                      {row.editReason ? (
                        <div className="muted">
                          {t('panels.reason.short')}: {row.editReason}
                        </div>
                      ) : null}
                    </td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => setOpened({ id: row.id, day })}
                      >
                        {receipts.data?.get(row.id)?.hasImage ? (
                          <Camera role="img" aria-label={t('cheques.hasPhoto')} />
                        ) : (
                          <ReceiptText aria-hidden="true" />
                        )}
                        {t('cheques.open')}
                      </button>
                    </td>
                    {manager ? (
                      <td className="right nowrap">
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          onClick={() => setEditing(row)}
                          aria-label={t('panels.terminal.editTitle')}
                          title={t('panels.terminal.editTitle')}
                        >
                          <Pencil aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          onClick={() => setDeleting(row)}
                          aria-label={t('panels.terminal.deleteTitle')}
                          title={t('panels.terminal.deleteTitle')}
                        >
                          <Trash2 aria-hidden="true" />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <ReceiptModal
        key={openRow?.id ?? 'none'}
        payment={openRow ?? null}
        info={openRow ? (openReceipts.data?.get(openRow.id) ?? null) : null}
        bank={openRow ? bankName(openRow.bankId) : null}
        canAttach={canCreate && (manager || openRow?.isOwn === true)}
        onClose={() => setOpened(null)}
      />
      {manager ? (
        <>
          <EditPaymentModal payment={editing} banks={banks} onClose={() => setEditing(null)} />
          <ReasonModal
            open={deleting !== null}
            title={t('panels.terminal.deleteTitle')}
            sub={
              deleting
                ? t('panels.terminal.deleteSub', {
                    amount: formatNumber(deleting.amount),
                    time: formatTime(new Date(deleting.paidAt)),
                  })
                : null
            }
            confirmLabel={t('common.delete')}
            danger
            pending={remove.isPending}
            error={remove.isError ? t(`errors.${toAppError(remove.error).code}`) : null}
            onClose={() => setDeleting(null)}
            onConfirm={(reason) => {
              if (!deleting) return
              remove.mutate(
                { id: deleting.id, reason },
                {
                  onSuccess: () => {
                    toast(t('panels.deleted'))
                    setDeleting(null)
                  },
                },
              )
            }}
          />
        </>
      ) : null}
    </>
  )
}

/** Z-hisobot: terminal chiqargan kun yakuni bilan tizimdagi summa solishtiriladi */
function ZReportTab({
  day,
  manager,
  canCreate,
}: {
  day: string
  manager: boolean
  canCreate: boolean
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const kassa = useKassaDay(day)
  const save = useSaveZReport()
  const [values, setValues] = useState<Partial<Record<TerminalKind, string>>>({})
  const [editing, setEditing] = useState<{ report: ZReport; value: string } | null>(null)
  const data = kassa.data
  const kinds = TERMINAL_KINDS.filter(
    (kind) =>
      data?.terminal.some((line) => line.kind === kind) ||
      data?.zreports.some((report) => report.kind === kind),
  )
  const shownKinds = kinds.length > 0 ? kinds : (['uzcard', 'humo', 'click', 'payme'] as const)

  function submit(kind: TerminalKind) {
    const value = parseDecimal(values[kind] ?? '')
    if (value === null || value < 0) return
    save.mutate(
      { id: null, input: { day, kind, zTotal: value, zCount: null }, reason: null },
      {
        onSuccess: () => {
          toast(t('panels.terminal.zSaved'))
          setValues((current) => ({ ...current, [kind]: '' }))
        },
        onError: (err) => toast(t(`errors.${toAppError(err).code}`), true),
      },
    )
  }

  if (kassa.isPending) return <Skel height={240} />
  if (kassa.isError) {
    return <div className="alert">{t(`errors.${toAppError(kassa.error).code}`)}</div>
  }

  return (
    <div className="card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('panels.terminal.zTitle')}</h2>
          <div className="muted sm">{t('panels.terminal.zSub')}</div>
        </div>
      </div>
      <div className="table-wrap">
        <table className="tbl" style={{ minWidth: 640 }}>
          <thead>
            <tr>
              <th scope="col">{t('panels.terminal.kind')}</th>
              <th scope="col" className="right">
                {t('panels.terminal.systemNet')}
              </th>
              <th scope="col" className="right">
                {t('panels.terminal.zTotal')}
              </th>
              <th scope="col" className="right">
                {t('panels.terminal.zDiff')}
              </th>
              <th scope="col" className="right">
                <span className="sr-only">{t('common.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shownKinds.map((kind) => {
              const line = data?.terminal.find((item) => item.kind === kind)
              const net = line ? line.paid - line.refunded : 0
              const report = data?.zreports.find((item) => item.kind === kind)
              return (
                <tr key={kind}>
                  <td>
                    <KindBadge kind={kind} />
                  </td>
                  <td className="right">
                    <Money value={net} />
                  </td>
                  <td className="right">
                    {report ? (
                      <Money value={report.zTotal} strong />
                    ) : canCreate ? (
                      <input
                        className="field z-input"
                        inputMode="decimal"
                        aria-label={`${t('panels.terminal.zTotal')}: ${t(`panels.kinds.${kind}`)}`}
                        value={values[kind] ?? ''}
                        onChange={(event) =>
                          setValues((current) => ({ ...current, [kind]: event.target.value }))
                        }
                      />
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="right">
                    <Diff value={report ? report.zTotal - net : null} />
                  </td>
                  <td className="right nowrap">
                    {report ? (
                      manager ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          onClick={() =>
                            setEditing({ report, value: decimalToInput(report.zTotal, 2) })
                          }
                          aria-label={t('panels.terminal.zEdit')}
                          title={t('panels.terminal.zEdit')}
                        >
                          <Pencil aria-hidden="true" />
                        </button>
                      ) : (
                        <span className="badge badge-ok">{t('panels.terminal.zDone')}</span>
                      )
                    ) : canCreate ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => submit(kind)}
                        disabled={save.isPending || !(values[kind] ?? '').trim()}
                      >
                        {t('common.save')}
                      </button>
                    ) : null}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="hint">{t('panels.terminal.zHint')}</div>
      <ReasonModal
        open={editing !== null}
        title={t('panels.terminal.zEdit')}
        confirmLabel={t('common.save')}
        pending={save.isPending}
        canSubmit={editing !== null && parseDecimal(editing.value) !== null}
        error={save.isError ? t(`errors.${toAppError(save.error).code}`) : null}
        onClose={() => setEditing(null)}
        onConfirm={(reason) => {
          const value = editing ? parseDecimal(editing.value) : null
          if (!editing || value === null) return
          save.mutate(
            {
              id: editing.report.id,
              input: {
                day,
                kind: editing.report.kind,
                zTotal: value,
                zCount: editing.report.zCount,
              },
              reason,
            },
            {
              onSuccess: () => {
                toast(t('panels.corrected'))
                setEditing(null)
              },
            },
          )
        }}
      >
        <div className="span2">
          <label className="lbl" htmlFor="z-edit">
            {t('panels.terminal.zTotal')}
          </label>
          <input
            id="z-edit"
            className="field"
            inputMode="decimal"
            value={editing?.value ?? ''}
            onChange={(event) =>
              setEditing((current) => (current ? { ...current, value: event.target.value } : null))
            }
          />
        </div>
      </ReasonModal>
    </div>
  )
}

/** Ega/admin: bankdan tushgan pulni kiritish */
function BankModal({ row, onClose }: { row: TerminalDayRow | null; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveBankArrival()
  const [amount, setAmount] = useState('')
  const [arrivedOn, setArrivedOn] = useState('')
  const [shownFor, setShownFor] = useState<string | null>(null)
  const key = row ? `${row.day}-${row.kind}` : null
  if (row && shownFor !== key) {
    setShownFor(key)
    setAmount(decimalToInput(row.net, 2))
    setArrivedOn(toDateKey(addDays(dateFromKey(row.day), 1)))
  }
  if (!row && shownFor !== null) setShownFor(null)
  const error = validateDecimal(amount, { positive: true, max: 1e13, decimals: 2 })

  return (
    <Modal
      open={row !== null}
      onClose={onClose}
      title={t('panels.terminal.bankTitle')}
      sub={
        row
          ? t('panels.terminal.bankSub', {
              kind: t(`panels.kinds.${row.kind}`),
              day: row.day,
              net: formatNumber(row.net),
            })
          : null
      }
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} data-autofocus>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={save.isPending || Boolean(error) || !arrivedOn}
            onClick={() => {
              const value = parseDecimal(amount)
              if (!row || value === null) return
              save.mutate(
                {
                  id: null,
                  input: {
                    kind: row.kind,
                    salesDay: row.day,
                    arrivedOn,
                    amount: value,
                    note: null,
                  },
                },
                {
                  onSuccess: () => {
                    toast(t('panels.terminal.bankSaved'))
                    onClose()
                  },
                  onError: (err) => toast(t(`errors.${toAppError(err).code}`), true),
                },
              )
            }}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div>
          <label className="lbl" htmlFor="bank-amount">
            {t('panels.terminal.bankAmount')}
          </label>
          <input
            id="bank-amount"
            className="field"
            inputMode="decimal"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
          />
          {error ? <div className="err">{t(`validation.${error}`)}</div> : null}
        </div>
        <div>
          <label className="lbl" htmlFor="bank-day">
            {t('panels.terminal.bankDay')}
          </label>
          <input
            id="bank-day"
            type="date"
            className="field"
            value={arrivedOn}
            min={row?.day}
            onChange={(event) => setArrivedOn(event.target.value)}
          />
        </div>
      </div>
    </Modal>
  )
}

function DaysTab({ manager }: { manager: boolean }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const now = useNow()
  const [range, setRange] = useState<'month' | 'last30' | 'previous'>('last30')
  const todayKey = toDateKey(now)
  const span: Span =
    range === 'month'
      ? { from: monthStartKey(now), to: todayKey }
      : range === 'previous'
        ? {
            from: monthStartKey(now, 1),
            to: toDateKey(addDays(dateFromKey(monthStartKey(now)), -1)),
          }
        : { from: toDateKey(addDays(now, -29)), to: todayKey }
  const days = useTerminalDays(span)
  const bank = useBankArrivals(span)
  const removeBank = useDeleteBankArrival()
  const [bankRow, setBankRow] = useState<TerminalDayRow | null>(null)
  const [voidingBank, setVoidingBank] = useState<BankArrival | null>(null)
  const rows = days.data ?? []
  const total = (pick: (row: TerminalDayRow) => number | null) =>
    rows.reduce((sum, row) => sum + (pick(row) ?? 0), 0)

  return (
    <>
      <div className="card">
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('panels.terminal.daysTitle')}</h2>
            <div className="muted sm">{t('panels.terminal.daysSub')}</div>
          </div>
          <Seg
            label={t('admin.daily.range')}
            value={range}
            onChange={setRange}
            options={[
              { value: 'last30', label: t('admin.daily.ranges.last30') },
              { value: 'month', label: t('admin.daily.ranges.month') },
              { value: 'previous', label: t('admin.daily.ranges.previous') },
            ]}
          />
        </div>
        {days.isPending ? (
          <Skel height={300} />
        ) : days.isError ? (
          <div className="alert">{t(`errors.${toAppError(days.error).code}`)}</div>
        ) : rows.length === 0 ? (
          <div className="empty">{t('panels.terminal.empty')}</div>
        ) : (
          <div className="table-wrap">
            <table className="tbl" style={{ minWidth: 900 }}>
              <thead>
                <tr>
                  <th scope="col">{t('panels.day')}</th>
                  <th scope="col">{t('panels.terminal.kind')}</th>
                  <th scope="col" className="right">
                    {t('panels.terminal.count')}
                  </th>
                  <th scope="col" className="right">
                    {t('panels.terminal.net')}
                  </th>
                  <th scope="col" className="right">
                    {t('panels.terminal.zDiff')}
                  </th>
                  <th scope="col" className="right">
                    {t('panels.terminal.arrived')}
                  </th>
                  <th scope="col" className="right">
                    {t('panels.terminal.commission')}
                  </th>
                  {manager ? (
                    <th scope="col" className="right">
                      <span className="sr-only">{t('common.actions')}</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={`${row.day}-${row.kind}`}>
                    <td className="nowrap">{formatDayMonth(dateFromKey(row.day), language)}</td>
                    <td>
                      <KindBadge kind={row.kind} />
                    </td>
                    <td className="right num">{row.count}</td>
                    <td className="right">
                      <Money value={row.net} strong />
                      {row.refunded > 0 ? (
                        <div className="muted sm num">−{formatNumber(row.refunded)}</div>
                      ) : null}
                    </td>
                    <td className="right">
                      <Diff value={row.zDiff} />
                    </td>
                    <td className="right">
                      <Money value={row.arrived} />
                      {row.arrivedOn ? (
                        <div className="muted sm">
                          {formatDayMonth(dateFromKey(row.arrivedOn), language)}
                        </div>
                      ) : null}
                    </td>
                    <td className="right">
                      {row.commission === null ? (
                        <span className="muted">—</span>
                      ) : (
                        <span className="num">
                          {formatNumber(row.commission)}
                          {row.net > 0 ? (
                            <span className="muted sm">
                              {' '}
                              ({formatNumber((row.commission / row.net) * 100, 2)}%)
                            </span>
                          ) : null}
                        </span>
                      )}
                    </td>
                    {manager ? (
                      <td className="right">
                        {row.arrived === null && row.day < todayKey ? (
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => setBankRow(row)}
                          >
                            <Landmark aria-hidden="true" />
                            {t('panels.terminal.bankAdd')}
                          </button>
                        ) : null}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={2}>
                    {t('reports.table.total')}
                  </th>
                  <td className="right num">{formatNumber(total((row) => row.count))}</td>
                  <td className="right">
                    <Money value={total((row) => row.net)} strong />
                  </td>
                  <td />
                  <td className="right">
                    <Money value={total((row) => row.arrived)} />
                  </td>
                  <td className="right">
                    <Money value={total((row) => row.commission)} />
                  </td>
                  {manager ? <td /> : null}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>

      {(bank.data ?? []).length > 0 ? (
        <div className="card">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('panels.terminal.bankList')}</h2>
              <div className="muted sm">{t('panels.terminal.bankListSub')}</div>
            </div>
          </div>
          <div className="table-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th scope="col">{t('panels.terminal.salesDay')}</th>
                  <th scope="col">{t('panels.terminal.kind')}</th>
                  <th scope="col">{t('panels.terminal.bankDay')}</th>
                  <th scope="col" className="right">
                    {t('panels.terminal.bankAmount')}
                  </th>
                  {manager ? (
                    <th scope="col" className="right">
                      <span className="sr-only">{t('common.actions')}</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {(bank.data ?? []).map((item) => (
                  <tr key={item.id}>
                    <td>{formatDayMonth(dateFromKey(item.salesDay), language)}</td>
                    <td>
                      <KindBadge kind={item.kind} />
                    </td>
                    <td>{formatDayMonth(dateFromKey(item.arrivedOn), language)}</td>
                    <td className="right">
                      <Money value={item.amount} strong />
                    </td>
                    {manager ? (
                      <td className="right">
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          aria-label={t('common.delete')}
                          title={t('common.delete')}
                          disabled={removeBank.isPending}
                          onClick={() => setVoidingBank(item)}
                        >
                          <Trash2 aria-hidden="true" />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
      {manager ? <BankModal row={bankRow} onClose={() => setBankRow(null)} /> : null}
      <ReasonModal
        open={voidingBank !== null}
        title={t('void.title')}
        sub={
          voidingBank
            ? t('void.body', {
                name: `${t(`panels.kinds.${voidingBank.kind}`)}, ${formatNumber(voidingBank.amount)}`,
              })
            : null
        }
        confirmLabel={t('void.confirm')}
        danger
        pending={removeBank.isPending}
        onClose={() => setVoidingBank(null)}
        onConfirm={(reason) =>
          voidingBank &&
          removeBank.mutate(
            { id: voidingBank.id, reason },
            {
              onSuccess: () => {
                setVoidingBank(null)
                toast(t('void.done'))
              },
              onError: (err) => toast(t(`errors.${toAppError(err).code}`), true),
            },
          )
        }
      />
    </>
  )
}

/**
 * Terminal paneli: karta terminallari (Uzcard, Humo) va QR (Click, Payme) orqali kelgan
 * har bir to'lov sana va vaqti bilan saqlanadi; qaytarishlar; kun oxiridagi Z-hisobot;
 * bankdan tushgan pul va komissiya. Kassir va ega ko'radi; tuzatish — faqat ega/admin, sabab bilan.
 */
export function TerminalPage() {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const now = useNow()
  const todayKey = toDateKey(now)
  const manager = can(profile, 'terminal', 'edit')
  const canCreate = can(profile, 'terminal', 'create')
  // Terminalni ulash (kalit, manbalar) — admin panelda (Qurilmalar)
  const canManage = adminItemsFor(profile).some((item) => item.key === 'devices')
  const seesAll = canSeeAll(profile, 'terminal')
  const [tab, setTab] = useState<Tab>(seesAll ? 'flow' : 'payments')
  const [day, setDay] = useState(todayKey)
  const [scans, setScans] = useState<ScanEntry[]>([])
  const isToday = day === todayKey
  const datedTab = tab === 'payments' || tab === 'zreport'

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c2)' } as CSSProperties}>
          <div className="res-ico">
            <CreditCard aria-hidden="true" />
          </div>
          <div>
            <h1>{t('nav.terminal')}</h1>
            <p>{t('panels.terminal.sub')}</p>
          </div>
        </div>
        {datedTab ? (
          <div className="btn-row day-nav">
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setDay(toDateKey(addDays(dateFromKey(day), -1)))}
            >
              {t('panels.prevDay')}
            </button>
            <input
              type="date"
              className="field"
              value={day}
              max={todayKey}
              aria-label={t('panels.day')}
              onChange={(event) => {
                const next = event.target.value
                if (next && next <= todayKey) setDay(next)
              }}
            />
            {!isToday ? (
              <>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setDay(toDateKey(addDays(dateFromKey(day), 1)))}
                >
                  {t('panels.terminal.nextDay')}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setDay(todayKey)}>
                  {t('panels.today')}
                </button>
              </>
            ) : null}
          </div>
        ) : null}
      </div>

      <Tabs<Tab>
        label={t('nav.terminal')}
        value={tab}
        onChange={setTab}
        options={[
          ...(seesAll ? [{ value: 'flow' as const, label: t('panels.terminal.tabs.flow') }] : []),
          { value: 'banks', label: t('panels.terminal.tabs.banks') },
          { value: 'payments', label: t('panels.terminal.tabs.payments') },
          { value: 'receipts', label: t('panels.terminal.tabs.receipts') },
          ...(seesAll ? [{ value: 'check' as const, label: t('panels.terminal.tabs.check') }] : []),
          { value: 'zreport', label: t('panels.terminal.tabs.zreport') },
          { value: 'days', label: t('panels.terminal.tabs.days') },
        ]}
      />
      {canManage ? (
        <div className="btn-row" style={{ justifyContent: 'flex-end', marginTop: -6 }}>
          <Link className="btn btn-sm" to={`${adminPath('devices')}?tab=terminals`}>
            <Settings2 aria-hidden="true" />
            {t('panels.terminal.tabs.connect')}
          </Link>
        </div>
      ) : null}

      {datedTab ? <TerminalHero day={day} /> : null}

      {datedTab && !isToday ? (
        <div className="alert info">
          {t('panels.terminal.pastDay', { date: formatLongDate(dateFromKey(day), language) })}
        </div>
      ) : null}

      {tab === 'flow' && seesAll ? (
        <FlowTab manager={manager} canImport={canCreate} />
      ) : tab === 'banks' ? (
        <BanksTab manager={manager} canCreate={canCreate} />
      ) : tab === 'payments' ? (
        <PaymentsTab
          day={day}
          manager={manager}
          canCreate={canCreate}
          scans={scans}
          setScans={setScans}
          onDay={setDay}
          onZReport={() => setTab('zreport')}
        />
      ) : tab === 'receipts' ? (
        <ReceiptsTab manager={manager} canCreate={canCreate} />
      ) : tab === 'check' && seesAll ? (
        <CheckTab today={todayKey} />
      ) : tab === 'zreport' ? (
        <ZReportTab
          day={day}
          manager={manager}
          canCreate={canCreate && (manager || day >= toDateKey(addDays(now, -1)))}
        />
      ) : (
        <DaysTab manager={manager} />
      )}
    </div>
  )
}
