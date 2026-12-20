import { ChevronRight, FileSpreadsheet } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Switch } from '@/features/admin/kit'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { dateFromKey, formatDayMonth, formatShortWeekday } from '@/lib/dates'
import { formatNumber, formatUnit, type FuelUnit } from '@/lib/format'
import type { TerminalKind } from '../types'
import { Bars } from './Bars'
import { FLOW_TOLERANCE, type FlowDay } from './flow'
import { KindName, StateBadge } from './FlowParts'
import {
  isProblem,
  scopeDays,
  shownAmount,
  usedKinds,
  type Scope,
  type ScopeDay,
  type ScopeTotals,
} from './scope'
import { useScopeName } from './useScopeName'
import './flow.css'

/**
 * Kunma-kun: «Umumiy» da har bir karta turi — alohida ustun, bitta kartada — kiritilgan va
 * bankdagi summa yonma-yon. Kun bosilsa, shu kunning har bir to'lovi ochiladi.
 */
export function DaysPanel({
  days,
  scope,
  totals,
  unit,
  onOpen,
}: {
  days: readonly FlowDay[]
  scope: Scope
  totals: ScopeTotals
  unit: FuelUnit | null
  onOpen: (day: string) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const name = useScopeName()
  const [onlyProblems, setOnlyProblems] = useState(false)
  const all = scopeDays(days, scope)
  // Muammosi qolmagan bo'lsa, filtr ham o'z-o'zidan o'chadi
  const filtered = onlyProblems && totals.problems > 0
  const rows = filtered ? all.filter((row) => isProblem(row.state)) : all
  const kinds = scope === null ? usedKinds(days) : []
  const flowOf = (row: ScopeDay) => days.find((day) => day.day === row.day)

  if (all.length === 0) {
    return (
      <div className="card">
        <div className="empty ta-empty">
          <FileSpreadsheet aria-hidden="true" />
          <p>
            {scope === null
              ? t('panels.terminal.flow.empty')
              : t('panels.terminal.days.emptyKind', { kind: name(scope) })}
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="card tm-days">
      {all.length > 1 ? (
        <Bars
          title={t('panels.terminal.days.chart')}
          onOpen={onOpen}
          bars={[...all].reverse().map((row) => {
            const date = dateFromKey(row.day)
            return {
              key: row.day,
              value: shownAmount(row),
              label: String(Number(row.day.slice(8))),
              text: `${formatDayMonth(date, language)}, ${formatShortWeekday(date, language).toLowerCase()}: ${formatNumber(shownAmount(row))} ${t('common.currency')}`,
              flag: isProblem(row.state),
            }
          })}
        />
      ) : null}

      {totals.problems > 0 ? (
        <div className="tm-filter">
          <Switch
            checked={filtered}
            onChange={setOnlyProblems}
            label={t('panels.terminal.days.onlyProblems')}
          />
          <span>
            {t('panels.terminal.days.onlyProblems')} ({totals.problems})
          </span>
        </div>
      ) : null}

      <div className="tm-scroll">
        <table className="tbl tm-table">
          <thead>
            <tr>
              <th scope="col">{t('panels.day')}</th>
              {kinds.map((kind) => (
                <th key={kind} scope="col" className="right tm-wide">
                  <KindName kind={kind} />
                </th>
              ))}
              {scope === null ? (
                <th scope="col" className="right">
                  {t('reports.table.total')}
                </th>
              ) : (
                <>
                  <th scope="col" className="right tm-wide">
                    {t('panels.terminal.flow.payments')}
                  </th>
                  <th scope="col" className="right">
                    {t('panels.terminal.flow.entered')}
                  </th>
                  <th scope="col" className="right tm-wide">
                    {t('panels.terminal.flow.bankSum')}
                  </th>
                  {unit ? (
                    <th scope="col" className="right tm-wide">
                      ≈ {formatUnit(unit, language)}
                    </th>
                  ) : null}
                </>
              )}
              <th scope="col">{t('panels.terminal.days.check')}</th>
              <th scope="col" className="tm-go">
                <span className="sr-only">{t('common.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const date = dateFromKey(row.day)
              const day = flowOf(row)
              return (
                <tr key={row.day} className="tm-row" onClick={() => onOpen(row.day)}>
                  <th scope="row">
                    {/* Klaviatura uchun tugma; bosilishi qatorning o'ziga yetib boradi */}
                    <button type="button" className="tm-day">
                      {formatDayMonth(date, language)}
                      <small>{formatShortWeekday(date, language)}</small>
                    </button>
                  </th>
                  {kinds.map((kind) => (
                    <KindCell key={kind} day={day} kind={kind} />
                  ))}
                  {scope === null ? (
                    <td className="right num">
                      <strong className={cn(row.entered === null && 'tm-soft')}>
                        {formatNumber(shownAmount(row))}
                      </strong>
                    </td>
                  ) : (
                    <>
                      <td className="right num tm-wide">
                        {formatNumber(row.bankCount || row.enteredCount)}
                      </td>
                      <td className="right num">
                        <strong>{row.entered === null ? '—' : formatNumber(row.entered)}</strong>
                      </td>
                      <td className="right num tm-wide">
                        {row.bank === null ? '—' : formatNumber(row.bank)}
                      </td>
                      {unit ? (
                        <td className="right num muted tm-wide">
                          {row.volume === null ? '—' : formatNumber(row.volume)}
                        </td>
                      ) : null}
                    </>
                  )}
                  <td>
                    <StateBadge day={row} />
                  </td>
                  <td className="tm-go">
                    <ChevronRight aria-hidden="true" />
                  </td>
                </tr>
              )
            })}
          </tbody>
          {filtered ? null : (
            <tfoot>
              <tr>
                <th scope="row">{t('panels.terminal.days.sum', { n: totals.days })}</th>
                {kinds.map((kind) => (
                  <td key={kind} className="right num tm-wide">
                    {formatNumber(
                      days.reduce((sum, day) => sum + (cellOf(day, kind).entered ?? 0), 0),
                    )}
                  </td>
                ))}
                {scope === null ? (
                  <td className="right num">
                    <strong>{formatNumber(totals.entered)}</strong>
                  </td>
                ) : (
                  <>
                    <td className="right num tm-wide">{formatNumber(totals.count)}</td>
                    <td className="right num">
                      <strong>{formatNumber(totals.entered)}</strong>
                    </td>
                    <td className="right num tm-wide">{formatNumber(totals.bank)}</td>
                    {unit ? (
                      <td className="right num muted tm-wide">
                        {totals.volume === null ? '—' : formatNumber(totals.volume)}
                      </td>
                    ) : null}
                  </>
                )}
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  )
}

/** Bitta kun × karta: kiritilgan summa, bo'lmasa bankdagisi; farqi bo'lsa — bankdagi summa ham */
function cellOf(day: FlowDay | undefined, kind: TerminalKind) {
  const entered = day?.enteredKinds.find((item) => item.kind === kind)?.net ?? null
  const bank = day?.kinds.find((item) => item.kind === kind)?.net ?? null
  const hasFile = day ? day.count > 0 || day.refunds > 0 : false
  const gap =
    hasFile && day?.entered !== null && Math.abs((bank ?? 0) - (entered ?? 0)) >= FLOW_TOLERANCE
  return { shown: entered ?? bank, entered, bank, gap }
}

function KindCell({ day, kind }: { day: FlowDay | undefined; kind: TerminalKind }) {
  const { t } = useTranslation()
  const { shown, entered, bank, gap } = cellOf(day, kind)
  return (
    <td className="right num tm-wide">
      {shown === null ? (
        <span className="tm-none">—</span>
      ) : (
        <span className={cn(entered === null && 'tm-soft')}>{formatNumber(shown)}</span>
      )}
      {gap ? (
        <small className="warn-text">
          {entered === null
            ? t('panels.terminal.scope.state.notEntered')
            : t('panels.terminal.days.inBank', { sum: formatNumber(bank ?? 0) })}
        </small>
      ) : null}
    </td>
  )
}
