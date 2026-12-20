import { Camera, FileSpreadsheet, ReceiptText, Search } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Skel, Switch } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { dateFromKey, formatDayMonth, formatTime, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useDebouncedValue } from '@/lib/useDebouncedValue'
import { useNow } from '@/lib/useNow'
import { KIND_COLOR } from '../kindColors'
import { PAYMENTS_MAX } from '../api'
import { useTerminalPayments, type Span } from '../queries'
import type { TerminalPayment } from '../types'
import { useReceipts, useTerminalBanks } from './queries'
import { dotDate, isLate } from './receiptDoc'
import { ReceiptModal } from './ReceiptModal'
import { matchesReceipt, type ReceiptInfo } from './receipts'
import type { Scope } from './scope'
import './receipts.css'

/** Bir yo'la shuncha chek chiziladi */
const PAGE = 48

/**
 * Cheklar ombori: har bir terminal to'lovining cheki. Izlash, ochish, yuklab olish.
 * Surati bori ham, terminal yuborgani ham, qo'lda yozilgani ham shu yerda. Davr va karta turi
 * sahifa tepasida tanlanadi.
 */
export function ReceiptsTab({
  span,
  scope,
  manager,
  canCreate,
}: {
  span: Span
  scope: Scope
  manager: boolean
  canCreate: boolean
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const today = toDateKey(useNow())
  const [photoOnly, setPhotoOnly] = useState(false)
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [openId, setOpenId] = useState<string | null>(null)
  const [exporting, setExporting] = useState(false)
  const query = useDebouncedValue(search.trim(), 250)

  const payments = useTerminalPayments(span)
  const receipts = useReceipts(span)
  const banks = useTerminalBanks({ from: today, to: today }).data?.banks ?? []
  const bankName = (id: string | null) => banks.find((bank) => bank.id === id)?.name ?? null
  const infoOf = (payment: TerminalPayment): ReceiptInfo | null =>
    receipts.data?.get(payment.id) ?? null

  const all = payments.data ?? []
  const rows = all.filter(
    (payment) =>
      (scope === null || payment.kind === scope) &&
      (!photoOnly || infoOf(payment)?.hasImage === true) &&
      matchesReceipt(payment, infoOf(payment), query),
  )
  const photos = rows.filter((payment) => infoOf(payment)?.hasImage).length
  const net = rows.reduce((sum, row) => sum + (row.isRefund ? -row.amount : row.amount), 0)
  const open = all.find((payment) => payment.id === openId) ?? null

  async function exportExcel() {
    setExporting(true)
    try {
      const { exportXlsx } = await import('@/lib/xlsx')
      await exportXlsx(`cheklar_${span.from}_${span.to}.xlsx`, [
        {
          name: t('cheques.title'),
          columns: [
            { header: t('cheques.paper.date'), width: 12 },
            { header: t('cheques.paper.time'), width: 8 },
            { header: t('cheques.paper.bank'), width: 20 },
            { header: t('cheques.paper.card'), width: 14 },
            { header: t('panels.terminal.amount'), width: 16, numFmt: '#,##0' },
            { header: t('cheques.paper.receiptNo'), width: 16 },
            { header: 'RRN', width: 18 },
            { header: t('cheques.paper.cashier'), width: 24 },
            { header: t('cheques.paper.source'), width: 22 },
          ],
          rows: rows.map((row) => [
            dotDate(row.paidAt),
            formatTime(new Date(row.paidAt)),
            bankName(row.bankId),
            t(`panels.kinds.${row.kind}`),
            row.isRefund ? -row.amount : row.amount,
            row.receiptNo,
            infoOf(row)?.rrn ?? null,
            row.createdByName,
            t(`cheques.source.${infoOf(row)?.source ?? 'typed'}`),
          ]),
        },
      ])
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="card rc">
      <div className="section-head">
        <div>
          <h2 className="section-title">
            <ReceiptText aria-hidden="true" />
            {t('cheques.title')}
          </h2>
          <div className="muted sm">{t('cheques.sub')}</div>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          disabled={exporting || rows.length === 0}
          onClick={() => void exportExcel()}
        >
          <FileSpreadsheet aria-hidden="true" />
          {t('cheques.export')}
        </button>
      </div>

      <div className="rc-tools">
        <label className="rc-search">
          <Search aria-hidden="true" />
          <input
            type="search"
            className="field"
            placeholder={t('cheques.filter.search')}
            aria-label={t('cheques.filter.search')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <div className="rc-only">
          <Switch
            checked={photoOnly}
            onChange={setPhotoOnly}
            label={t('cheques.filter.photoOnly')}
          />
          <span>{t('cheques.filter.photoOnly')}</span>
        </div>
      </div>

      {payments.isPending ? (
        <Skel height={300} />
      ) : payments.isError || receipts.isError ? (
        <div className="alert">
          {t(`errors.${toAppError(payments.error ?? receipts.error).code}`)}
        </div>
      ) : rows.length === 0 ? (
        <div className="empty">{t(all.length === 0 ? 'cheques.empty' : 'cheques.notFound')}</div>
      ) : (
        <>
          <div className="rc-sum" role="status">
            <strong>{t('cheques.count', { n: formatNumber(rows.length) })}</strong>
            <span className="num">
              {formatNumber(net)} {t('common.currency')}
            </span>
            <span>{t('cheques.photos', { n: formatNumber(photos) })}</span>
            {all.length >= PAYMENTS_MAX ? (
              <span className="warn-text">{t('cheques.tooMany')}</span>
            ) : null}
          </div>
          <ul className="rc-grid">
            {rows.slice(0, limit).map((payment) => {
              const info = infoOf(payment)
              const number = payment.receiptNo ?? info?.rrn ?? null
              return (
                <li key={payment.id}>
                  <button
                    type="button"
                    className={cn('rc-mini', payment.isRefund && 'refund')}
                    style={{ '--k': KIND_COLOR[payment.kind] } as CSSProperties}
                    onClick={() => setOpenId(payment.id)}
                  >
                    <span className="rc-mini-top">
                      <strong>{t(`panels.kinds.${payment.kind}`)}</strong>
                      {info?.hasImage ? (
                        <Camera role="img" aria-label={t('cheques.hasPhoto')} />
                      ) : null}
                    </span>
                    <span className="rc-mini-sum num">
                      {payment.isRefund ? '−' : ''}
                      {formatNumber(payment.amount)}
                    </span>
                    <span className="rc-mini-row">
                      <span>
                        {formatDayMonth(dateFromKey(toDateKey(new Date(payment.paidAt))), language)}
                      </span>
                      <span className="num">{formatTime(new Date(payment.paidAt))}</span>
                    </span>
                    <span className="rc-mini-row soft">
                      <span>{bankName(payment.bankId) ?? t('banks.noBank')}</span>
                      {info?.cardLast4 ? <span className="num">•• {info.cardLast4}</span> : null}
                    </span>
                    <span className="rc-mini-no num">{number ? `№ ${number}` : '—'}</span>
                    {payment.isRefund || isLate(payment) ? (
                      <span className="rc-mini-tags">
                        {payment.isRefund ? (
                          <i className="bad">{t('panels.terminal.refundBadge')}</i>
                        ) : null}
                        {isLate(payment) ? <i>{t('cheques.late')}</i> : null}
                      </span>
                    ) : null}
                  </button>
                </li>
              )
            })}
          </ul>
          {rows.length > limit ? (
            <div className="rc-more">
              <button
                type="button"
                className="btn"
                onClick={() => setLimit((value) => value + PAGE)}
              >
                {t('cheques.more', { n: formatNumber(rows.length - limit) })}
              </button>
            </div>
          ) : null}
        </>
      )}

      <ReceiptModal
        key={open?.id ?? 'none'}
        payment={open}
        info={open ? infoOf(open) : null}
        bank={open ? bankName(open.bankId) : null}
        canAttach={canCreate && (manager || open?.isOwn === true)}
        onClose={() => setOpenId(null)}
      />
    </div>
  )
}
