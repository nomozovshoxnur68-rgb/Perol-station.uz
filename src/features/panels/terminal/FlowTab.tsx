import { ChevronRight, FileSpreadsheet } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Seg, Skel } from '@/features/admin/kit'
import { useLanguage } from '@/i18n/useLanguage'
import {
  addDays,
  dateFromKey,
  formatDayMonth,
  formatWeekday,
  monthStartKey,
  toDateKey,
} from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatUnit } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import type { Span } from '../queries'
import { dayNet, flowState, sumKinds, toVolume, type FlowDay } from './flow'
import { FlowDayView } from './FlowDayView'
import { FlowBadge, KindName, KindShare } from './FlowParts'
import { ImportModal } from './ImportModal'
import { useTerminalFlow } from './queries'
import './flow.css'

type Range = 'month' | 'last30' | 'previous'

/**
 * Kunma-kun: har kun — alohida qator (karta turlari, jami, taxminiy litr va kiritilgan pulga
 * mosligi). Kun bosilsa — shu kunning har bir to'lovi (FlowDayView).
 */
export function FlowTab({
  manager,
  canImport,
}: {
  /** To'lovni boshqa kunga ko'chirish (terminal: edit) */
  manager: boolean
  /** Bank faylini yuklash (terminal: create) */
  canImport: boolean
}) {
  const { t } = useTranslation()
  const now = useNow()
  const todayKey = toDateKey(now)
  const [range, setRange] = useState<Range>('month')
  const [openDay, setOpenDay] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const span: Span =
    range === 'month'
      ? { from: monthStartKey(now), to: todayKey }
      : range === 'previous'
        ? {
            from: monthStartKey(now, 1),
            to: toDateKey(addDays(dateFromKey(monthStartKey(now)), -1)),
          }
        : { from: toDateKey(addDays(now, -29)), to: todayKey }
  const flow = useTerminalFlow(span)
  const days = flow.data ?? []

  if (openDay) {
    return (
      <FlowDayView
        key={openDay}
        day={openDay}
        today={todayKey}
        manager={manager}
        onDay={setOpenDay}
        onBack={() => setOpenDay(null)}
      />
    )
  }

  const withBank = days.filter((day) => day.count > 0 || day.refunds > 0)
  const net = withBank.reduce((sum, day) => sum + dayNet(day), 0)
  const count = withBank.reduce((sum, day) => sum + day.count, 0)
  const kinds = sumKinds(withBank)
  const gaps = withBank.filter((day) => flowState(day) === 'gap').length

  return (
    <>
      <div className="card">
        <div className="section-head">
          <div>
            <h2 className="section-title">{t('panels.terminal.flow.title')}</h2>
            <div className="muted sm">{t('panels.terminal.flow.sub')}</div>
          </div>
          <div className="btn-row">
            <Seg<Range>
              label={t('admin.daily.range')}
              value={range}
              onChange={setRange}
              options={[
                { value: 'month', label: t('admin.daily.ranges.month') },
                { value: 'last30', label: t('admin.daily.ranges.last30') },
                { value: 'previous', label: t('admin.daily.ranges.previous') },
              ]}
            />
            {canImport ? (
              <button type="button" className="btn btn-sm" onClick={() => setImporting(true)}>
                <FileSpreadsheet aria-hidden="true" />
                {t('panels.terminal.import.button')}
              </button>
            ) : null}
          </div>
        </div>
        {withBank.length > 0 ? (
          <div className="bk-all fl-all">
            <div className="fl-all-top">
              <div className="bk-all-main">
                <span>{t('panels.terminal.flow.total')}</span>
                <strong className="num">
                  {formatNumber(net)} <small>{t('common.currency')}</small>
                </strong>
              </div>
              <dl className="fl-facts">
                <div>
                  <dt>{t('panels.terminal.flow.payments')}</dt>
                  <dd className="num">{formatNumber(count)}</dd>
                </div>
                <div>
                  <dt>{t('panels.terminal.flow.perDay')}</dt>
                  <dd className="num">{formatNumber(net / withBank.length)}</dd>
                </div>
                <div>
                  <dt>{t('panels.terminal.flow.gapDays')}</dt>
                  <dd className={gaps > 0 ? 'num warn-text' : 'num'}>{formatNumber(gaps)}</dd>
                </div>
              </dl>
            </div>
            <KindShare kinds={kinds} />
            <ul className="bk-share-list">
              {kinds.map((item) => (
                <li key={item.kind}>
                  <KindName kind={item.kind} />
                  <strong className="num">{formatNumber(item.net)}</strong>
                  <small className="num">
                    {t('panels.terminal.countN', { n: formatNumber(item.count) })}
                  </small>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>

      <div className="card">
        {flow.isPending ? (
          <Skel height={320} />
        ) : flow.isError ? (
          <div className="alert">{t(`errors.${toAppError(flow.error).code}`)}</div>
        ) : days.length === 0 ? (
          <div className="empty ta-empty">
            <FileSpreadsheet aria-hidden="true" />
            <p>{t('panels.terminal.flow.empty')}</p>
          </div>
        ) : (
          <ul className="fl-days">
            {days.map((day) => (
              <li key={day.day}>
                <DayRow day={day} onOpen={() => setOpenDay(day.day)} />
              </li>
            ))}
          </ul>
        )}
      </div>
      {importing ? <ImportModal open onClose={() => setImporting(false)} /> : null}
    </>
  )
}

/** Bitta kun: bank to'lovlari bo'lmasa — saytga kiritilgan summa ko'rsatiladi */
function DayRow({ day, onOpen }: { day: FlowDay; onOpen: () => void }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const fromBank = day.count > 0 || day.refunds > 0
  const total = fromBank ? dayNet(day) : (day.entered ?? 0)
  const volume = toVolume(total, day.fuel)
  const date = dateFromKey(day.day)
  return (
    <button type="button" className="fl-day" onClick={onOpen}>
      <span className="fl-date">
        <strong>{formatDayMonth(date, language)}</strong>
        <small>{formatWeekday(date, language)}</small>
      </span>
      <span className="fl-kinds">
        {(fromBank ? day.kinds : day.enteredKinds).map((item) => (
          <span key={item.kind}>
            <KindName kind={item.kind} />
            <b className="num">{formatNumber(item.net)}</b>
          </span>
        ))}
      </span>
      <span className="fl-sum">
        <strong className="num">{formatNumber(total)}</strong>
        <small className="num">
          {fromBank
            ? t('panels.terminal.countN', { n: formatNumber(day.count) })
            : t('panels.terminal.flow.enteredOnly')}
          {volume !== null && day.fuel
            ? ` · ≈ ${formatNumber(volume)} ${formatUnit(day.fuel.unit, language)}`
            : ''}
        </small>
      </span>
      <span className="fl-state">
        <FlowBadge day={day} />
      </span>
      <ChevronRight className="fl-go" aria-hidden="true" />
    </button>
  )
}
