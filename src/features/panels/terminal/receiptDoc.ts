import type { TFunction } from 'i18next'
import type { Language } from '@/lib/language'
import { formatTime, toDateKey } from '@/lib/dates'
import { formatNumber } from '@/lib/format'
import type { TerminalPayment } from '../types'
import type { ReceiptHeader, ReceiptInfo } from './receipts'

/**
 * Chekning mazmuni — bitta joyda. Uni ekrandagi qog'oz (ReceiptPaper.tsx) ham, yuklab olinadigan
 * rasm (receiptImage.ts) ham shu qatorlardan chizadi, shuning uchun ikkalasi doim bir xil.
 */
export type ReceiptRow =
  | { type: 'title'; text: string }
  | { type: 'center'; text: string; small?: boolean }
  | { type: 'rule' }
  | { type: 'pair'; label: string; value: string }
  | { type: 'total'; label: string; value: string }
  | { type: 'stamp'; text: string; refund: boolean }

/** 19.12.2026 (Toshkent kuni) */
export function dotDate(iso: string): string {
  const [year, month, day] = toDateKey(new Date(iso)).split('-')
  return `${day}.${month}.${year}`
}

/** To'lov kunidan keyin kiritilganmi (eski chek) */
export function isLate(payment: TerminalPayment): boolean {
  return (
    payment.createdAt !== null &&
    toDateKey(new Date(payment.createdAt)) > toDateKey(new Date(payment.paidAt))
  )
}

export function receiptRows({
  payment,
  info,
  header,
  bank,
  language,
  t,
}: {
  payment: TerminalPayment
  info: ReceiptInfo | null
  header: ReceiptHeader | null
  bank: string | null
  language: Language
  t: TFunction
}): ReceiptRow[] {
  const rows: ReceiptRow[] = []
  const pair = (label: string, value: string | null | undefined) => {
    if (value) rows.push({ type: 'pair', label, value })
  }
  const branch = header?.branch[language] ?? ''
  rows.push({ type: 'title', text: header?.station || branch || t('cheques.paper.station') })
  if (branch && branch !== header?.station) rows.push({ type: 'center', text: branch })
  const address = header?.address[language]
  if (address) rows.push({ type: 'center', text: address, small: true })
  if (header?.taxId) {
    rows.push({
      type: 'center',
      text: t('cheques.paper.taxId', { value: header.taxId }),
      small: true,
    })
  }
  if (header?.phone) rows.push({ type: 'center', text: header.phone, small: true })
  rows.push({ type: 'rule' })
  rows.push({
    type: 'center',
    text: t(payment.isRefund ? 'cheques.paper.refundTitle' : 'cheques.paper.payTitle'),
  })
  pair(t('cheques.paper.date'), dotDate(payment.paidAt))
  pair(t('cheques.paper.time'), formatTime(new Date(payment.paidAt)))
  pair(t('cheques.paper.receiptNo'), payment.receiptNo)
  pair(t('cheques.paper.terminal'), info?.terminalNo)
  pair(t('cheques.paper.bank'), bank)
  pair(t('cheques.paper.merchant'), info?.merchant)
  rows.push({ type: 'rule' })
  pair(
    t('cheques.paper.card'),
    `${t(`panels.kinds.${payment.kind}`).toUpperCase()}${info?.cardLast4 ? ` •••• ${info.cardLast4}` : ''}`,
  )
  rows.push({
    type: 'total',
    label: t('cheques.paper.total'),
    value: `${payment.isRefund ? '−' : ''}${formatNumber(payment.amount)} ${t('common.currency')}`,
  })
  rows.push({
    type: 'stamp',
    text: t(payment.isRefund ? 'cheques.paper.refunded' : 'cheques.paper.accepted'),
    refund: payment.isRefund,
  })
  pair('RRN', info?.rrn)
  pair(t('cheques.paper.authCode'), info?.authCode)
  rows.push({ type: 'rule' })
  pair(t('cheques.paper.cashier'), payment.createdByName)
  if (payment.createdAt && isLate(payment)) {
    pair(
      t('cheques.paper.entered'),
      `${dotDate(payment.createdAt)} ${formatTime(new Date(payment.createdAt))}`,
    )
  }
  pair(t('cheques.paper.source'), t(`cheques.source.${info?.source ?? 'typed'}`))
  pair(t('panels.reason.short'), payment.editReason)
  rows.push({ type: 'rule' })
  rows.push({ type: 'center', text: t('cheques.paper.copy'), small: true })
  return rows
}

/** Yuklab olinadigan fayl nomi: chek_2026-12-19_14-05_uzcard_250000 */
export function receiptFileName(payment: TerminalPayment): string {
  const at = new Date(payment.paidAt)
  return `chek_${toDateKey(at)}_${formatTime(at).replace(':', '-')}_${payment.kind}_${Math.round(payment.amount)}`
}
