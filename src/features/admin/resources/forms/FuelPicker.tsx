import { useTranslation } from 'react-i18next'
import '@/features/rezervuar/rezervuar.css'
import type { TankFuel } from '@/features/rezervuar/types'
import { seriesColor } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import type { ResourceCtx } from '../ResourcePage'
import { fuelLeft } from './formTanks'

/** Yoqilg'i tugmalari: narxi va qoldig'i bilan (ro'yxatdan qidirish o'rniga bitta bosish) */
export function FuelPicker({
  ctx,
  value,
  error,
  fuels,
  priceOf,
  onChange,
}: {
  ctx: ResourceCtx
  value: string
  error: string | undefined
  fuels: readonly TankFuel[]
  /** Narx boshqa vaqtniki bo'lsa (sotuv vaqtidagi narx); berilmasa — joriy narx */
  priceOf?: (id: string) => number
  onChange: (id: string) => void
}) {
  const { t } = useTranslation()
  const list = ctx.lookups.fuels.filter((fuel) => fuel.is_active || fuel.id === value)
  return (
    <div className="span2">
      <div className="lbl">
        {t('admin.f.fuel')}
        <span className="req" aria-hidden="true">
          *
        </span>
      </div>
      <div className="tk-fuels" role="group" aria-label={t('admin.f.fuel')}>
        {list.map((fuel) => {
          const state = fuels.find((item) => item.id === fuel.id)
          const left = fuelLeft(state)
          const share = left !== null && state?.capacity ? left / state.capacity : null
          return (
            <button
              key={fuel.id}
              type="button"
              className={cn(value === fuel.id && 'on')}
              aria-pressed={value === fuel.id}
              onClick={() => onChange(fuel.id)}
            >
              <strong>{ctx.language === 'ru' ? fuel.name_ru : fuel.name_uz}</strong>
              <span className="muted sm">
                {ctx.money(priceOf ? priceOf(fuel.id) : fuel.price_per_unit)}
              </span>
              {left !== null ? (
                <>
                  {share !== null ? (
                    <span className="tk-bar" aria-hidden="true">
                      <i
                        style={{
                          width: `${Math.min(100, Math.max(0, share * 100))}%`,
                          background: seriesColor(fuel.color_slot),
                        }}
                      />
                    </span>
                  ) : null}
                  <span className="muted sm">
                    {t('tank.left', { value: ctx.qty(left, fuel.unit) })}
                  </span>
                </>
              ) : null}
            </button>
          )
        })}
      </div>
      {error ? <div className="err">{error}</div> : null}
    </div>
  )
}
