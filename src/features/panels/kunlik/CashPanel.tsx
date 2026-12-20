import { ArrowRight, EyeOff, Plus, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { panelPath } from '@/app/navigation'
import { Modal } from '@/features/admin/kit'
import { can, canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { QuickExpense } from '@/features/moliya/QuickExpense'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { KindBadge, Money } from '../components/shared'
import { PaymentForm } from '../terminal/PaymentForm'
import { canEnterDay } from '../terminal/receipts'
import type { KunlikDay } from '../types'
import { cashBreakdown, type CashLine } from './calc'

/**
 * "Kassa hisobi": Jami sotuv − Terminal − Xarajatlar (− nasiya + naqd qaytgan qarz) = Kassada naqd.
 * Natijani server hisoblaydi (cash_in_till); kassir uchun ko'r sanoq — summa yopiq.
 * Bugungi kunda tez tugmalar: "+ Terminal" va "+ Xarajat".
 */
export function CashPanel({ data, isPast }: { data: KunlikDay; isPast: boolean }) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const now = useNow()
  const [terminalOpen, setTerminalOpen] = useState(false)
  const { lines, cash } = cashBreakdown(data)
  // Terminal cheki keyin ham kiritiladi: kassir — kechagi kunga, ega/admin — istalgan kunga
  const manager = can(profile, 'terminal', 'edit')
  const canTerminal = can(profile, 'terminal', 'create') && canEnterDay(data.day, now, manager)
  const canExpense = !isPast && can(profile, 'finance', 'create')
  const zMissing = data.terminal.filter(
    (line) => !data.zreports.some((report) => report.kind === line.kind),
  )

  const addButton = (line: CashLine) => {
    if (line.key === 'terminal' && canTerminal) {
      return (
        <button
          type="button"
          className="btn btn-sm ks-cash-add"
          onClick={() => setTerminalOpen(true)}
        >
          <Plus aria-hidden="true" />
          {t('panels.kunlik.cash.addTerminal')}
        </button>
      )
    }
    if (line.key === 'expenses' && canExpense) {
      return (
        <QuickExpense
          className="btn btn-sm ks-cash-add"
          label={t('panels.kunlik.cash.addExpense')}
          plus
        />
      )
    }
    return <span />
  }

  return (
    <div className="card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('panels.kunlik.cash.title')}</h2>
          <div className="muted sm">{t('panels.kunlik.cash.sub')}</div>
        </div>
        {canAccess(profile, 'terminal') ? (
          <Link
            className="btn btn-sm btn-icon"
            to={panelPath('terminal', data.day)}
            aria-label={t('nav.terminal')}
            title={t('nav.terminal')}
          >
            <ArrowRight aria-hidden="true" />
          </Link>
        ) : null}
      </div>

      <div className="ks-cash-rows">
        {lines.map((line) => (
          <div key={line.key} className="ks-cash-row">
            <span className="ks-cash-label">
              <span className={`ks-sign ${line.sign < 0 ? 'minus' : 'plus'}`} aria-hidden="true">
                {line.sign < 0 ? '−' : '+'}
              </span>
              {t(`panels.kunlik.cash.${line.key}`)}
            </span>
            {addButton(line)}
            <span className="ks-cash-value">
              {line.value === 0 ? '0' : <Money value={line.value} />}
            </span>
          </div>
        ))}
      </div>

      {cash === null ? (
        <div className="ks-cash-result is-blind">
          <small>{t('panels.kunlik.cash.result')}</small>
          <strong>
            <EyeOff aria-hidden="true" /> {t('panels.kassa.blindShort')}
          </strong>
        </div>
      ) : (
        <div className={cn('ks-cash-result', cash < 0 && 'is-negative')}>
          <small>{t('panels.kunlik.cash.result')}</small>
          <strong className="num">
            {cash < 0 ? '−' : ''}
            {formatNumber(Math.abs(cash))} <small>{t('panels.som')}</small>
          </strong>
        </div>
      )}

      {cash === null ? (
        <div className="alert info" style={{ marginTop: 10 }}>
          {t('panels.kassa.blindHint')}
        </div>
      ) : cash < 0 ? (
        <div className="alert" style={{ marginTop: 10 }}>
          <TriangleAlert aria-hidden="true" /> {t('panels.kunlik.cash.negative')}
        </div>
      ) : null}

      {data.terminal.length > 0 ? (
        <div className="kind-lines" style={{ marginTop: 12 }}>
          {data.terminal.map((line) => (
            <div key={line.kind}>
              <KindBadge kind={line.kind} />
              <span className="muted sm">{t('panels.terminal.countN', { n: line.count })}</span>
              <Money value={line.paid - line.refunded} />
            </div>
          ))}
        </div>
      ) : null}

      <div className="ks-cash-foot">
        {data.expenses.other > 0 ? (
          <div>
            {t('panels.kunlik.cash.otherExpenses', { amount: formatNumber(data.expenses.other) })}
          </div>
        ) : null}
        {data.credit.backCard > 0 ? (
          <div>
            {t('panels.kassa.creditCardNote', { amount: formatNumber(data.credit.backCard) })}
          </div>
        ) : null}
        {zMissing.length > 0 && data.day < data.today ? (
          <div>{t('panels.kassa.zMissing', { n: zMissing.length })}</div>
        ) : null}
        <div>{t('panels.kunlik.cash.formula')}</div>
      </div>

      <Modal
        open={terminalOpen}
        onClose={() => setTerminalOpen(false)}
        title={t('panels.kunlik.cash.terminalTitle')}
        sub={t('panels.kunlik.cash.terminalSub')}
      >
        <PaymentForm bare day={data.day} manager={manager} onDone={() => setTerminalOpen(false)} />
      </Modal>
    </div>
  )
}
