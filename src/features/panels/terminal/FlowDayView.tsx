import { ArrowLeft, ChevronLeft, ChevronRight, Undo2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Skel } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { useLanguage } from '@/i18n/useLanguage'
import {
  addDays,
  dateFromKey,
  formatDayMonth,
  formatLongDate,
  formatWeekday,
  toDateKey,
} from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatUnit } from '@/lib/format'
import { Diff, ReasonModal } from '../components/shared'
import {
  dayNet,
  flowState,
  sumItems,
  toVolume,
  type FlowDay,
  type FlowItem,
  type FlowTotals,
} from './flow'
import { FlowList } from './FlowList'
import { FlowMoveModal } from './FlowMoveModal'
import { FlowBadge, KindName, KindShare } from './FlowParts'
import { HourChart } from './HourChart'
import { useMoveFlow, useTerminalFlow, useTerminalFlowDay } from './queries'

/**
 * Bitta kunning to'liq hisobi: jami, karta turi va terminal bo'yicha, soatlar va har bir to'lov —
 * qachon, qaysi kartadan, qaysi terminaldan, qancha va taxminan necha litrga.
 */
export function FlowDayView({
  day,
  today,
  manager,
  onDay,
  onBack,
}: {
  day: string
  today: string
  manager: boolean
  onDay: (day: string) => void
  onBack: () => void
}) {
  const { t } = useTranslation()
  const query = useTerminalFlowDay(day)
  const info = useTerminalFlow({ from: day, to: day }).data?.find((item) => item.day === day)
  const [moving, setMoving] = useState<FlowItem | 'range' | null>(null)
  const items = useMemo(() => query.data ?? [], [query.data])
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
  const date = dateFromKey(day)

  return (
    <>
      <div className="fl-nav">
        <button type="button" className="btn btn-sm" onClick={onBack}>
          <ArrowLeft aria-hidden="true" />
          {t('panels.terminal.flow.back')}
        </button>
        <div className="fl-nav-day">
          <button
            type="button"
            className="btn btn-sm btn-icon"
            aria-label={t('panels.terminal.flow.prev')}
            title={t('panels.terminal.flow.prev')}
            onClick={() => onDay(toDateKey(addDays(date, -1)))}
          >
            <ChevronLeft aria-hidden="true" />
          </button>
          <input
            type="date"
            className="field"
            value={day}
            max={today}
            aria-label={t('panels.day')}
            onChange={(event) => {
              const next = event.target.value
              if (next && next <= today) onDay(next)
            }}
          />
          <button
            type="button"
            className="btn btn-sm btn-icon"
            aria-label={t('panels.terminal.flow.next')}
            title={t('panels.terminal.flow.next')}
            disabled={day >= today}
            onClick={() => onDay(toDateKey(addDays(date, 1)))}
          >
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      </div>

      <DayHero day={day} info={info} totals={totals} pending={query.isPending} />

      {query.isPending ? (
        <Skel height={320} />
      ) : query.isError ? (
        <div className="alert">{t(`errors.${toAppError(query.error).code}`)}</div>
      ) : items.length === 0 ? (
        <div className="card">
          <div className="empty">
            {info && info.entered !== null
              ? t('panels.terminal.flow.emptyEntered', { sum: formatNumber(info.entered) })
              : t('panels.terminal.flow.emptyDay')}
          </div>
        </div>
      ) : (
        <>
          {moved.length > 0 ? <MovedNote moved={moved} manager={manager} /> : null}
          <div className="fl-grid">
            <div className="card">
              <h2 className="section-title">{t('panels.terminal.flow.byKind')}</h2>
              <KindShare kinds={totals.kinds} />
              <KindTable info={info} totals={totals} />
              {info ? (
                <div className="fl-check">
                  <FlowBadge day={info} />
                  {flowState(info) === 'gap' ? (
                    <span className="sm muted">
                      {t('panels.terminal.flow.gapHint')}{' '}
                      <Diff value={dayNet(info) - (info.entered ?? 0)} />
                    </span>
                  ) : null}
                </div>
              ) : null}
            </div>
            <div className="card">
              <h2 className="section-title">{t('panels.terminal.flow.byTerminal')}</h2>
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
              <HourChart items={items} />
            </div>
          </div>
          <FlowList
            day={day}
            items={items}
            kinds={totals.kinds}
            terminals={terminals}
            fuel={info?.fuel ?? null}
            manager={manager}
            onMove={setMoving}
          />
        </>
      )}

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

/** Tepadagi karta: kunning jami, taxminiy litri va savdodagi ulushi */
function DayHero({
  day,
  info,
  totals,
  pending,
}: {
  day: string
  info: FlowDay | undefined
  totals: FlowTotals
  pending: boolean
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const date = dateFromKey(day)
  const fuel = info?.fuel ?? null
  const volume = toVolume(totals.net, fuel)
  return (
    <section className="th" aria-label={formatLongDate(date, language)}>
      <div className="th-main">
        <div className="th-eyebrow">
          {formatLongDate(date, language)} · {formatWeekday(date, language)}
        </div>
        <div className="th-total num">
          {pending ? '…' : formatNumber(totals.net)}
          <span>{t('panels.terminal.hero.currency')}</span>
        </div>
        {fuel && volume !== null && totals.count > 0 ? (
          <div className="fl-hero-fuel num">
            {t('panels.terminal.flow.heroFuel', {
              volume: `${formatNumber(volume, 1)} ${formatUnit(fuel.unit, language)}`,
              fuel: fuel.name[language],
              price: formatNumber(fuel.price, 2),
            })}
          </div>
        ) : null}
      </div>
      <div className="th-tiles">
        <div className="th-tile">
          <span>{t('panels.terminal.flow.payments')}</span>
          <strong className="num">{pending ? '…' : formatNumber(totals.count)}</strong>
        </div>
        <div className="th-tile">
          <span>{t('panels.terminal.flow.average')}</span>
          <strong className="num">
            {totals.count > 0 ? formatNumber((totals.net + totals.refunded) / totals.count) : '—'}
          </strong>
        </div>
        <div className="th-tile">
          <span>{t('panels.terminal.flow.top')}</span>
          <strong className="num">{totals.top > 0 ? formatNumber(totals.top) : '—'}</strong>
        </div>
      </div>
      {info && totals.count > 0 ? (
        <div className="th-foot">
          {info.sale !== null && info.sale > 0
            ? t('panels.terminal.flow.share', {
                percent: formatNumber((totals.net / info.sale) * 100),
                sale: formatNumber(info.sale),
              })
            : t('panels.terminal.flow.noSale')}
          {totals.refunds > 0 ? (
            <span className="fl-foot-end">
              {t('panels.terminal.flow.refunds', {
                n: totals.refunds,
                sum: formatNumber(totals.refunded),
              })}
            </span>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}

/** Karta turi bo'yicha: bankdagi va saytga kiritilgan summa yonma-yon */
function KindTable({ info, totals }: { info: FlowDay | undefined; totals: FlowTotals }) {
  const { t } = useTranslation()
  const entered = info?.entered ?? null
  // Bankda yo'q, lekin kiritilgan karta turi ham ko'rinsin
  const extra = (info?.enteredKinds ?? []).filter(
    (item) => !totals.kinds.some((own) => own.kind === item.kind),
  )
  return (
    <table className="tbl fl-calc">
      <thead>
        <tr>
          <th scope="col">{t('panels.terminal.kind')}</th>
          <th scope="col" className="right">
            {t('panels.terminal.count')}
          </th>
          <th scope="col" className="right">
            {t('panels.terminal.flow.bankSum')}
          </th>
          <th scope="col" className="right">
            {t('panels.terminal.flow.entered')}
          </th>
        </tr>
      </thead>
      <tbody>
        {[...totals.kinds, ...extra.map(({ kind }) => ({ kind, count: 0, net: 0 }))].map((item) => (
          <tr key={item.kind}>
            <td>
              <KindName kind={item.kind} />
            </td>
            <td className="right num">{formatNumber(item.count)}</td>
            <td className="right num">
              <strong>{formatNumber(item.net)}</strong>
            </td>
            <td className="right num muted">
              {entered === null
                ? '—'
                : formatNumber(info?.enteredKinds.find((own) => own.kind === item.kind)?.net ?? 0)}
            </td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr>
          <th scope="row">{t('reports.table.total')}</th>
          <td className="right num">{formatNumber(totals.count)}</td>
          <td className="right num">
            <strong>{formatNumber(totals.net)}</strong>
          </td>
          <td className="right num">{entered === null ? '—' : formatNumber(entered)}</td>
        </tr>
      </tfoot>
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
