import { toTashkentInputValue } from '@/lib/dates'
import { decimalToInput } from '@/lib/validation'
import type { Tank, TankRefill } from './types'

/** Sensor topgan qabul → qabul formasining tayyor qiymatlari */
export function refillPrefill(refill: TankRefill, tank: Tank | undefined): Record<string, string> {
  return {
    entry_method: 'sensor',
    refill_id: refill.id,
    tank_id: refill.tankId,
    fuel_category_id: tank?.fuelId ?? '',
    volume_before: decimalToInput(refill.volumeBefore),
    volume_after: decimalToInput(refill.volumeAfter),
    quantity: decimalToInput(refill.quantity),
    delivered_at: toTashkentInputValue(new Date(refill.finishedAt)),
  }
}

/** Shu rezervuarga yangi qabul */
export function tankPrefill(tank: Tank): Record<string, string> {
  return { fuel_category_id: tank.fuelId, tank_id: tank.id }
}
