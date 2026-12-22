import type { SupabaseClient } from '@supabase/supabase-js'
import type { AlertKind, AlertSeverity } from '@/features/ai/types'
import type { FuelKind } from '@/features/dashboard/types'
import { ensureAffected, requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { AppError, toAppError } from '@/lib/errors'
import { voidRecord } from '@/lib/void'
import type { FuelUnit } from '@/lib/format'
import {
  CHECK_CODES,
  TANK_SHAPES,
  type CheckCode,
  type CheckStatus,
  type Tank,
  type TankAiResult,
  type TankAlert,
  type TankCheck,
  type TankFuel,
  type TankHistoryPoint,
  type TankInput,
  type TankOverview,
  type TankReading,
  type TankReadingInput,
  type TankRefill,
  type TankReport,
  type TankReportText,
  type TankShape,
  type TankVolumeAt,
} from './types'

/**
 * Rezervuar paneli va server.
 *
 * Himoya bazada (supabase/migrations/20261218120000_rezervuar.sql): yoqilg'i bo'limini
 * ko'radigan xodim ko'radi, "qo'shish" ruxsati bilan o'lchov kiritadi, "o'zgartirish" bilan
 * rezervuarni sozlaydi. Sensor kalitini faqat admin yaratadi.
 */

function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

type Raw = Record<string, unknown>

const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const obj = (value: unknown): Raw =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {}
const status = (value: unknown): CheckStatus =>
  value === 'ok' || value === 'warn' || value === 'critical' ? value : 'unknown'
const worst = (value: unknown): 'ok' | 'warn' | 'critical' =>
  value === 'warn' || value === 'critical' ? value : 'ok'

function mapChecks(value: unknown): TankCheck[] {
  return list(value)
    .filter((row) => (CHECK_CODES as readonly string[]).includes(str(row.code)))
    .map((row) => ({
      code: row.code as CheckCode,
      status: status(row.status),
      params: obj(row.params),
    }))
}

function mapTank(row: Raw): Tank {
  const state = obj(row.state)
  return {
    id: str(row.id),
    name: str(row.name),
    fuelId: str(row.fuel_category_id),
    shape: TANK_SHAPES.find((shape) => shape === row.shape) ?? ('horizontal' as TankShape),
    placement: row.placement === 'under' ? 'under' : 'above',
    capacity: toNumber(row.capacity),
    heightMm: toNullableNumber(row.height_mm),
    lengthMm: toNullableNumber(row.length_mm),
    widthMm: toNullableNumber(row.width_mm),
    cylinders: toNullableNumber(row.cylinders),
    minPercent: toNumber(row.min_percent),
    maxPercent: toNumber(row.max_percent),
    pressureMin: toNullableNumber(row.pressure_min),
    pressureMax: toNullableNumber(row.pressure_max),
    autoDelivery: row.auto_delivery === true,
    inspectionDue: strOrNull(row.inspection_due),
    note: strOrNull(row.note),
    sortOrder: toNumber(row.sort_order),
    isActive: row.is_active !== false,
    keyHint: strOrNull(row.key_hint),
    state: {
      lastAt: strOrNull(state.last_at),
      // Hozirgi hajm (sotuvdan keyin o'zi kamayadi); eski baza bo'lsa — oxirgi o'lchov
      volume: toNullableNumber(state.live_volume !== undefined ? state.live_volume : state.volume),
      percent: toNullableNumber(
        state.live_percent !== undefined ? state.live_percent : state.percent,
      ),
      liveBase:
        state.live_base === 'reading' || state.live_base === 'book'
          ? state.live_base
          : state.volume !== null && state.volume !== undefined
            ? 'reading'
            : null,
      soldSince: toNullableNumber(state.sold_since),
      cameSince: toNullableNumber(state.came_since),
      liveShort: state.live_short === true,
      measured: toNullableNumber(state.volume),
      measuredPercent: toNullableNumber(state.percent),
      volumeAt: strOrNull(state.volume_at),
      volumeSource:
        state.volume_source === 'device' || state.volume_source === 'manual'
          ? state.volume_source
          : null,
      pressure: toNullableNumber(state.pressure),
      pressureAt: strOrNull(state.pressure_at),
      temperature: toNullableNumber(state.temperature),
      temperatureAt: strOrNull(state.temperature_at),
      water: toNullableNumber(state.water),
      waterAt: strOrNull(state.water_at),
      hasDevice: state.has_device === true,
      deviceLastSeenAt: strOrNull(state.device_last_seen_at),
      ratePerHour: toNullableNumber(state.rate_per_hour),
    },
    checks: mapChecks(row.checks),
  }
}

function mapFuel(row: Raw): TankFuel {
  return {
    id: str(row.id),
    kind: str(row.kind) as FuelKind,
    name: { uz: str(row.name_uz), ru: str(row.name_ru) },
    unit: str(row.unit) as FuelUnit,
    colorSlot: toNumber(row.color_slot),
    price: toNumber(row.price),
    tanks: toNumber(row.tanks),
    gas: row.gas === true,
    capacity: toNullableNumber(row.capacity),
    measured: toNullableNumber(row.measured),
    live: toNullableNumber(row.live),
    measuredAt: strOrNull(row.measured_at),
    book: toNullableNumber(row.book),
    soldToday: toNumber(row.sold_today),
    cameToday: toNumber(row.came_today),
    perDay: toNumber(row.per_day),
    daysLeft: toNullableNumber(row.days_left),
  }
}

function mapRefill(row: Raw): TankRefill {
  return {
    id: str(row.id),
    tankId: str(row.tank_id),
    status: row.status === 'filling' ? 'filling' : 'pending',
    startedAt: str(row.started_at),
    finishedAt: str(row.finished_at),
    volumeBefore: toNumber(row.volume_before),
    volumeAfter: toNumber(row.volume_after),
    quantity: toNumber(row.quantity),
  }
}

function mapAlert(row: Raw): TankAlert {
  const explanation = obj(row.explanation)
  return {
    id: str(row.id),
    kind: str(row.kind) as AlertKind,
    severity: (['info', 'warn', 'critical'] as AlertSeverity[]).includes(
      row.severity as AlertSeverity,
    )
      ? (row.severity as AlertSeverity)
      : 'info',
    entityId: strOrNull(row.entity_id),
    params: obj(row.params),
    firstSeenAt: str(row.first_seen_at),
    explanation:
      str(explanation.uz) || str(explanation.ru)
        ? { uz: str(explanation.uz), ru: str(explanation.ru) }
        : null,
  }
}

function mapReportText(value: unknown): TankReportText {
  const row = obj(value)
  return {
    title: str(row.title),
    summary: str(row.summary),
    findings: list(row.findings).map((item) => ({
      title: str(item.title),
      text: str(item.text),
      status: worst(item.status),
    })),
    actions: Array.isArray(row.actions) ? row.actions.map(str).filter(Boolean) : [],
  }
}

function mapReport(value: unknown): TankReport | null {
  const row = obj(value)
  const content = obj(row.content)
  if (!content.uz || !content.ru) return null
  return {
    status: worst(content.status),
    uz: mapReportText(content.uz),
    ru: mapReportText(content.ru),
    model: strOrNull(row.model),
    createdAt: str(row.created_at),
    createdByName: strOrNull(row.created_by_name),
  }
}

export function mapOverview(value: unknown): TankOverview {
  const row = obj(value)
  return {
    fuels: list(row.fuels).map(mapFuel),
    tanks: list(row.tanks).map(mapTank),
    refills: list(row.refills).map(mapRefill),
    alerts: list(row.alerts).map(mapAlert),
    report: mapReport(row.report),
  }
}

export async function fetchTankOverview(): Promise<TankOverview> {
  const { data, error } = await untyped().rpc('tank_overview')
  if (error) throw toAppError(error)
  return mapOverview(data)
}

/** Rezervuarda shu paytda qancha bo'lgani (gaz kaskadi — null) */
export async function fetchTankVolumeAt(tankId: string, at: string): Promise<TankVolumeAt | null> {
  const { data, error } = await untyped().rpc('tank_volume_at', { p_tank_id: tankId, p_at: at })
  if (error) throw toAppError(error)
  return mapVolumeAt(data)
}

export function mapVolumeAt(value: unknown): TankVolumeAt | null {
  if (typeof value !== 'object' || value === null) return null
  const row = value as Raw
  const base = row.base === 'reading' || row.base === 'book' ? row.base : 'none'
  return {
    at: str(row.at),
    base,
    baseAt: strOrNull(row.base_at),
    volume: toNullableNumber(row.volume),
    percent: toNullableNumber(row.percent),
  }
}

/** Grafik uchun tarix (baza o'zi siqib beradi — ko'pi bilan ~160 nuqta) */
export async function fetchTankHistory(
  tankId: string,
  range: { start: string; end: string },
): Promise<TankHistoryPoint[]> {
  const { data, error } = await untyped().rpc('tank_history', {
    p_tank_id: tankId,
    p_from: range.start,
    p_to: range.end,
  })
  if (error) throw toAppError(error)
  return list(data).map((row) => ({
    at: str(row.at),
    volume: toNullableNumber(row.volume),
    pressure: toNullableNumber(row.pressure),
    temperature: toNullableNumber(row.temperature),
    water: toNullableNumber(row.water),
  }))
}

/** Oxirgi o'lchovlar (yangilari birinchi), 200 tagacha */
export async function fetchTankReadings(
  tankId: string,
  source: 'manual' | 'device',
): Promise<TankReading[]> {
  const { data, error } = await untyped()
    .from('tank_readings')
    .select(
      'id, tank_id, source, recorded_at, level_mm, volume, pressure, temperature, water_mm, note, created_by, created_at, creator:profiles!tank_readings_created_by_fkey(full_name)',
    )
    .eq('tank_id', tankId)
    .eq('source', source)
    .order('recorded_at', { ascending: false })
    .limit(200)
  if (error) throw toAppError(error)
  return ((data ?? []) as Raw[]).map((row) => ({
    id: str(row.id),
    tankId: str(row.tank_id),
    source: row.source === 'device' ? 'device' : 'manual',
    recordedAt: str(row.recorded_at),
    levelMm: toNullableNumber(row.level_mm),
    volume: toNullableNumber(row.volume),
    pressure: toNullableNumber(row.pressure),
    temperature: toNullableNumber(row.temperature),
    waterMm: toNullableNumber(row.water_mm),
    note: strOrNull(row.note),
    createdBy: strOrNull(row.created_by),
    createdByName: strOrNull(obj(row.creator).full_name),
    createdAt: str(row.created_at),
  }))
}

export async function saveTank(id: string | null, input: TankInput): Promise<void> {
  const values = {
    name: input.name,
    fuel_category_id: input.fuelId,
    shape: input.shape,
    placement: input.placement,
    capacity: input.capacity,
    height_mm: input.heightMm,
    length_mm: input.lengthMm,
    width_mm: input.widthMm,
    cylinders: input.cylinders,
    min_percent: input.minPercent,
    max_percent: input.maxPercent,
    pressure_min: input.pressureMin,
    pressure_max: input.pressureMax,
    auto_delivery: input.autoDelivery,
    inspection_due: input.inspectionDue,
    note: input.note,
    is_active: input.isActive,
  }
  if (id === null) {
    const { error } = await untyped().from('fuel_tanks').insert(values)
    if (error) throw toAppError(error)
    return
  }
  const { data, error } = await untyped()
    .from('fuel_tanks')
    .update(values)
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function deleteTank(id: string): Promise<void> {
  const { data, error } = await untyped().from('fuel_tanks').delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

/** Qo'lda o'lchov. Hajm berilmasa, baza darajadan yoki bosimdan o'zi hisoblaydi */
export async function addTankReading(input: TankReadingInput): Promise<void> {
  const { error } = await untyped().from('tank_readings').insert({
    tank_id: input.tankId,
    recorded_at: input.recordedAt,
    level_mm: input.levelMm,
    volume: input.volume,
    pressure: input.pressure,
    temperature: input.temperature,
    water_mm: input.waterMm,
    note: input.note,
  })
  if (error) throw toAppError(error)
}

/** O'lchov o'chirilmaydi — sabab bilan bekor qilinadi (izi qoladi) */
export async function deleteTankReading(id: string, reason: string): Promise<void> {
  await voidRecord('tank_readings', id, reason)
}

/** "Bu qabul emas" */
export async function dismissRefill(id: string): Promise<void> {
  const { error } = await untyped().rpc('tank_refill_dismiss', { p_id: id })
  if (error) throw toAppError(error)
}

/** Yangi sensor kaliti (faqat admin). Kalit faqat shu javobda ko'rinadi */
export async function issueTankKey(tankId: string): Promise<string> {
  const { data, error } = await untyped().rpc('tank_key_issue', { p_tank_id: tankId })
  if (error) throw toAppError(error)
  return str(data)
}

export async function revokeTankKey(tankId: string): Promise<void> {
  const { error } = await untyped().rpc('tank_key_revoke', { p_tank_id: tankId })
  if (error) throw toAppError(error)
}

/** Hamma tekshiruvni hozir qayta ishga tushiradi (Claude'siz, bepul) */
export async function runTankChecks(): Promise<void> {
  const { error } = await untyped().rpc('tank_check_now')
  if (error) throw toAppError(error)
}

/** Claude rezervuarlarni tekshirib, hisobot yozadi (/api/ai?task=tanks) */
export async function runTankAi(): Promise<TankAiResult> {
  const { data } = await requireClient().auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new AppError('reauthenticate')
  let response: Response
  try {
    response = await fetch('/api/ai?task=tanks', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch (error) {
    throw toAppError(error)
  }
  if (response.status === 404) throw new AppError('serverMissing')
  if (response.status === 401) throw new AppError('reauthenticate')
  if (response.status === 403) throw new AppError('forbidden')
  const body = (await response.json().catch(() => null)) as Raw | null
  if (response.ok && body?.ok === true) return { ok: true }
  if (body && typeof body.error === 'string') return { ok: false, error: body.error }
  throw new AppError(response.status >= 500 ? 'serverMissing' : 'unknown')
}
