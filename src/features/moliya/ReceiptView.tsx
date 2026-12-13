import { LoaderCircle } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Modal } from '@/features/admin/kit'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useExpenseReceipt } from './queries'
import type { MoneyEntry } from './types'

/** Xarajatning chek / o'tkazma rasmi va asosiy ma'lumotlari */
export function ReceiptView({
  entry,
  category,
  onClose,
}: {
  entry: MoneyEntry | null
  category: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const image = useExpenseReceipt(entry?.id ?? null)
  if (!entry) return null
  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={t('money.photo.viewTitle')}
      sub={`${category} · ${formatNumber(entry.amount)} ${t('panels.som')}`}
      footer={
        <button type="button" className="btn" onClick={onClose}>
          {t('common.close')}
        </button>
      }
    >
      <div className="ml-receipt-view">
        <div className="ml-receipt-img">
          {image.isPending ? (
            <LoaderCircle className="animate-spin" aria-hidden="true" />
          ) : image.isError ? (
            <div className="alert">{t(`errors.${toAppError(image.error).code}`)}</div>
          ) : image.data ? (
            <a href={image.data} target="_blank" rel="noreferrer">
              <img src={image.data} alt={t('money.photo.alt')} />
            </a>
          ) : (
            <p className="muted">{t('money.photo.missing')}</p>
          )}
        </div>
        <dl className="ml-receipt-facts">
          <dt>{t('money.form.recipient')}</dt>
          <dd>{entry.recipient ?? entry.employee ?? '—'}</dd>
          <dt>{t('money.form.method')}</dt>
          <dd>{t(`paymentMethods.${entry.method}`)}</dd>
          <dt>{t('money.form.time')}</dt>
          <dd className="num">{formatDateTime(new Date(entry.at), language)}</dd>
          <dt>{t('money.col.author')}</dt>
          <dd>{entry.author ?? '—'}</dd>
          {entry.description ? (
            <>
              <dt>{t('money.form.description')}</dt>
              <dd>{entry.description}</dd>
            </>
          ) : null}
        </dl>
      </div>
    </Modal>
  )
}
