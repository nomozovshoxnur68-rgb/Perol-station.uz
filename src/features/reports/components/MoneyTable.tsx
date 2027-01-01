import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { panelPath } from '@/app/navigation'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatNumber } from '@/lib/format'
import { dotted, rowLabel } from '../labels'
import type { MoneyColumn } from '../columns'
import { sumRows, type MoneyRow } from '../money'

/** Sana ustuni yon tomonga surilganda ham ko'rinib turadi (telefonda muhim) */
const DATE_CELL = 'sticky left-0 z-[1] px-4 text-left whitespace-nowrap tabular-nums sm:px-5'

/** Kunlik (yoki oylik) jadval: litr, tushum, terminal, naqd, xarajat va qoldiq */
export function MoneyTable({
  rows,
  columns,
  byMonth,
}: {
  rows: readonly MoneyRow[]
  columns: readonly MoneyColumn[]
  byMonth: boolean
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const profile = useCurrentProfile()
  const linked = !byMonth && canAccess(profile, 'kunlik')
  const total = sumRows(rows)

  const cell = (column: MoneyColumn, row: MoneyRow, bold = false) => {
    const value = column.value(row)
    return (
      <td
        key={column.key}
        className={cn(
          'px-2 py-2.5 text-right whitespace-nowrap tabular-nums last:pr-4 sm:last:pr-5',
          bold || column.strong ? 'font-semibold' : '',
          value < 0
            ? 'text-danger-ink'
            : column.key === 'net'
              ? 'text-success-ink'
              : value === 0
                ? 'text-ink-faint'
                : 'text-ink',
        )}
      >
        {formatNumber(value, column.digits)}
      </td>
    )
  }

  return (
    <div className="max-h-[30rem] overflow-auto print:max-h-none print:overflow-visible">
      <table className="w-full text-left text-sm print:text-[10px]">
        <thead className="sticky top-0 z-10 bg-panel text-xs text-ink-muted">
          <tr className="border-y border-glass-line">
            <th scope="col" className={cn(DATE_CELL, 'bg-panel py-3 font-medium')}>
              {t('reports.table.date')}
            </th>
            {columns.map((column) => (
              <th
                key={column.key}
                scope="col"
                className="px-2 py-3 text-right font-medium whitespace-nowrap last:pr-4 sm:last:pr-5"
              >
                <span className="inline-flex items-center gap-1.5">
                  {column.color && (
                    <span
                      aria-hidden="true"
                      className="size-2 rounded-full"
                      style={{ backgroundColor: column.color }}
                    />
                  )}
                  {column.label}
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-glass-line">
          {[...rows].reverse().map((row) => (
            <tr key={row.key} className="group transition-colors hover:bg-panel-2">
              <td className={cn(DATE_CELL, 'bg-card py-2.5 text-ink group-hover:bg-panel-2')}>
                {byMonth ? (
                  rowLabel(row.key, true, language).full
                ) : linked ? (
                  <Link to={panelPath('kunlik', row.key)} className="hover:text-accent">
                    {dotted(row.key)}
                  </Link>
                ) : (
                  dotted(row.key)
                )}
              </td>
              {columns.map((column) => cell(column, row))}
            </tr>
          ))}
        </tbody>
        <tfoot className="sticky bottom-0 z-10 bg-panel">
          <tr className="border-t border-glass-line font-semibold">
            <th scope="row" className={cn(DATE_CELL, 'bg-panel py-3 text-ink')}>
              {t('reports.table.total')}
            </th>
            {columns.map((column) => cell(column, total, true))}
          </tr>
        </tfoot>
      </table>
    </div>
  )
}
