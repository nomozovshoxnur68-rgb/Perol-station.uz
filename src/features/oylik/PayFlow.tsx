import {
  Banknote,
  CalendarDays,
  CalendarX2,
  Car,
  Clock,
  Gift,
  Percent,
  Timer,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { SectionHead } from '@/features/admin/kit'
import type { PayRow } from '@/features/jamoa/types'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'
import { paidShare, partShares, payParts, type PartKey, type PayTotals } from './calc'

const signed = (value: number) => `${value < 0 ? '−' : ''}${formatNumber(Math.abs(value))}`

/** Har bir qismning rangi: kategoriyalar palitrasidan, jarima — qizil */
const PART_COLOR: Record<PartKey, string> = {
  month: 'var(--c1)',
  shift: 'var(--c3)',
  overtime: 'var(--c4)',
  percent: 'var(--c7)',
  extra: 'var(--c6)',
  absence: 'var(--warn)',
  fine: 'var(--bad)',
}

/**
 * Hisoblash sxemasi: oylik qaysi qismlardan yig'ilgani (rangli chiziq va izohlar), keyin
 * Hisoblandi − Berildi = Beriladi, joriy oyda esa oy oxiriga prognoz.
 * Bitta xodim uchun ham, butun jamoa uchun ham (yig'indi) ishlaydi.
 */
export function PayScheme({
  totals,
  running,
  title,
  sub,
  bare = false,
}: {
  totals: PayTotals
  running: boolean
  title?: string
  sub?: string
  /** Karta ramkasisiz (xodim oynasi ichida) */
  bare?: boolean
}) {
  const { t } = useTranslation()
  const parts = payParts(totals, running)
  const shares = partShares(parts)
  const total = running ? totals.totalNow : totals.totalFull
  const left = running ? totals.leftNow : totals.leftFull
  const restMonth = running ? totals.monthFull - totals.monthNow : 0
  const ahead = running ? totals.forecast - total : 0

  const hint = (key: PartKey): string => {
    switch (key) {
      case 'month':
        return running
          ? t('oylik.flow.hint.monthNow', { amount: formatNumber(totals.monthFull) })
          : t('oylik.flow.hint.monthFull')
      case 'shift':
        return t('oylik.flow.hint.shift', {
          shifts: formatNumber(totals.shifts),
          hours: formatNumber(totals.hours, 1),
        })
      case 'overtime':
        return t('oylik.flow.hint.overtime', { hours: formatNumber(totals.overtimeHours, 1) })
      case 'percent':
        return t('oylik.flow.hint.percent', { amount: formatNumber(totals.sales) })
      case 'extra':
        return t('oylik.flow.hint.extra', {
          bonus: formatNumber(totals.bonus),
          allowance: formatNumber(totals.allowance),
        })
      case 'absence':
        return t('oylik.flow.hint.absence', { n: formatNumber(totals.missedDays) })
      case 'fine':
        return t('oylik.flow.hint.fine')
    }
  }

  const body = (
    <div className="oy-flow">
      {shares.length > 0 ? (
        <div className="oy-flow-bar" aria-hidden="true">
          {shares.map((part) => (
            <span
              key={part.key}
              style={{ width: `${part.share}%`, '--k': PART_COLOR[part.key] } as CSSProperties}
            />
          ))}
        </div>
      ) : null}
      {parts.length === 0 ? (
        <p className="muted sm">{t('oylik.flow.empty')}</p>
      ) : (
        <ol className="oy-flow-parts">
          {parts.map((part, index) => (
            <li
              key={part.key}
              className={cn(part.value < 0 && 'is-minus')}
              style={{ '--k': PART_COLOR[part.key] } as CSSProperties}
            >
              <span className="oy-flow-op" aria-hidden="true">
                {part.value < 0 ? '−' : index === 0 ? '' : '+'}
              </span>
              <i aria-hidden="true" />
              <span className="oy-flow-name">
                <b>{t(`oylik.flow.part.${part.key}`)}</b>
                <small>{hint(part.key)}</small>
              </span>
              <b className="num oy-flow-value">{formatNumber(Math.abs(part.value))}</b>
            </li>
          ))}
        </ol>
      )}
      <div className="oy-flow-eq">
        <div className="is-total">
          <small>{t(running ? 'oylik.flow.totalNow' : 'oylik.flow.total')}</small>
          <b className="num">{signed(total)}</b>
        </div>
        <span className="oy-flow-sign" aria-hidden="true">
          −
        </span>
        <div>
          <small>{t('oylik.flow.paid')}</small>
          <b className="num">{formatNumber(totals.paid)}</b>
          <span className="oy-bar" aria-hidden="true">
            <span style={{ width: `${paidShare(totals.paid, total)}%` }} />
          </span>
        </div>
        <span className="oy-flow-sign" aria-hidden="true">
          =
        </span>
        <div className={cn('is-left', left < 0 && 'is-over')}>
          <small>{t(left < 0 ? 'oylik.flow.over' : 'oylik.flow.left')}</small>
          <b className="num">{formatNumber(Math.abs(left))}</b>
        </div>
      </div>
      {running && ahead > 0 ? (
        <div className="oy-flow-forecast">
          <TrendingUp aria-hidden="true" />
          <span>
            <b>{t('oylik.flow.forecast', { amount: formatNumber(totals.forecast) })}</b>
            <small>
              {[
                restMonth > 0
                  ? t('oylik.flow.forecastMonth', { amount: formatNumber(restMonth) })
                  : null,
                totals.planPay > 0
                  ? t('oylik.flow.forecastPlan', {
                      n: formatNumber(totals.planShifts),
                      amount: formatNumber(totals.planPay),
                    })
                  : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </small>
          </span>
        </div>
      ) : null}
    </div>
  )

  if (bare) return body
  return (
    <section className="card">
      <SectionHead title={title ?? t('oylik.flow.title')} sub={sub ?? t('oylik.flow.sub')} />
      {body}
    </section>
  )
}

/** Ish ko'rsatkichlari: smena, ish kuni, soat, ortiqcha soat, kechikish, kelmagan, rejada */
export function WorkStats({
  totals,
  running,
  cars = null,
}: {
  totals: PayTotals
  running: boolean
  /** Taxminan nechta mashinaga xizmat qilgan (null — ma'lumot yo'q) */
  cars?: number | null
}) {
  const { t } = useTranslation()
  const stats: {
    key: 'shifts' | 'days' | 'hours' | 'overtime' | 'late' | 'missed' | 'cars' | 'plan'
    value: string
    tone?: 'plus' | 'warn' | 'info'
    icon: LucideIcon
  }[] = [
    { key: 'shifts', value: formatNumber(totals.shifts), icon: Clock },
    { key: 'days', value: formatNumber(totals.days), icon: CalendarDays },
    { key: 'hours', value: formatNumber(totals.hours, 1), icon: Timer },
    {
      key: 'overtime',
      value: formatNumber(totals.overtimeHours, 1),
      icon: TrendingUp,
      ...(totals.overtimeHours > 0 ? { tone: 'plus' as const } : {}),
    },
    {
      key: 'late',
      value: formatNumber(totals.late),
      icon: Clock,
      ...(totals.late > 0 ? { tone: 'warn' as const } : {}),
    },
    {
      key: 'missed',
      value: formatNumber(totals.missed),
      icon: CalendarX2,
      ...(totals.missed > 0 ? { tone: 'warn' as const } : {}),
    },
    ...(cars !== null ? [{ key: 'cars' as const, value: formatNumber(cars), icon: Car }] : []),
    ...(running
      ? [
          {
            key: 'plan' as const,
            value: formatNumber(totals.planShifts),
            icon: CalendarDays,
            tone: 'info' as const,
          },
        ]
      : []),
  ]
  return (
    <ul className="oy-stats">
      {stats.map((stat) => (
        <li key={stat.key} className={stat.tone}>
          <stat.icon aria-hidden="true" />
          <b className="num">{stat.value}</b>
          <small>{t(`oylik.stat.${stat.key}`)}</small>
        </li>
      ))}
    </ul>
  )
}

/** Qanday hisoblanadi: har bir qoida formulasi va uni ishlatayotgan xodimlar soni */
export function PayRules({ rows }: { rows: readonly PayRow[] }) {
  const { t } = useTranslation()
  const count = (test: (row: PayRow) => boolean) => rows.filter(test).length
  const rules: {
    key: 'month' | 'absence' | 'day' | 'shift' | 'hour' | 'overtime' | 'percent' | 'extra' | 'paid'
    icon: LucideIcon
    color: string
    n: number | null
  }[] = [
    {
      key: 'month',
      icon: CalendarDays,
      color: PART_COLOR.month,
      n: count((row) => row.rate?.kind === 'month'),
    },
    {
      key: 'absence',
      icon: CalendarX2,
      color: PART_COLOR.absence,
      n: count((row) => row.rate?.kind === 'month' && row.rate.workDays !== null),
    },
    {
      key: 'day',
      icon: CalendarDays,
      color: PART_COLOR.shift,
      n: count((row) => row.rate?.kind === 'day'),
    },
    {
      key: 'shift',
      icon: Clock,
      color: PART_COLOR.shift,
      n: count((row) => row.rate?.kind === 'shift'),
    },
    {
      key: 'hour',
      icon: Timer,
      color: PART_COLOR.shift,
      n: count((row) => row.rate?.kind === 'hour'),
    },
    {
      key: 'overtime',
      icon: TrendingUp,
      color: PART_COLOR.overtime,
      n: count((row) => (row.rate?.overtimeRate ?? 0) > 0),
    },
    {
      key: 'percent',
      icon: Percent,
      color: PART_COLOR.percent,
      n: count((row) => (row.rate?.salesPercent ?? 0) > 0),
    },
    { key: 'extra', icon: Gift, color: PART_COLOR.extra, n: null },
    { key: 'paid', icon: Banknote, color: 'var(--accent)', n: null },
  ]
  return (
    <section className="card">
      <SectionHead title={t('oylik.rules.title')} sub={t('oylik.rules.sub')} />
      <ul className="oy-rules">
        {rules.map((rule) => (
          <li key={rule.key} style={{ '--k': rule.color } as CSSProperties}>
            <span className="oy-rule-ico">
              <rule.icon aria-hidden="true" />
            </span>
            <div>
              <b>{t(`oylik.rules.${rule.key}.title`)}</b>
              <code>{t(`oylik.rules.${rule.key}.formula`)}</code>
              <small>{t(`oylik.rules.${rule.key}.note`)}</small>
            </div>
            {rule.n !== null ? (
              <span className={cn('oy-rule-n', rule.n === 0 && 'is-zero')}>
                {t('oylik.rules.people', { n: rule.n })}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
