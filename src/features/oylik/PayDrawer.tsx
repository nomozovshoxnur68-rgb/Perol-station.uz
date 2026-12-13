import { Download, PencilLine, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CloseButton, Drawer, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { FixShiftById, SourceTag } from '@/features/jamoa/Attendance'
import { Avatar } from '@/features/jamoa/Avatar'
import { MonthNav, PaySheet } from '@/features/jamoa/Payroll'
import { usePayDetail } from '@/features/jamoa/queries'
import { useMinutesText, useMonthText, usePositionText, useRateText } from '@/features/jamoa/texts'
import type { PayDay, PayDetail } from '@/features/jamoa/types'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { dateFromKey, formatDayMonth, formatShortWeekday, formatTime } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'

const time = (iso: string | null) => (iso ? formatTime(new Date(iso)) : '…')

/** Kunma-kun: qachon keldi-ketdi, tanaffus, soat, rejadan ortig'i va shu kunning puli */
function DaysTable({
  detail,
  canFix,
  onFix,
}: {
  detail: PayDetail
  canFix: boolean
  onFix: (day: PayDay) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const minutesText = useMinutesText()
  const { days } = detail
  const monthly = days.length > 0 && days.every((day) => day.kind === 'month' || day.kind === null)
  const total = {
    hours: days.reduce((sum, day) => sum + day.hours, 0),
    overtime: days.reduce((sum, day) => sum + day.overtime, 0),
    pay: days.reduce((sum, day) => sum + day.pay + day.overtimePay, 0),
  }
  if (days.length === 0) return <p className="muted sm">{t('oylik.days.empty')}</p>
  return (
    <>
      {monthly ? <p className="muted sm">{t('oylik.days.monthly')}</p> : null}
      <div className="table-wrap">
        <table className="tbl oy-days">
          <thead>
            <tr>
              <th>{t('oylik.days.day')}</th>
              <th>{t('oylik.days.time')}</th>
              <th className="right">{t('team.att.break')}</th>
              <th className="right">{t('team.col.hours')}</th>
              <th className="right">{t('oylik.days.over')}</th>
              <th className="right">{t('oylik.days.pay')}</th>
              {canFix ? (
                <th>
                  <span className="sr-only">{t('common.actions')}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {days.map((day) => {
              const date = dateFromKey(day.day)
              return (
                <tr key={day.shiftId}>
                  <td className="nowrap">
                    <strong>{formatDayMonth(date, language)}</strong>
                    <span className="muted sm"> {formatShortWeekday(date, language)}</span>
                  </td>
                  <td className="nowrap">
                    <span className="num">
                      {time(day.openedAt)}–{time(day.closedAt)}
                    </span>
                    <SourceTag source={day.closeSource ?? day.openSource} />
                    {day.lateMinutes ? (
                      <small className="oy-tag warn">
                        {t('team.att.lateShort', { time: minutesText(day.lateMinutes) })}
                      </small>
                    ) : null}
                    {day.earlyMinutes ? (
                      <small className="oy-tag warn">
                        {t('team.att.earlyShort', { time: minutesText(day.earlyMinutes) })}
                      </small>
                    ) : null}
                    {day.fixed ? (
                      <small
                        className="oy-tag info"
                        title={day.fixReason ?? t('team.att.noReason')}
                      >
                        <ShieldCheck aria-hidden="true" />
                        {t('team.att.fixed')}
                      </small>
                    ) : null}
                  </td>
                  <td className="right num">
                    {day.breakMinutes > 0 ? minutesText(day.breakMinutes) : '—'}
                  </td>
                  <td className="right num">{formatNumber(day.hours, 2)}</td>
                  <td className={cn('right num', day.overtime > 0 && 'oy-pos')}>
                    {day.overtime > 0 ? `+${formatNumber(day.overtime, 2)}` : '—'}
                  </td>
                  <td className="right num">
                    {day.pay + day.overtimePay > 0 ? formatNumber(day.pay + day.overtimePay) : '—'}
                  </td>
                  {canFix ? (
                    <td className="right">
                      <button
                        type="button"
                        className="btn btn-sm btn-icon"
                        onClick={() => onFix(day)}
                        aria-label={`${t('team.att.fix')}: ${formatDayMonth(date, language)}`}
                        title={t('team.att.fix')}
                      >
                        <PencilLine aria-hidden="true" />
                      </button>
                    </td>
                  ) : null}
                </tr>
              )
            })}
          </tbody>
          <tfoot>
            <tr>
              <td colSpan={3}>
                <strong>{t('oylik.days.total', { n: days.length })}</strong>
              </td>
              <td className="right num">
                <strong>{formatNumber(total.hours, 2)}</strong>
              </td>
              <td className="right num">
                {total.overtime > 0 ? `+${formatNumber(total.overtime, 2)}` : '—'}
              </td>
              <td className="right num">
                <strong>{total.pay > 0 ? formatNumber(total.pay) : '—'}</strong>
              </td>
              {canFix ? <td /> : null}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  )
}

/** Bitta xodimning oyligi: qanday hisoblandi, berilgan pullar, kunma-kun ish vaqti */
export function PayDrawer({
  employeeId,
  month,
  onMonth,
  onClose,
}: {
  employeeId: string
  month: string
  onMonth: (month: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const positionText = usePositionText()
  const rateText = useRateText()
  const monthText = useMonthText()
  const detail = usePayDetail(employeeId, month)
  const [fixing, setFixing] = useState<{ shiftId: string; day: string } | null>(null)
  const canFix = can(profile, 'shifts', 'edit')
  const data = detail.data
  const row = data?.pay ?? null

  async function exportSlip() {
    if (!data || !row) return
    try {
      const { exportXlsx } = await import('@/lib/xlsx')
      const money = { width: 16, numFmt: '#,##0' }
      await exportXlsx(`oylik_${data.fullName.replace(/\s+/g, '_')}_${month.slice(0, 7)}.xlsx`, [
        {
          name: t('oylik.slip.sheet'),
          columns: [
            { header: t('oylik.slip.item'), width: 34 },
            { header: t('oylik.slip.value'), ...money },
          ],
          rows: [
            [data.fullName, null],
            [`${positionText(data)} · ${monthText(month)}`, null],
            [rateText(row.rate), null],
            [t('team.col.shifts'), row.shifts],
            [t('team.col.hours'), row.hours],
            [t('oylik.xl.overtimeHours'), row.overtimeHours],
            [t('team.pay.monthPart'), row.monthFull],
            [t('oylik.xl.shiftPay'), row.shiftPay],
            [t('team.pay.overtime'), row.overtimePay],
            [t('team.pay.percent'), row.percent],
            [t('team.pay.kind.bonus'), row.bonus],
            [t('team.pay.kind.allowance'), row.allowance],
            [t('team.pay.kind.fine'), -row.fine],
            [t('team.pay.total'), row.totalFull],
            [t('team.pay.paid'), row.paid],
            [t('team.pay.left'), row.leftFull],
          ],
        },
        {
          name: t('oylik.slip.days'),
          columns: [
            { header: t('oylik.days.day'), width: 14 },
            { header: t('team.att.came'), width: 10 },
            { header: t('team.att.left'), width: 10 },
            { header: t('team.att.break'), width: 10, numFmt: '#,##0' },
            { header: t('team.col.hours'), width: 9, numFmt: '#,##0.00' },
            { header: t('oylik.days.over'), width: 10, numFmt: '#,##0.00' },
            { header: t('oylik.days.pay'), ...money },
            { header: t('team.att.reason'), width: 30 },
          ],
          rows: data.days.map((day) => [
            formatDayMonth(dateFromKey(day.day), language),
            time(day.openedAt),
            time(day.closedAt),
            day.breakMinutes,
            day.hours,
            day.overtime,
            day.pay + day.overtimePay,
            day.fixed ? (day.fixReason ?? '') : '',
          ]),
        },
      ])
    } catch {
      toast(t('excel.exportError'), true)
    }
  }

  return (
    <Drawer open onClose={onClose} label={data?.fullName ?? t('nav.oylik')}>
      <div className="drawer-head">
        <Avatar employeeId={employeeId} name={data?.fullName ?? ''} size="lg" />
        <div className="fill">
          <h2>{data?.fullName ?? '…'}</h2>
          <div className="muted sm">
            {data ? `${positionText(data)} · ${rateText(row?.rate ?? null)}` : ''}
          </div>
        </div>
        <CloseButton onClick={onClose} />
      </div>
      <div className="btn-row jm-drawer-actions">
        <MonthNav month={month} onChange={onMonth} />
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => void exportSlip()}
          disabled={!row}
        >
          <Download aria-hidden="true" />
          {t('oylik.slip.button')}
        </button>
      </div>
      {detail.isError ? (
        <div className="alert">{t(`errors.${toAppError(detail.error).code}`)}</div>
      ) : !data ? (
        <Skel height={320} />
      ) : (
        <>
          {row ? (
            <>
              <ul className="oy-chips">
                <li>
                  <b className="num">{formatNumber(row.shifts)}</b>
                  <small>{t('oylik.chip.shifts')}</small>
                </li>
                <li>
                  <b className="num">{formatNumber(row.hours, 1)}</b>
                  <small>{t('oylik.chip.hours')}</small>
                </li>
                <li className={row.overtimeHours > 0 ? 'plus' : undefined}>
                  <b className="num">{formatNumber(row.overtimeHours, 1)}</b>
                  <small>{t('oylik.chip.overtime')}</small>
                </li>
                <li className={row.late > 0 ? 'warn' : undefined}>
                  <b className="num">{formatNumber(row.late)}</b>
                  <small>{t('oylik.chip.late')}</small>
                </li>
              </ul>
              <h3 className="oy-h">{t('oylik.how')}</h3>
              <PaySheet key={month} row={row} month={month} showOpen={false} />
            </>
          ) : (
            <p className="muted">{t('team.pay.mineEmpty')}</p>
          )}
          {data.open[0] ? (
            <div className="alert info">
              {t('oylik.days.openNow', {
                time: formatTime(new Date(data.open[0].openedAt)),
                hours: formatNumber(data.open[0].hours, 1),
              })}
            </div>
          ) : null}
          <h3 className="oy-h">{t('oylik.days.title')}</h3>
          <DaysTable
            detail={data}
            canFix={canFix}
            onFix={(day) => setFixing({ shiftId: day.shiftId, day: day.day })}
          />
        </>
      )}
      {fixing ? (
        <FixShiftById shiftId={fixing.shiftId} day={fixing.day} onClose={() => setFixing(null)} />
      ) : null}
    </Drawer>
  )
}
