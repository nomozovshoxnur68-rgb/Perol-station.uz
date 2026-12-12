import type { SupabaseClient } from '@supabase/supabase-js'
import { ensureAffected, requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import { voidRecord } from '@/lib/void'
import type { AppRole } from '@/features/auth/types'
import type { PumpOverview, PumpReading, PumpReadingInput, PumpSale, ReadingSource } from './types'

/**
 * Kolonkalar paneli va server.
 *
 * Himoya bazada (supabase/migrations/20261214120000_kolonkalar.sql): kassir, ega va operator
 * hamma kolonkani ko'radi; ma'lumotni faqat admin shu kolonkaga biriktirgan odam kiritadi;
 * qurilma yozuvini hech kim o'zgartira olmaydi; kalitni faqat admin yaratadi.
 */

function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

type Raw = Record<string, unknown>

const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const obj = (value: unknown): Raw | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : null
const source = (value: unknown): ReadingSource => (value === 'device' ? 'device' : 'manual')

export function mapOverview(row: Raw): PumpOverview {
  const last = obj(row.last)
  const lastPressure = obj(row.last_pressure)
  const today = obj(row.today) ?? {}
  const kassa = obj(row.kassa_today) ?? {}
  return {
    id: str(row.id),
    name: str(row.name),
    fuelId: str(row.fuel_category_id),
    hasMeter: row.has_meter === true,
    initialMeter: toNumber(row.initial_meter),
    tankId: strOrNull(row.tank_id),
    sortOrder: toNumber(row.sort_order),
    isActive: row.is_active !== false,
    deviceKeyHint: strOrNull(row.device_key_hint),
    deviceLastSeenAt: strOrNull(row.device_last_seen_at),
    hasKey: typeof row.has_key === 'boolean' ? row.has_key : null,
    last: last
      ? {
          recordedAt: str(last.recorded_at),
          source: source(last.source),
          volume: toNullableNumber(last.volume),
          amount: toNullableNumber(last.amount),
          pressure: toNullableNumber(last.pressure),
          temperature: toNullableNumber(last.temperature),
          meterTotal: toNullableNumber(last.meter_total),
        }
      : null,
    lastPressure:
      lastPressure && toNullableNumber(lastPressure.value) !== null
        ? { value: toNumber(lastPressure.value), at: str(lastPressure.at) }
        : null,
    today: {
      count: toNumber(today.count),
      volume: toNumber(today.volume),
      amount: toNumber(today.amount),
      pressureMin: toNullableNumber(today.pressure_min),
      pressureMax: toNullableNumber(today.pressure_max),
    },
    kassaToday: { quantity: toNumber(kassa.quantity), amount: toNumber(kassa.amount) },
    editors: list(row.editors).map((editor) => ({
      id: str(editor.id),
      fullName: str(editor.full_name),
      role: str(editor.role) as AppRole,
    })),
    canEdit: row.can_edit === true,
  }
}

export async function fetchPumpOverview(): Promise<PumpOverview[]> {
  const { data, error } = await untyped().rpc('pump_overview')
  if (error) throw toAppError(error)
  return list(data).map(mapOverview)
}

function mapReading(row: Raw): PumpReading {
  const creator = obj(row.creator)
  return {
    id: str(row.id),
    pumpId: str(row.pump_id),
    source: source(row.source),
    recordedAt: str(row.recorded_at),
    volume: toNullableNumber(row.volume),
    unitPrice: toNullableNumber(row.unit_price),
    amount: toNullableNumber(row.amount),
    pressure: toNullableNumber(row.pressure),
    temperature: toNullableNumber(row.temperature),
    meterTotal: toNullableNumber(row.meter_total),
    note: strOrNull(row.note),
    deviceRef: strOrNull(row.device_ref),
    createdBy: strOrNull(row.created_by),
    createdByName: creator ? strOrNull(creator.full_name) : null,
  }
}

/** Kolonka yozuvlari tanlangan vaqt oralig'ida (yangilari birinchi), 500 tagacha */
export async function fetchPumpReadings(
  pumpId: string,
  range: { start: string; end: string },
): Promise<PumpReading[]> {
  const { data, error } = await untyped()
    .from('pump_readings')
    .select(
      'id, pump_id, source, recorded_at, volume, unit_price, amount, pressure, temperature, meter_total, note, device_ref, created_by, creator:profiles!pump_readings_created_by_fkey(full_name)',
    )
    .eq('pump_id', pumpId)
    .gte('recorded_at', range.start)
    .lt('recorded_at', range.end)
    .order('recorded_at', { ascending: false })
    .limit(500)
  if (error) throw toAppError(error)
  return ((data ?? []) as Raw[]).map(mapReading)
}

/** Kassa panelida shu kolonka bo'yicha kiritilgan sotuvlar */
export async function fetchPumpSales(
  pumpId: string,
  range: { start: string; end: string },
): Promise<PumpSale[]> {
  const { data, error } = await untyped()
    .from('fuel_transactions')
    .select('id, sold_at, quantity, amount, meter_start, meter_end')
    .eq('pump_id', pumpId)
    .gte('sold_at', range.start)
    .lt('sold_at', range.end)
    .order('sold_at', { ascending: false })
    .limit(200)
  if (error) throw toAppError(error)
  return ((data ?? []) as Raw[]).map((row) => ({
    id: str(row.id),
    soldAt: str(row.sold_at),
    quantity: toNumber(row.quantity),
    amount: toNumber(row.amount),
    meterStart: toNullableNumber(row.meter_start),
    meterEnd: toNullableNumber(row.meter_end),
  }))
}

function readingValues(input: PumpReadingInput) {
  return {
    pump_id: input.pumpId,
    recorded_at: input.recordedAt,
    volume: input.volume,
    unit_price: input.unitPrice,
    amount: input.amount,
    pressure: input.pressure,
    temperature: input.temperature,
    meter_total: input.meterTotal,
    note: input.note,
  }
}

/** Qo'lda kiritish yoki tuzatish (faqat biriktirilgan odam — baza tekshiradi) */
export async function saveReading(id: string | null, input: PumpReadingInput): Promise<void> {
  if (id === null) {
    const { error } = await untyped().from('pump_readings').insert(readingValues(input))
    if (error) throw toAppError(error)
    return
  }
  const { data, error } = await untyped()
    .from('pump_readings')
    .update(readingValues(input))
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

/** Ko'rsatkich o'chirilmaydi — sabab bilan bekor qilinadi (izi qoladi) */
export async function deleteReading(id: string, reason: string): Promise<void> {
  await voidRecord('pump_readings', id, reason)
}

/** Kolonkaga odam biriktirish (faqat admin) */
export async function addPumpEditor(pumpId: string, userId: string): Promise<void> {
  const { error } = await untyped().from('pump_access').insert({ pump_id: pumpId, user_id: userId })
  if (error) throw toAppError(error)
}

export async function removePumpEditor(pumpId: string, userId: string): Promise<void> {
  const { data, error } = await untyped()
    .from('pump_access')
    .delete()
    .eq('pump_id', pumpId)
    .eq('user_id', userId)
    .select('pump_id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

/** Yangi qurilma kaliti (faqat admin). Kalit faqat shu javobda ko'rinadi — keyin hech qayerda yo'q. */
export async function issuePumpKey(pumpId: string): Promise<string> {
  const { data, error } = await untyped().rpc('pump_key_issue', { p_pump_id: pumpId })
  if (error) throw toAppError(error)
  return str(data)
}

export async function revokePumpKey(pumpId: string): Promise<void> {
  const { error } = await untyped().rpc('pump_key_revoke', { p_pump_id: pumpId })
  if (error) throw toAppError(error)
}
