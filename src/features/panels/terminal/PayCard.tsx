import { Nfc, QrCode } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'
import type { TerminalKind } from '../types'
import './payCard.css'

/** Telefon orqali (QR) to'lovlar: kartada chip o'rniga QR belgisi */
const QR_KINDS: readonly TerminalKind[] = ['click', 'payme', 'uzum']

/** Haqiqiy kartadagi oltin chip */
function Chip() {
  return (
    <svg className="pc-chip" viewBox="0 0 44 32" aria-hidden="true">
      <rect x="0.5" y="0.5" width="43" height="31" rx="6" fill="#e3c070" stroke="#a8843a" />
      <path
        d="M0 11h14v10H0M44 11H30v10h14M14 11V1M30 11V1M14 21v10M30 21v10M14 16h16"
        fill="none"
        stroke="#a8843a"
        strokeWidth="1.4"
      />
    </svg>
  )
}

/**
 * Haqiqiy kartaga o'xshash karta: bank nomi, chip, karta turi va shu karta turidan tushgan pul.
 * Nisbati ham haqiqiy kartaniki (85,6 × 54 mm). Ranglar ikkala mavzuda bir xil — payCard.css.
 */
export function PayCard({
  kind,
  bank,
  amount,
  count,
  refunded = 0,
}: {
  kind: TerminalKind
  /** Bank nomi; null — bank tanlanmagan */
  bank: string | null
  /** Sof tushum: to'langan − qaytarilgan */
  amount: number
  count: number
  refunded?: number
}) {
  const { t } = useTranslation()
  const qr = QR_KINDS.includes(kind)
  return (
    <article
      className={cn('pc', `pc-${kind}`)}
      aria-label={`${bank ? `${bank}, ` : ''}${t(`panels.kinds.${kind}`)}`}
    >
      <div className="pc-face">
        <div className="pc-top">
          <span className="pc-bank">{bank ?? t('banks.noBank')}</span>
          {qr ? <QrCode aria-hidden="true" /> : <Nfc aria-hidden="true" />}
        </div>
        {qr ? <span className="pc-chip" /> : <Chip />}
        <div className="pc-sum num">
          {amount < 0 ? '−' : ''}
          {formatNumber(Math.abs(amount))}
          <small>{t('common.currency')}</small>
        </div>
        <div className="pc-foot">
          <span className="pc-count">
            {t('panels.terminal.countN', { n: count })}
            {refunded > 0 ? (
              <span className="pc-refund">
                {t('panels.terminal.refundedN', { amount: formatNumber(refunded) })}
              </span>
            ) : null}
          </span>
          <span className="pc-mark" aria-hidden="true">
            {kind === 'mastercard' ? (
              <span className="pc-rings">
                <i />
                <i />
              </span>
            ) : null}
            <span className="pc-name">{t(`panels.kinds.${kind}`)}</span>
          </span>
        </div>
      </div>
    </article>
  )
}
