import { CircleAlert, Clock, LoaderCircle, Save, Sparkles, Wand2 } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatDateTime, formatTime, toDateKey } from '@/lib/dates'
import { formatNumber, formatUnit, type FuelUnit } from '@/lib/format'
import { decimalToInput } from '@/lib/validation'
import type { MarkSource } from '../types'
import type { MarkField } from './calc'

/**
 * Narxning bitta o'zgarishi: "14:30 · 4 300 → 4 500" va o'sha paytdagi ko'rsatkich maydoni.
 * Raqam bilinmasa — "Taxminiy" (vaqtga mutanosib), qurilma ulangan bo'lsa — uning raqami.
 * "Yozib qo'yish" — kun oxirini kutmasdan darhol saqlaydi.
 */
export function PriceMarkRow({
  field,
  unit,
  day,
  prevReading,
  nextHint,
  editable,
  estimate,
  estimateBlocked,
  error,
  serverError,
  saving,
  onChange,
  onSave,
}: {
  field: MarkField
  unit: FuelUnit
  /** Ochilgan kun — o'zgarish boshqa kunda bo'lsa, sanasi ham yoziladi */
  day: string
  prevReading: number | null
  /** Qulflangan yozuv: raqam keyingi hisob uchun */
  nextHint: boolean
  editable: boolean
  /** Taxminiy qiymat (hisoblab bo'lmasa — null) */
  estimate: number | null
  /** Taxmin uchun avval hozirgi ko'rsatkich yozilishi kerak */
  estimateBlocked: boolean
  error: 'markRequired' | 'markRange' | 'invalid' | null
  serverError: string | null
  saving: boolean
  onChange: (value: string, source: MarkSource) => void
  onSave: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const id = useId()
  const { change, mode } = field
  const at = new Date(change.startsAt)
  const time = toDateKey(at) === day ? formatTime(at) : formatDateTime(at, language)
  const meter = mode === 'meter'
  const disabled = !editable || field.readOnly
  const mark = change.mark
  const message =
    serverError ??
    (error
      ? t(`panels.kunlik.price.${error === 'markRequired' && !meter ? 'soldRequired' : error}`, {
          time,
        })
      : null)

  return (
    <div className={cn('ks-mark', message && 'is-bad')}>
      <div className="ks-mark-head">
        <Clock aria-hidden="true" />
        <span>
          <b>{time}</b> {t('panels.kunlik.price.changed')}{' '}
          <span className="num">
            {formatNumber(change.oldPrice, 2)} → <b>{formatNumber(change.price, 2)}</b>
          </span>
        </span>
        {field.source === 'estimate' && field.value !== null ? (
          <span className="badge badge-warn">{t('panels.kunlik.price.estimated')}</span>
        ) : field.source === 'device' && field.value !== null ? (
          <span className="badge badge-info">{t('panels.kunlik.price.fromDevice')}</span>
        ) : null}
      </div>
      <label className="lbl" htmlFor={id}>
        {meter
          ? t('panels.kunlik.price.meterLabel', { time })
          : t('panels.kunlik.price.soldLabel', {
              time,
              price: formatNumber(change.oldPrice, 2),
              unit: mode === 'amount' ? t('panels.som') : formatUnit(unit, language),
            })}
      </label>
      <div className="ks-mark-row">
        <input
          id={id}
          className="field"
          inputMode="decimal"
          autoComplete="off"
          placeholder={meter && prevReading !== null ? decimalToInput(prevReading, 3) : '0'}
          value={field.text}
          disabled={disabled}
          aria-invalid={Boolean(message)}
          onChange={(event) => onChange(event.target.value, 'manual')}
        />
        {disabled ? null : (
          <>
            {meter && change.device !== null && field.source !== 'device' ? (
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onChange(decimalToInput(change.device, 3), 'device')}
              >
                <Wand2 aria-hidden="true" />
                {t('panels.kunlik.price.useDevice', { value: formatNumber(change.device, 3) })}
              </button>
            ) : null}
            {meter && !nextHint && !(field.dirty && field.source === 'estimate') ? (
              <button
                type="button"
                className="btn btn-sm"
                disabled={estimate === null}
                title={t('panels.kunlik.price.estimateHint')}
                onClick={() => onChange(decimalToInput(estimate, 3), 'estimate')}
              >
                <Sparkles aria-hidden="true" />
                {t('panels.kunlik.price.estimate')}
              </button>
            ) : null}
            {field.dirty && field.value !== null ? (
              <button type="button" className="btn btn-sm" disabled={saving} onClick={onSave}>
                {saving ? (
                  <LoaderCircle className="animate-spin" aria-hidden="true" />
                ) : (
                  <Save aria-hidden="true" />
                )}
                {t('panels.kunlik.price.saveMark')}
              </button>
            ) : null}
          </>
        )}
      </div>
      {message ? (
        <div className="ks-mark-note is-bad" role="alert">
          <CircleAlert aria-hidden="true" /> {message}
        </div>
      ) : mark && !field.dirty ? (
        <div className="ks-mark-note">
          {t('panels.kunlik.price.savedBy', {
            name: mark.byName ?? '—',
            time: mark.at ? formatTime(new Date(mark.at)) : '',
          })}
          {field.readOnly ? ` · ${t('panels.kunlik.price.onlyManager')}` : ''}
        </div>
      ) : (
        <div className="ks-mark-note">
          {nextHint
            ? t('panels.kunlik.price.nextHint')
            : meter
              ? `${t('panels.kunlik.price.meterHint')}${
                  editable && estimateBlocked ? ` ${t('panels.kunlik.price.estimateFirst')}` : ''
                }`
              : t('panels.kunlik.price.soldHint')}
        </div>
      )}
    </div>
  )
}
