import {
  Banknote,
  CalendarX2,
  Car,
  Clock,
  Download,
  Gift,
  Pencil,
  Search,
  ShieldAlert,
  TrendingUp,
  UsersRound,
} from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { useSearchParams } from 'react-router'
import { SectionHead, Seg, Skel, Tabs } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { Avatar } from '@/features/jamoa/Avatar'
import '@/features/jamoa/jamoa.css'
import { MonthNav, PayItemModal, PayModal, RateModal } from '@/features/jamoa/Payroll'
import { usePayChecks, usePayroll } from '@/features/jamoa/queries'
import { useMonthText, usePositionText, useRateText } from '@/features/jamoa/texts'
import type { PayRow } from '@/features/jamoa/types'
import { cn } from '@/lib/cn'
import { monthStartKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { BudgetCard, SetupCard } from './Budget'
import { sumPay, verifyPay } from './calc'
import { ChecksTab } from './Checks'
import { MyPay } from './MyPay'
import './oylik.css'
import { PayDrawer } from './PayDrawer'
import { PayRules, PayScheme } from './PayFlow'
import { TabelTab } from './Tabel'

type Tab = 'pay' | 'tabel' | 'rates' | 'checks'
const TABS: readonly Tab[] = ['pay', 'tabel', 'rates', 'checks']
type Filter = 'all' | 'unpaid' | 'issues'

const signed = (value: number) => `${value < 0 ? '−' : ''}${formatNumber(Math.abs(value))}`

/** Oyning ko'rinadigan jami summalari: joriy oyda — bugungacha, o'tgan oyda — to'liq */
const totalOf = (row: PayRow, running: boolean) => (running ? row.totalNow : row.totalFull)
const leftOf = (row: PayRow, running: boolean) => (running ? row.leftNow : row.leftFull)

const isMonth = (value: string | null): value is string =>
  value !== null && /^\d{4}-\d{2}-01$/.test(value)

/** To'langan qismi: 0–100 (ortiqcha berilganda ham 100) */
const share = (paid: number, total: number) =>
  total <= 0 ? (paid > 0 ? 100 : 0) : Math.min(100, Math.round((paid / total) * 100))

function PaidBar({ paid, total, label }: { paid: number; total: number; label: string }) {
  const value = share(paid, total)
  return (
    <div
      className="oy-bar"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
    >
      <span style={{ width: `${value}%` }} />
    </div>
  )
}

// ── Yuqoridagi xulosa ───────────────────────────────────────────────────────

function Summary({
  rows,
  running,
  issues,
  onChecks,
}: {
  rows: readonly PayRow[]
  running: boolean
  issues: number | null
  onChecks: () => void
}) {
  const { t } = useTranslation()
  const sum = (pick: (row: PayRow) => number) => rows.reduce((total, row) => total + pick(row), 0)
  const total = sum((row) => totalOf(row, running))
  const forecast = sum((row) => row.forecast)
  const paid = sum((row) => row.paid)
  const left = sum((row) => leftOf(row, running))
  const facts = [
    {
      key: 'people',
      icon: UsersRound,
      value: formatNumber(rows.length),
      label: t('oylik.sum.people'),
    },
    {
      key: 'hours',
      icon: Clock,
      value: formatNumber(
        sum((row) => row.hours),
        0,
      ),
      label: t('oylik.sum.hours', { shifts: formatNumber(sum((row) => row.shifts)) }),
    },
    {
      key: 'overtime',
      icon: TrendingUp,
      value: formatNumber(
        sum((row) => row.overtimeHours),
        1,
      ),
      label: t('oylik.sum.overtime', { amount: formatNumber(sum((row) => row.overtimePay)) }),
    },
    {
      key: 'missed',
      icon: CalendarX2,
      value: formatNumber(sum((row) => row.missed)),
      label: t('oylik.sum.missed', { days: formatNumber(sum((row) => row.days)) }),
    },
  ]

  return (
    <section className="card oy-hero">
      <div className="oy-hero-main">
        <small>{t(running ? 'oylik.sum.now' : 'oylik.sum.total')}</small>
        <b className="oy-big num">
          {formatNumber(total)}
          <span>{t('oylik.som')}</span>
        </b>
        {running && forecast !== total ? (
          <p className="muted sm">{t('oylik.sum.monthEnd', { amount: formatNumber(forecast) })}</p>
        ) : null}
        <PaidBar paid={paid} total={total} label={t('oylik.sum.paidShare')} />
        <div className="oy-legend">
          <span>
            <i className="paid" />
            {t('team.pay.paid')}: <b className="num">{formatNumber(paid)}</b>
          </span>
          <span>
            <i />
            {t('team.pay.left')}: <b className={cn('num', left < 0 && 'oy-neg')}>{signed(left)}</b>
          </span>
        </div>
      </div>
      <ul className="oy-facts">
        {facts.map((fact) => (
          <li key={fact.key}>
            <fact.icon aria-hidden="true" />
            <b className="num">{fact.value}</b>
            <small>{fact.label}</small>
          </li>
        ))}
        <li className={cn(issues ? 'warn' : 'ok')}>
          <ShieldAlert aria-hidden="true" />
          <b className="num">{issues === null ? '…' : formatNumber(issues)}</b>
          <button type="button" className="link-btn sm" onClick={onChecks}>
            {issues ? t('oylik.sum.issues') : t('oylik.sum.clean')}
          </button>
        </li>
      </ul>
    </section>
  )
}

// ── Hisob-kitob ─────────────────────────────────────────────────────────────

function Breakdown({ row, running }: { row: PayRow; running: boolean }) {
  const { t } = useTranslation()
  const parts = (
    [
      { key: 'base', value: running ? row.baseNow : row.baseFull },
      { key: 'overtime', value: row.overtimePay },
      { key: 'percent', value: row.percent },
      { key: 'extra', value: row.bonus + row.allowance },
      { key: 'absence', value: -row.absence },
      { key: 'fine', value: -row.fine },
    ] as const
  ).filter((part) => part.value !== 0)
  if (parts.length < 2) return null
  return (
    <span className="oy-parts">
      {parts.map((part) => (
        <span key={part.key} className={part.value < 0 ? 'oy-neg' : undefined}>
          {t(`oylik.part.${part.key}`)} {part.value < 0 ? '−' : ''}
          {formatNumber(Math.abs(part.value))}
        </span>
      ))}
    </span>
  )
}

function PayTab({
  rows,
  month,
  running,
  onOpen,
}: {
  rows: readonly PayRow[]
  month: string
  running: boolean
  onOpen: (employeeId: string) => void
}) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const positionText = usePositionText()
  const rateText = useRateText()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [paying, setPaying] = useState<PayRow | null>(null)
  const [adding, setAdding] = useState<PayRow | null>(null)
  const canAdd = can(profile, 'payroll', 'create')
  const query = search.trim().toLowerCase()
  const shown = rows.filter(
    (row) =>
      (!query || row.fullName.toLowerCase().includes(query)) &&
      (filter === 'all' ||
        (filter === 'unpaid' && leftOf(row, running) > 0) ||
        (filter === 'issues' && (!row.rate || row.openShifts > 0 || row.late > 0))),
  )
  const sum = (pick: (row: PayRow) => number) => shown.reduce((total, row) => total + pick(row), 0)

  const worked = (row: PayRow) => (
    <>
      <span className="num nowrap">
        {t('team.pay.workedShort', { shifts: row.shifts, hours: formatNumber(row.hours, 1) })}
      </span>
      {row.overtimeHours > 0 ? (
        <small className="oy-tag plus">
          {t('oylik.overtimeShort', { hours: formatNumber(row.overtimeHours, 1) })}
        </small>
      ) : null}
      {row.late > 0 ? (
        <small className="oy-tag warn">{t('team.pay.lateShort', { n: row.late })}</small>
      ) : null}
      {row.openShifts > 0 ? (
        <small className="oy-tag info">{t('oylik.openShort', { n: row.openShifts })}</small>
      ) : null}
      {row.missed > 0 ? (
        <small className="oy-tag warn">{t('oylik.missedShort', { n: row.missed })}</small>
      ) : null}
      {row.cars !== null && row.carsSource ? (
        <small className="oy-tag" title={t(`team.cars.hint.${row.carsSource}`)}>
          <Car aria-hidden="true" /> {t('team.cars.short', { n: formatNumber(row.cars) })}
        </small>
      ) : null}
      {running && row.planShifts > 0 ? (
        <small className="oy-tag">{t('oylik.planShort', { n: row.planShifts })}</small>
      ) : null}
    </>
  )
  const actions = (row: PayRow) =>
    canAdd ? (
      <div className="actions">
        <button
          type="button"
          className="btn btn-sm btn-icon"
          onClick={() => setAdding(row)}
          aria-label={`${t('team.pay.addItem')}: ${row.fullName}`}
          title={t('team.pay.addItem')}
        >
          <Gift aria-hidden="true" />
        </button>
        <button type="button" className="btn btn-sm btn-primary" onClick={() => setPaying(row)}>
          <Banknote aria-hidden="true" />
          {t('team.pay.pay')}
        </button>
      </div>
    ) : null

  return (
    <section className="card">
      <SectionHead title={t('oylik.pay.title')} sub={t('oylik.pay.sub')} />
      <div className="toolbar jm-toolbar">
        <label className="jm-search">
          <Search aria-hidden="true" />
          <span className="sr-only">{t('team.search')}</span>
          <input
            className="field"
            type="search"
            placeholder={t('team.search')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <Seg<Filter>
          label={t('oylik.pay.title')}
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: t('oylik.filter.all') },
            { value: 'unpaid', label: t('oylik.filter.unpaid') },
            { value: 'issues', label: t('oylik.filter.issues') },
          ]}
        />
      </div>
      {shown.length === 0 ? (
        <p className="muted">{rows.length === 0 ? t('team.pay.empty') : t('team.notFound')}</p>
      ) : (
        <>
          <div className="table-wrap oy-table">
            <table className="tbl">
              <thead>
                <tr>
                  <th>{t('team.col.employee')}</th>
                  <th>{t('team.rate.title')}</th>
                  <th>{t('team.col.worked')}</th>
                  <th className="right">{t(running ? 'team.pay.totalNow' : 'team.pay.total')}</th>
                  <th className="right">{t('team.pay.paid')}</th>
                  <th className="right">{t('team.pay.left')}</th>
                  <th>
                    <span className="sr-only">{t('common.actions')}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((row) => {
                  const total = totalOf(row, running)
                  const left = leftOf(row, running)
                  return (
                    <tr key={row.employeeId} className={row.isActive ? undefined : 'off'}>
                      <td>
                        <button
                          type="button"
                          className="jm-person"
                          onClick={() => onOpen(row.employeeId)}
                        >
                          <Avatar employeeId={row.employeeId} name={row.fullName} size="sm" />
                          <span>
                            <strong>{row.fullName}</strong>
                            <span className="muted sm">{positionText(row)}</span>
                          </span>
                        </button>
                      </td>
                      <td className="sm">
                        {row.rate ? (
                          rateText(row.rate)
                        ) : (
                          <span className="oy-tag warn">{t('team.rate.none')}</span>
                        )}
                      </td>
                      <td className="oy-worked">{worked(row)}</td>
                      <td className="right">
                        <strong className="num">{signed(total)}</strong>
                        <Breakdown row={row} running={running} />
                        {running && row.forecast !== total ? (
                          <small className="oy-forecast num">
                            {t('oylik.forecastShort', { amount: formatNumber(row.forecast) })}
                          </small>
                        ) : null}
                      </td>
                      <td className="right oy-paid">
                        <span className="num">{formatNumber(row.paid)}</span>
                        <PaidBar
                          paid={row.paid}
                          total={total}
                          label={`${t('oylik.sum.paidShare')}: ${row.fullName}`}
                        />
                      </td>
                      <td className="right">
                        <strong className={cn('num', left < 0 && 'oy-neg')}>{signed(left)}</strong>
                      </td>
                      <td className="right">{actions(row)}</td>
                    </tr>
                  )
                })}
              </tbody>
              <tfoot>
                <tr>
                  <td colSpan={3}>
                    <strong>{t('oylik.pay.totalRow', { n: shown.length })}</strong>
                  </td>
                  <td className="right num">
                    <strong>{signed(sum((row) => totalOf(row, running)))}</strong>
                  </td>
                  <td className="right num">{formatNumber(sum((row) => row.paid))}</td>
                  <td className="right num">
                    <strong>{signed(sum((row) => leftOf(row, running)))}</strong>
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          <ul className="oy-cards">
            {shown.map((row) => {
              const total = totalOf(row, running)
              const left = leftOf(row, running)
              return (
                <li key={row.employeeId} className="oy-card">
                  <button
                    type="button"
                    className="jm-person"
                    onClick={() => onOpen(row.employeeId)}
                  >
                    <Avatar employeeId={row.employeeId} name={row.fullName} size="sm" />
                    <span>
                      <strong>{row.fullName}</strong>
                      <span className="muted sm">
                        {row.rate ? rateText(row.rate) : t('team.rate.none')}
                      </span>
                    </span>
                  </button>
                  <div className="oy-card-sum">
                    <small>{t(running ? 'team.pay.totalNow' : 'team.pay.total')}</small>
                    <b className="num">{signed(total)}</b>
                  </div>
                  {running && row.forecast !== total ? (
                    <small className="oy-forecast num">
                      {t('oylik.forecastShort', { amount: formatNumber(row.forecast) })}
                    </small>
                  ) : null}
                  <div className="oy-worked">{worked(row)}</div>
                  <PaidBar
                    paid={row.paid}
                    total={total}
                    label={`${t('oylik.sum.paidShare')}: ${row.fullName}`}
                  />
                  <div className="oy-card-foot">
                    <span className="sm">
                      {t('team.pay.paid')} <b className="num">{formatNumber(row.paid)}</b>
                      {' · '}
                      {t('team.pay.left')}{' '}
                      <b className={cn('num', left < 0 && 'oy-neg')}>{signed(left)}</b>
                    </span>
                    {actions(row)}
                  </div>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {paying ? <PayModal row={paying} month={month} onClose={() => setPaying(null)} /> : null}
      {adding ? <PayItemModal row={adding} month={month} onClose={() => setAdding(null)} /> : null}
    </section>
  )
}

// ── Stavkalar ───────────────────────────────────────────────────────────────

function RatesTab({
  rows,
  onOpen,
}: {
  rows: readonly PayRow[]
  onOpen: (employeeId: string) => void
}) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const positionText = usePositionText()
  const [editing, setEditing] = useState<PayRow | null>(null)
  const canAdd = can(profile, 'payroll', 'create')
  const missing = rows.filter((row) => !row.rate).length

  return (
    <section className="card">
      <SectionHead title={t('oylik.rates.title')} sub={t('oylik.rates.sub')} />
      {missing > 0 ? (
        <div className="alert warn">{t('oylik.rates.missing', { n: missing })}</div>
      ) : null}
      <ul className="oy-rates">
        {rows.map((row) => {
          const rate = row.rate
          return (
            <li key={row.employeeId} className={cn(!rate && 'warn')}>
              <button type="button" className="jm-person" onClick={() => onOpen(row.employeeId)}>
                <Avatar employeeId={row.employeeId} name={row.fullName} size="sm" />
                <span>
                  <strong>{row.fullName}</strong>
                  <span className="muted sm">{positionText(row)}</span>
                </span>
              </button>
              {rate ? (
                <dl className="oy-rate">
                  <div>
                    <dt>{t(`team.rate.${rate.kind}`)}</dt>
                    <dd className="num">
                      {rate.amount > 0
                        ? t(`team.rate.text.${rate.kind}`, { amount: formatNumber(rate.amount) })
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('oylik.rates.overtime')}</dt>
                    <dd className="num">
                      {rate.overtimeRate > 0
                        ? t('team.rate.text.hour', { amount: formatNumber(rate.overtimeRate) })
                        : '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>{t('oylik.rates.percent')}</dt>
                    <dd className="num">
                      {rate.salesPercent > 0 ? `${formatNumber(rate.salesPercent, 2)}%` : '—'}
                    </dd>
                  </div>
                  {rate.kind === 'month' ? (
                    <div>
                      <dt>{t('oylik.rates.workDays')}</dt>
                      <dd className="num">{rate.workDays ?? '—'}</dd>
                    </div>
                  ) : null}
                </dl>
              ) : (
                <span className="oy-tag warn">{t('team.rate.none')}</span>
              )}
              {canAdd ? (
                <button type="button" className="btn btn-sm" onClick={() => setEditing(row)}>
                  <Pencil aria-hidden="true" />
                  {t(rate ? 'team.rate.change' : 'oylik.rates.set')}
                </button>
              ) : null}
            </li>
          )
        })}
      </ul>
      <p className="muted sm oy-note">{t('oylik.rates.note')}</p>
      {editing ? (
        <RateModal
          employeeId={editing.employeeId}
          name={editing.fullName}
          current={editing.rate}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </section>
  )
}

/** Hisoblash sxemasi ishlayaptimi: har bir xodimning summasi qismlaridan qayta yig'ib ko'riladi */
function VerifyLine({
  rows,
  onOpen,
}: {
  rows: readonly PayRow[]
  onOpen: (employeeId: string) => void
}) {
  const { t } = useTranslation()
  if (rows.length === 0) return null
  const wrong = rows.filter((row) => !verifyPay(row))
  return wrong.length === 0 ? (
    <div className="alert info">{t('oylik.verify.ok', { n: rows.length })}</div>
  ) : (
    <div className="alert" role="alert">
      {t('oylik.verify.bad')}{' '}
      {wrong.map((row) => (
        <button
          key={row.employeeId}
          type="button"
          className="link-btn"
          onClick={() => onOpen(row.employeeId)}
        >
          {row.fullName}
        </button>
      ))}
    </div>
  )
}

// ── Sahifa ──────────────────────────────────────────────────────────────────

/**
 * Oylik paneli. Oylik ruxsati bor (administrator, rahbar, buxgalter) — hammaning oyligini
 * ko'radi; qolgan xodimlar — faqat o'zinikini ("Mening oyligim").
 */
export function OylikPage() {
  const profile = useCurrentProfile()
  return can(profile, 'payroll', 'view') ? <PayrollBoard /> : <MyPay />
}

/**
 * Hammaning oyligi: har bir xodimga qancha hisoblangani (oylik, smena yoki soatbay, ortiqcha
 * soat ustamasi, foiz, mukofot va jarima), hisoblash sxemasi, tabel (kim qaysi kuni necha soat
 * ishladi), stavkalar va tekshiruv — tizim va AI topgan muammolar.
 */
function PayrollBoard() {
  const { t } = useTranslation()
  const toast = useToast()
  const positionText = usePositionText()
  const rateText = useRateText()
  const monthText = useMonthText()
  const [params, setParams] = useSearchParams()
  const current = monthStartKey(useNow())
  const asked = params.get('month')
  const [month, setMonth] = useState(() => (isMonth(asked) && asked <= current ? asked : current))
  const askedTab = params.get('tab') as Tab | null
  const [tab, setTab] = useState<Tab>(() =>
    askedTab && TABS.includes(askedTab) ? askedTab : 'pay',
  )
  const [openId, setOpenId] = useState<string | null>(() => params.get('employee'))
  const payroll = usePayroll(month)
  const checks = usePayChecks(month)
  const running = month === current
  const rows = payroll.data?.rows ?? []
  const issues = checks.data ? checks.data.counts.critical + checks.data.counts.warn : null

  function open(id: string | null) {
    setOpenId(id)
    const next = new URLSearchParams(params)
    if (id) next.set('employee', id)
    else next.delete('employee')
    setParams(next, { replace: true })
  }

  async function exportExcel() {
    try {
      const { exportXlsx } = await import('@/lib/xlsx')
      const money = { width: 15, numFmt: '#,##0' }
      await exportXlsx(`oylik_${month.slice(0, 7)}.xlsx`, [
        {
          name: t('nav.oylik'),
          columns: [
            { header: t('team.col.employee'), width: 28 },
            { header: t('team.form.position'), width: 18 },
            { header: t('team.rate.title'), width: 34 },
            { header: t('team.col.shifts'), width: 9, numFmt: '#,##0' },
            { header: t('oylik.xl.days'), width: 9, numFmt: '#,##0' },
            { header: t('team.col.hours'), width: 9, numFmt: '#,##0.0' },
            { header: t('oylik.xl.overtimeHours'), width: 11, numFmt: '#,##0.0' },
            { header: t('oylik.xl.missed'), width: 10, numFmt: '#,##0' },
            { header: t('oylik.xl.cars'), width: 12, numFmt: '#,##0' },
            { header: t('team.pay.monthPart'), ...money },
            { header: t('oylik.xl.shiftPay'), ...money },
            { header: t('team.pay.overtime'), ...money },
            { header: t('team.pay.percent'), ...money },
            { header: t('team.pay.kind.bonus'), ...money },
            { header: t('team.pay.kind.allowance'), ...money },
            { header: t('team.pay.absence'), ...money },
            { header: t('team.pay.kind.fine'), ...money },
            { header: t('team.pay.total'), ...money },
            { header: t('team.pay.paid'), ...money },
            { header: t('team.pay.left'), ...money },
            ...(running ? [{ header: t('oylik.xl.forecast'), ...money }] : []),
          ],
          rows: rows.map((row) => [
            row.fullName,
            positionText(row),
            rateText(row.rate),
            row.shifts,
            row.days,
            row.hours,
            row.overtimeHours,
            row.missed,
            row.cars,
            row.monthFull,
            row.shiftPay,
            row.overtimePay,
            row.percent,
            row.bonus,
            row.allowance,
            row.absence,
            row.fine,
            row.totalFull,
            row.paid,
            row.leftFull,
            ...(running ? [row.forecast] : []),
          ]),
        },
      ])
    } catch {
      toast(t('excel.exportError'), true)
    }
  }

  return (
    <div className="view oy">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c2)' } as CSSProperties}>
          <div className="res-ico">
            <Banknote aria-hidden="true" />
          </div>
          <div>
            <h1>{t('nav.oylik')}</h1>
            <p>{t('oylik.sub')}</p>
          </div>
        </div>
        <div className="btn-row">
          <MonthNav month={month} onChange={setMonth} />
          <button
            type="button"
            className="btn"
            onClick={() => void exportExcel()}
            disabled={rows.length === 0}
          >
            <Download aria-hidden="true" />
            Excel
          </button>
        </div>
      </div>

      {payroll.isPending ? (
        <Skel height={170} />
      ) : payroll.isError ? (
        <div className="alert">{t(`errors.${toAppError(payroll.error).code}`)}</div>
      ) : (
        <>
          <Summary
            rows={rows}
            running={running}
            issues={issues}
            onChecks={() => setTab('checks')}
          />
          <BudgetCard payroll={payroll.data} month={month} running={running} />
          <SetupCard payroll={payroll.data} running={running} onRates={() => setTab('rates')} />
        </>
      )}

      <Tabs<Tab>
        label={t('nav.oylik')}
        value={tab}
        onChange={setTab}
        options={[
          { value: 'pay', label: t('oylik.tabs.pay') },
          { value: 'tabel', label: t('oylik.tabs.tabel') },
          { value: 'rates', label: t('oylik.tabs.rates') },
          {
            value: 'checks',
            label: t('oylik.tabs.checks'),
            ...(issues ? { count: issues } : {}),
          },
        ]}
      />

      {tab === 'tabel' ? (
        <TabelTab month={month} monthLabel={monthText(month)} onOpen={open} />
      ) : tab === 'checks' ? (
        <ChecksTab month={month} checks={checks} onOpen={open} />
      ) : payroll.isPending ? (
        <Skel height={360} />
      ) : payroll.isError ? null : tab === 'rates' ? (
        <>
          <PayRules rows={rows} />
          <RatesTab rows={rows} onOpen={open} />
        </>
      ) : (
        <>
          {rows.length > 0 ? (
            <PayScheme
              totals={sumPay(rows)}
              running={running}
              title={t('oylik.flow.teamTitle')}
              sub={t('oylik.flow.teamSub', { n: rows.length })}
            />
          ) : null}
          <VerifyLine rows={rows} onOpen={open} />
          <PayTab rows={rows} month={month} running={running} onOpen={open} />
        </>
      )}

      {openId ? (
        <PayDrawer
          employeeId={openId}
          month={month}
          onMonth={setMonth}
          onClose={() => open(null)}
        />
      ) : null}
    </div>
  )
}
