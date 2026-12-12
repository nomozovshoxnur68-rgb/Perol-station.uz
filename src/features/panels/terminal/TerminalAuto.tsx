import {
  ArrowDownLeft,
  ArrowUpRight,
  Bot,
  CircleCheck,
  FileSpreadsheet,
  Landmark,
  LoaderCircle,
  Pencil,
  Plug,
  Plus,
  Sparkles,
  Trash2,
  TriangleAlert,
  Upload,
} from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmModal, Modal, Seg, Skel, Switch } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useLanguage } from '@/i18n/useLanguage'
import { addDays, dateFromKey, formatDayMonth, formatTime, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { DeviceKeyPanel } from '../components/DeviceKey'
import { KindBadge, Money } from '../components/shared'
import { TERMINAL_KINDS, type TerminalKind } from '../types'
import type { ReconcileRow, TerminalSource } from './api'
import { parseCsv, parseStatement, type StatementResult } from './bankStatement'
import {
  useDeleteTerminalSource,
  useImportStatement,
  useIssueTerminalKey,
  useReconcile,
  useRevokeTerminalKey,
  useSaveTerminalSource,
  useTerminalSources,
  useTerminalTransactions,
} from './queries'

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

function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const fileId = useId()
  const run = useImportStatement()
  const now = useNow(60_000)
  const [file, setFile] = useState<File | null>(null)
  const [rows, setRows] = useState<(string | number | null)[][] | null>(null)
  const [kind, setKind] = useState<TerminalKind>('uzcard')
  const [reading, setReading] = useState(false)
  const [readError, setReadError] = useState(false)
  const parsed: StatementResult | null = rows ? parseStatement(rows, kind) : null
  // Baza kelajakdagi va 400 kundan eski to'lovni qabul qilmaydi — ularni oldindan chiqarib tashlaymiz
  const items = (parsed?.items ?? []).filter((item) => {
    const at = Date.parse(item.time)
    return at <= now.getTime() + 5 * 60_000 && at >= now.getTime() - 399 * 86_400_000
  })
  const skipped = (parsed?.skipped ?? 0) + (parsed?.items.length ?? 0) - items.length
  const totalIn = items
    .filter((item) => item.type === 'payment')
    .reduce((total, item) => total + item.amount, 0)
  const totalOut = items
    .filter((item) => item.type === 'refund')
    .reduce((total, item) => total + item.amount, 0)

  async function read(next: File | null) {
    setFile(next)
    setRows(null)
    setReadError(false)
    if (!next) return
    setReading(true)
    try {
      if (/\.csv$/i.test(next.name) || next.type === 'text/csv') {
        setRows(parseCsv(await next.text()))
      } else {
        const { importXlsx } = await import('@/lib/xlsx')
        const sheets = await importXlsx(next, { keepTime: true })
        // Sarlavhasi topiladigan birinchi varaq
        const sheet =
          sheets.find((item) => parseStatement(item.rows, 'other').headerRow >= 0) ?? sheets[0]
        setRows(sheet?.rows ?? [])
      }
    } catch {
      setReadError(true)
    } finally {
      setReading(false)
    }
  }

  function submit() {
    if (!file || items.length === 0) return
    run.mutate(
      { items, file: file.name },
      {
        onSuccess: (result) => {
          toast(
            t('panels.terminal.import.done', {
              saved: result.saved,
              duplicates: result.duplicates,
            }),
          )
          onClose()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      wide
      title={t('panels.terminal.import.title')}
      sub={t('panels.terminal.import.sub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={run.isPending || items.length === 0}
          >
            {run.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Upload aria-hidden="true" />
            )}
            {t('panels.terminal.import.submit', { n: items.length })}
          </button>
        </>
      }
    >
      <div className="ta-import">
        <label className="ta-drop" htmlFor={fileId}>
          <FileSpreadsheet aria-hidden="true" />
          <strong>{file ? file.name : t('panels.terminal.import.pick')}</strong>
          <span className="muted sm">{t('panels.terminal.import.formats')}</span>
          <input
            id={fileId}
            type="file"
            accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            className="sr-only"
            onChange={(event) => void read(event.target.files?.[0] ?? null)}
          />
        </label>
        {reading ? <Skel height={80} /> : null}
        {readError ? <div className="alert">{t('panels.terminal.import.readError')}</div> : null}
        {parsed && parsed.headerRow < 0 ? (
          <div className="alert warn">{t('panels.terminal.import.noHeader')}</div>
        ) : null}
        {parsed && parsed.headerRow >= 0 ? (
          <>
            <div className="ta-import-stats">
              <span>
                {t('panels.terminal.import.found', { n: items.length })}
                {skipped > 0 ? ` · ${t('panels.terminal.import.skipped', { n: skipped })}` : ''}
              </span>
              <span className="ta-in num">
                {totalIn > 0 ? '+' : ''}
                {formatNumber(totalIn)}
              </span>
              <span className="ta-out num">
                {totalOut > 0 ? '−' : ''}
                {formatNumber(totalOut)}
              </span>
            </div>
            {parsed.defaulted > 0 ? (
              <div>
                <span className="lbl">
                  {t('panels.terminal.import.defaultKind', { n: parsed.defaulted })}
                </span>
                <Seg<TerminalKind>
                  label={t('panels.terminal.kind')}
                  value={kind}
                  onChange={setKind}
                  options={TERMINAL_KINDS.map((value) => ({
                    value,
                    label: t(`panels.kinds.${value}`),
                  }))}
                />
              </div>
            ) : null}
            {items.length > 0 ? (
              <div className="table-wrap">
                <table className="tbl">
                  <thead>
                    <tr>
                      <th>{t('panels.terminal.auto.time')}</th>
                      <th>{t('panels.terminal.kind')}</th>
                      <th className="right">{t('panels.terminal.amount')}</th>
                      <th>{t('panels.terminal.auto.reference')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.slice(0, 8).map((item, index) => (
                      <tr key={`${item.time}-${index}`}>
                        <td className="num">{item.time.slice(0, 16).replace('T', ' ')}</td>
                        <td>
                          <KindBadge kind={item.kind} />
                        </td>
                        <td className={`right num ${item.type === 'refund' ? 'ta-out' : 'ta-in'}`}>
                          {item.type === 'refund' ? '−' : '+'}
                          {formatNumber(item.amount)}
                        </td>
                        <td className="muted">{item.id ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {items.length > 8 ? (
              <div className="muted sm">
                {t('panels.terminal.import.more', { n: items.length - 8 })}
              </div>
            ) : null}
          </>
        ) : null}
        <p className="muted sm">{t('panels.terminal.import.note')}</p>
      </div>
    </Modal>
  )
}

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

// ── Ulash: manbalar va kalitlar ─────────────────────────────────────────────

function SourceModal({ source, onClose }: { source: TerminalSource | null; onClose: () => void }) {
  const { t } = useTranslation()
  const toast = useToast()
  const save = useSaveTerminalSource()
  const nameId = useId()
  const [name, setName] = useState(source?.name ?? '')
  const [kind, setKind] = useState<TerminalKind>(source?.defaultKind ?? 'uzcard')
  const [active, setActive] = useState(source?.isActive ?? true)
  const [shown, setShown] = useState(false)
  const invalid = name.trim().length === 0 || name.trim().length > 60

  function submit() {
    setShown(true)
    if (invalid) return
    save.mutate(
      { id: source?.id ?? null, input: { name, defaultKind: kind, isActive: active } },
      {
        onSuccess: () => {
          toast(t('panels.terminal.connect.saved'))
          onClose()
        },
        onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
      },
    )
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={source ? t('panels.terminal.connect.edit') : t('panels.terminal.connect.add')}
      sub={t('panels.terminal.connect.modalSub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={save.isPending}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div>
          <label className="lbl" htmlFor={nameId}>
            {t('panels.terminal.connect.name')}
          </label>
          <input
            id={nameId}
            className="field"
            value={name}
            maxLength={60}
            placeholder={t('panels.terminal.connect.namePlaceholder')}
            aria-invalid={shown && invalid}
            onChange={(event) => setName(event.target.value)}
          />
          {shown && invalid ? <div className="err">{t('validation.required')}</div> : null}
        </div>
        <div className="ta-switch">
          <span className="lbl">{t('panels.terminal.connect.active')}</span>
          <Switch
            checked={active}
            onChange={setActive}
            label={t('panels.terminal.connect.active')}
          />
        </div>
        <div className="span2">
          <span className="lbl">{t('panels.terminal.connect.defaultKind')}</span>
          <Seg<TerminalKind>
            label={t('panels.terminal.connect.defaultKind')}
            value={kind}
            onChange={setKind}
            options={TERMINAL_KINDS.map((value) => ({ value, label: t(`panels.kinds.${value}`) }))}
          />
        </div>
      </div>
    </Modal>
  )
}

const TERMINAL_SAMPLE = JSON.stringify(
  {
    id: 'RRN412233',
    amount: 150000,
    time: '2026-12-15T10:42:00+05:00',
    kind: 'uzcard',
    type: 'payment',
    card: '8600 **** **** 1234',
  },
  null,
  2,
)

export function ConnectTab({
  isAdmin,
  canImport,
  initialOpenId = null,
}: {
  isAdmin: boolean
  canImport: boolean
  /** Qurilmalar → Umumiy ko'rinishdan kelinsa — shu manba tanlangan holda ochiladi */
  initialOpenId?: string | null
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const sources = useTerminalSources()
  const issue = useIssueTerminalKey()
  const revoke = useRevokeTerminalKey()
  const remove = useDeleteTerminalSource()
  const [openId, setOpenId] = useState<string | null>(initialOpenId)
  const [editing, setEditing] = useState<{ source: TerminalSource | null } | null>(null)
  const [deleting, setDeleting] = useState<TerminalSource | null>(null)
  const [importing, setImporting] = useState(false)
  const list = sources.data ?? []
  const opened = list.find((source) => source.id === openId) ?? list[0] ?? null

  return (
    <>
      <div className="ta-ways">
        <div className="card ta-way">
          <Plug aria-hidden="true" />
          <div>
            <strong>{t('panels.terminal.connect.way1')}</strong>
            <p className="muted sm">{t('panels.terminal.connect.way1Body')}</p>
          </div>
        </div>
        <div className="card ta-way">
          <FileSpreadsheet aria-hidden="true" />
          <div>
            <strong>{t('panels.terminal.connect.way2')}</strong>
            <p className="muted sm">{t('panels.terminal.connect.way2Body')}</p>
            {canImport ? (
              <button type="button" className="btn btn-sm" onClick={() => setImporting(true)}>
                <Upload aria-hidden="true" />
                {t('panels.terminal.import.button')}
              </button>
            ) : null}
          </div>
        </div>
        <div className="card ta-way">
          <Landmark aria-hidden="true" />
          <div>
            <strong>{t('panels.terminal.connect.way3')}</strong>
            <p className="muted sm">{t('panels.terminal.connect.way3Body')}</p>
          </div>
        </div>
      </div>

      <div className="ta-connect">
        <div className="card">
          <div className="section-head">
            <div>
              <h2 className="section-title">{t('panels.terminal.connect.title')}</h2>
              <div className="muted sm">{t('panels.terminal.connect.sub')}</div>
            </div>
            {isAdmin ? (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setEditing({ source: null })}
              >
                <Plus aria-hidden="true" />
                {t('panels.terminal.connect.add')}
              </button>
            ) : null}
          </div>
          {sources.isPending ? (
            <Skel height={140} />
          ) : sources.isError ? (
            <div className="alert">{t(`errors.${toAppError(sources.error).code}`)}</div>
          ) : list.length === 0 ? (
            <div className="empty ta-empty">
              <Plug aria-hidden="true" />
              <p>
                {isAdmin
                  ? t('panels.terminal.connect.emptyAdmin')
                  : t('panels.terminal.connect.empty')}
              </p>
            </div>
          ) : (
            <ul className="ta-sources">
              {list.map((source) => (
                <li key={source.id}>
                  <button
                    type="button"
                    className={`ta-source ${opened?.id === source.id ? 'active' : ''}`}
                    aria-pressed={opened?.id === source.id}
                    onClick={() => setOpenId(source.id)}
                  >
                    <Plug aria-hidden="true" />
                    <span>
                      <strong>{source.name}</strong>
                      <span className="muted sm">
                        {t(`panels.kinds.${source.defaultKind}`)}
                        {source.isActive ? '' : ` · ${t('panels.terminal.connect.off')}`}
                      </span>
                    </span>
                    <span className={`badge ${source.hasKey ? 'badge-ok' : 'badge-warn'}`}>
                      {source.hasKey
                        ? t('panels.terminal.connect.connected')
                        : t('panels.terminal.connect.notConnected')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {opened ? (
          <div className="card">
            <div className="section-head">
              <div>
                <h2 className="section-title">{opened.name}</h2>
                <div className="muted sm">{t('panels.terminal.connect.deviceSub')}</div>
              </div>
              {isAdmin ? (
                <div className="btn-row">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setEditing({ source: opened })}
                  >
                    <Pencil aria-hidden="true" />
                    {t('common.edit')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-danger"
                    onClick={() => setDeleting(opened)}
                  >
                    <Trash2 aria-hidden="true" />
                  </button>
                </div>
              ) : null}
            </div>
            <DeviceKeyPanel
              id={opened.id}
              isAdmin={isAdmin}
              hasKey={opened.hasKey}
              keyHint={opened.keyHint}
              lastSeenAt={opened.lastSeenAt}
              onlineMinutes={180}
              keyPrefix="zt"
              endpoint="/api/terminal"
              sample={TERMINAL_SAMPLE}
              issue={issue}
              revoke={revoke}
              extra={<p className="muted sm">{t('panels.terminal.connect.fields')}</p>}
            />
          </div>
        ) : null}
      </div>

      {editing ? <SourceModal source={editing.source} onClose={() => setEditing(null)} /> : null}
      {importing ? <ImportModal open onClose={() => setImporting(false)} /> : null}
      <ConfirmModal
        open={deleting !== null}
        title={t('panels.terminal.connect.delete')}
        body={t('panels.terminal.connect.deleteBody', { name: deleting?.name ?? '' })}
        confirmLabel={t('common.delete')}
        danger
        onConfirm={() => {
          const target = deleting
          setDeleting(null)
          if (!target) return
          remove.mutate(target.id, {
            onSuccess: () => {
              setOpenId(null)
              toast(t('panels.terminal.connect.deleted'))
            },
            onError: (error) => toast(t(`errors.${toAppError(error).code}`), true),
          })
        }}
        onClose={() => setDeleting(null)}
      />
    </>
  )
}
