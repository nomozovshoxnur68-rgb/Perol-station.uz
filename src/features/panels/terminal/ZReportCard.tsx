import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { toAppError } from '@/lib/errors'
import { decimalToInput, parseDecimal } from '@/lib/validation'
import { Diff, Money, ReasonModal } from '../components/shared'
import { useKassaDay, useSaveZReport } from '../queries'
import { TERMINAL_KINDS, type TerminalKind, type ZReport } from '../types'
import { KindName } from './FlowParts'
import type { Scope } from './scope'

/** Z-hisobot: terminal chiqargan kun yakuni bilan tizimdagi summa solishtiriladi */
export function ZReportCard({
  day,
  scope,
  manager,
  canCreate,
}: {
  day: string
  /** Bitta karta tanlangan bo'lsa — faqat uniki */
  scope: Scope
  manager: boolean
  canCreate: boolean
}) {
  const { t } = useTranslation()
  const toast = useToast()
  const kassa = useKassaDay(day)
  const save = useSaveZReport()
  const [values, setValues] = useState<Partial<Record<TerminalKind, string>>>({})
  const [editing, setEditing] = useState<{ report: ZReport; value: string } | null>(null)
  const data = kassa.data
  const kinds = TERMINAL_KINDS.filter(
    (kind) =>
      data?.terminal.some((line) => line.kind === kind) ||
      data?.zreports.some((report) => report.kind === kind),
  )
  const shownKinds = scope
    ? [scope]
    : kinds.length > 0
      ? kinds
      : (['uzcard', 'humo', 'click', 'payme'] as const)

  function submit(kind: TerminalKind) {
    const value = parseDecimal(values[kind] ?? '')
    if (value === null || value < 0) return
    save.mutate(
      { id: null, input: { day, kind, zTotal: value, zCount: null }, reason: null },
      {
        onSuccess: () => {
          toast(t('panels.terminal.zSaved'))
          setValues((current) => ({ ...current, [kind]: '' }))
        },
        onError: (err) => toast(t(`errors.${toAppError(err).code}`), true),
      },
    )
  }

  if (kassa.isPending) return <Skel height={240} />
  if (kassa.isError) {
    return <div className="alert">{t(`errors.${toAppError(kassa.error).code}`)}</div>
  }

  return (
    <div className="card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('panels.terminal.zTitle')}</h2>
          <div className="muted sm">{t('panels.terminal.zSub')}</div>
        </div>
      </div>
      <div className="table-wrap">
        <table className="tbl" style={{ minWidth: 640 }}>
          <thead>
            <tr>
              <th scope="col">{t('panels.terminal.kind')}</th>
              <th scope="col" className="right">
                {t('panels.terminal.systemNet')}
              </th>
              <th scope="col" className="right">
                {t('panels.terminal.zTotal')}
              </th>
              <th scope="col" className="right">
                {t('panels.terminal.zDiff')}
              </th>
              <th scope="col" className="right">
                <span className="sr-only">{t('common.actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shownKinds.map((kind) => {
              const line = data?.terminal.find((item) => item.kind === kind)
              const net = line ? line.paid - line.refunded : 0
              const report = data?.zreports.find((item) => item.kind === kind)
              return (
                <tr key={kind}>
                  <td>
                    <KindName kind={kind} />
                  </td>
                  <td className="right">
                    <Money value={net} />
                  </td>
                  <td className="right">
                    {report ? (
                      <Money value={report.zTotal} strong />
                    ) : canCreate ? (
                      <input
                        className="field z-input"
                        inputMode="decimal"
                        aria-label={`${t('panels.terminal.zTotal')}: ${t(`panels.kinds.${kind}`)}`}
                        value={values[kind] ?? ''}
                        onChange={(event) =>
                          setValues((current) => ({ ...current, [kind]: event.target.value }))
                        }
                      />
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="right">
                    <Diff value={report ? report.zTotal - net : null} />
                  </td>
                  <td className="right nowrap">
                    {report ? (
                      manager ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-icon"
                          onClick={() =>
                            setEditing({ report, value: decimalToInput(report.zTotal, 2) })
                          }
                          aria-label={t('panels.terminal.zEdit')}
                          title={t('panels.terminal.zEdit')}
                        >
                          <Pencil aria-hidden="true" />
                        </button>
                      ) : (
                        <span className="badge badge-ok">{t('panels.terminal.zDone')}</span>
                      )
                    ) : canCreate ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-primary"
                        onClick={() => submit(kind)}
                        disabled={save.isPending || !(values[kind] ?? '').trim()}
                      >
                        {t('common.save')}
                      </button>
                    ) : null}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="hint">{t('panels.terminal.zHint')}</div>
      <ReasonModal
        open={editing !== null}
        title={t('panels.terminal.zEdit')}
        confirmLabel={t('common.save')}
        pending={save.isPending}
        canSubmit={editing !== null && parseDecimal(editing.value) !== null}
        error={save.isError ? t(`errors.${toAppError(save.error).code}`) : null}
        onClose={() => setEditing(null)}
        onConfirm={(reason) => {
          const value = editing ? parseDecimal(editing.value) : null
          if (!editing || value === null) return
          save.mutate(
            {
              id: editing.report.id,
              input: {
                day,
                kind: editing.report.kind,
                zTotal: value,
                zCount: editing.report.zCount,
              },
              reason,
            },
            {
              onSuccess: () => {
                toast(t('panels.corrected'))
                setEditing(null)
              },
            },
          )
        }}
      >
        <div className="span2">
          <label className="lbl" htmlFor="z-edit">
            {t('panels.terminal.zTotal')}
          </label>
          <input
            id="z-edit"
            className="field"
            inputMode="decimal"
            value={editing?.value ?? ''}
            onChange={(event) =>
              setEditing((current) => (current ? { ...current, value: event.target.value } : null))
            }
          />
        </div>
      </ReasonModal>
    </div>
  )
}
