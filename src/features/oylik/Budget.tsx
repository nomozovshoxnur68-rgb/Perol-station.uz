import { CircleAlert, ListChecks, Pencil, PiggyBank } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { getNavItem } from '@/app/navigation'
import { Modal, SectionHead } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can, canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useEmployees, useSaveBudget, useShiftBoard } from '@/features/jamoa/queries'
import { useMonthText } from '@/features/jamoa/texts'
import type { Payroll } from '@/features/jamoa/types'
import { Field } from '@/features/panels/components/Field'
import { cn } from '@/lib/cn'
import { toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { decimalToInput, emptyToNull, parseDecimal, validateDecimal } from '@/lib/validation'
import { budgetState } from './calc'

const signed = (value: number) => `${value < 0 ? '−' : ''}${formatNumber(Math.abs(value))}`

function BudgetModal({
  payroll,
  month,
  onClose,
}: {
  payroll: Payroll
  month: string
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveBudget()
  const monthText = useMonthText()
  const start = payroll.budget?.amount ?? payroll.budgetPrev
  const [amount, setAmount] = useState(() => (start ? decimalToInput(start) : ''))
  const [note, setNote] = useState(payroll.budget?.note ?? '')
  const [shown, setShown] = useState(false)
  const error = validateDecimal(amount, { max: 100_000_000_000, decimals: 0 })
  const forecast = payroll.rows.reduce((total, row) => total + row.forecast, 0)

  function submit(value: number) {
    save.mutate(
      { month, amount: value, note: emptyToNull(note) },
      {
        onSuccess: () => {
          toast(t(value === 0 ? 'oylik.budget.removed' : 'oylik.budget.saved'))
          onClose()
        },
        onError: (err) => toast(t(`errors.${toAppError(err).code}`), true),
      },
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t('oylik.budget.title')}
      sub={monthText(month)}
      footer={
        <>
          {payroll.budget ? (
            <button
              type="button"
              className="btn btn-danger"
              onClick={() => submit(0)}
              disabled={save.isPending}
            >
              {t('oylik.budget.remove')}
            </button>
          ) : null}
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={save.isPending}
            onClick={() => {
              setShown(true)
              if (!error) submit(parseDecimal(amount) ?? 0)
            }}
          >
            {save.isPending ? t('common.loading') : t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <Field
          label={t('oylik.budget.amount')}
          hint={t('oylik.budget.amountHint', { amount: formatNumber(forecast) })}
          required
          span
          error={shown && error ? t(`validation.${error}`) : null}
        >
          {(id) => (
            <input
              id={id}
              className="field"
              inputMode="numeric"
              data-autofocus
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          )}
        </Field>
        <Field label={t('team.pay.note')} span>
          {(id) => (
            <input
              id={id}
              className="field"
              maxLength={300}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          )}
        </Field>
      </div>
    </Modal>
  )
}

/**
 * Oylikka ajratilgan pul: ajratildi, berildi, yana berilishi kerak va oy oxirida ortib qoladimi
 * yoki yetmaydimi. Yetish-yetmasligi oy oxiri prognozi bo'yicha aniqlanadi.
 */
export function BudgetCard({
  payroll,
  month,
  running,
}: {
  payroll: Payroll
  month: string
  running: boolean
}) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const [editing, setEditing] = useState(false)
  const canEdit = can(profile, 'payroll', 'edit')
  const { budget } = payroll
  const state = budget ? budgetState(payroll.rows, budget.amount, running) : null
  const cells = state
    ? [
        { key: 'set' as const, value: budget?.amount ?? 0 },
        { key: 'paid' as const, value: state.paid },
        { key: 'due' as const, value: state.due },
        { key: state.rest < 0 ? ('short' as const) : ('rest' as const), value: state.rest },
      ]
    : []

  return (
    <section className={cn('card oy-budget', state && state.rest < 0 && 'is-short')}>
      <SectionHead
        title={t('oylik.budget.title')}
        sub={t(running ? 'oylik.budget.subNow' : 'oylik.budget.sub')}
        actions={
          canEdit ? (
            <button type="button" className="btn btn-sm" onClick={() => setEditing(true)}>
              <Pencil aria-hidden="true" />
              {t(budget ? 'oylik.budget.change' : 'oylik.budget.setBtn')}
            </button>
          ) : null
        }
      />
      {state ? (
        <>
          <ul className="oy-budget-cells">
            {cells.map((cell) => (
              <li key={cell.key} className={`is-${cell.key}`}>
                <small>{t(`oylik.budget.${cell.key}`)}</small>
                <b className="num">{formatNumber(Math.abs(cell.value))}</b>
              </li>
            ))}
          </ul>
          <div className="oy-budget-bar" aria-hidden="true">
            <span className="is-paid" style={{ width: `${state.paidShare}%` }} />
            <span className="is-due" style={{ width: `${state.dueShare}%` }} />
          </div>
          {state.rest < 0 ? (
            <p className="oy-budget-alert">
              <CircleAlert aria-hidden="true" />
              {t('oylik.budget.shortText', { amount: signed(-state.rest) })}
            </p>
          ) : null}
          {budget?.note ? <p className="muted sm">{budget.note}</p> : null}
        </>
      ) : (
        <p className="oy-budget-empty muted">
          <PiggyBank aria-hidden="true" />
          {t('oylik.budget.empty')}
        </p>
      )}
      {editing ? (
        <BudgetModal payroll={payroll} month={month} onClose={() => setEditing(false)} />
      ) : null}
    </section>
  )
}

/** Oylik to'g'ri chiqishi uchun hali nima kiritilmagani. Hammasi bor bo'lsa — ko'rinmaydi */
export function SetupCard({
  payroll,
  running,
  onRates,
}: {
  payroll: Payroll
  running: boolean
  onRates: () => void
}) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const today = toDateKey(useNow())
  const canTeam = canAccess(profile, 'employees')
  const canShifts = canAccess(profile, 'shifts')
  const employees = useEmployees(running && canTeam)
  const board = useShiftBoard(today, today, running && canShifts)
  if (!running) return null

  const { rows } = payroll
  const active = employees.data?.filter((employee) => employee.isActive) ?? []
  const count = {
    rate: rows.filter((row) => !row.rate).length,
    workDays: rows.filter((row) => row.rate?.kind === 'month' && !row.rate.workDays).length,
    plan: rows.filter((row) => row.isActive && row.planShifts === 0).length,
    account: active.filter((employee) => !employee.profileId).length,
    notice: active.filter((employee) => !employee.cameraNoticeOn).length,
    camera: board.data && !board.data.cameras.some((camera) => camera.connected) ? 1 : 0,
  }
  const staff = getNavItem('employees').path
  const shifts = getNavItem('shifts').path
  const links = {
    rate: null,
    workDays: null,
    plan: canShifts ? `${shifts}?tab=plan` : undefined,
    account: staff,
    notice: staff,
    camera: shifts,
  } as const
  const items = (Object.keys(count) as (keyof typeof count)[]).filter((key) => count[key] > 0)
  if (items.length === 0) return null

  return (
    <details className="card oy-setup">
      <summary>
        <ListChecks aria-hidden="true" />
        <span>
          <b>{t('oylik.setup.title', { n: items.length })}</b>
          <small>{t('oylik.setup.sub')}</small>
        </span>
      </summary>
      <ul>
        {items.map((key) => {
          const link = links[key]
          return (
            <li key={key} style={{ '--k': 'var(--warn)' } as CSSProperties}>
              <span>
                <b>{t(`oylik.setup.item.${key}`, { n: count[key] })}</b>
                <small>{t(`oylik.setup.why.${key}`)}</small>
              </span>
              {link === null ? (
                <button type="button" className="btn btn-sm" onClick={onRates}>
                  {t('oylik.setup.go')}
                </button>
              ) : link ? (
                <Link className="btn btn-sm" to={link}>
                  {t('oylik.setup.go')}
                </Link>
              ) : null}
            </li>
          )
        })}
      </ul>
    </details>
  )
}
