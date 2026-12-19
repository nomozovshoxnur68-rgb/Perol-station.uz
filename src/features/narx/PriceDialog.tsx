import { LoaderCircle, Tag, Wand2 } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Seg } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import { usePanelFuels } from '@/features/panels/queries'
import { useLanguage } from '@/i18n/useLanguage'
import { formatDateTime, fromTashkentInputValue, toTashkentInputValue } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { formatNumber, formatUnit } from '@/lib/format'
import { useNow } from '@/lib/useNow'
import { decimalToInput, parseDecimal, validateDecimal } from '@/lib/validation'
import { changePercent, currentItem } from './calc'
import { useFuelPrices, useSetFuelPrice } from './queries'
import type { PriceMarkInput, PricePump } from './types'
import './narx.css'

type When = 'now' | 'other'

/**
 * Narxni o'zgartirish: yangi narx, qachondan (hozir yoki boshqa sana va soat) va ixtiyoriy —
 * kolonkalarning o'sha paytdagi ko'rsatkichi. Undan oldingi sotuv eski narxda qoladi.
 */
export function PriceDialog({ fuelId, onClose }: { fuelId: string; onClose: () => void }) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const formId = useId()
  const now = useNow(30_000)
  const history = useFuelPrices()
  const fuels = usePanelFuels()
  const save = useSetFuelPrice()
  const [price, setPrice] = useState('')
  const [when, setWhen] = useState<When>('now')
  const [at, setAt] = useState(() => toTashkentInputValue(new Date()))
  const [note, setNote] = useState('')
  const [readings, setReadings] = useState<Record<string, { value: string; device: boolean }>>({})
  const [shown, setShown] = useState(false)

  const fuel = fuels.data?.find((item) => item.id === fuelId)
  const current = currentItem(history.data?.items ?? [], fuelId)
  const oldPrice = current?.price ?? fuel?.price ?? null
  const pumps = (history.data?.pumps ?? []).filter(
    (pump) => pump.fuelId === fuelId && pump.hasMeter,
  )
  const unit = fuel ? formatUnit(fuel.unit, language) : ''

  const value = parseDecimal(price)
  const priceError = validateDecimal(price, { positive: true, decimals: 2, max: 100_000_000 })
  const date = when === 'other' ? fromTashkentInputValue(at) : null
  const dateError =
    when !== 'other'
      ? null
      : !date
        ? t('validation.dateInvalid')
        : date.getTime() > now.getTime() + 120_000
          ? t('errors.timeInFuture')
          : null
  const readingError = (pump: PricePump): string | null => {
    const text = readings[pump.id]?.value.trim() ?? ''
    if (!text) return null
    if (validateDecimal(text, { max: 1e11, decimals: 3 })) return t('validation.numberInvalid')
    const number = parseDecimal(text)
    // O'tgan vaqtga kiritilganda oxirgi ko'rsatkich kattaroq bo'lishi mumkin — server tekshiradi
    if (when === 'now' && number !== null && pump.lastMeter !== null && number < pump.lastMeter) {
      return t('panels.kunlik.counter.meterBelowPrev', { prev: formatNumber(pump.lastMeter, 3) })
    }
    return null
  }
  const invalid =
    priceError !== null || dateError !== null || pumps.some((pump) => readingError(pump) !== null)
  const percent = value !== null && !priceError ? changePercent(oldPrice, value) : null

  function submit(event: FormEvent) {
    event.preventDefault()
    setShown(true)
    if (invalid || value === null || save.isPending) return
    const marks = pumps.flatMap((pump): PriceMarkInput[] => {
      const reading = readings[pump.id]
      const number = reading?.value.trim() ? parseDecimal(reading.value) : null
      if (!reading || number === null) return []
      return [
        {
          pumpId: pump.id,
          mode: 'meter',
          value: number,
          source: reading.device ? 'device' : 'manual',
        },
      ]
    })
    save.mutate(
      {
        fuelId,
        price: value,
        at: date ? date.toISOString() : null,
        note: note.trim() || null,
        marks,
      },
      {
        onSuccess: (result) => {
          if (result.laterSales > 0) {
            toast(t('narx.laterSales', { n: result.laterSales }), true)
          } else {
            toast(
              t('narx.saved', {
                price: formatNumber(value, 2),
                time: formatDateTime(new Date(result.startsAt), language),
              }),
            )
          }
          onClose()
        },
      },
    )
  }

  return (
    <Modal
      open
      onClose={() => {
        if (!save.isPending) onClose()
      }}
      title={t('narx.title', { fuel: fuel?.name[language] ?? '' })}
      sub={
        oldPrice !== null
          ? t('narx.now', {
              price: formatNumber(oldPrice, 2),
              unit,
              since: current ? formatDateTime(new Date(current.startsAt), language) : '—',
            })
          : null
      }
      footer={
        <>
          <button type="button" className="btn" onClick={onClose} disabled={save.isPending}>
            {t('common.cancel')}
          </button>
          <button
            type="submit"
            form={formId}
            className="btn btn-primary"
            disabled={save.isPending || history.isPending}
          >
            {save.isPending ? (
              <LoaderCircle className="animate-spin" aria-hidden="true" />
            ) : (
              <Tag aria-hidden="true" />
            )}
            {t('narx.save')}
          </button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="form-grid">
        <div className="span2">
          <label className="lbl" htmlFor={`${formId}-price`}>
            {t('narx.newPrice', { unit })}
            <span className="req" aria-hidden="true">
              *
            </span>
          </label>
          <input
            id={`${formId}-price`}
            className="field nx-big"
            inputMode="decimal"
            autoComplete="off"
            data-autofocus
            placeholder={oldPrice !== null ? decimalToInput(oldPrice, 2) : '0'}
            value={price}
            aria-invalid={shown && priceError !== null}
            onChange={(event) => setPrice(event.target.value)}
          />
          {shown && priceError ? (
            <div className="err">{t(`validation.${priceError}`)}</div>
          ) : percent !== null && oldPrice !== null && value !== null ? (
            <div className="hint">
              {t(value >= oldPrice ? 'narx.up' : 'narx.down', {
                amount: formatNumber(Math.abs(value - oldPrice), 2),
                percent: formatNumber(Math.abs(percent), 1),
              })}
            </div>
          ) : null}
        </div>

        <div className="span2">
          <div className="lbl">{t('narx.when')}</div>
          <Seg<When>
            label={t('narx.when')}
            value={when}
            onChange={setWhen}
            options={[
              { value: 'now', label: t('narx.whenNow') },
              { value: 'other', label: t('narx.whenOther') },
            ]}
          />
          {when === 'other' ? (
            <input
              type="datetime-local"
              className="field nx-at"
              value={at}
              max={toTashkentInputValue(now)}
              aria-label={t('narx.whenOther')}
              aria-invalid={dateError !== null}
              onChange={(event) => setAt(event.target.value)}
            />
          ) : null}
          {dateError ? (
            <div className="err">{dateError}</div>
          ) : (
            <div className="hint">
              {when === 'now' ? t('narx.whenNowHint') : t('narx.whenOtherHint')}
            </div>
          )}
        </div>

        {pumps.length > 0 ? (
          <fieldset className="span2 nx-pumps">
            <legend className="lbl">{t('narx.readings')}</legend>
            <div className="hint">{t('narx.readingsHint')}</div>
            {pumps.map((pump) => {
              const id = `${formId}-${pump.id}`
              const error = readingError(pump)
              const device = when === 'now' ? pump.deviceMeter : null
              return (
                <div key={pump.id} className="nx-pump">
                  <label htmlFor={id}>{pump.name}</label>
                  <input
                    id={id}
                    className="field"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder={decimalToInput(pump.lastMeter ?? 0, 3)}
                    value={readings[pump.id]?.value ?? ''}
                    aria-invalid={error !== null}
                    onChange={(event) =>
                      setReadings((rest) => ({
                        ...rest,
                        [pump.id]: { value: event.target.value, device: false },
                      }))
                    }
                  />
                  {device !== null ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        setReadings((rest) => ({
                          ...rest,
                          [pump.id]: { value: decimalToInput(device, 3), device: true },
                        }))
                      }
                    >
                      <Wand2 aria-hidden="true" />
                      {t('panels.kunlik.price.useDevice', { value: formatNumber(device, 3) })}
                    </button>
                  ) : null}
                  {error ? <div className="err">{error}</div> : null}
                </div>
              )
            })}
          </fieldset>
        ) : null}

        <div className="span2">
          <label className="lbl" htmlFor={`${formId}-note`}>
            {t('narx.note')}
          </label>
          <input
            id={`${formId}-note`}
            className="field"
            maxLength={300}
            placeholder={t('narx.notePlaceholder')}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </div>

        {save.isError ? (
          <div className="alert span2" role="alert" style={{ marginBottom: 0 }}>
            {t(`errors.${toAppError(save.error).code}`)}
          </div>
        ) : null}
      </form>
    </Modal>
  )
}
