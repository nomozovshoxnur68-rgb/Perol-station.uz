import { Download, Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SectionHead, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useTabel } from '@/features/jamoa/queries'
import { useMinutesText, usePositionText } from '@/features/jamoa/texts'
import type { TabelCell, TabelRow } from '@/features/jamoa/types'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { dateFromKey, formatShortWeekday } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'

const hoursText = (value: number | null) =>
  value === null ? '' : formatNumber(value, Number.isInteger(value) ? 0 : 1)

/** Katakdagi qisqa belgi: soat, "×" — kelmadi, "•" — rejada */
function cellText(cell: TabelCell) {
  if (cell.state === 'absent') return '×'
  if (cell.state === 'plan') return '·'
  return hoursText(cell.hours)
}

/** Tabel: har bir xodim, oyning har bir kuni — necha soat ishladi, kechikdimi, kelmadimi */
export function TabelTab({
  month,
  monthLabel,
  onOpen,
}: {
  month: string
  monthLabel: string
  onOpen: (employeeId: string) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const minutesText = useMinutesText()
  const positionText = usePositionText()
  const tabel = useTabel(month)
  const [search, setSearch] = useState('')

  if (tabel.isPending) return <Skel height={420} />
  if (tabel.isError) {
    return <div className="alert">{t(`errors.${toAppError(tabel.error).code}`)}</div>
  }
  const data = tabel.data
  const days = Array.from({ length: data.days }, (_, index) => index + 1)
  const keyOf = (day: number) => `${month.slice(0, 8)}${String(day).padStart(2, '0')}`
  const weekday = (day: number) => formatShortWeekday(dateFromKey(keyOf(day)), language)
  // Toshkentda shanba va yakshanba
  const weekend = new Set(
    days.filter((day) => {
      const index = new Date(`${keyOf(day)}T07:00:00Z`).getUTCDay()
      return index === 0 || index === 6
    }),
  )
  const todayIndex = data.today.slice(0, 8) === month.slice(0, 8) ? Number(data.today.slice(8)) : 0
  const query = search.trim().toLowerCase()
  const rows = data.rows.filter((row) => !query || row.fullName.toLowerCase().includes(query))
  const sum = (pick: (row: TabelRow) => number) => rows.reduce((total, row) => total + pick(row), 0)

  const title = (row: TabelRow, day: number, cell: TabelCell) =>
    [
      `${row.fullName}, ${day} · ${weekday(day)}`,
      t(`oylik.tabel.state.${cell.state ?? 'plan'}`),
      cell.hours !== null ? t('oylik.tabel.hours', { n: hoursText(cell.hours) }) : null,
      cell.planned !== null ? t('oylik.tabel.planned', { n: hoursText(cell.planned) }) : null,
      cell.late ? t('team.att.lateShort', { time: minutesText(cell.late) }) : null,
      cell.early ? t('team.att.earlyShort', { time: minutesText(cell.early) }) : null,
      cell.fixed ? t('team.att.fixed') : null,
      cell.count > 1 ? t('oylik.tabel.count', { n: cell.count }) : null,
    ]
      .filter(Boolean)
      .join('\n')

  async function exportExcel() {
    try {
      const { exportXlsx } = await import('@/lib/xlsx')
      await exportXlsx(`tabel_${month.slice(0, 7)}.xlsx`, [
        {
          name: t('oylik.tabs.tabel'),
          columns: [
            { header: t('team.col.employee'), width: 28 },
            ...days.map((day) => ({ header: String(day), width: 5 })),
            { header: t('oylik.tabel.days'), width: 8, numFmt: '#,##0' },
            { header: t('team.col.hours'), width: 9, numFmt: '#,##0.0' },
            { header: t('oylik.tabel.plan'), width: 9, numFmt: '#,##0.0' },
            { header: t('oylik.tabel.late'), width: 9, numFmt: '#,##0' },
            { header: t('oylik.tabel.absent'), width: 9, numFmt: '#,##0' },
          ],
          rows: rows.map((row) => [
            row.fullName,
            ...days.map((day) => {
              const cell = row.cells[day]
              if (!cell) return null
              return cell.state === 'absent' ? 'X' : cell.state === 'plan' ? '' : cell.hours
            }),
            row.totals.days,
            row.totals.hours,
            row.totals.planned,
            row.totals.late,
            row.totals.absent,
          ]),
        },
      ])
    } catch {
      toast(t('excel.exportError'), true)
    }
  }

  return (
    <section className="card">
      <SectionHead
        title={t('oylik.tabel.title', { month: monthLabel })}
        sub={t('oylik.tabel.sub')}
        actions={
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => void exportExcel()}
            disabled={rows.length === 0}
          >
            <Download aria-hidden="true" />
            Excel
          </button>
        }
      />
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
        <ul className="oy-legend-cells" aria-label={t('oylik.tabel.legend')}>
          {(['work', 'open', 'absent', 'plan'] as const).map((state) => (
            <li key={state}>
              <span className={cn('oy-cell', `s-${state}`)} aria-hidden="true">
                {state === 'work' ? '12' : state === 'open' ? '5' : state === 'absent' ? '×' : '·'}
              </span>
              {t(`oylik.tabel.state.${state}`)}
            </li>
          ))}
          <li>
            <span className="oy-cell s-work late" aria-hidden="true">
              8
            </span>
            {t('oylik.tabel.lateMark')}
          </li>
          <li>
            <span className="oy-cell s-work fixed" aria-hidden="true">
              8
            </span>
            {t('team.att.fixed')}
          </li>
        </ul>
      </div>
      {rows.length === 0 ? (
        <p className="muted">{data.rows.length === 0 ? t('oylik.tabel.empty') : t('team.notFound')}</p>
      ) : (
        <div className="table-wrap oy-tabel-wrap">
          <table className="oy-tabel">
            <thead>
              <tr>
                <th className="who" scope="col">
                  {t('team.col.employee')}
                </th>
                {days.map((day) => (
                  <th
                    key={day}
                    scope="col"
                    className={cn(weekend.has(day) && 'we', day === todayIndex && 'today')}
                  >
                    <span>{day}</span>
                    <small>{weekday(day)}</small>
                  </th>
                ))}
                <th scope="col" className="tot">
                  {t('oylik.tabel.days')}
                </th>
                <th scope="col" className="tot">
                  {t('team.col.hours')}
                </th>
                <th scope="col" className="tot">
                  {t('oylik.tabel.plan')}
                </th>
                <th scope="col" className="tot">
                  {t('oylik.tabel.late')}
                </th>
                <th scope="col" className="tot">
                  {t('oylik.tabel.absent')}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.employeeId} className={row.isActive ? undefined : 'off'}>
                  <th scope="row" className="who">
                    <button type="button" className="link-btn" onClick={() => onOpen(row.employeeId)}>
                      {row.fullName}
                    </button>
                    <small className="muted">{positionText(row)}</small>
                  </th>
                  {days.map((day) => {
                    const cell = row.cells[day]
                    return (
                      <td
                        key={day}
                        className={cn(weekend.has(day) && 'we', day === todayIndex && 'today')}
                      >
                        {cell ? (
                          <button
                            type="button"
                            className={cn(
                              'oy-cell',
                              `s-${cell.state ?? 'plan'}`,
                              cell.late !== null && 'late',
                              cell.fixed && 'fixed',
                            )}
                            title={title(row, day, cell)}
                            aria-label={title(row, day, cell).replace(/\n/g, ', ')}
                            onClick={() => onOpen(row.employeeId)}
                          >
                            {cellText(cell)}
                          </button>
                        ) : null}
                      </td>
                    )
                  })}
                  <td className="tot num">{formatNumber(row.totals.days)}</td>
                  <td className="tot num">
                    <strong>{formatNumber(row.totals.hours, 1)}</strong>
                  </td>
                  <td className="tot num muted">{formatNumber(row.totals.planned, 0)}</td>
                  <td className={cn('tot num', row.totals.late > 0 && 'warn')}>
                    {row.totals.late > 0 ? row.totals.late : '—'}
                  </td>
                  <td className={cn('tot num', row.totals.absent > 0 && 'bad')}>
                    {row.totals.absent > 0 ? row.totals.absent : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className="who">
                  {t('oylik.tabel.total')}
                </th>
                {days.map((day) => {
                  const hours = rows.reduce((total, row) => total + (row.cells[day]?.hours ?? 0), 0)
                  return (
                    <td key={day} className={cn('num', weekend.has(day) && 'we')}>
                      {hours > 0 ? formatNumber(hours, 0) : ''}
                    </td>
                  )
                })}
                <td className="tot num">{formatNumber(sum((row) => row.totals.days))}</td>
                <td className="tot num">
                  <strong>{formatNumber(sum((row) => row.totals.hours), 1)}</strong>
                </td>
                <td className="tot num muted">
                  {formatNumber(sum((row) => row.totals.planned), 0)}
                </td>
                <td className="tot num">{sum((row) => row.totals.late) || '—'}</td>
                <td className="tot num">{sum((row) => row.totals.absent) || '—'}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  )
}
