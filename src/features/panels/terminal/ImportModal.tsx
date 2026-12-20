import {
  ChevronRight,
  CircleCheck,
  FileSpreadsheet,
  LoaderCircle,
  ShieldCheck,
  TriangleAlert,
  Upload,
  X,
} from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { branchLabel, useCurrentBranch } from '@/components/layout/branch'
import { Modal, Seg, Skel } from '@/features/admin/kit'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { addDays, dateFromKey, formatDayMonth, toDateKey } from '@/lib/dates'
import { toAppError, type AppErrorCode } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import type { Span } from '../queries'
import { TERMINAL_KINDS, type TerminalKind } from '../types'
import { KindName, StateBadge } from './FlowParts'
import {
  inRange,
  kindTotals,
  readStatementFile,
  summarizeFile,
  type StatementFile,
} from './importFiles'
import { useImportStatement, useTerminalFlow } from './queries'
import { isProblem, scopeDays } from './scope'
import { useScopeName } from './useScopeName'
import { MAX_SPAN_DAYS, terminalLink } from './view'
import './flow.css'
import './terminal.css'

interface Saved {
  saved: number
  duplicates: number
}

/**
 * Bank, Click yoki Payme ko'chirmasini (Excel/CSV) yuklash: bir nechta fayl bir yo'la, ustunlar
 * o'zi aniqlanadi. Yuklangach, shu kunlarning banki kassaga kiritilgani bilan solishtiriladi.
 * Takror yuklash xavfsiz: bor to'lov ikkinchi marta yozilmaydi.
 */
export function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const id = useId()
  const run = useImportStatement()
  const branch = useCurrentBranch()
  const now = useNow(60_000)
  const [files, setFiles] = useState<StatementFile[]>([])
  const [reading, setReading] = useState(0)
  const [dragging, setDragging] = useState(false)
  // Faqat shu oraliqdagi kunlar yuklanadi; bo'sh — fayldagi hammasi
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [kind, setKind] = useState<TerminalKind | null>(null)
  const [saved, setSaved] = useState<Record<string, Saved>>({})
  const [saving, setSaving] = useState<string | null>(null)
  const [error, setError] = useState<AppErrorCode | null>(null)
  const [done, setDone] = useState(false)

  const list = files.map((file) => {
    const summary = file.rows ? summarizeFile(file.rows, kind, now) : null
    return { file, summary, items: summary ? inRange(summary.items, from, to) : [] }
  })
  const items = list.flatMap((entry) => entry.items)
  const unknown = list.reduce((sum, entry) => sum + (entry.summary?.unknown ?? 0), 0)
  const days = list
    .flatMap(({ summary }) => [summary?.first, summary?.last])
    .filter((day): day is string => typeof day === 'string')
    .sort()
  const first = days[0]
  const last = days.at(-1)
  const busy = saving !== null

  async function add(picked: Iterable<File>) {
    const next = [...picked]
    if (next.length === 0 || busy) return
    setError(null)
    setReading((count) => count + next.length)
    for (const file of next) {
      const result = await readStatementFile(file)
      setFiles((current) =>
        current.some((item) => item.key === result.key) ? current : [...current, result],
      )
      setReading((count) => count - 1)
    }
  }

  async function submit() {
    setError(null)
    for (const { file, items: own } of list) {
      if (own.length === 0 || saved[file.key]) continue
      setSaving(file.key)
      try {
        const result = await run.mutateAsync({ items: own, file: file.name })
        setSaved((current) => ({ ...current, [file.key]: result }))
      } catch (cause) {
        // Yuklangan qismi qoladi: qayta bosilsa, faqat qolgani qo'shiladi
        setError(toAppError(cause).code)
        setSaving(null)
        return
      }
    }
    setSaving(null)
    setDone(true)
  }

  if (done && first && last) {
    const shown = { from: from || first, to: to || last }
    return (
      <ImportResult
        files={list.flatMap(({ file, items: own }) => {
          const result = saved[file.key]
          return result ? [{ name: file.name, total: own.length, ...result }] : []
        })}
        span={shown}
        onClose={onClose}
      />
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
            onClick={() => void submit()}
            disabled={busy || reading > 0 || items.length === 0 || (unknown > 0 && kind === null)}
          >
            {busy ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Upload aria-hidden="true" />
            )}
            {t('panels.terminal.import.submit', { n: formatNumber(items.length) })}
          </button>
        </>
      }
    >
      <div className="ta-import">
        {branch ? (
          <div className="alert info">
            {t('panels.terminal.import.branch', {
              // Ikki zapravkada bir xil nomli shoxobcha bo'lishi mumkin — zapravka nomi ham yoziladi
              name: [branch.stationName, branchLabel(branch, language)].filter(Boolean).join(' · '),
            })}
          </div>
        ) : null}
        <label
          className={cn('ta-drop', dragging && 'on', files.length > 0 && 'small')}
          htmlFor={id}
          onDragOver={(event) => {
            event.preventDefault()
            setDragging(true)
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault()
            setDragging(false)
            void add(event.dataTransfer.files)
          }}
        >
          <FileSpreadsheet aria-hidden="true" />
          <strong>
            {t(
              files.length > 0 ? 'panels.terminal.import.pickMore' : 'panels.terminal.import.pick',
            )}
          </strong>
          <span className="muted sm">{t('panels.terminal.import.formats')}</span>
          <input
            id={id}
            type="file"
            multiple
            disabled={busy}
            accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
            className="sr-only"
            onChange={(event) => {
              void add(event.target.files ?? [])
              // Xuddi shu fayl yana tanlansa ham ishlasin
              event.target.value = ''
            }}
          />
        </label>

        {list.length > 0 ? (
          <ul className="im-files">
            {list.map(({ file, summary, items: own }) => (
              <li key={file.key} className={file.problem ? 'bad' : undefined}>
                <div className="im-file-head">
                  <strong>{file.name}</strong>
                  {saving === file.key ? (
                    <LoaderCircle className="animate-spin" aria-hidden="true" />
                  ) : saved[file.key] ? (
                    <CircleCheck
                      className="ok"
                      role="img"
                      aria-label={t('panels.terminal.import.fileDone')}
                    />
                  ) : busy ? null : (
                    <button
                      type="button"
                      className="btn btn-sm btn-icon"
                      aria-label={t('panels.terminal.import.remove', { name: file.name })}
                      title={t('panels.terminal.import.remove', { name: file.name })}
                      onClick={() =>
                        setFiles((current) => current.filter((item) => item.key !== file.key))
                      }
                    >
                      <X aria-hidden="true" />
                    </button>
                  )}
                </div>
                {file.problem || !summary ? (
                  <span className="im-problem">
                    <TriangleAlert aria-hidden="true" />
                    {t(`panels.terminal.import.problem.${file.problem ?? 'read'}`)}
                  </span>
                ) : summary.items.length === 0 ? (
                  <span className="im-problem">
                    <TriangleAlert aria-hidden="true" />
                    {t('panels.terminal.import.problem.empty')}
                  </span>
                ) : (
                  <>
                    <span className="muted sm">
                      {[
                        `${formatDayMonth(dateFromKey(summary.first ?? ''), language)} – ${formatDayMonth(dateFromKey(summary.last ?? ''), language)}`,
                        t('panels.terminal.import.found', { n: formatNumber(own.length) }),
                        summary.service > 0
                          ? t('panels.terminal.import.service', { n: summary.service })
                          : null,
                        summary.skipped > 0
                          ? t('panels.terminal.import.skipped', { n: summary.skipped })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                    {/* Turi hali tanlanmagan fayl: noma'lum qatorlar boshqa kartaga qo'shib ko'rsatilmaydi */}
                    {summary.unknown > 0 && kind === null ? null : (
                      <ul className="im-kinds">
                        {kindTotals(own).map((item) => (
                          <li key={item.kind}>
                            <KindName kind={item.kind} />
                            <strong className="num">{formatNumber(item.net)}</strong>
                            <small className="muted num">{formatNumber(item.count)}</small>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : null}
        {reading > 0 ? <Skel height={64} /> : null}

        {unknown > 0 ? (
          <div className="alert warn im-unknown">
            <span>{t('panels.terminal.import.defaultKind', { n: unknown })}</span>
            <KindPick value={kind} onChange={setKind} />
          </div>
        ) : null}

        {first && last ? (
          <details className="im-more">
            <summary>{t('panels.terminal.import.onlyDays')}</summary>
            <div className="ta-import-range">
              <div>
                <label className="lbl" htmlFor={`${id}-from`}>
                  {t('panels.terminal.import.from')}
                </label>
                <input
                  id={`${id}-from`}
                  type="date"
                  className="field"
                  value={from || first}
                  min={first}
                  max={last}
                  onChange={(event) => setFrom(event.target.value)}
                />
              </div>
              <div>
                <label className="lbl" htmlFor={`${id}-to`}>
                  {t('panels.terminal.import.to')}
                </label>
                <input
                  id={`${id}-to`}
                  type="date"
                  className="field"
                  value={to || last}
                  min={first}
                  max={last}
                  onChange={(event) => setTo(event.target.value)}
                />
              </div>
            </div>
          </details>
        ) : null}

        {error ? (
          <div className="alert">
            {t(`errors.${error}`)} {t('panels.terminal.import.retry')}
          </div>
        ) : null}
        <p className="muted sm">{t('panels.terminal.import.note')}</p>
        <p className="muted sm ta-note">
          <ShieldCheck aria-hidden="true" />
          {t('panels.terminal.import.privacy')}
        </p>
      </div>
    </Modal>
  )
}

/** Turi yozilmagan qatorlar uchun karta turi: o'zi taxmin qilinmaydi, albatta tanlanadi */
function KindPick({
  value,
  onChange,
}: {
  value: TerminalKind | null
  onChange: (kind: TerminalKind) => void
}) {
  const { t } = useTranslation()
  const name = useScopeName()
  return (
    <Seg<TerminalKind | ''>
      label={t('panels.terminal.kind')}
      value={value ?? ''}
      onChange={(next) => {
        if (next) onChange(next)
      }}
      options={TERMINAL_KINDS.map((kind) => ({ value: kind, label: name(kind) }))}
    />
  )
}

/** Yuklangandan keyin: nima saqlandi va shu kunlarda bank kassaga kiritilgani bilan mosmi */
function ImportResult({
  files,
  span,
  onClose,
}: {
  files: readonly { name: string; total: number; saved: number; duplicates: number }[]
  span: Span
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  // Bazadagi chegaradan uzun bo'lsa — oxirgi kunlari
  const earliest = toDateKey(addDays(dateFromKey(span.to), -MAX_SPAN_DAYS))
  const flow = useTerminalFlow({ from: span.from < earliest ? earliest : span.from, to: span.to })
  const days = scopeDays(flow.data ?? [], null).filter((day) => day.bank !== null)
  const bad = days.filter((day) => isProblem(day.state))
  const saved = files.reduce((sum, file) => sum + file.saved, 0)
  const duplicates = files.reduce((sum, file) => sum + file.duplicates, 0)
  const lost = files.reduce((sum, file) => sum + file.total - file.saved - file.duplicates, 0)

  return (
    <Modal
      open
      onClose={onClose}
      wide
      title={t('panels.terminal.import.resultTitle')}
      footer={
        <button type="button" className="btn btn-primary" onClick={onClose} data-autofocus>
          {t('common.close')}
        </button>
      }
    >
      <div className="ta-import">
        <div className={cn('ta-inline', lost === 0 ? 'ok' : 'warn')} style={{ margin: 0 }}>
          {lost === 0 ? <CircleCheck aria-hidden="true" /> : <TriangleAlert aria-hidden="true" />}
          <span>
            {t('panels.terminal.import.done', {
              saved: formatNumber(saved),
              duplicates: formatNumber(duplicates),
            })}
            {lost > 0 ? ` ${t('panels.terminal.import.lost', { n: formatNumber(lost) })}` : ''}
          </span>
        </div>
        <h3 className="section-title">{t('panels.terminal.import.checkTitle')}</h3>
        {flow.isPending || flow.isFetching ? (
          <Skel height={120} />
        ) : flow.isError ? (
          <div className="alert">{t(`errors.${toAppError(flow.error).code}`)}</div>
        ) : bad.length === 0 ? (
          <div className="ta-inline ok" style={{ margin: 0 }}>
            <CircleCheck aria-hidden="true" />
            <span>{t('panels.terminal.import.allMatch', { n: days.length })}</span>
          </div>
        ) : (
          <>
            <p className="muted sm">
              {t('panels.terminal.import.someGaps', { n: bad.length, total: days.length })}
            </p>
            <ul className="im-days">
              {bad.map((day) => (
                <li key={day.day}>
                  <Link to={terminalLink(day.day)} onClick={onClose}>
                    <strong>{formatDayMonth(dateFromKey(day.day), language)}</strong>
                    <span className="num">
                      {t('panels.terminal.days.inBank', { sum: formatNumber(day.bank ?? 0) })}
                    </span>
                    <StateBadge day={day} />
                    <ChevronRight aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </Modal>
  )
}
