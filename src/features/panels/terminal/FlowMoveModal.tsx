import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useToast } from '@/features/admin/toast'
import { useLanguage } from '@/i18n/useLanguage'
import { addDays, dateFromKey, formatLongDate, toDateKey } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { ReasonModal } from '../components/shared'
import { clockOf, pickRange, sumItems, type FlowItem } from './flow'
import { useMoveFlow } from './queries'

/**
 * To'lovlarni o'z savdo kuniga ko'chirish. Terminal internetsiz qolsa, bank kechagi savdoni
 * ertasi kuni yozadi: "soat 00:00 dan 17:04 gacha — aslida kecha" deb bir yo'la ko'chiriladi.
 * Bankdagi vaqt o'zgarmaydi, sababi jurnalda qoladi.
 */
export function FlowMoveModal({
  day,
  today,
  items,
  only,
  terminals,
  onClose,
}: {
  day: string
  today: string
  items: readonly FlowItem[]
  /** Aniq tanlangan to'lov; null — terminal va soat bo'yicha tanlanadi */
  only: FlowItem | null
  terminals: readonly { no: string | null; name: string | null }[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const move = useMoveFlow()
  const [terminal, setTerminal] = useState('*')
  const [from, setFrom] = useState('00:00')
  const [to, setTo] = useState('12:00')
  const [target, setTarget] = useState(() => toDateKey(addDays(dateFromKey(day), -1)))
  const picked = only
    ? [only]
    : pickRange(items, day, terminal === '*' ? undefined : terminal || null, from, to)
  const wrong = !target || target > today || target === day
  const last = picked.reduce((max, item) => (item.at > max ? item.at : max), '')

  return (
    <ReasonModal
      open
      title={only ? t('panels.terminal.flow.moveOne') : t('panels.terminal.flow.move')}
      sub={t('panels.terminal.flow.moveSub')}
      confirmLabel={t('panels.terminal.flow.moveOk', { n: formatNumber(picked.length) })}
      pending={move.isPending}
      canSubmit={picked.length > 0 && !wrong}
      error={move.isError ? t(`errors.${toAppError(move.error).code}`) : null}
      onClose={onClose}
      onConfirm={(reason) =>
        move.mutate(
          { ids: picked.map((item) => item.id), day: target, reason },
          {
            onSuccess: (n) => {
              toast(t('panels.terminal.flow.moved', { n }))
              onClose()
            },
          },
        )
      }
    >
      {only ? null : (
        <>
          {terminals.length > 1 ? (
            <div className="span2">
              <label className="lbl" htmlFor="flow-terminal">
                {t('panels.terminal.flow.terminal')}
              </label>
              <select
                id="flow-terminal"
                className="field"
                value={terminal}
                onChange={(event) => setTerminal(event.target.value)}
              >
                <option value="*">{t('panels.terminal.flow.allTerminals')}</option>
                {terminals.map((item) => (
                  <option key={item.no ?? ''} value={item.no ?? ''}>
                    {[item.name, item.no].filter(Boolean).join(' · ') ||
                      t('panels.terminal.flow.noTerminal')}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div>
            <label className="lbl" htmlFor="flow-from">
              {t('panels.terminal.flow.from')}
            </label>
            <input
              id="flow-from"
              type="time"
              className="field"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
            />
          </div>
          <div>
            <label className="lbl" htmlFor="flow-to">
              {t('panels.terminal.flow.to')}
            </label>
            <input
              id="flow-to"
              type="time"
              className="field"
              value={to}
              onChange={(event) => setTo(event.target.value)}
            />
          </div>
        </>
      )}
      <div className="span2">
        <label className="lbl" htmlFor="flow-day">
          {t('panels.terminal.flow.target')}
        </label>
        <input
          id="flow-day"
          type="date"
          className="field"
          value={target}
          max={today}
          onChange={(event) => setTarget(event.target.value)}
        />
        {target === day ? (
          <div className="err">{t('panels.terminal.flow.sameDay')}</div>
        ) : target > today ? (
          <div className="err">{t('errors.futureDay')}</div>
        ) : null}
      </div>
      <div className="span2 fl-move-sum" role="status">
        {picked.length === 0 ? (
          t('panels.terminal.flow.movePick')
        ) : (
          <>
            <strong className="num">
              {t('panels.terminal.flow.picked', {
                n: formatNumber(picked.length),
                sum: formatNumber(sumItems(picked).net),
              })}
            </strong>
            {only ? null : (
              <span className="muted sm num">
                {t('panels.terminal.flow.moveLast', { time: clockOf(last) })}
              </span>
            )}
            {wrong ? null : (
              <span>
                {formatLongDate(dateFromKey(day), language)} →{' '}
                {formatLongDate(dateFromKey(target), language)}
              </span>
            )}
          </>
        )}
      </div>
    </ReasonModal>
  )
}
