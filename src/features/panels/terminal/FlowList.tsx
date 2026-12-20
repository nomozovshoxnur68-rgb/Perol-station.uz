import { CalendarClock, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { dateFromKey, formatDayMonth, formatTime, toDateKey } from '@/lib/dates'
import { formatNumber, formatUnit } from '@/lib/format'
import type { TerminalKind } from '../types'
import {
  cancelledIds,
  filterItems,
  sumItems,
  toVolume,
  type FlowFuel,
  type FlowItem,
  type KindSum,
} from './flow'
import { KindName } from './FlowParts'

/** Chekdagi vaqt bilan solishtirish uchun soniyasi ham ko'rinadi: ":07" */
const secondsOf = (at: string) => `:${String(new Date(at).getUTCSeconds()).padStart(2, '0')}`

/** Bir martada ko'rsatiladigan to'lovlar */
const PAGE = 100

/** Kunning har bir to'lovi: karta turi, terminal va qidiruv bo'yicha saralab, jamini hisoblaydi */
export function FlowList({
  day,
  items,
  kinds,
  terminals,
  fuel,
  manager,
  onMove,
}: {
  day: string
  items: readonly FlowItem[]
  kinds: readonly KindSum[]
  terminals: readonly { no: string | null; name: string | null }[]
  fuel: FlowFuel | null
  manager: boolean
  /** 'range' — terminal va soat bo'yicha, aks holda shu bitta to'lov */
  onMove: (what: FlowItem | 'range') => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const [kind, setKind] = useState<TerminalKind | null>(null)
  const [terminal, setTerminal] = useState<string | null | undefined>(undefined)
  const [search, setSearch] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const cancelled = useMemo(() => cancelledIds(items), [items])
  const rows = filterItems(items, { kind, terminal, query: search })
  const picked = sumItems(rows)
  const volume = (amount: number) => {
    const value = toVolume(amount, fuel)
    return value === null || !fuel
      ? null
      : `≈ ${formatNumber(value, 1)} ${formatUnit(fuel.unit, language)}`
  }

  return (
    <div className="card">
      <div className="section-head">
        <div>
          <h2 className="section-title">{t('panels.terminal.flow.listTitle')}</h2>
          <div className="muted sm">{t('panels.terminal.flow.listSub')}</div>
        </div>
        {manager ? (
          <button type="button" className="btn btn-sm" onClick={() => onMove('range')}>
            <CalendarClock aria-hidden="true" />
            {t('panels.terminal.flow.move')}
          </button>
        ) : null}
      </div>

      <div className="fl-filters">
        {kinds.length > 1 ? (
          <div className="fl-chips" role="group" aria-label={t('panels.terminal.kind')}>
            <button
              type="button"
              className={cn('fl-chip', kind === null && 'on')}
              aria-pressed={kind === null}
              onClick={() => setKind(null)}
            >
              {t('panels.terminal.flow.all')}
            </button>
            {kinds.map((item) => (
              <button
                key={item.kind}
                type="button"
                className={cn('fl-chip', kind === item.kind && 'on')}
                aria-pressed={kind === item.kind}
                onClick={() => setKind(kind === item.kind ? null : item.kind)}
              >
                <KindName kind={item.kind} />
              </button>
            ))}
          </div>
        ) : null}
        {terminals.length > 1 ? (
          <select
            className="field fl-terminal-pick"
            aria-label={t('panels.terminal.flow.terminal')}
            value={terminal === undefined ? '*' : (terminal ?? '')}
            onChange={(event) => {
              const value = event.target.value
              setTerminal(value === '*' ? undefined : value || null)
            }}
          >
            <option value="*">{t('panels.terminal.flow.allTerminals')}</option>
            {terminals.map((item) => (
              <option key={item.no ?? ''} value={item.no ?? ''}>
                {item.name ?? item.no ?? t('panels.terminal.flow.noTerminal')}
              </option>
            ))}
          </select>
        ) : null}
        <label className="fl-search">
          <Search aria-hidden="true" />
          <input
            className="field"
            type="search"
            value={search}
            placeholder={t('panels.terminal.flow.search')}
            aria-label={t('panels.terminal.flow.search')}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      </div>

      <div className="fl-picked num" role="status">
        {t('panels.terminal.flow.picked', {
          n: formatNumber(picked.count),
          sum: formatNumber(picked.net),
        })}
        {picked.count > 0 && volume(picked.net) ? ` · ${volume(picked.net)}` : ''}
      </div>

      {rows.length === 0 ? (
        <div className="empty">{t('panels.terminal.flow.notFound')}</div>
      ) : (
        <table className="tbl fl-list">
          <thead>
            <tr>
              <th scope="col">{t('panels.terminal.time')}</th>
              <th scope="col">{t('panels.terminal.auto.card')}</th>
              <th scope="col">{t('panels.terminal.flow.forWhat')}</th>
              <th scope="col">{t('panels.terminal.flow.terminal')}</th>
              <th scope="col">{t('panels.terminal.flow.rrn')}</th>
              <th scope="col" className="right">
                {t('panels.terminal.amount')}
              </th>
              {manager ? (
                <th scope="col">
                  <span className="sr-only">{t('common.actions')}</span>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, limit).map((item) => {
              const refund = item.direction === 'out'
              const returned = cancelled.has(item.id)
              const bankDay = toDateKey(new Date(item.at))
              return (
                <tr key={item.id} className={returned ? 'fl-off' : undefined}>
                  <td className="fl-time num">
                    {formatTime(new Date(item.at))}
                    <i>{secondsOf(item.at)}</i>
                    {bankDay === day ? null : (
                      <small className="warn-text">
                        {t('panels.terminal.flow.bankDay', {
                          day: formatDayMonth(dateFromKey(bankDay), language),
                        })}
                      </small>
                    )}
                  </td>
                  <td className="fl-card">
                    <KindName kind={item.kind} />
                    {item.card ? <small className="muted num">{item.card}</small> : null}
                  </td>
                  <td className="fl-what">
                    {refund || returned ? (
                      <span className="badge badge-bad">
                        {refund
                          ? t('panels.terminal.refundBadge')
                          : t('panels.terminal.flow.cancelled')}
                      </span>
                    ) : fuel ? (
                      <>
                        {fuel.name[language]}
                        <small className="muted num">{volume(item.amount)}</small>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="fl-term sm num">{item.terminal ?? item.terminalNo ?? '—'}</td>
                  <td className="fl-rrn sm muted num">{item.reference ?? '—'}</td>
                  <td className="fl-amount right num">
                    <strong className={refund ? 'ta-out' : undefined}>
                      {refund ? '−' : ''}
                      {formatNumber(item.amount)}
                    </strong>
                  </td>
                  {manager ? (
                    <td className="fl-act right">
                      <button
                        type="button"
                        className="btn btn-sm btn-icon"
                        onClick={() => onMove(item)}
                        aria-label={t('panels.terminal.flow.moveOne')}
                        title={t('panels.terminal.flow.moveOne')}
                      >
                        <CalendarClock aria-hidden="true" />
                      </button>
                    </td>
                  ) : null}
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {rows.length > limit ? (
        <div className="btn-row fl-more">
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setLimit((current) => current + PAGE)}
          >
            {t('panels.terminal.flow.more', { n: formatNumber(rows.length - limit) })}
          </button>
        </div>
      ) : null}
      {fuel ? (
        <p className="hint">
          {t('panels.terminal.flow.fuelHint', {
            price: formatNumber(fuel.price, 2),
            unit: formatUnit(fuel.unit, language),
          })}
        </p>
      ) : null}
    </div>
  )
}
