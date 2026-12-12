import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal, Switch } from '@/features/admin/kit'
import { useToast } from '@/features/admin/toast'
import type { FuelCategory } from '@/features/fuel/types'
import { useTankOverview } from '@/features/rezervuar/queries'
import { useLanguage } from '@/i18n/useLanguage'
import { toAppError } from '@/lib/errors'
import { decimalToInput, parseDecimal, validateDecimal } from '@/lib/validation'
import { useSavePump } from './queries'
import type { Pump } from './types'

/**
 * Kolonka qo'shish / sozlash: nomi, yoqilg'i turi, hisoblagich, faolligi.
 * Kolonkalar panelida ishlatiladi (kolonkani admin va ega qo'shadi).
 */
export function PumpModal({
  open,
  pump,
  pumps,
  fuels,
  onClose,
}: {
  open: boolean
  pump: Pump | null
  pumps: readonly Pump[]
  fuels: readonly FuelCategory[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = useLanguage()
  const toast = useToast()
  const save = useSavePump()
  const nameId = useId()
  const fuelId = useId()
  const meterId = useId()
  const tankId = useId()
  const tanks = useTankOverview(open).data?.tanks ?? []
  const [wasOpen, setWasOpen] = useState(false)
  const [name, setName] = useState('')
  const [fuel, setFuel] = useState('')
  const [hasMeter, setHasMeter] = useState(true)
  const [meter, setMeter] = useState('0')
  const [tank, setTank] = useState('')
  const [active, setActive] = useState(true)
  const [shown, setShown] = useState(false)
  // Har ochilganda maydonlar tanlangan kolonkadan (yoki bo'sh) to'ldiriladi
  if (wasOpen !== open) {
    setWasOpen(open)
    if (open) {
      setName(pump?.name ?? '')
      setFuel(pump?.fuelId ?? fuels.find((item) => item.isActive)?.id ?? '')
      setHasMeter(pump?.hasMeter ?? true)
      setMeter(decimalToInput(pump?.initialMeter ?? 0))
      setTank(pump?.tankId ?? '')
      setActive(pump?.isActive ?? true)
      setShown(false)
    }
  }

  // Faqat shu yoqilg'idagi faol rezervuarlar (yoqilg'i o'zgarsa — tanlov bekor bo'ladi)
  const tankOptions = tanks.filter(
    (item) => item.fuelId === fuel && (item.isActive || item.id === tank),
  )
  const tankValue = tankOptions.some((item) => item.id === tank) ? tank : ''
  const trimmed = name.trim()
  const nameError = !trimmed ? 'required' : trimmed.length > 40 ? 'tooLong' : null
  const duplicate = pumps.some(
    (item) => item.id !== pump?.id && item.name.trim().toLowerCase() === trimmed.toLowerCase(),
  )
  const meterError = hasMeter ? validateDecimal(meter, { max: 1e10, decimals: 3 }) : null
  const fuelError = fuel ? null : 'required'
  const invalid = Boolean(nameError || duplicate || meterError || fuelError)

  function submit() {
    setShown(true)
    if (invalid) return
    save.mutate(
      {
        id: pump?.id ?? null,
        input: {
          name: trimmed,
          fuelId: fuel,
          hasMeter,
          initialMeter: hasMeter ? (parseDecimal(meter) ?? 0) : 0,
          tankId: tankValue || null,
          isActive: active,
        },
        existing: pumps,
      },
      {
        onSuccess: () => {
          toast(t(pump ? 'panels.rahbar.pumps.updated' : 'panels.rahbar.pumps.added'))
          onClose()
        },
        onError: (err) => toast(t(`errors.${toAppError(err).code}`), true),
      },
    )
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t(pump ? 'panels.rahbar.pumps.editTitle' : 'panels.rahbar.pumps.addTitle')}
      sub={t('panels.rahbar.pumps.modalSub')}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={submit}
            disabled={save.isPending}
          >
            {t('common.save')}
          </button>
        </>
      }
    >
      <div className="form-grid">
        <div>
          <label className="lbl" htmlFor={nameId}>
            {t('panels.rahbar.pumps.name')}
            <span className="req">*</span>
          </label>
          <input
            id={nameId}
            className="field"
            maxLength={40}
            value={name}
            placeholder={t('panels.rahbar.pumps.namePlaceholder')}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={shown && (Boolean(nameError) || duplicate)}
            data-autofocus
          />
          {shown && nameError ? (
            <div className="err">{t(`validation.${nameError}`)}</div>
          ) : shown && duplicate ? (
            <div className="err">{t('panels.rahbar.pumps.duplicate')}</div>
          ) : null}
        </div>
        <div>
          <label className="lbl" htmlFor={fuelId}>
            {t('panels.rahbar.pumps.fuel')}
            <span className="req">*</span>
          </label>
          <select
            id={fuelId}
            className="field"
            value={fuel}
            onChange={(event) => setFuel(event.target.value)}
            aria-invalid={shown && Boolean(fuelError)}
          >
            <option value="" disabled>
              {t('panels.rahbar.pumps.chooseFuel')}
            </option>
            {fuels.map((item) => (
              <option key={item.id} value={item.id} disabled={!item.isActive && item.id !== fuel}>
                {item.name[language]}
              </option>
            ))}
          </select>
          {shown && fuelError ? <div className="err">{t('validation.required')}</div> : null}
        </div>
        <div className="span2">
          <label className="lbl" htmlFor={tankId}>
            {t('panels.rahbar.pumps.tank')}
          </label>
          <select
            id={tankId}
            className="field"
            value={tankValue}
            onChange={(event) => setTank(event.target.value)}
            disabled={tankOptions.length === 0}
          >
            <option value="">{t('panels.rahbar.pumps.tankNone')}</option>
            {tankOptions.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <div className="hint">
            {tankOptions.length === 0
              ? t('panels.rahbar.pumps.tankEmpty')
              : t('panels.rahbar.pumps.tankHint')}
          </div>
        </div>
        <div className="span2 switch-line">
          <Switch
            checked={hasMeter}
            onChange={setHasMeter}
            label={t('panels.rahbar.pumps.hasMeter')}
          />
          <div>
            <strong>{t('panels.rahbar.pumps.hasMeter')}</strong>
            <div className="muted sm">{t('panels.rahbar.pumps.hasMeterHint')}</div>
          </div>
        </div>
        {hasMeter ? (
          <div>
            <label className="lbl" htmlFor={meterId}>
              {t('panels.rahbar.pumps.initialMeter')}
            </label>
            <input
              id={meterId}
              className="field"
              inputMode="decimal"
              value={meter}
              onChange={(event) => setMeter(event.target.value)}
              aria-invalid={shown && Boolean(meterError)}
            />
            {shown && meterError ? (
              <div className="err">{t(`validation.${meterError}`)}</div>
            ) : (
              <div className="hint">{t('panels.rahbar.pumps.initialMeterHint')}</div>
            )}
          </div>
        ) : null}
        <div className="span2 switch-line">
          <Switch checked={active} onChange={setActive} label={t('panels.rahbar.pumps.active')} />
          <div>
            <strong>{t('panels.rahbar.pumps.active')}</strong>
            <div className="muted sm">{t('panels.rahbar.pumps.activeHint')}</div>
          </div>
        </div>
      </div>
    </Modal>
  )
}
