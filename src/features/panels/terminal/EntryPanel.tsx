import { Camera, Pencil, ReceiptText, Trash2 } from 'lucide-react'
import { useState, type Dispatch, type SetStateAction } from 'react'
import { useTranslation } from 'react-i18next'
import { Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useLanguage } from '@/i18n/useLanguage'
import { addDays, formatDateTime, formatTime, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { Money, ReasonModal } from '../components/shared'
import { useDeletePayment, useTerminalPayments, type Span } from '../queries'
import type { TerminalPayment } from '../types'
import { EditPaymentModal } from './EditPaymentModal'
import { KindName } from './FlowParts'
import { PaymentForm } from './PaymentForm'
import { useReceipts, useTerminalBanks } from './queries'
import { isLate } from './receiptDoc'
import { ReceiptModal } from './ReceiptModal'
import { canEnterDay } from './receipts'
import { ReceiptScanner } from './ReceiptScanner'
import type { ScanEntry } from './ScanItem'
import type { Scope } from './scope'
import { useScopeName } from './useScopeName'
import { ZReportCard } from './ZReportCard'

/**
 * Kiritish: bir kunning to'lovlari — forma, chek surati, ro'yxat va kun oxiridagi Z-hisobot.
 * Bitta karta tanlangan bo'lsa, forma shu kartaga tayyor turadi va ro'yxatda faqat u ko'rinadi.
 */
export function EntryPanel({
  day,
  scope,
  manager,
  canCreate,
  scans,
  setScans,
  onDay,
}: {
  day: string
  scope: Scope
  manager: boolean
  canCreate: boolean
  /** Suratga olingan cheklar navbati (bo'lim almashsa ham saqlanadi) */
  scans: readonly ScanEntry[]
  setScans: Dispatch<SetStateAction<ScanEntry[]>>
  onDay: (day: string) => void
}) {
  const { t } = useTranslation()
  const name = useScopeName()
  const toast = useToast()
  const span: Span = { from: day, to: day }
  const payments = useTerminalPayments(span)
  const remove = useDeletePayment()
  const [editing, setEditing] = useState<TerminalPayment | null>(null)
  const [deleting, setDeleting] = useState<TerminalPayment | null>(null)
  const now = useNow()
  const today = toDateKey(now)
  const banks = useTerminalBanks({ from: today, to: today }).data?.banks ?? []
  const bankName = (id: string | null) => banks.find((bank) => bank.id === id)?.name ?? null

  // Ochilgan chek boshqa kunniki bo'lishi mumkin (eski chek suratdan yozilgan)
  const [opened, setOpened] = useState<{ id: string; day: string } | null>(null)
  const openSpan: Span = opened ? { from: opened.day, to: opened.day } : span
  const openPayments = useTerminalPayments(openSpan)
  const receipts = useReceipts(span)
  const openReceipts = useReceipts(openSpan)
  const openRow = opened ? openPayments.data?.find((row) => row.id === opened.id) : undefined

  const rows = (payments.data ?? []).filter((row) => scope === null || row.kind === scope)
  const net = rows.reduce((sum, row) => sum + (row.isRefund ? -row.amount : row.amount), 0)
  const enterable = canEnterDay(day, now, manager)

  return (
    <>
      {canCreate && !enterable ? (
        <div className="alert warn">{t('panels.terminal.when.cashierOld')}</div>
      ) : null}
      {canCreate ? (
        <div className={enterable ? 'pay-entry' : 'pay-entry one'}>
          {enterable ? (
            <PaymentForm
              key={scope ?? 'all'}
              day={day}
              preset={scope}
              manager={manager}
              onDay={onDay}
            />
          ) : null}
          <ReceiptScanner
            items={scans}
            setItems={setScans}
            manager={manager}
            onOpen={(id, openDay) => setOpened({ id, day: openDay })}
            onZReport={() =>
              document.getElementById('z-hisobot')?.scrollIntoView({ block: 'start' })
            }
          />
        </div>
      ) : null}

      <div className="card">
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('panels.terminal.listTitle')}</h2>
            <div className="muted sm">{t('panels.terminal.listSub')}</div>
          </div>
          {rows.length > 0 ? (
            <div className="pc-total">
              <span>{t('panels.terminal.dayNet')}</span>
              <strong className="num">
                {formatNumber(net)} <small>{t('common.currency')}</small>
              </strong>
            </div>
          ) : null}
        </div>
        {payments.isPending ? (
          <Skel height={160} />
        ) : payments.isError ? (
          <div className="alert">{t(`errors.${toAppError(payments.error).code}`)}</div>
        ) : rows.length === 0 ? (
          <div className="empty">
            {scope === null
              ? t('panels.terminal.empty')
              : t('panels.terminal.days.emptyKind', { kind: name(scope) })}
          </div>
        ) : (
          <PaymentsTable
            rows={rows}
            manager={manager}
            bankName={bankName}
            hasPhoto={(id) => receipts.data?.get(id)?.hasImage === true}
            onOpen={(id) => setOpened({ id, day })}
            onEdit={setEditing}
            onDelete={setDeleting}
          />
        )}
      </div>

      <div id="z-hisobot">
        <ZReportCard
          day={day}
          scope={scope}
          manager={manager}
          canCreate={canCreate && (manager || day >= toDateKey(addDays(now, -1)))}
        />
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

/** Kunning kassaga kiritilgan to'lovlari */
function PaymentsTable({
  rows,
  manager,
  bankName,
  hasPhoto,
  onOpen,
  onEdit,
  onDelete,
}: {
  rows: readonly TerminalPayment[]
  manager: boolean
  bankName: (id: string | null) => string | null
  hasPhoto: (id: string) => boolean
  onOpen: (id: string) => void
  onEdit: (row: TerminalPayment) => void
  onDelete: (row: TerminalPayment) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  return (
    <div className="table-wrap">
      <table className="tbl" style={{ minWidth: 760 }}>
        <thead>
          <tr>
            <th scope="col">{t('panels.terminal.time')}</th>
            <th scope="col">{t('panels.terminal.auto.card')}</th>
            <th scope="col">{t('banks.cols.bank')}</th>
            <th scope="col" className="right">
              {t('panels.terminal.amount')}
            </th>
            <th scope="col">{t('panels.terminal.receipt')}</th>
            <th scope="col">{t('panels.kassa.columns.by')}</th>
            <th scope="col" className="right">
              <span className="sr-only">{t('common.actions')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td className="nowrap num">{formatTime(new Date(row.paidAt))}</td>
              <td>
                <span className="tm-tags">
                  <KindName kind={row.kind} />
                  {row.isRefund ? (
                    <span className="badge badge-bad">{t('panels.terminal.refundBadge')}</span>
                  ) : null}
                  {row.editReason ? (
                    <span className="badge badge-warn" title={row.editReason}>
                      {t('panels.corrected')}
                    </span>
                  ) : null}
                  {isLate(row) && row.createdAt ? (
                    <span
                      className="badge badge-warn"
                      title={formatDateTime(new Date(row.createdAt), language)}
                    >
                      {t('cheques.late')}
                    </span>
                  ) : null}
                </span>
              </td>
              <td className="sm">{bankName(row.bankId) ?? '—'}</td>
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
              <td className="right nowrap">
                <button
                  type="button"
                  className="btn btn-sm btn-icon"
                  onClick={() => onOpen(row.id)}
                  aria-label={t(hasPhoto(row.id) ? 'cheques.hasPhoto' : 'cheques.open')}
                  title={t(hasPhoto(row.id) ? 'cheques.hasPhoto' : 'cheques.open')}
                >
                  {hasPhoto(row.id) ? (
                    <Camera aria-hidden="true" />
                  ) : (
                    <ReceiptText aria-hidden="true" />
                  )}
                </button>
                {manager ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-sm btn-icon"
                      onClick={() => onEdit(row)}
                      aria-label={t('panels.terminal.editTitle')}
                      title={t('panels.terminal.editTitle')}
                    >
                      <Pencil aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-icon"
                      onClick={() => onDelete(row)}
                      aria-label={t('panels.terminal.deleteTitle')}
                      title={t('panels.terminal.deleteTitle')}
                    >
                      <Trash2 aria-hidden="true" />
                    </button>
                  </>
                ) : null}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
