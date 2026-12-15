import {
  CircleAlert,
  CircleCheck,
  Gauge,
  Lock,
  LockOpen,
  PenLine,
  UserRound,
  Wand2,
} from 'lucide-react'
import { useId, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { Seg } from '@/features/admin/kit'
import { useTimeAgo } from '@/features/customer/hooks'
import { useLanguage } from '@/i18n/useLanguage'
import { cn } from '@/lib/cn'
import { formatDateTime } from '@/lib/dates'
import { formatNumber, formatQuantity, formatUnit, type FuelUnit } from '@/lib/format'
import { decimalToInput } from '@/lib/validation'
import type { DailyLine, DailyMode, PumpMeter } from '../types'
import type { DailyInputError, DailyPreview, Draft } from './calc'

/**
 * Bitta kolonka (yoki kolonkasiz yoqilg'i) qatori:
 *   - kiritilmagan / ochilgan — oldingi ko'rsatkich (faqat o'qish) va katta "Hozirgi ko'rsatkich"
 *     maydoni; yozilishi bilan pastda yashil "Sotildi: X L · Y so'm";
 *   - qulflangan — kiritilgan raqamlar, kim va qachon.
 */
export function DailyLineRow({
  line,
  unit,
  price,
  editable,
  draft,
  onDraft,
  onEnter,
  preview,
  error,
  serverError,
  device,
  showPrice,
  inputRef,
}: {
  line: DailyLine
  unit: FuelUnit
  /** Shu qatorning narxi: yozuv bo'lsa — saqlangan, aks holda joriy */
  price: number
  editable: boolean
  draft: Draft
  onDraft: (next: Draft) => void
  onEnter: () => void
  preview: DailyPreview | null
  error: DailyInputError | 'invalid' | null
  serverError: string | null
  /** Kolonka qurilmasi yuborgan ko'rsatkich (bo'lsa) */
  device?: PumpMeter
  showPrice: boolean
  inputRef?: RefObject<HTMLInputElement | null>
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const ago = useTimeAgo()
  const inputId = useId()
  const priceId = useId()
  const row = line.row
  const mode: DailyMode = line.hasMeter ? 'meter' : draft.mode
  const unitLabel = formatUnit(unit, language)
  const reopened = row !== null && !row.isLocked
  const label = line.pumpName ?? t('panels.kunlik.counter.noPump')
  const status = row ? (row.isLocked ? 'locked' : 'reopened') : editable ? 'new' : 'waiting'

  // Qurilma ko'rsatkichi — faqat oldingisidan katta bo'lsa taklif qilinadi
  const offer =
    line.hasMeter &&
    device?.meter != null &&
    line.prevReading !== null &&
    device.meter > line.prevReading
      ? device.meter
      : null

  const statusChip = (
    <span
      className={`ks-status ${
        status === 'reopened' ? 'is-open' : status === 'new' ? 'is-new' : 'is-locked'
      }`}
    >
      {status === 'locked' ? (
        <Lock aria-hidden="true" />
      ) : status === 'reopened' ? (
        <LockOpen aria-hidden="true" />
      ) : (
        <PenLine aria-hidden="true" />
      )}
      {t(`panels.kunlik.counter.status.${status}`)}
    </span>
  )

  const locked = row !== null && (row.isLocked || !editable)
  // Qulfi ochilgan yozuvda — avvalgi kiritilgan qiymat, aks holda oldingi ko'rsatkich yoki 0
  const previous =
    row?.visible === true
      ? row.mode === 'meter'
        ? row.currReading
        : row.mode === 'amount'
          ? row.amount
          : row.quantity
      : null
  const placeholder =
    previous !== null
      ? decimalToInput(previous, 3)
      : line.hasMeter
        ? decimalToInput(line.prevReading ?? 0, 3)
        : '0'

  return (
    <div
      className={cn(
        'ks-line',
        locked && 'is-locked',
        reopened && 'is-reopened',
        (error || serverError) && 'has-error',
      )}
    >
      <div className="ks-line-head">
        <span className="ks-pump">
          <Gauge aria-hidden="true" />
          {label}
        </span>
        {statusChip}
      </div>

      {locked && row ? (
        <>
          {row.visible ? (
            <div className="ks-done">
              {row.mode === 'meter' ? (
                <div>
                  <small>{t('panels.kunlik.counter.readings')}</small>
                  <b>
                    {formatNumber(row.prevReading ?? 0, 3)} →{' '}
                    {formatNumber(row.currReading ?? 0, 3)}
                  </b>
                </div>
              ) : (
                <div>
                  <small>{t('panels.kunlik.counter.enteredAs')}</small>
                  <b>{t(`panels.kunlik.counter.mode.${row.mode}`)}</b>
                </div>
              )}
              <div>
                <small>{t('panels.kunlik.counter.soldShort')}</small>
                <b>{formatQuantity(row.quantity ?? 0, unit, language)}</b>
              </div>
              <div>
                <small>{t('panels.kunlik.counter.amount')}</small>
                <b className="ks-money">
                  {formatNumber(row.amount ?? 0)} {t('panels.som')}
                </b>
              </div>
            </div>
          ) : (
            <div className="muted sm">{t('panels.kunlik.counter.hidden')}</div>
          )}
          <div className="ks-meta">
            <span>
              <UserRound aria-hidden="true" /> {row.lockedByName ?? row.createdByName ?? '—'}
              {row.lockedAt ? ` · ${formatDateTime(new Date(row.lockedAt), language)}` : ''}
            </span>
            {row.unlockCount > 0 ? (
              <span>{t('panels.kunlik.log.times', { n: row.unlockCount })}</span>
            ) : null}
          </div>
          {reopened ? <div className="ks-note">{t('panels.kunlik.counter.otherShift')}</div> : null}
          {line.hasLater && row.isLocked ? (
            <div className="muted sm">{t('panels.kunlik.counter.hasLater')}</div>
          ) : null}
        </>
      ) : (
        <>
          {reopened && row ? (
            <div className="ks-note">
              {t('panels.kunlik.counter.reopenedNote', {
                name: row.unlockedByName ?? '—',
                reason: row.unlockReason ?? '—',
              })}
            </div>
          ) : null}
          {line.hasMeter ? null : (
            <div className="ks-mode">
              <Seg<DailyMode>
                label={t('panels.kunlik.counter.modeLabel')}
                value={draft.mode}
                onChange={(next) => onDraft({ ...draft, mode: next, value: '' })}
                options={[
                  { value: 'quantity', label: unitLabel },
                  { value: 'amount', label: t('panels.som') },
                ]}
              />
            </div>
          )}
          <div className={cn('ks-inputs', showPrice && 'with-price')}>
            {line.hasMeter ? (
              <div className="ks-field">
                <span className="lbl">{t('panels.kunlik.counter.prev')}</span>
                <div className="ks-readonly" aria-readonly="true">
                  {formatNumber(line.prevReading ?? 0, 3)}
                </div>
              </div>
            ) : (
              <div className="ks-field">
                <span className="lbl">{t('panels.kunlik.counter.priceLabel')}</span>
                <div className="ks-readonly" aria-readonly="true">
                  {formatNumber(price, 2)}
                </div>
              </div>
            )}
            <div className="ks-field">
              <label className="lbl" htmlFor={inputId}>
                {line.hasMeter
                  ? t('panels.kunlik.counter.curr')
                  : mode === 'amount'
                    ? t('panels.kunlik.counter.amountInput')
                    : t('panels.kunlik.counter.quantityInput', { unit: unitLabel })}
              </label>
              <input
                id={inputId}
                ref={inputRef}
                className="field ks-input"
                inputMode="decimal"
                autoComplete="off"
                enterKeyHint="done"
                placeholder={placeholder}
                value={draft.value}
                disabled={!editable}
                aria-invalid={Boolean(error || serverError)}
                onChange={(event) => onDraft({ ...draft, value: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    onEnter()
                  }
                }}
              />
            </div>
            {showPrice ? (
              <div className="ks-field">
                <label className="lbl" htmlFor={priceId}>
                  {t('panels.kunlik.counter.price')}
                </label>
                <input
                  id={priceId}
                  className="field ks-price"
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder={formatNumber(price, 2)}
                  title={t('panels.kunlik.counter.priceHint')}
                  value={draft.price}
                  disabled={!editable}
                  onChange={(event) => onDraft({ ...draft, price: event.target.value })}
                />
              </div>
            ) : null}
          </div>
          {offer !== null && editable ? (
            <button
              type="button"
              className="btn btn-sm ks-device"
              onClick={() => onDraft({ ...draft, value: decimalToInput(offer, 3) })}
            >
              <Wand2 aria-hidden="true" />
              {t('panels.kassa.fromDevice', {
                value: formatNumber(offer, 3),
                ago: ago(device?.meterAt ?? null),
              })}
            </button>
          ) : null}
          <div
            className={cn(
              'ks-preview',
              error || serverError ? 'is-bad' : preview && draft.value.trim() ? 'is-ok' : null,
            )}
            aria-live="polite"
          >
            {serverError ? (
              <>
                <CircleAlert aria-hidden="true" /> {serverError}
              </>
            ) : error ? (
              <>
                <CircleAlert aria-hidden="true" />
                {error === 'meterBelowPrev'
                  ? t('panels.kunlik.counter.meterBelowPrev', {
                      prev: formatNumber(line.prevReading ?? 0, 3),
                    })
                  : error === 'noPrice'
                    ? t('errors.noPrice')
                    : t('validation.numberInvalid')}
              </>
            ) : preview && draft.value.trim() ? (
              <>
                <CircleCheck aria-hidden="true" />
                {t('panels.kunlik.counter.soldLine', {
                  quantity: formatQuantity(preview.quantity, unit, language),
                  amount: formatNumber(preview.amount),
                })}
              </>
            ) : (
              <span>
                {!editable
                  ? t('panels.kunlik.counter.readOnly')
                  : line.hasMeter
                    ? t('panels.kunlik.counter.meterHint')
                    : mode === 'amount'
                      ? t('panels.kunlik.counter.amountHint')
                      : t('panels.kunlik.counter.quantityHint')}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  )
}
