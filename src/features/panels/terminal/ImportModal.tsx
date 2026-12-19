import { FileSpreadsheet, LoaderCircle, Upload } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Seg, Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { KindBadge } from '../components/shared'
import { TERMINAL_KINDS, type TerminalKind } from '../types'
import { parseCsv, parseStatement, type StatementResult } from './bankStatement'
import { useImportStatement } from './queries'
import './terminal.css'

/** Bank, Click yoki Payme ko'chirmasini (Excel/CSV) yuklash: ustunlar o'zi aniqlanadi */
export function ImportModal({ open, onClose }: { open: boolean; onClose: () => void }) {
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
