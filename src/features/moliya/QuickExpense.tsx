import { Plus, Wallet } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useFinanceCategories } from '@/features/finance/queries'
import { MoneyForm } from './MoneyForm'
import './moliya.css'

/** Kunlik sotuvda: "Xarajat yozish" — xarajatlar bo'limiga o'tmasdan, shu yerning o'zida */
export function QuickExpense({
  label,
  className = 'btn btn-sm',
  plus = false,
}: {
  /** Tugma matni (bo'lmasa — "Xarajat yozish") */
  label?: string
  className?: string
  /** Belgi: + (Kunlik sotuvdagi "+ Xarajat") yoki hamyon */
  plus?: boolean
} = {}) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const [open, setOpen] = useState(false)
  const allowed = can(profile, 'finance', 'create')
  const categories = useFinanceCategories()
  if (!allowed) return null
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {plus ? <Plus aria-hidden="true" /> : <Wallet aria-hidden="true" />}
        {label ?? t('money.quickExpense')}
      </button>
      {open ? (
        <MoneyForm
          kind="expense"
          entry={null}
          categories={(categories.data ?? []).filter((item) => item.type === 'expense')}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  )
}
