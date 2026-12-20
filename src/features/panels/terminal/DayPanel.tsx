import { Undo2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { canAccess } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { dateFromKey, formatDayMonth, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { ReasonModal } from '../components/shared'
import type { TerminalKind } from '../types'
import { sumItems, type FlowDay, type FlowItem, type FlowTotals } from './flow'
import { FlowList } from './FlowList'
import { FlowMoveModal } from './FlowMoveModal'
import { KindName, StateBadge } from './FlowParts'
import { HourChart } from './HourChart'
import { DayCash } from './PanelLinks'
import { useMoveFlow, useTerminalFlowDay } from './queries'
import { scopeDay, type Scope } from './scope'
import { useScopeName } from './useScopeName'
import './flow.css'

/**
 * Bitta kun: karta turi va terminal bo'yicha hisob, shu kunning kassadagi hisobi, soatlar va har
 * bir to'lov — qachon, qaysi kartadan, qaysi terminaldan, qancha. Karta tanlangan bo'lsa — faqat u.
 */
export function DayPanel({
  day,
  today,
  scope,
  info,
  manager,
  onKind,
}: {
  day: string
  today: string
  scope: Scope
  info: FlowDay | undefined
  manager: boolean
  onKind: (kind: TerminalKind) => void
}) {
  const { t } = useTranslation()
  const name = useScopeName()
  const profile = useCurrentProfile()
  const query = useTerminalFlowDay(day)
  const [moving, setMoving] = useState<FlowItem | 'range' | null>(null)
  const items = useMemo(
    () => (query.data ?? []).filter((item) => scope === null || item.kind === scope),
    [query.data, scope],
  )
  const totals = useMemo(() => sumItems(items), [items])
  const terminals = useMemo(() => {
    const numbers = [...new Set(items.map((item) => item.terminalNo))]
    return numbers
      .map((no) => {
        const own = items.filter((item) => item.terminalNo === no)
        return { no, name: own.find((item) => item.terminal)?.terminal ?? null, ...sumItems(own) }
      })
      .sort((a, b) => b.net - a.net)
  }, [items])
  const moved = items.filter((item) => item.moved)
  const cash = canAccess(profile, 'kassa')
  const row = info ? scopeDay(info, scope) : null

  return (
    <>
      {moved.length > 0 ? <MovedNote moved={moved} manager={manager} /> : null}
      <div className={cn('fl-grid', !cash && 'one')}>
        <div className="card">
          {scope === null && info ? (
            <>
              <h2 className="section-title">{t('panels.terminal.flow.byKind')}</h2>
              <KindTable info={info} totals={totals} onKind={onKind} />
            </>
          ) : null}
          <h2 className="section-title">{t('panels.terminal.flow.byTerminal')}</h2>
          {query.isPending ? (
            <Skel height={120} />
          ) : terminals.length === 0 ? (
            <p className="muted sm">
              {row?.entered != null
                ? t(
                    row.state === 'missing'
                      ? 'panels.terminal.days.missingHint'
                      : 'panels.terminal.flow.emptyEntered',
                    { sum: formatNumber(row.entered), kind: name(scope) },
                  )
                : t('panels.terminal.flow.emptyDay')}
            </p>
          ) : (
            <ul className="fl-terminals">
              {terminals.map((item) => (
                <li key={item.no ?? ''}>
                  <div>
                    <strong>{item.name ?? t('panels.terminal.flow.terminal')}</strong>
                    <span className="muted sm num">
                      {item.no ?? t('panels.terminal.flow.noTerminal')}
                    </span>
                  </div>
                  <div className="right">
                    <strong className="num">{formatNumber(item.net)}</strong>
                    <span className="muted sm num">
                      {t('panels.terminal.countN', { n: formatNumber(item.count) })}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        {cash ? <DayCash day={day} today={today} entered={info?.entered ?? null} /> : null}
      </div>

      {query.isError ? (
        <div className="alert">{t(`errors.${toAppError(query.error).code}`)}</div>
      ) : items.length > 0 ? (
        <>
          <div className="card tm-hours">
            <HourChart items={items} />
          </div>
          <FlowList
            key={scope ?? 'all'}
            day={day}
            items={items}
            kinds={totals.kinds}
            terminals={terminals}
            fuel={info?.fuel ?? null}
            manager={manager}
            onMove={setMoving}
          />
        </>
      ) : null}

      {moving ? (
        <FlowMoveModal
          day={day}
          today={today}
          items={items}
          only={moving === 'range' ? null : moving}
          terminals={terminals}
          onClose={() => setMoving(null)}
        />
      ) : null}
    </>
  )
}

/** Karta turi bo'yicha: bankdagi va kassaga kiritilgan summa yonma-yon; bosilsa — shu karta */
function KindTable({
  info,
  totals,
  onKind,
}: {
  info: FlowDay
  totals: FlowTotals
  onKind: (kind: TerminalKind) => void
}) {
  const { t } = useTranslation()
  const kinds = [
    ...new Set([...info.enteredKinds, ...info.kinds, ...totals.kinds].map((item) => item.kind)),
  ]
  const rows = kinds.flatMap((kind) => {
    const row = scopeDay(info, kind)
    return row ? [{ kind, row }] : []
  })
  const all = scopeDay(info, null)
  return (
    <table className="tbl fl-calc">
      <thead>
        <tr>
          <th scope="col">{t('panels.terminal.auto.card')}</th>
          <th scope="col" className="right">
            {t('panels.terminal.flow.entered')}
          </th>
          <th scope="col" className="right">
            {t('panels.terminal.flow.bankSum')}
          </th>
          <th scope="col">{t('panels.terminal.days.check')}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ kind, row }) => (
          <tr key={kind}>
            <td>
              <button type="button" className="tm-kind-link" onClick={() => onKind(kind)}>
                <KindName kind={kind} />
              </button>
            </td>
            <td className="right num">
              <strong>{row.entered === null ? '—' : formatNumber(row.entered)}</strong>
            </td>
            <td className="right num">{row.bank === null ? '—' : formatNumber(row.bank)}</td>
            <td>
              <StateBadge day={row} />
            </td>
          </tr>
        ))}
      </tbody>
      {all ? (
        <tfoot>
          <tr>
            <th scope="row">{t('reports.table.total')}</th>
            <td className="right num">
              <strong>{all.entered === null ? '—' : formatNumber(all.entered)}</strong>
            </td>
            <td className="right num">{all.bank === null ? '—' : formatNumber(all.bank)}</td>
            <td>
              <StateBadge day={all} />
            </td>
          </tr>
        </tfoot>
      ) : null}
    </table>
  )
}

/** Bankda boshqa sana bilan o'tgan to'lovlar bor: izoh va qaytarish tugmasi */
function MovedNote({ moved, manager }: { moved: readonly FlowItem[]; manager: boolean }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const move = useMoveFlow()
  const [open, setOpen] = useState(false)
  const days = [...new Set(moved.map((item) => toDateKey(new Date(item.at))))].sort()
  return (
    <div className="alert info fl-moved">
      <span>
        {t('panels.terminal.flow.movedNote', {
          n: moved.length,
          days: days.map((key) => formatDayMonth(dateFromKey(key), language)).join(', '),
        })}
      </span>
      {manager ? (
        <button type="button" className="btn btn-sm" onClick={() => setOpen(true)}>
          <Undo2 aria-hidden="true" />
          {t('panels.terminal.flow.restore')}
        </button>
      ) : null}
      <ReasonModal
        open={open}
        title={t('panels.terminal.flow.restore')}
        sub={t('panels.terminal.flow.restoreSub', { n: moved.length })}
        confirmLabel={t('panels.terminal.flow.restoreOk')}
        pending={move.isPending}
        error={move.isError ? t(`errors.${toAppError(move.error).code}`) : null}
        onClose={() => setOpen(false)}
        onConfirm={(reason) =>
          move.mutate(
            { ids: moved.map((item) => item.id), day: null, reason },
            {
              onSuccess: (n) => {
                toast(t('panels.terminal.flow.moved', { n }))
                setOpen(false)
              },
            },
          )
        }
      />
    </div>
  )
}
