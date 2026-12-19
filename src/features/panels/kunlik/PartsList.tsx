import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { formatNumber, formatQuantity, type FuelUnit } from '@/lib/format'

/** Narx bo'yicha qismlar: "150,5 L × 4 000 = 602 000" — har narx alohida qatorda */
export function PartsList({
  parts,
  unit,
}: {
  parts: readonly { price: number; quantity: number; amount: number; estimate: boolean }[]
  unit: FuelUnit
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  if (parts.length < 2) return null
  return (
    <ul className="ks-parts">
      {parts.map((part, index) => (
        <li key={index}>
          <span className="num">
            {formatQuantity(part.quantity, unit, language)} × {formatNumber(part.price, 2)}
            {part.estimate ? (
              <span className="muted"> · {t('panels.kunlik.price.estimated')}</span>
            ) : null}
          </span>
          <b className="num">{formatNumber(part.amount)}</b>
        </li>
      ))}
    </ul>
  )
}
