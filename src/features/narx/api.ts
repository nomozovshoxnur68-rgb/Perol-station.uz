import type { SupabaseClient } from '@supabase/supabase-js'
import { requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import type { PriceHistory, SaveMarkInput, SetPriceInput, SetPriceResult } from './types'

/**
 * Yoqilg'i narxi tarixi (supabase/migrations/20261230120000_narx_tarixi.sql).
 * Har o'zgarish sanasi va soati bilan saqlanadi; hisob o'sha paytdagi narxda yuradi.
 * Yangi funksiyalar nomi satr — mijoz turlanmagan holda ishlatiladi.
 */
function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

type Raw = Record<string, unknown>
const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])

export async function fetchPriceHistory(limit: number): Promise<PriceHistory> {
  const { data, error } = await untyped().rpc('fuel_price_history', { p_limit: limit })
  if (error) throw toAppError(error)
  const raw = (data ?? {}) as Raw
  return {
    canEdit: raw.can_edit === true,
    items: list(raw.items).map((item) => ({
      id: str(item.id),
      fuelId: str(item.fuel_category_id),
      oldPrice: toNullableNumber(item.old_price),
      price: toNumber(item.price),
      startsAt: str(item.starts_at),
      createdAt: str(item.created_at),
      note: strOrNull(item.note),
      byName: strOrNull(item.by_name),
      cancelledAt: strOrNull(item.cancelled_at),
      cancelReason: strOrNull(item.cancel_reason),
      isLast: item.is_last === true,
    })),
    pumps: list(raw.pumps).map((pump) => ({
      id: str(pump.id),
      name: str(pump.name),
      fuelId: str(pump.fuel_category_id),
      hasMeter: pump.has_meter === true,
      lastMeter: toNullableNumber(pump.last_meter),
      deviceMeter: toNullableNumber(pump.device_meter),
    })),
  }
}

/** Narxni o'zgartirish: vaqt berilmasa — server soati bo'yicha hozir */
export async function setFuelPrice(input: SetPriceInput): Promise<SetPriceResult> {
  const { data, error } = await untyped().rpc('fuel_price_set', {
    p_fuel: input.fuelId,
    p_price: input.price,
    p_at: input.at,
    p_note: input.note,
    p_marks: input.marks.map((mark) => ({
      pump_id: mark.pumpId,
      mode: mark.mode,
      value: mark.value,
      source: mark.source,
    })),
  })
  if (error) throw toAppError(error)
  const raw = (data ?? {}) as Raw
  return { startsAt: str(raw.starts_at), laterSales: toNumber(raw.later_sales) }
}

/** Xato kiritilgan oxirgi narxni bekor qilish (shu narxda savdo bo'lmagan bo'lsa) */
export async function cancelFuelPrice(id: string, reason: string): Promise<void> {
  const { error } = await untyped().rpc('fuel_price_cancel', { p_id: id, p_reason: reason })
  if (error) throw toAppError(error)
}

/** Narx o'zgargan paytdagi ko'rsatkichni darhol yozib qo'yish */
export async function savePriceMark(input: SaveMarkInput): Promise<void> {
  const { error } = await untyped().rpc('fuel_price_mark_save', {
    p_change: input.changeId,
    p_pump: input.pumpId,
    p_value: input.value,
    p_mode: input.mode,
    p_source: input.source,
  })
  if (error) throw toAppError(error)
}
