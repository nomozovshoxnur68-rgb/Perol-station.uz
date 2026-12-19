import { Camera, Download, ImageDown, LoaderCircle, Printer } from 'lucide-react'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { toDocumentImage, toReceiptImage } from '@/lib/image'
import { downloadBlob } from '@/lib/xlsx'
import type { TerminalPayment } from '../types'
import { useAttachReceipt, useReadSlip, useReceiptHeader, useReceiptImage } from './queries'
import { receiptFileName, receiptRows } from './receiptDoc'
import { canvasBlob, dataUrlBlob, drawReceipt, printReceipt } from './receiptImage'
import { ReceiptPaper } from './ReceiptPaper'
import type { ReceiptInfo } from './receipts'
import './receipts.css'

/** Bitta chek: qog'oz ko'rinishi va surati yonma-yon; yuklab olish, chop etish, surat biriktirish */
export function ReceiptModal({
  payment,
  info,
  bank,
  canAttach,
  onClose,
}: {
  payment: TerminalPayment | null
  info: ReceiptInfo | null
  /** Bank nomi */
  bank: string | null
  /** Surati yo'q chekka surat biriktira oladimi */
  canAttach: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const header = useReceiptHeader()
  const image = useReceiptImage(payment && info?.hasImage ? payment.id : null)
  const attach = useAttachReceipt()
  const read = useReadSlip()
  const fileRef = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  if (!payment) return null

  const rows = receiptRows({ payment, info, header: header.data ?? null, bank, language, t })
  const name = receiptFileName(payment)
  const photo = image.data ?? null

  async function save() {
    try {
      downloadBlob(await canvasBlob(drawReceipt(rows)), `${name}.png`)
    } catch {
      toast(t('cheques.view.failed'), true)
    }
  }

  function print() {
    try {
      printReceipt(drawReceipt(rows).toDataURL('image/png'))
    } catch {
      toast(t('cheques.view.failed'), true)
    }
  }

  async function attachFile(target: TerminalPayment, file: File | undefined) {
    if (!file) return
    setReading(true)
    try {
      const picture = await toReceiptImage(file)
      // Raqamlarini AI o'qiydi; o'qiy olmasa ham surat baribir saqlanadi
      const result = await read(await toDocumentImage(file)).catch(() => null)
      const slip = result?.ok && result.data.document === 'payment' ? result.data : null
      await attach.mutateAsync({ paymentId: target.id, image: picture, slip })
      const amount = slip?.amount ?? null
      if (amount !== null && Math.abs(amount - target.amount) >= 1) {
        const values = { slip: formatNumber(amount), amount: formatNumber(target.amount) }
        toast(t('cheques.view.mismatch', values), true)
      } else toast(t('cheques.view.attached'))
    } catch (error) {
      toast(t(`errors.${toAppError(error).code}`), true)
    } finally {
      setReading(false)
    }
  }

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={t('cheques.view.title')}
      sub={`${t(`panels.kinds.${payment.kind}`)} · ${formatNumber(payment.amount)} ${t('common.currency')} · ${formatDateTime(new Date(payment.paidAt), language)}`}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.close')}
          </button>
          <button type="button" className="btn rc-print" onClick={print}>
            <Printer aria-hidden="true" />
            {t('cheques.view.print')}
          </button>
          <button type="button" className="btn btn-primary" onClick={() => void save()}>
            <Download aria-hidden="true" />
            {t('cheques.view.download')}
          </button>
        </>
      }
    >
      <div className="rc-view">
        <div className="rc-view-paper">
          {header.isPending ? (
            <Skel height={420} />
          ) : (
            <ReceiptPaper rows={rows} label={t('cheques.view.title')} />
          )}
        </div>
        <div className="rc-view-photo">
          <div className="rc-view-head">
            <strong>{t('cheques.view.photo')}</strong>
            {photo ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => downloadBlob(dataUrlBlob(photo), `${name}_surat.jpg`)}
              >
                <ImageDown aria-hidden="true" />
                {t('cheques.view.downloadPhoto')}
              </button>
            ) : null}
          </div>
          {info?.hasImage && image.isPending ? (
            <Skel height={320} />
          ) : image.isError ? (
            <div className="alert">{t(`errors.${toAppError(image.error).code}`)}</div>
          ) : photo ? (
            <img src={photo} alt={t('cheques.view.photoAlt')} />
          ) : (
            <div className="rc-nophoto">
              <Camera aria-hidden="true" />
              <p className="muted sm">{t('cheques.view.noPhoto')}</p>
              {canAttach ? (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={reading}
                  onClick={() => fileRef.current?.click()}
                >
                  {reading ? (
                    <LoaderCircle className="animate-spin" aria-hidden="true" />
                  ) : (
                    <Camera aria-hidden="true" />
                  )}
                  {t(reading ? 'cheques.scan.reading' : 'cheques.view.attach')}
                </button>
              ) : null}
            </div>
          )}
          {info && info.confidence !== null ? (
            <p className="muted sm">{t('cheques.view.confidence', { n: info.confidence })}</p>
          ) : null}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            hidden
            onChange={(event) => {
              void attachFile(payment, event.target.files?.[0])
              event.target.value = ''
            }}
          />
        </div>
      </div>
    </Modal>
  )
}
