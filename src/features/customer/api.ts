import type { SupabaseClient } from '@supabase/supabase-js'
import type { FuelKind } from '@/features/dashboard/types'
import { ensureAffected, requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import type { FuelUnit } from '@/lib/format'
import {
  WEEKDAYS,
  type AdminCustomer,
  type Branch,
  type BranchFuel,
  type BranchFuelInput,
  type FuelSource,
  type BranchInput,
  type BranchStatusMode,
  type CustomerPlate,
  type CustomerStats,
  type VisitFuel,
  type Weekday,
} from './types'

/**
 * Mijoz paneli va admin "Filiallar" / "Mijozlar" bo'limlarining server bilan ishlashi.
 *
 * Himoya bazada (supabase/migrations/20261213120000_customers_branches.sql):
 *  - filial, narx, bosim — hamma ko'radi, faqat admin o'zgartiradi;
 *  - mijoz faqat o'z yozuvi va mashinalarini ko'radi, ichki ma'lumotlarga yo'li yo'q.
 */

/** Yangi jadval va funksiyalar turlar faylida yo'q — turlanmagan mijoz orqali */
function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

type Raw = Record<string, unknown>

const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])

const FUEL_KINDS: readonly FuelKind[] = ['methane', 'propane', 'petrol', 'diesel']
const kindOf = (value: unknown): FuelKind =>
  FUEL_KINDS.includes(value as FuelKind) ? (value as FuelKind) : 'petrol'
const unitOf = (value: unknown): FuelUnit =>
  value === 'm3' || value === 'kg' || value === 'l' ? value : 'l'
const modeOf = (value: unknown): BranchStatusMode =>
  value === 'open' || value === 'closed' ? value : 'auto'

// ── Filiallar ──────────────────────────────────────────────────────────────

const BASE_COLUMNS =
  'id, name_uz, name_ru, address_uz, address_ru, phone, latitude, longitude, is_24h, opens_at, ' +
  'closes_at, days_off, status_mode, status_note, is_main, is_active, sort_order'
const FUEL_COLUMNS =
  'id, branch_id, kind, name_uz, name_ru, unit, price, pressure, is_available, ' +
  'sort_order, price_updated_at, pressure_updated_at'
/**
 * Yangisidan eskisiga: baza hali yangilanmagan bo'lsa ham mijozlar sahifasi ishlasin.
 * station_title — bazadagi hisoblanadigan maydon (zapravka nomi).
 */
const BRANCH_COLUMNS = [
  `${BASE_COLUMNS}, station_id, station_title, branch_fuels(${FUEL_COLUMNS}, fuel_category_id)`,
  `${BASE_COLUMNS}, station_id, station_title, branch_fuels(${FUEL_COLUMNS})`,
  `${BASE_COLUMNS}, branch_fuels(${FUEL_COLUMNS})`,
]

export function mapBranchFuel(raw: Raw): BranchFuel {
  const nameUz = str(raw.name_uz)
  return {
    id: str(raw.id),
    branchId: str(raw.branch_id),
    sourceId: strOrNull(raw.fuel_category_id),
    kind: kindOf(raw.kind),
    name: { uz: nameUz, ru: str(raw.name_ru) || nameUz },
    unit: unitOf(raw.unit),
    price: toNumber(raw.price),
    pressure: toNullableNumber(raw.pressure),
    isAvailable: raw.is_available !== false,
    sortOrder: toNumber(raw.sort_order),
    priceUpdatedAt: str(raw.price_updated_at),
    pressureUpdatedAt: strOrNull(raw.pressure_updated_at),
  }
}

export function mapBranch(raw: Raw): Branch {
  const nameUz = str(raw.name_uz)
  const days = Array.isArray(raw.days_off) ? (raw.days_off as unknown[]).map(Number) : []
  return {
    id: str(raw.id),
    stationId: strOrNull(raw.station_id),
    stationName: strOrNull(raw.station_title),
    name: { uz: nameUz, ru: str(raw.name_ru) || nameUz },
    address: { uz: strOrNull(raw.address_uz), ru: strOrNull(raw.address_ru) },
    phone: strOrNull(raw.phone),
    latitude: toNullableNumber(raw.latitude),
    longitude: toNullableNumber(raw.longitude),
    is24h: raw.is_24h === true,
    opensAt: str(raw.opens_at).slice(0, 5) || '07:00',
    closesAt: str(raw.closes_at).slice(0, 5) || '23:00',
    daysOff: WEEKDAYS.filter((day) => days.includes(day)),
    statusMode: modeOf(raw.status_mode),
    statusNote: strOrNull(raw.status_note),
    isMain: raw.is_main === true,
    isActive: raw.is_active !== false,
    sortOrder: toNumber(raw.sort_order),
    fuels: list(raw.branch_fuels)
      .map(mapBranchFuel)
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.uz.localeCompare(b.name.uz)),
  }
}

/** Asosiy filial birinchi, keyin tartib raqami va nomi bo'yicha */
export function sortBranches(branches: Branch[]): Branch[] {
  return [...branches].sort(
    (a, b) =>
      Number(b.isMain) - Number(a.isMain) ||
      a.sortOrder - b.sortOrder ||
      a.name.uz.localeCompare(b.name.uz),
  )
}

/** Filiallar va ularning yoqilg'ilari (mijozga — faqat faollari; adminga — hammasi) */
export async function fetchBranches(): Promise<Branch[]> {
  const client = untyped()
  let result = await client.from('branches').select(BRANCH_COLUMNS[0])
  for (const columns of BRANCH_COLUMNS.slice(1)) {
    // 42703 — bunday ustun hali yo'q
    if (result.error?.code !== '42703') break
    result = await client.from('branches').select(columns)
  }
  if (result.error) throw toAppError(result.error)
  return sortBranches(list(result.data).map(mapBranch))
}

function branchPayload(input: BranchInput): Raw {
  return {
    name_uz: input.nameUz.trim(),
    name_ru: input.nameRu.trim(),
    address_uz: input.addressUz?.trim() || null,
    address_ru: input.addressRu?.trim() || null,
    phone: input.phone?.trim() || null,
    latitude: input.latitude,
    longitude: input.longitude,
    is_24h: input.is24h,
    opens_at: input.opensAt,
    closes_at: input.closesAt,
    days_off: [...input.daysOff].sort(),
    status_mode: input.statusMode,
    status_note: input.statusNote?.trim() || null,
    is_main: input.isMain,
    is_active: input.isActive,
    sort_order: Math.round(input.sortOrder),
  }
}

export async function saveBranch(id: string | null, input: BranchInput): Promise<string> {
  const client = untyped()
  const payload = branchPayload(input)
  // Har zapravkada asosiy shoxobcha bitta: oldingisini avval oddiy shoxobchaga aylantiramiz
  // (faqat SHU zapravkada — boshqalarning asosiy shoxobchasiga tegilmaydi)
  if (input.isMain) {
    let reset = client.from('branches').update({ is_main: false }).eq('is_main', true)
    if (input.stationId) reset = reset.eq('station_id', input.stationId)
    if (id) reset = reset.neq('id', id)
    const { error } = await reset
    if (error) throw toAppError(error)
  }
  if (id) {
    const { data, error } = await client.from('branches').update(payload).eq('id', id).select('id')
    if (error) throw toAppError(error)
    ensureAffected(data)
    return id
  }
  if (input.stationId) payload.station_id = input.stationId
  const { data, error } = await client.from('branches').insert(payload).select('id').single()
  if (error) throw toAppError(error)
  return str((data as Raw).id)
}

/** Holatni tez o'zgartirish (Avtomatik / Ochiq / Yopiq) */
export async function setBranchStatus(
  id: string,
  mode: BranchStatusMode,
  note: string | null,
): Promise<void> {
  const { data, error } = await untyped()
    .from('branches')
    .update({ status_mode: mode, status_note: note?.trim() || null })
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function deleteBranch(id: string): Promise<void> {
  const { data, error } = await untyped().from('branches').delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

function fuelPayload(input: BranchFuelInput): Raw {
  return {
    branch_id: input.branchId,
    fuel_category_id: input.sourceId,
    kind: input.kind,
    name_uz: input.nameUz.trim(),
    name_ru: input.nameRu.trim(),
    unit: input.unit,
    price: input.price,
    pressure: input.pressure,
    is_available: input.isAvailable,
    sort_order: Math.round(input.sortOrder),
  }
}

export async function saveBranchFuel(id: string | null, input: BranchFuelInput): Promise<void> {
  const client = untyped()
  const payload = fuelPayload(input)
  if (id) {
    const { data, error } = await client
      .from('branch_fuels')
      .update(payload)
      .eq('id', id)
      .select('id')
    if (error) throw toAppError(error)
    ensureAffected(data)
    return
  }
  const { error } = await client.from('branch_fuels').insert(payload)
  if (error) throw toAppError(error)
}

/** Faqat narx, bosim va borligini tez yangilash. price: null — narx bog'langan, unga tegilmaydi */
export async function quickUpdateFuel(
  id: string,
  values: { price: number | null; pressure: number | null; isAvailable: boolean },
): Promise<void> {
  const payload: Raw = { pressure: values.pressure, is_available: values.isAvailable }
  if (values.price !== null) payload.price = values.price
  const { data, error } = await untyped()
    .from('branch_fuels')
    .update(payload)
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function deleteBranchFuel(id: string): Promise<void> {
  const { data, error } = await untyped().from('branch_fuels').delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

/** Shoxobchaning yoqilg'i turlari (tanlanmagan shoxobchaniki ham) — narxni bog'lash uchun */
export async function fetchFuelSources(branchId: string): Promise<FuelSource[]> {
  const { data, error } = await untyped().rpc('branch_fuel_sources', { p_branch: branchId })
  if (error) throw toAppError(error)
  return list(data).map((raw) => {
    const nameUz = str(raw.name_uz)
    return {
      id: str(raw.id),
      name: { uz: nameUz, ru: str(raw.name_ru) || nameUz },
      kind: kindOf(raw.kind),
      unit: unitOf(raw.unit),
      price: toNumber(raw.price),
      isActive: raw.is_active !== false,
      rowId: strOrNull(raw.row_id),
    }
  })
}

/**
 * "Yoqilg'i turlaridan olish" tugmasi: mijozlar ro'yxatidagi qatorlarni SHU shoxobchaning
 * yoqilg'i turlariga bog'laydi, yo'qlarini qo'shadi. Nechta qator o'zgarganini qaytaradi.
 */
export async function importBranchFuels(branchId: string): Promise<number> {
  const { data, error } = await untyped().rpc('branch_fuels_import', { p_branch: branchId })
  if (error) throw toAppError(error)
  return toNumber(data)
}

// ── Mijoz: statistika, mashinalar, profil ────────────────────────────────

function mapVisitFuel(raw: Raw): VisitFuel {
  const nameUz = str(raw.name_uz)
  return {
    name: { uz: nameUz, ru: str(raw.name_ru) || nameUz },
    unit: unitOf(raw.unit),
    quantity: toNumber(raw.quantity),
    amount: toNumber(raw.amount),
  }
}

export function mapCustomerStats(raw: Raw): CustomerStats {
  return {
    plates: Array.isArray(raw.plates) ? (raw.plates as unknown[]).map(str) : [],
    total: toNumber(raw.total),
    thisMonth: toNumber(raw.this_month),
    lastMonth: toNumber(raw.last_month),
    firstVisit: strOrNull(raw.first_visit),
    lastVisit: strOrNull(raw.last_visit),
    spent: toNumber(raw.spent),
    fuels: list(raw.fuels).map((fuel) => ({
      ...mapVisitFuel(fuel),
      kind: kindOf(fuel.kind),
      visits: toNumber(fuel.visits),
    })),
    months: list(raw.months).map((month) => ({
      month: str(month.month),
      visits: toNumber(month.visits),
    })),
    recent: list(raw.recent).map((visit) => ({
      at: str(visit.at),
      plate: str(visit.plate),
      fuels: list(visit.fuels).map(mapVisitFuel),
    })),
  }
}

export async function fetchCustomerStats(): Promise<CustomerStats> {
  const { data, error } = await untyped().rpc('customer_dashboard')
  if (error) throw toAppError(error)
  return mapCustomerStats((data ?? {}) as Raw)
}

export async function fetchMyPlates(): Promise<CustomerPlate[]> {
  const { data, error } = await untyped()
    .from('customer_vehicles')
    .select('id, plate_number, label, created_at')
    .order('created_at')
  if (error) throw toAppError(error)
  return list(data).map((row) => ({
    id: str(row.id),
    plate: str(row.plate_number),
    label: strOrNull(row.label),
  }))
}

export async function addMyPlate(customerId: string, plate: string, label: string | null) {
  const { error } = await untyped()
    .from('customer_vehicles')
    .insert({ customer_id: customerId, plate_number: plate, label: label?.trim() || null })
  if (error) throw toAppError(error)
}

export async function removePlate(id: string): Promise<void> {
  const { data, error } = await untyped()
    .from('customer_vehicles')
    .delete()
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function updateMyProfile(
  customerId: string,
  values: { fullName: string; phone: string | null },
): Promise<void> {
  const { data, error } = await untyped()
    .from('customers')
    .update({ full_name: values.fullName.trim(), phone: values.phone?.trim() || null })
    .eq('id', customerId)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

// ── Admin: mijozlar ──────────────────────────────────────────────────────

export async function fetchAdminCustomers(): Promise<AdminCustomer[]> {
  const { data, error } = await untyped().rpc('admin_customers')
  if (error) throw toAppError(error)
  return list(data).map((row) => ({
    id: str(row.id),
    email: strOrNull(row.email),
    fullName: str(row.full_name),
    phone: strOrNull(row.phone),
    createdAt: str(row.created_at),
    plates: list(row.plates).map((plate) => ({
      id: str(plate.id),
      plate: str(plate.plate_number),
      label: strOrNull(plate.label),
    })),
    visits: toNumber(row.visits),
    lastVisit: strOrNull(row.last_visit),
  }))
}

export async function customerToStaff(userId: string): Promise<void> {
  const { error } = await untyped().rpc('admin_customer_to_staff', { p_user_id: userId })
  if (error) throw toAppError(error)
}

/** Hafta kunlari ro'yxatini tekshiradi (formadan) */
export function normalizeDays(days: number[]): Weekday[] {
  return WEEKDAYS.filter((day) => days.includes(day))
}
