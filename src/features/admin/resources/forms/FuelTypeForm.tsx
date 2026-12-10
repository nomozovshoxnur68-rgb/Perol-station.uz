import { useTranslation } from 'react-i18next'
import { seriesColor } from '@/lib/chart-colors'
import { cn } from '@/lib/cn'
import type { FuelKindEnum, FuelUnitEnum } from '@/types/database'
import type { FuelTypeRow } from '../rows'
import type { ResourceFormProps } from '../types'

/** Tayyor variantlar: nomi, turi va birligi bitta bosishda yoziladi, faqat narx qoladi */
const PRESETS: readonly { uz: string; ru: string; kind: FuelKindEnum; unit: FuelUnitEnum }[] = [
  { uz: 'Metan', ru: 'Метан', kind: 'methane', unit: 'm3' },
  { uz: 'Propan', ru: 'Пропан', kind: 'propane', unit: 'l' },
  { uz: 'AI-80', ru: 'АИ-80', kind: 'petrol', unit: 'l' },
  { uz: 'AI-92', ru: 'АИ-92', kind: 'petrol', unit: 'l' },
  { uz: 'AI-95', ru: 'АИ-95', kind: 'petrol', unit: 'l' },
  { uz: 'AI-100', ru: 'АИ-100', kind: 'petrol', unit: 'l' },
  { uz: 'Dizel', ru: 'Дизель', kind: 'diesel', unit: 'l' },
]
const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8] as const

export function FuelTypeForm({
  row,
  rows,
  values,
  set,
  field,
  ctx,
}: ResourceFormProps<FuelTypeRow>) {
  const { t } = useTranslation()
  const tanks = row ? ctx.lookups.tanks.filter((tank) => tank.fuel_category_id === row.id) : []
  const taken = new Set(rows.filter((item) => item.id !== row?.id).map((item) => item.color_slot))
  const color = Number(values.color_slot || 1)

  return (
    <div className="form-grid">
      {!row ? (
        <div className="span2">
          <div className="lbl">{t('tank.fuelForm.presets')}</div>
          <div className="tk-quick" style={{ marginTop: 0 }}>
            {PRESETS.map((preset) => {
              const exists = rows.some((item) => item.name_uz === preset.uz)
              return (
                <button
                  key={preset.uz}
                  type="button"
                  className="btn btn-sm"
                  disabled={exists}
                  title={exists ? t('tank.fuelForm.exists') : undefined}
                  onClick={() =>
                    set({
                      name_uz: preset.uz,
                      name_ru: preset.ru,
                      kind: preset.kind,
                      unit: preset.unit,
                    })
                  }
                >
                  {ctx.language === 'ru' ? preset.ru : preset.uz}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
      {field('name_uz', { autoFocus: true })}
      {field('name_ru')}
      {field('kind')}
      {field('unit')}
      {field('price_per_unit')}
      {tanks.length > 0 && row ? (
        <div>
          <div className="lbl">{t('admin.f.capacity')}</div>
          <div className="tk-readonly">{ctx.qty(row.tank_capacity, row.unit)}</div>
          <div className="hint">
            {t('tank.fuelForm.fromTanks', { names: tanks.map((tank) => tank.name).join(', ') })}
          </div>
        </div>
      ) : (
        field('tank_capacity')
      )}
      <div className="span2">
        <div className="lbl">{t('admin.f.color')}</div>
        <div className="tk-swatches" role="group" aria-label={t('admin.f.color')}>
          {SLOTS.map((slot) => (
            <button
              key={slot}
              type="button"
              className={cn(color === slot && 'on', taken.has(slot) && 'taken')}
              aria-pressed={color === slot}
              aria-label={t('admin.f.colorN', { n: slot })}
              title={
                taken.has(slot) ? t('tank.fuelForm.colorTaken') : t('admin.f.colorN', { n: slot })
              }
              style={{ background: seriesColor(slot) }}
              onClick={() => set({ color_slot: String(slot) })}
            />
          ))}
        </div>
      </div>
      {field('sort_order')}
      {field('is_active')}
    </div>
  )
}
