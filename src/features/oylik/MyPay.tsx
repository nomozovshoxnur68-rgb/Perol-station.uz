import { Banknote, Gift, UserRound, Wallet } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { SectionHead, Skel } from '@/features/admin/kit'
import { MonthNav } from '@/features/jamoa/Payroll'
import { usePayDetail, usePayroll } from '@/features/jamoa/queries'
import { useMonthText, usePositionText, useRateText } from '@/features/jamoa/texts'
import type { PayRow } from '@/features/jamoa/types'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatDateTime, monthStartKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { paidShare } from './calc'
import { DaysTable } from './PayDrawer'
import { PayScheme, WorkStats } from './PayFlow'

/** Mukofot, jarima va berilgan pullar ro'yxati (faqat ko'rish) */
function MyLines({ row }: { row: PayRow }) {
  const { t } = useTranslation()
  const language = useLanguage()
  return (
    <div className="oy-my-lines">
      <section className="card">
        <SectionHead title={t('oylik.my.items')} />
        {row.items.length === 0 ? (
          <p className="muted sm">{t('oylik.my.noItems')}</p>
        ) : (
          <ul className="jm-lines">
            {row.items.map((item) => (
              <li key={item.id}>
                <span>
                  <strong>{t(`team.pay.kind.${item.kind}`)}</strong>
                  <span className="muted sm">{item.note}</span>
                </span>
                <b className={`num ${item.kind === 'fine' ? 'minus' : 'plus'}`}>
                  {item.kind === 'fine' ? '−' : '+'}
                  {formatNumber(item.amount)}
                </b>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="card">
        <SectionHead title={t('team.pay.payments')} />
        {row.payments.length === 0 ? (
          <p className="muted sm">{t('team.pay.noPayments')}</p>
        ) : (
          <ul className="jm-lines">
            {row.payments.map((item) => (
              <li key={item.id}>
                <span>
                  <strong>{formatDateTime(new Date(item.at), language)}</strong>
                  <span className="muted sm">
                    {t(`paymentMethods.${item.method}`)}
                    {item.note ? ` · ${item.note}` : ''}
                  </span>
                </span>
                <b className="num">{formatNumber(item.amount)}</b>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

/** Kunma-kun ish vaqti (o'z smenalari) */
function MyDays({ employeeId, month }: { employeeId: string; month: string }) {
  const { t } = useTranslation()
  const detail = usePayDetail(employeeId, month)
  return (
    <section className="card">
      <SectionHead title={t('oylik.days.title')} sub={t('oylik.my.daysSub')} />
      {detail.isError ? (
        <div className="alert">{t(`errors.${toAppError(detail.error).code}`)}</div>
      ) : !detail.data ? (
        <Skel height={200} />
      ) : (
        <DaysTable detail={detail.data} canFix={false} onFix={() => undefined} />
      )}
    </section>
  )
}

/**
 * "Mening oyligim": oylik ruxsati yo'q xodim (kassir, operator, boshqaruvchi) faqat o'zinikini
 * ko'radi — qancha hisoblandi, qanday yig'ildi, qancha berildi, qancha qoldi, qancha ishladi.
 * Boshqalarning oyligi ko'rinmaydi (baza ham faqat o'z qatorini qaytaradi).
 */
export function MyPay() {
  const { t } = useTranslation()
  const positionText = usePositionText()
  const rateText = useRateText()
  const monthText = useMonthText()
  const current = monthStartKey(useNow())
  const [month, setMonth] = useState(current)
  const payroll = usePayroll(month)
  const running = month === current
  const row = payroll.data?.rows.find((item) => item.mine) ?? payroll.data?.rows[0] ?? null
  const total = row ? (running ? row.totalNow : row.totalFull) : 0
  const left = row ? (running ? row.leftNow : row.leftFull) : 0

  return (
    <div className="view oy">
      <div className="dash-hero">
        <div className="res-head" style={{ '--k': 'var(--c2)' } as CSSProperties}>
          <div className="res-ico">
            <Wallet aria-hidden="true" />
          </div>
          <div>
            <h1>{t('oylik.my.title')}</h1>
            <p>{t('oylik.my.sub')}</p>
          </div>
        </div>
        <div className="btn-row">
          <MonthNav month={month} onChange={setMonth} />
        </div>
      </div>

      {payroll.isPending ? (
        <Skel height={360} />
      ) : payroll.isError ? (
        <div className="alert">{t(`errors.${toAppError(payroll.error).code}`)}</div>
      ) : !row ? (
        <section className="card oy-my-empty">
          <UserRound aria-hidden="true" />
          <b>{t('oylik.my.noneTitle')}</b>
          <p className="muted">{t('oylik.my.none')}</p>
        </section>
      ) : (
        <>
          <section className="card oy-hero oy-my">
            <div className="oy-hero-main">
              <small>
                {monthText(month)} · {t(running ? 'oylik.sum.now' : 'oylik.sum.total')}
              </small>
              <b className="oy-big num">
                {formatNumber(total)}
                <span>{t('oylik.som')}</span>
              </b>
              <div
                className="oy-bar"
                role="progressbar"
                aria-label={t('oylik.sum.paidShare')}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={paidShare(row.paid, total)}
              >
                <span style={{ width: `${paidShare(row.paid, total)}%` }} />
              </div>
              <div className="oy-legend">
                <span>
                  <i className="paid" />
                  {t('team.pay.paid')}: <b className="num">{formatNumber(row.paid)}</b>
                </span>
                <span>
                  <i />
                  {t(left < 0 ? 'oylik.flow.over' : 'oylik.flow.left')}:{' '}
                  <b className={cn('num', left < 0 && 'oy-neg')}>{formatNumber(Math.abs(left))}</b>
                </span>
              </div>
            </div>
            <ul className="oy-facts">
              <li>
                <UserRound aria-hidden="true" />
                <b>{row.fullName}</b>
                <small>{positionText(row)}</small>
              </li>
              <li className={cn(!row.rate && 'warn')}>
                <Banknote aria-hidden="true" />
                <b className="oy-fact-text">
                  {row.rate ? rateText(row.rate) : t('team.rate.none')}
                </b>
                <small>{t('team.rate.title')}</small>
              </li>
              {running ? (
                <li>
                  <Wallet aria-hidden="true" />
                  <b className="num">{formatNumber(row.forecast)}</b>
                  <small>{t('oylik.my.forecast')}</small>
                </li>
              ) : null}
              <li>
                <Gift aria-hidden="true" />
                <b className="num">{formatNumber(row.bonus + row.allowance - row.fine)}</b>
                <small>{t('oylik.my.extra')}</small>
              </li>
            </ul>
          </section>

          <section className="card">
            <SectionHead title={t('oylik.my.work')} sub={t('oylik.my.workSub')} />
            <WorkStats totals={row} running={running} cars={row.cars} />
            {row.openShifts > 0 ? (
              <div className="alert info oy-gap">
                {t('team.pay.openShifts', { n: row.openShifts })}
              </div>
            ) : null}
          </section>

          <PayScheme totals={row} running={running} sub={t('oylik.my.schemeSub')} />
          <MyLines row={row} />
          <MyDays employeeId={row.employeeId} month={month} />
        </>
      )}
    </div>
  )
}
