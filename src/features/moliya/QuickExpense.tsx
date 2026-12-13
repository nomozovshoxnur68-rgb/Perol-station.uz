import { Wallet } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useFinanceCategories } from '@/features/finance/queries'
import { MoneyForm } from './MoneyForm'
import './moliya.css'

/** Kassir panelida: "Xarajat yozish" — xarajatlar bo'limiga o'tmasdan, shu yerning o'zida */
export function QuickExpense() {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const [open, setOpen] = useState(false)
  const allowed = can(profile, 'finance', 'create')
  const categories = useFinanceCategories()
  if (!allowed) return null
  return (
    <>
      <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
        <Wallet aria-hidden="true" />
        {t('money.quickExpense')}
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
