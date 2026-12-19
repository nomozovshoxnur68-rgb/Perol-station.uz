import {
  ArrowDownLeft,
  ArrowUpRight,
  Bot,
  CircleCheck,
  FileSpreadsheet,
  Plug,
  Sparkles,
  TriangleAlert,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Seg, Skel } from '@/features/admin/kit'
import { useLanguage } from '@/i18n/useLanguage'
import { addDays, dateFromKey, formatDayMonth, formatTime, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { KindBadge, Money } from '../components/shared'
import type { ReconcileRow } from './api'
import { ImportModal } from './ImportModal'
import { useReconcile, useTerminalSources, useTerminalTransactions } from './queries'

/** Farq shu summadan kichik bo'lsa — "mos" (yaxlitlash, tiyinlar) */
const TOLERANCE = 1000

function sum(rows: ReconcileRow[], pick: (row: ReconcileRow) => number): number {
  return rows.reduce((total, row) => total + pick(row), 0)
}

// ── Tepadagi umumiy ko'rinish ───────────────────────────────────────────────

/** Kunning karta tushumi: kassir kiritgani, bank/terminal yuborgani va farqi */
export function TerminalHero({ day }: { day: string }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const reconcile = useReconcile({ from: day, to: day })
  const sources = useTerminalSources()
  const now = useNow(60_000)
  const rows = reconcile.data ?? []
  const manual = sum(rows, (row) => row.manualIn - row.manualRefund)
  const autoCount = sum(rows, (row) => row.autoCount)
  const auto = sum(rows, (row) => row.autoIn - row.autoOut)
  const diff = autoCount > 0 ? auto - manual : null
  const connected = (sources.data ?? []).filter((source) => source.hasKey && source.isActive)
  const live = connected.filter(
    (source) =>
      source.lastSeenAt && now.getTime() - new Date(source.lastSeenAt).getTime() < 3 * 3_600_000,
  )
  const state = diff === null ? 'none' : Math.abs(diff) < TOLERANCE ? 'ok' : 'gap'

  return (
    <section className="th" aria-label={t('panels.terminal.hero.label')}>
      <div className="th-main">
        <div className="th-eyebrow">
          {day === toDateKey(now) ? t('panels.today') : formatDayMonth(dateFromKey(day), language)}
          {' · '}
          {t('panels.terminal.hero.title')}
        </div>
        <div className="th-total num">
          {reconcile.isPending ? '…' : formatNumber(manual)}
          <span>{t('panels.terminal.hero.currency')}</span>
        </div>
        <div className="th-kinds">
          {rows
            .filter((row) => row.manualIn > 0 || row.autoIn > 0)
            .map((row) => (
              <span key={row.kind} className="th-kind">
                <KindBadge kind={row.kind} />
                <span className="num">{formatNumber(row.manualIn - row.manualRefund)}</span>
              </span>
            ))}
        </div>
      </div>
      <div className="th-tiles">
        <div className="th-tile">
          <span>{t('panels.terminal.hero.manual')}</span>
          <strong className="num">{formatNumber(manual)}</strong>
        </div>
        <div className="th-tile">
          <span>{t('panels.terminal.hero.auto')}</span>
          <strong className="num">{autoCount > 0 ? formatNumber(auto) : '—'}</strong>
        </div>
        <div className={`th-tile th-state ${state}`}>
          <span>{t('panels.terminal.hero.diff')}</span>
          <strong className="num">
            {state === 'none'
              ? t('panels.terminal.hero.noAuto')
              : state === 'ok'
                ? t('panels.terminal.hero.match')
                : `${(diff ?? 0) > 0 ? '+' : '−'}${formatNumber(Math.abs(diff ?? 0))}`}
          </strong>
        </div>
      </div>
      <div className="th-foot">
        <span className={`th-dot ${live.length > 0 ? 'on' : ''}`} aria-hidden="true" />
        {connected.length === 0
          ? t('panels.terminal.hero.noSources')
          : t('panels.terminal.hero.sources', { live: live.length, total: connected.length })}
        <span className="th-ai">
          <Sparkles aria-hidden="true" />
          {t('panels.terminal.hero.ai')}
        </span>
      </div>
    </section>
  )
}

// ── Avtomatik kelganlar ─────────────────────────────────────────────────────

export function AutoTab({ day, canImport }: { day: string; canImport: boolean }) {
  const { t } = useTranslation()
  const transactions = useTerminalTransactions({ from: day, to: day })
  const [importing, setImporting] = useState(false)
  const rows = transactions.data ?? []
  const totalIn = rows
    .filter((row) => row.direction === 'in')
    .reduce((total, row) => total + row.amount, 0)
  const totalOut = rows
    .filter((row) => row.direction === 'out')
    .reduce((total, row) => total + row.amount, 0)

  return (
    <>
      <div className="ad-grid mini-stats">
        <div className="card">
          <div className="stat-label">{t('panels.terminal.auto.in')}</div>
          <div className="stat-value num ta-in">
            {totalIn > 0 ? '+' : ''}
            {formatNumber(totalIn)}
          </div>
          <div className="stat-sub">
            {t('panels.terminal.countN', {
              n: rows.filter((row) => row.direction === 'in').length,
            })}
          </div>
        </div>
        <div className="card">
          <div className="stat-label">{t('panels.terminal.auto.out')}</div>
          <div className="stat-value num ta-out">
            {totalOut > 0 ? '−' : ''}
            {formatNumber(totalOut)}
          </div>
          <div className="stat-sub">{t('panels.terminal.auto.outSub')}</div>
        </div>
        <div className="card">
          <div className="stat-label">{t('panels.terminal.auto.net')}</div>
          <div className="stat-value num">{formatNumber(totalIn - totalOut)}</div>
          <div className="stat-sub">{t('panels.terminal.auto.netSub')}</div>
        </div>
      </div>

      <div className="card">
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('panels.terminal.auto.title')}</h2>
            <div className="muted sm">{t('panels.terminal.auto.sub')}</div>
          </div>
          {canImport ? (
            <button type="button" className="btn btn-sm" onClick={() => setImporting(true)}>
              <FileSpreadsheet aria-hidden="true" />
              {t('panels.terminal.import.button')}
            </button>
          ) : null}
        </div>
        {transactions.isPending ? (
          <Skel height={200} />
        ) : transactions.isError ? (
          <div className="alert">{t(`errors.${toAppError(transactions.error).code}`)}</div>
        ) : rows.length === 0 ? (
          <div className="empty ta-empty">
            <Bot aria-hidden="true" />
            <p>{t('panels.terminal.auto.empty')}</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="tbl" style={{ minWidth: 720 }}>
              <thead>
                <tr>
                  <th>{t('panels.terminal.auto.time')}</th>
                  <th>{t('panels.terminal.kind')}</th>
                  <th className="right">{t('panels.terminal.amount')}</th>
                  <th>{t('panels.terminal.auto.card')}</th>
                  <th>{t('panels.terminal.auto.reference')}</th>
                  <th>{t('panels.terminal.auto.source')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td className="num">{formatTime(new Date(row.occurredAt))}</td>
                    <td>
                      <KindBadge kind={row.kind} />
                    </td>
                    <td className={`right num ${row.direction === 'out' ? 'ta-out' : 'ta-in'}`}>
                      <span className="ta-dir">
                        {row.direction === 'out' ? (
                          <ArrowUpRight aria-hidden="true" />
                        ) : (
                          <ArrowDownLeft aria-hidden="true" />
                        )}
                        {row.direction === 'out' ? '−' : '+'}
                        {formatNumber(row.amount)}
                      </span>
                    </td>
                    <td className="muted num">{row.cardMask ?? '—'}</td>
                    <td className="muted">{row.reference ?? '—'}</td>
                    <td>
                      {row.origin === 'bank_file' ? (
                        <span className="badge badge-info" title={row.importFile ?? undefined}>
                          <FileSpreadsheet aria-hidden="true" />
                          {t('panels.terminal.auto.fromFile')}
                        </span>
                      ) : (
                        <span className="badge badge-ok">
                          <Plug aria-hidden="true" />
                          {row.sourceName ?? t('panels.terminal.auto.fromDevice')}
                        </span>
                      )}
                      {row.description ? <div className="muted sm">{row.description}</div> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {importing ? <ImportModal open onClose={() => setImporting(false)} /> : null}
    </>
  )
}

// ── Solishtirish ────────────────────────────────────────────────────────────

type CheckRange = 'week' | 'month'

function StateCell({ diff, has }: { diff: number | null; has: boolean }) {
  const { t } = useTranslation()
  if (!has || diff === null) return <span className="muted">—</span>
  if (Math.abs(diff) < TOLERANCE) {
    return (
      <span className="badge badge-ok">
        <CircleCheck aria-hidden="true" />
        {t('panels.terminal.check.match')}
      </span>
    )
  }
  return (
    <span className="badge badge-warn">
      <TriangleAlert aria-hidden="true" />
      {diff > 0 ? '+' : '−'}
      {formatNumber(Math.abs(diff))}
    </span>
  )
}

export function CheckTab({ today }: { today: string }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const [range, setRange] = useState<CheckRange>('week')
  const from = toDateKey(addDays(dateFromKey(today), range === 'week' ? -6 : -29))
  const reconcile = useReconcile({ from, to: today })
  const rows = reconcile.data ?? []
  const gaps = rows.filter(
    (row) =>
      (row.autoCount > 0 && Math.abs(row.autoIn - row.manualIn) >= TOLERANCE) ||
      (row.zTotal !== null && Math.abs(row.zTotal - row.manualIn) >= TOLERANCE),
  ).length

  return (
    <>
      <div className={`ta-inline ${gaps > 0 ? 'warn' : 'ok'}`} role="status">
        {gaps > 0 ? <TriangleAlert aria-hidden="true" /> : <CircleCheck aria-hidden="true" />}
        <span>
          {gaps > 0
            ? t('panels.terminal.check.gaps', { n: gaps })
            : t('panels.terminal.check.allGood')}
        </span>
      </div>
      <div className="card">
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('panels.terminal.check.title')}</h2>
            <div className="muted sm">{t('panels.terminal.check.sub')}</div>
          </div>
          <Seg<CheckRange>
            label={t('panels.terminal.check.title')}
            value={range}
            onChange={setRange}
            options={[
              { value: 'week', label: t('panels.terminal.check.week') },
              { value: 'month', label: t('panels.terminal.check.month') },
            ]}
          />
        </div>
        {reconcile.isPending ? (
          <Skel height={240} />
        ) : reconcile.isError ? (
          <div className="alert">{t(`errors.${toAppError(reconcile.error).code}`)}</div>
        ) : rows.length === 0 ? (
          <div className="empty">{t('panels.terminal.check.empty')}</div>
        ) : (
          <div className="table-wrap">
            <table className="tbl ta-check" style={{ minWidth: 860 }}>
              <thead>
                <tr>
                  <th>{t('panels.day')}</th>
                  <th>{t('panels.terminal.kind')}</th>
                  <th className="right">{t('panels.terminal.check.manual')}</th>
                  <th className="right">{t('panels.terminal.check.auto')}</th>
                  <th>{t('panels.terminal.check.autoState')}</th>
                  <th className="right">{t('panels.terminal.check.z')}</th>
                  <th>{t('panels.terminal.check.zState')}</th>
                  <th className="right">{t('panels.terminal.check.bank')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const firstOfDay = index === 0 || rows[index - 1]?.day !== row.day
                  return (
                    <tr key={`${row.day}-${row.kind}`} className={firstOfDay ? 'ta-day-start' : ''}>
                      <td className="num">
                        {firstOfDay ? formatDayMonth(dateFromKey(row.day), language) : ''}
                      </td>
                      <td>
                        <KindBadge kind={row.kind} />
                      </td>
                      <td className="right">
                        <Money value={row.manualIn} />
                      </td>
                      <td className="right">
                        {row.autoCount > 0 ? (
                          <Money value={row.autoIn} />
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        <StateCell diff={row.autoIn - row.manualIn} has={row.autoCount > 0} />
                      </td>
                      <td className="right">
                        <Money value={row.zTotal} />
                      </td>
                      <td>
                        <StateCell
                          diff={row.zTotal === null ? null : row.zTotal - row.manualIn}
                          has={row.zTotal !== null}
                        />
                      </td>
                      <td className="right">
                        <Money value={row.bank} />
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="muted sm ta-note">
          <Sparkles aria-hidden="true" />
          {t('panels.terminal.check.note')}
        </p>
      </div>
    </>
  )
}
