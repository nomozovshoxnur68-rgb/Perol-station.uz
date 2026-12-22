import { Clock, Fuel, Lock, LockOpen, Pencil, Plus, Trash2 } from 'lucide-react'
import type { CSSProperties } from 'react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatTime } from '@/lib/dates'
import { formatNumber, formatQuantity, formatUnit } from '@/lib/format'
import type { DailyLine, DailyRow, KassaFuel } from '../types'
import { lineTotals } from './calc'

/**
 * Bitta kolonka — yoqilg'i quyish kolonkasi ko'rinishida: tepada nomi va yoqilg'i rangi,
 * o'rtada "displey" (oxirgi ko'rsatkich, bugungi litr va summa, narx), pastda shu kunning
 * hamma yozuvlari va "Qo'shish" tugmasi. Kuniga istalgancha yozuv qo'shiladi.
 */
export function PumpCard({
  line,
  fuel,
  price,
  canAdd,
  manager,
  editable,
  onAdd,
  onEdit,
  onRemove,
}: {
  line: DailyLine
  fuel: KassaFuel | undefined
  /** Shu kundagi narx (displeyda) */
  price: number
  canAdd: boolean
  manager: boolean
  /** Ochilgan yozuvni shu odam tuzata oladimi */
  editable: (row: DailyRow) => boolean
  onAdd: () => void
  onEdit: (row: DailyRow) => void
  onRemove: (row: DailyRow) => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const unit = fuel?.unit ?? 'l'
  const totals = lineTotals(line)
  const open = line.rows.filter((row) => !row.isLocked).length
  const label = line.pumpName ?? t('panels.kunlik.counter.noPump')
  // Narx o'zgargan, ko'rsatkich hali yozilmagan — kassirga eslatma
  const unmarked = (line.prices?.changes ?? []).filter((change) => !change.mark).length
  const state = line.rows.length === 0 ? 'empty' : open > 0 ? 'open' : 'locked'

  return (
    <article
      className={cn('ks-pc', !line.isActive && 'is-off', state === 'open' && 'is-open')}
      style={{ '--k': `var(--c${fuel?.colorSlot ?? 8})` } as CSSProperties}
      aria-label={label}
    >
      <header className="ks-pc-head">
        <span className="ks-pc-ico" aria-hidden="true">
          <Fuel />
        </span>
        <div className="ks-pc-title">
          <b>{label}</b>
          <small>
            {fuel?.name[language] ?? '—'} ·{' '}
            {line.hasMeter ? t('panels.kunlik.card.meter') : t('panels.kunlik.card.noMeter')}
          </small>
        </div>
        <span className={cn('ks-pc-state', `is-${state}`)}>
          {state === 'locked' ? <Lock aria-hidden="true" /> : null}
          {state === 'open' ? <LockOpen aria-hidden="true" /> : null}
          {state === 'empty'
            ? t('panels.kunlik.card.empty')
            : state === 'open'
              ? t('panels.kunlik.card.openN', { n: open })
              : t('panels.kunlik.card.entriesN', { n: line.rows.length })}
        </span>
      </header>

      <div className="ks-lcd" aria-live="polite">
        <div className="ks-lcd-main">
          <small>
            {line.hasMeter ? t('panels.kunlik.card.reading') : t('panels.kunlik.card.sold')}
          </small>
          <b className="num">
            {line.hasMeter
              ? formatNumber(line.prevReading ?? line.initialMeter ?? 0, 3)
              : formatNumber(totals.quantity, 3)}
          </b>
        </div>
        <div className="ks-lcd-grid">
          <div>
            <small>{t('panels.kunlik.card.litres', { unit: formatUnit(unit, language) })}</small>
            <b className="num">{formatNumber(totals.quantity, 3)}</b>
          </div>
          <div>
            <small>{t('panels.kunlik.card.sum')}</small>
            <b className="num">{formatNumber(totals.amount)}</b>
          </div>
          <div>
            <small>{t('panels.kunlik.card.price', { unit: formatUnit(unit, language) })}</small>
            <b className="num">{formatNumber(price, 2)}</b>
          </div>
        </div>
      </div>

      {line.rows.length > 0 ? (
        <ol className="ks-pc-rows">
          {line.rows.map((row) => (
            <EntryRow
              key={row.id}
              row={row}
              unit={unit}
              canEdit={editable(row)}
              manager={manager}
              onEdit={() => onEdit(row)}
              onRemove={() => onRemove(row)}
            />
          ))}
        </ol>
      ) : (
        <p className="ks-pc-none">
          {line.isActive ? t('panels.kunlik.card.noneYet') : t('panels.kunlik.card.inactive')}
        </p>
      )}

      {totals.hidden > 0 ? (
        <p className="ks-pc-none">{t('panels.kunlik.card.hiddenN', { n: totals.hidden })}</p>
      ) : null}

      {unmarked > 0 && canAdd ? (
        <button type="button" className="ks-pc-alert" onClick={onAdd}>
          <Clock aria-hidden="true" />
          {t('panels.kunlik.card.markHint', { n: unmarked })}
        </button>
      ) : null}

      <footer className="ks-pc-foot">
        <button
          type="button"
          className="btn btn-primary ks-pc-add"
          disabled={!canAdd}
          onClick={onAdd}
          title={canAdd ? undefined : t('panels.kunlik.card.cannotAdd')}
        >
          <Plus aria-hidden="true" />
          {t('panels.kunlik.add')}
        </button>
      </footer>
    </article>
  )
}

/** Kartadagi bitta yozuv: vaqt, ko'rsatkichlar (yoki miqdor), summa, holat va amallar */
function EntryRow({
  row,
  unit,
  canEdit,
  manager,
  onEdit,
  onRemove,
}: {
  row: DailyRow
  unit: KassaFuel['unit']
  canEdit: boolean
  manager: boolean
  onEdit: () => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  return (
    <li className={cn('ks-pc-row', !row.isLocked && 'is-open')}>
      <span className="ks-pc-time num">{formatTime(new Date(row.soldAt))}</span>
      <span className="ks-pc-what">
        {!row.visible ? (
          <span className="muted">{t('panels.kunlik.counter.hidden')}</span>
        ) : row.mode === 'meter' ? (
          <span className="num">
            {formatNumber(row.prevReading ?? 0, 3)} → <b>{formatNumber(row.currReading ?? 0, 3)}</b>
            {row.prevManual ? (
              <em className="ks-pc-tag" title={t('panels.kunlik.card.prevManualHint')}>
                {t('panels.kunlik.card.prevManual')}
              </em>
            ) : null}
          </span>
        ) : (
          <span>{t(`panels.kunlik.counter.mode.${row.mode}`)}</span>
        )}
        {row.visible ? (
          <small className="num">
            {formatQuantity(row.quantity ?? 0, unit, language)} · {formatNumber(row.amount ?? 0)}{' '}
            {t('panels.som')}
          </small>
        ) : null}
      </span>
      <span className="ks-pc-acts">
        {row.isLocked ? (
          <Lock className="ks-pc-lock" aria-label={t('panels.kunlik.log.locked')} />
        ) : canEdit ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={onEdit}
            title={t('panels.kunlik.card.fix')}
          >
            <Pencil aria-hidden="true" />
            {t('panels.kunlik.card.fix')}
          </button>
        ) : (
          <LockOpen className="ks-pc-lock is-open" aria-label={t('panels.kunlik.log.open')} />
        )}
        {manager ? (
          <button
            type="button"
            className="btn btn-sm btn-icon"
            onClick={onRemove}
            aria-label={t('panels.kunlik.remove.title')}
            title={t('panels.kunlik.remove.title')}
          >
            <Trash2 aria-hidden="true" />
          </button>
        ) : null}
      </span>
    </li>
  )
}
