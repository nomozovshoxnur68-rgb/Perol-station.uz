import { useTranslation } from 'react-i18next'
import { useToast } from '@/features/admin/toast'
import { useLanguage } from '@/i18n/useLanguage'
import { formatTime } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatQuantity, type FuelUnit } from '@/lib/format'
import { ReasonModal } from '../components/shared'
import { useRemoveDailySale } from '../queries'
import type { DailyRow } from '../types'

export interface RemoveTarget {
  row: DailyRow
  pumpName: string | null
  unit: FuelUnit
}

/**
 * Administrator / Rahbar: noto'g'ri qo'shilgan kunlik yozuvni sabab bilan o'chiradi.
 * Sotuvi bekor qilinadi (o'chirilmaydi — "Nazorat"da ko'rinadi), sabab jurnalda qoladi.
 */
export function RemoveEntryModal({
  target,
  onClose,
}: {
  target: RemoveTarget | null
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const remove = useRemoveDailySale()
  const row = target?.row
  return (
    <ReasonModal
      open={target !== null}
      title={t('panels.kunlik.remove.title')}
      sub={
        row && target
          ? t('panels.kunlik.remove.sub', {
              pump: target.pumpName ?? t('panels.kunlik.counter.noPump'),
              time: formatTime(new Date(row.soldAt)),
              quantity: formatQuantity(row.quantity ?? 0, target.unit, language),
              amount: formatNumber(row.amount ?? 0),
            })
          : null
      }
      confirmLabel={t('common.delete')}
      danger
      pending={remove.isPending}
      error={remove.isError ? t(`errors.${toAppError(remove.error).code}`) : null}
      onClose={() => {
        remove.reset()
        onClose()
      }}
      onConfirm={(reason) => {
        if (!row) return
        remove.mutate(
          { id: row.id, reason },
          {
            onSuccess: () => {
              toast(t('panels.kunlik.remove.done'))
              onClose()
            },
          },
        )
      }}
    />
  )
}
