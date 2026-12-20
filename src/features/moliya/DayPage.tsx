import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Calculator,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleHelp,
  Lock,
  Printer,
  Sunrise,
  Trash2,
  TriangleAlert,
} from 'lucide-react'
import { useState, type CSSProperties, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { panelPath, type NavKey } from '@/app/navigation'
import { ChartTooltipBox } from '@/components/charts/ChartTooltip'
import { AdminDailyPage } from '@/features/admin/AdminDailyPage'
import { Modal, SectionHead, Skel, Tabs } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can, canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import type { CashType } from '@/features/finance/api'
import { closingState } from '@/features/finance/calc'
import { ShiftLine } from '@/features/jamoa/ShiftLine'
import '@/features/jamoa/jamoa.css'
import { Field } from '@/features/panels/components/Field'
import { ReasonModal } from '@/features/panels/components/shared'
import '@/features/rezervuar/rezervuar.css'
import { useLanguage } from '@/i18n/useLanguage'
import { CHART_CHROME, FLOW_COLORS, seriesColor } from '@/lib/chart-colors'
import {
  addDays,
  dateFromKey,
  formatDateTime,
  formatLongDate,
  formatTime,
  isDateKey,
  toDateKey,
} from '@/lib/dates'
import { useDayParam } from '@/lib/dayParam'
import { toAppError } from '@/lib/errors'
import { formatCompactNumber, formatNumber, formatQuantity } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { CashModal } from './CashModal'
import { cashSteps, changePercent, type CashStep } from './calc'
import './moliya.css'
import { useCloseReport, useDayReport, useDeleteCash } from './queries'
import type { CashEntry, DayCategory, DayCheck, DayReport } from './types'

const CHECK_ICON = {
  ok: CircleCheck,
  warn: TriangleAlert,
  critical: CircleAlert,
  unknown: CircleHelp,
} as const

const signed = (value: number) =>
  `${value < 0 ? '−' : value > 0 ? '+' : ''}${formatNumber(Math.abs(value))}`

/** Kecha bilan solishtirish: "kechagidan 12% koʻp". Bugun hali tugamagan — foiz o'rniga kechagi summa */
function Change({ value, base, running }: { value: number; base: number; running: boolean }) {
  const { t } = useTranslation()
  if (running) return <>{t('money.day.yesterday', { amount: formatNumber(base) })}</>
  const percent = changePercent(value, base)
  if (percent === null) return <>{t('money.day.noYesterday')}</>
  const rounded = Math.round(Math.abs(percent))
  return rounded === 0 ? (
    <>{t('money.day.same')}</>
  ) : (
    <>{t(percent > 0 ? 'money.day.more' : 'money.day.less', { n: rounded })}</>
  )
}

// ── Kassa sxemasi ───────────────────────────────────────────────────────────

const STEP_TONE: Record<CashStep['code'], string> = {
  opening: 'base',
  fuel: 'in',
  income: 'in',
  credit: 'in',
  cashIn: 'in',
  expense: 'out',
  cashOut: 'out',
  expected: 'base',
}

/** Naqd pul qayerdan keldi va qayerga ketdi: har bir ustun oldingisi tugagan joydan boshlanadi */
function CashScheme({ report }: { report: DayReport }) {
  const { t } = useTranslation()
  const steps = cashSteps(report.data)
  const values = steps.flatMap((step) => [step.from, step.to])
  const low = Math.min(0, ...values)
  const high = Math.max(1, ...values, report.data.closing ?? 0)
  const at = (value: number) => ((value - low) / (high - low)) * 100
  const { gap } = report.cash
  return (
    <ol className="ml-scheme">
      {steps.map((step) => {
        const left = Math.min(at(step.from), at(step.to))
        const width = Math.max(0.6, Math.abs(at(step.to) - at(step.from)))
        const base = STEP_TONE[step.code] === 'base'
        return (
          <li key={step.code} className={STEP_TONE[step.code]}>
            <span>{t(`money.scheme.${step.code}`)}</span>
            <i aria-hidden="true">
              <b style={{ left: `${left}%`, width: `${width}%` }} />
            </i>
            <strong className="num">
              {step.code === 'opening' && report.data.opening === null
                ? t('money.scheme.notCounted')
                : base
                  ? formatNumber(step.value)
                  : signed(step.value)}
            </strong>
          </li>
        )
      })}
      <li className="counted">
        <span>{t('money.scheme.counted')}</span>
        <i aria-hidden="true">
          {report.data.closing !== null ? (
            <b style={{ left: `${at(0)}%`, width: `${at(report.data.closing) - at(0)}%` }} />
          ) : null}
        </i>
        <strong className="num">
          {report.data.closing === null
            ? t('money.scheme.notCounted')
            : formatNumber(report.data.closing)}
        </strong>
      </li>
      {gap !== null ? (
        <li className={Math.abs(gap) < 1000 ? 'gap ok' : gap < 0 ? 'gap bad' : 'gap warn'}>
          <span>
            {t(
              Math.abs(gap) < 1000
                ? 'money.cash.equal'
                : gap < 0
                  ? 'money.cash.short'
                  : 'money.cash.over',
            )}
          </span>
          <i aria-hidden="true" />
          <strong className="num">{signed(gap)}</strong>
        </li>
      ) : null}
    </ol>
  )
}

/** Tushum qanday to'langan: naqd, karta, o'tkazma */
function MethodSplit({ report }: { report: DayReport }) {
  const { t } = useTranslation()
  const { fuel, other, credit } = report.data
  const total = fuel.total + other.total
  // Naqd + karta + o'tkazma + nasiya = jami (nasiyaga berilgani — pul hali tushmagan qism)
  const parts = [
    { key: 'cash' as const, color: seriesColor(1), value: fuel.cash + other.cash },
    { key: 'card' as const, color: seriesColor(2), value: fuel.card + other.card },
    { key: 'transfer' as const, color: seriesColor(3), value: fuel.transfer + other.transfer },
    { key: 'credit' as const, color: seriesColor(4), value: credit.given },
  ].filter((part) => part.key !== 'credit' || part.value > 0)
  if (total <= 0) return null
  return (
    <div className="ml-split">
      <div aria-hidden="true">
        {parts
          .filter((part) => part.value > 0)
          .map((part) => (
            <i key={part.key} style={{ flexGrow: part.value, background: part.color }} />
          ))}
      </div>
      <ul>
        {parts.map((part) => (
          <li key={part.key}>
            <i className="dot" style={{ background: part.color }} />
            {part.key === 'credit'
              ? t('money.scheme.creditGiven')
              : t(`paymentMethods.${part.key}`)}
            <b className="num">{formatNumber(part.value)}</b>
            <small className="muted">{Math.round((part.value / total) * 100)}%</small>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ── Tekshiruvlar ────────────────────────────────────────────────────────────

function useCheckText() {
  const { t } = useTranslation()
  return (check: DayCheck): string => {
    const n = (name: string) => check.params[name] ?? 0
    const money = (name: string) => formatNumber(Math.abs(n(name)))
    switch (check.code) {
      case 'sales':
        return n('amount') > 0
          ? t('money.check.salesOk', { amount: money('amount') })
          : t('money.check.salesNo')
      case 'opening':
      case 'closing':
        return check.params.amount === null || check.params.amount === undefined
          ? t(`money.check.${check.code}No`)
          : t(`money.check.${check.code}Ok`, { amount: money('amount') })
      case 'cash':
        if (check.params.gap === null || check.params.gap === undefined) {
          return t('money.check.cashUnknown')
        }
        return check.status === 'ok'
          ? t('money.check.cashOk')
          : t(n('gap') < 0 ? 'money.check.cashShort' : 'money.check.cashOver', {
              amount: money('gap'),
            })
      case 'terminal':
        return n('missing') > 0
          ? t('money.check.terminalMissing')
          : check.status === 'ok'
            ? t('money.check.terminalOk')
            : t('money.check.terminalGap', { amount: money('gap') })
      case 'shifts':
        return n('absent') > 0
          ? t('money.check.shiftsAbsent', { n: n('absent') })
          : n('open') > 0
            ? t('money.check.shiftsOpen', { n: n('open') })
            : t('money.check.shiftsOk')
      case 'refills':
        return t('money.check.refillsWait', { n: n('count') })
      case 'drafts':
        return t('money.check.draftsWait', { n: n('count') })
    }
  }
}

/** Muammo qayerda tuzatiladi */
const CHECK_LINK: Partial<Record<DayCheck['code'], NavKey>> = {
  sales: 'kassa',
  terminal: 'terminal',
  shifts: 'shifts',
  refills: 'rezervuar',
  drafts: 'chiqim',
}

function Checks({
  report,
  onCount,
}: {
  report: DayReport
  onCount: ((type: CashType) => void) | null
}) {
  const { t } = useTranslation()
  const profile = useCurrentProfile()
  const text = useCheckText()
  return (
    <ul className="tk-checks">
      {report.checks.map((check) => {
        const Icon = CHECK_ICON[check.status]
        const link = CHECK_LINK[check.code]
        const missing =
          (check.code === 'opening' || check.code === 'closing') &&
          (check.params.amount === null || check.params.amount === undefined)
        return (
          <li key={check.code} className={check.status}>
            <Icon aria-label={t(`tank.status.${check.status}`)} />
            <span>
              <strong>{t(`money.check.${check.code}`)}</strong>
              <span className="muted sm">{text(check)}</span>
              {missing && onCount ? (
                <button
                  type="button"
                  className="link-btn ml-fix"
                  onClick={() => onCount(check.code as CashType)}
                >
                  {t('money.check.count')}
                </button>
              ) : check.status !== 'ok' && link && canAccess(profile, link) ? (
                <Link className="link-btn ml-fix" to={panelPath(link, report.day)}>
                  {t(`nav.${link}`)}
                </Link>
              ) : null}
            </span>
          </li>
        )
      })}
    </ul>
  )
}

// ── Savdo soatlar bo'yicha ──────────────────────────────────────────────────

function HoursChart({ hours }: { hours: DayReport['hours'] }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const data = Array.from({ length: 24 }, (_, hour) => {
    const row = hours.find((item) => item.hour === hour)
    return { hour, amount: row?.amount ?? 0, count: row?.count ?? 0 }
  })
  const best = data.reduce((a, b) => (b.amount > a.amount ? b : a))
  const hourText = (hour: number) =>
    `${String(hour).padStart(2, '0')}:00–${String(hour + 1).padStart(2, '0')}:00`
  if (best.amount <= 0) return <p className="muted">{t('money.hours.empty')}</p>
  return (
    <>
      <p className="muted sm">
        {t('money.hours.best', { hour: hourText(best.hour), amount: formatNumber(best.amount) })}
      </p>
      <div
        className="ml-hours"
        role="img"
        aria-label={t('money.hours.best', {
          hour: hourText(best.hour),
          amount: formatNumber(best.amount),
        })}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={CHART_CHROME.grid} />
            <XAxis
              dataKey="hour"
              tickLine={false}
              axisLine={false}
              interval={2}
              tick={{ fill: CHART_CHROME.axisText, fontSize: 12 }}
              tickFormatter={(hour: number) => String(hour).padStart(2, '0')}
            />
            <YAxis
              width={72}
              tickLine={false}
              axisLine={false}
              tick={{ fill: CHART_CHROME.axisText, fontSize: 12 }}
              tickFormatter={(value: number) => formatCompactNumber(value, language)}
            />
            <Tooltip
              cursor={{ fill: CHART_CHROME.hover }}
              content={({ active, payload }) => {
                const row = payload?.[0]?.payload as (typeof data)[number] | undefined
                if (!active || !row) return null
                return (
                  <ChartTooltipBox
                    title={hourText(row.hour)}
                    rows={[
                      {
                        key: 'amount',
                        label: t('money.hours.amount'),
                        value: formatNumber(row.amount),
                        color: FLOW_COLORS.income,
                      },
                    ]}
                    footer={t('money.hours.count', { n: row.count })}
                  />
                )
              }}
            />
            <Bar
              dataKey="amount"
              fill={FLOW_COLORS.income}
              radius={[4, 4, 0, 0]}
              maxBarSize={22}
              isAnimationActive={false}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </>
  )
}

function CategoryList({ items, empty }: { items: readonly DayCategory[]; empty: string }) {
  const { t } = useTranslation()
  const language = useLanguage()
  if (items.length === 0) return <p className="muted sm">{empty}</p>
  return (
    <ul className="jm-lines">
      {items.map((item) => (
        <li key={item.id}>
          <span>
            <strong>{item.name[language]}</strong>
            <span className="muted sm">
              {t('money.day.entries', { n: item.count })}
              {item.auto > 0 ? ` · ${t('money.day.auto', { n: item.auto })}` : ''}
            </span>
          </span>
          <b className="num">{formatNumber(item.amount)}</b>
        </li>
      ))}
    </ul>
  )
}

function CashList({ records, canDelete }: { records: readonly CashEntry[]; canDelete: boolean }) {
  const { t } = useTranslation()
  const toast = useToast()
  const remove = useDeleteCash()
  const [deleting, setDeleting] = useState<CashEntry | null>(null)
  if (records.length === 0) return <p className="muted sm">{t('money.cash.empty')}</p>
  return (
    <>
      <ul className="jm-lines">
        {records.map((record) => (
          <li key={record.id}>
            <span>
              <strong>{t(`money.cash.type.${record.type}`)}</strong>
              <span className="muted sm">
                {[formatTime(new Date(record.at)), record.by, record.description]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {record.banknotes ? (
                <span className="muted sm num">
                  {Object.entries(record.banknotes)
                    .sort((a, b) => Number(b[0]) - Number(a[0]))
                    .map(([note, count]) => `${formatNumber(Number(note))}×${count}`)
                    .join(', ')}
                </span>
              ) : null}
            </span>
            <b className="num">
              {record.type === 'cash_in' ? '+' : record.type === 'cash_out' ? '−' : ''}
              {formatNumber(record.amount)}
            </b>
            {canDelete ? (
              <button
                type="button"
                className="btn btn-sm btn-icon btn-danger"
                onClick={() => setDeleting(record)}
                aria-label={`${t('common.delete')}: ${t(`money.cash.type.${record.type}`)}`}
              >
                <Trash2 aria-hidden="true" />
              </button>
            ) : null}
          </li>
        ))}
      </ul>
      <ReasonModal
        open={deleting !== null}
        title={t('void.title')}
        sub={t('void.body', {
          name: deleting
            ? `${t(`money.cash.type.${deleting.type}`)}, ${formatNumber(deleting.amount)}`
            : '',
        })}
        confirmLabel={t('void.confirm')}
        danger
        pending={remove.isPending}
        onClose={() => setDeleting(null)}
        onConfirm={(reason) =>
          deleting &&
          remove.mutate(
            { id: deleting.id, reason },
            {
              onSuccess: () => {
                setDeleting(null)
                toast(t('void.done'))
              },
              onError: (error) => {
                setDeleting(null)
                toast(t(`errors.${toAppError(error).code}`), true)
              },
            },
          )
        }
      />
    </>
  )
}

function CloseModal({ report, onClose }: { report: DayReport; onClose: () => void }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const close = useCloseReport()
  const [note, setNote] = useState(report.closing?.note ?? '')
  const problems = report.checks.filter(
    (check) => check.status === 'warn' || check.status === 'critical',
  ).length
  return (
    <Modal
      open
      onClose={onClose}
      title={t('money.day.closeTitle')}
      sub={formatLongDate(dateFromKey(report.day), language)}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={close.isPending}
            onClick={() =>
              close.mutate(
                { day: report.day, note: note.trim() },
                {
                  onSuccess: () => {
                    toast(t('money.day.closed'))
                    onClose()
                  },
                  onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
                },
              )
            }
          >
            <Lock aria-hidden="true" />
            {close.isPending ? t('common.loading') : t('money.day.close')}
          </button>
        </>
      }
    >
      <div className={problems > 0 ? 'alert warn' : 'alert info'}>
        {problems > 0 ? t('money.day.problems', { n: problems }) : t('money.day.allGood')}
      </div>
      <Field label={t('money.day.note')} hint={t('money.day.noteHint')}>
        {(id) => (
          <textarea
            id={id}
            className="field"
            rows={3}
            maxLength={500}
            data-autofocus
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
      </Field>
    </Modal>
  )
}

function Block({
  title,
  sub,
  actions,
  children,
}: {
  title: string
  sub?: ReactNode
  actions?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="card">
      <SectionHead title={title} sub={sub} actions={actions} />
      {children}
    </section>
  )
}

function DayView({ report }: { report: DayReport }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const [cashType, setCashType] = useState<CashType | null>(null)
  const { data } = report
  const running = report.day === report.today
  const canCash = can(profile, 'cash', 'create') && report.cashRecords !== null
  const stats: { label: string; value: string; hint: ReactNode; bad?: boolean }[] = [
    {
      label: t('money.day.fuel'),
      value: formatNumber(data.fuel.total),
      hint: <Change value={data.fuel.total} base={report.yesterday.fuel} running={running} />,
    },
    {
      label: t('money.day.income'),
      value: formatNumber(data.other.total),
      hint: <Change value={data.other.total} base={report.yesterday.income} running={running} />,
    },
    {
      label: t(report.limited ? 'money.day.expenseCash' : 'money.day.expense'),
      value: formatNumber(data.expense.total),
      hint: t('money.day.vehicles', { n: formatNumber(data.vehicles) }),
    },
    report.limited
      ? {
          label: t('money.day.average'),
          value: formatNumber(data.vehicles > 0 ? Math.round(data.fuel.total / data.vehicles) : 0),
          hint: t('money.day.averageHint'),
        }
      : {
          label: t('money.day.profit'),
          value: report.profit === null ? '—' : signed(report.profit).replace('+', ''),
          hint: t(
            report.profit === null
              ? 'money.day.profitUnknown'
              : report.profitComplete
                ? 'money.day.profitHint'
                : 'money.day.profitPartial',
          ),
          bad: (report.profit ?? 0) < 0,
        },
  ]
  return (
    <>
      <div className="ad-grid mini-stats">
        {stats.map((item) => (
          <div key={item.label} className="card">
            <div className="stat-label">{item.label}</div>
            <div className="stat-value num" style={item.bad ? { color: 'var(--bad)' } : undefined}>
              {item.value}
            </div>
            <div className="muted sm">{item.hint}</div>
          </div>
        ))}
      </div>
      <div className="ml-day">
        <Block title={t('money.scheme.title')} sub={t('money.scheme.sub')}>
          <CashScheme report={report} />
          <h4 className="ml-h">{t('money.scheme.methods')}</h4>
          <MethodSplit report={report} />
        </Block>
        <Block title={t('money.check.title')} sub={t('money.check.sub')}>
          <Checks report={report} onCount={canCash ? setCashType : null} />
        </Block>
      </div>
      {report.cashRecords ? (
        <Block
          title={t('money.cash.list')}
          sub={t('money.cash.listSub')}
          actions={
            canCash ? (
              <div className="btn-row ml-noprint">
                <button type="button" className="btn btn-sm" onClick={() => setCashType('opening')}>
                  <Sunrise aria-hidden="true" />
                  {t('money.cash.type.opening')}
                </button>
                <button type="button" className="btn btn-sm" onClick={() => setCashType('cash_in')}>
                  <ArrowDownToLine aria-hidden="true" />
                  {t('money.cash.type.cash_in')}
                </button>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setCashType('cash_out')}
                >
                  <ArrowUpFromLine aria-hidden="true" />
                  {t('money.cash.type.cash_out')}
                </button>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => setCashType('closing')}
                >
                  <Calculator aria-hidden="true" />
                  {t('money.cash.count')}
                </button>
              </div>
            ) : null
          }
        >
          <CashList records={report.cashRecords} canDelete={can(profile, 'cash', 'delete')} />
        </Block>
      ) : null}
      <div className="ml-day">
        <Block title={t('money.hours.title')}>
          <HoursChart hours={report.hours} />
        </Block>
        <Block title={t('money.day.fuels')}>
          {report.fuels.length === 0 ? (
            <p className="muted sm">{t('money.hours.empty')}</p>
          ) : (
            <ul className="jm-lines">
              {report.fuels.map((fuel) => (
                <li key={fuel.id}>
                  <span>
                    <strong>
                      <i className="dot" style={{ background: seriesColor(fuel.colorSlot) }} />
                      {fuel.name[language]}
                    </strong>
                    <span className="muted sm">
                      {formatQuantity(fuel.quantity, fuel.unit, language)}
                    </span>
                  </span>
                  <b className="num">{formatNumber(fuel.amount)}</b>
                </li>
              ))}
            </ul>
          )}
        </Block>
      </div>
      <div className="ml-thirds">
        <Block title={t('money.day.income')}>
          <CategoryList items={report.income} empty={t('money.list.empty')} />
        </Block>
        {report.expenses ? (
          <Block title={t('money.day.expense')}>
            <CategoryList items={report.expenses} empty={t('money.list.empty')} />
          </Block>
        ) : null}
        {report.shifts.length > 0 ? (
          <Block title={t('nav.shifts')}>
            <ul className="jm-lines">
              {report.shifts.map((shift) => (
                <ShiftLine key={shift.id} shift={shift} />
              ))}
            </ul>
          </Block>
        ) : null}
      </div>
      {cashType ? (
        <CashModal type={cashType} report={report} onClose={() => setCashType(null)} />
      ) : null}
    </>
  )
}

/** Kunlik hisobot: pul sxemasi, tekshiruvlar, kassa sanog'i va kunni yopish. Ikkinchi bo'lim — davr jadvali */
export function DayPage({ admin = false }: { admin?: boolean }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const today = toDateKey(useNow())
  const [tab, setTab] = useState<'day' | 'period'>('day')
  const [picked, setDay] = useDayParam(today)
  const day = picked ?? today
  const [closing, setClosing] = useState(false)
  const query = useDayReport(day)
  const report = query.data
  const move = (count: number) => setDay(toDateKey(addDays(dateFromKey(day), count)))
  // Kassir davr jadvalini ko'rmaydi: unda hamma xarajatlar bor
  const seesPeriod = can(profile, 'finance', 'edit')
  const changed =
    report?.closing?.data &&
    closingState(report.data, report.closing.data, '9999-12-31') === 'changed'

  return (
    <div className="view">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c3)' } as CSSProperties}>
          <div className="res-ico">
            <CalendarCheck aria-hidden="true" />
          </div>
          <div>
            {admin ? <div className="eyebrow">{t('admin.title')}</div> : null}
            <h1>{t('money.day.title')}</h1>
            <p>{t('money.day.sub')}</p>
          </div>
        </div>
        {tab === 'day' && report ? (
          <div className="btn-row ml-noprint">
            <button type="button" className="btn" onClick={() => window.print()}>
              <Printer aria-hidden="true" />
              {t('money.day.print')}
            </button>
            {report.canClose ? (
              <button type="button" className="btn btn-primary" onClick={() => setClosing(true)}>
                <Lock aria-hidden="true" />
                {t(report.closing ? 'money.day.reclose' : 'money.day.close')}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>
      {seesPeriod ? (
        <Tabs<'day' | 'period'>
          label={t('money.day.title')}
          value={tab}
          onChange={setTab}
          options={[
            { value: 'day', label: t('money.day.tabDay') },
            { value: 'period', label: t('money.day.tabPeriod') },
          ]}
        />
      ) : null}
      {tab === 'period' && seesPeriod ? (
        <AdminDailyPage
          embedded
          canClose={profile.role === 'admin' || profile.role === 'owner'}
          onOpenDay={(key) => {
            setDay(key)
            setTab('day')
          }}
        />
      ) : (
        <>
          <div className="toolbar ml-toolbar ml-daybar">
            <div className="jm-nav">
              <button
                type="button"
                className="btn btn-icon"
                onClick={() => move(-1)}
                aria-label={t('money.day.prev')}
              >
                <ChevronLeft aria-hidden="true" />
              </button>
              <strong>{formatLongDate(dateFromKey(day), language)}</strong>
              <button
                type="button"
                className="btn btn-icon"
                disabled={day >= today}
                onClick={() => move(1)}
                aria-label={t('money.day.next')}
              >
                <ChevronRight aria-hidden="true" />
              </button>
            </div>
            <input
              type="date"
              className="field ml-noprint"
              aria-label={t('money.day.choose')}
              max={today}
              value={day}
              onChange={(event) => {
                const value = event.target.value
                if (isDateKey(value) && value <= today) setDay(value)
              }}
            />
            {report && report.day === day ? (
              <span
                className={
                  changed
                    ? 'badge badge-bad'
                    : report.closing
                      ? 'badge badge-ok'
                      : 'badge badge-warn'
                }
              >
                {t(
                  changed
                    ? 'money.day.stateChanged'
                    : report.closing
                      ? 'money.day.stateClosed'
                      : 'money.day.stateOpen',
                )}
              </span>
            ) : null}
          </div>
          {report?.closing && report.day === day ? (
            <div className={changed ? 'alert warn' : 'alert info'}>
              {t(changed ? 'money.day.changedNote' : 'money.day.closedNote', {
                time: formatDateTime(new Date(report.closing.closedAt), language),
                by: report.closing.auto
                  ? t('money.day.bySystem')
                  : (report.closing.by ?? t('common.unknownUser')),
              })}
              {report.closing.note ? <div>{report.closing.note}</div> : null}
            </div>
          ) : null}
          {query.isPending ? (
            <Skel height={420} />
          ) : query.isError ? (
            <div className="alert">{t(`errors.${toAppError(query.error).code}`)}</div>
          ) : (
            <div className={query.isPlaceholderData ? 'ml-stale' : undefined}>
              <DayView report={query.data} />
            </div>
          )}
        </>
      )}
      {closing && report && report.day === day ? (
        <CloseModal report={report} onClose={() => setClosing(false)} />
      ) : null}
    </div>
  )
}
