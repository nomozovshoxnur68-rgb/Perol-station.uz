import { ensureAffected, requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import type { FuelCategoryRow } from '@/types/database'
import type {
  DeliveriesPage,
  FuelCategory,
  FuelCategoryInput,
  FuelDeliveryInput,
  FuelStock,
  StockCount,
  StockCountInput,
} from './types'

/**
 * Yoqilg'i bo'limining server bilan ishlashi (Supabase).
 * Kim nima qila olishini bazadagi RLS qoidalari hal qiladi:
 *   turlar va narxlar — admin, menejer (o'chirish — faqat admin);
 *   qabul qilish — admin, menejer, operator (o'zgartirish/o'chirish — admin, menejer);
 *   o'lchov — admin, menejer.
 */

const CATEGORY_COLUMNS =
  'id, kind, name_uz, name_ru, unit, price_per_unit, tank_capacity, color_slot, sort_order, is_active'

function mapCategory(
  row: Pick<
    FuelCategoryRow,
    | 'id'
    | 'kind'
    | 'name_uz'
    | 'name_ru'
    | 'unit'
    | 'price_per_unit'
    | 'tank_capacity'
    | 'color_slot'
    | 'sort_order'
    | 'is_active'
  >,
): FuelCategory {
  return {
    id: row.id,
    kind: row.kind,
    name: { uz: row.name_uz, ru: row.name_ru },
    unit: row.unit,
    price: toNumber(row.price_per_unit),
    capacity: toNullableNumber(row.tank_capacity),
    colorSlot: row.color_slot,
    sortOrder: row.sort_order,
    isActive: row.is_active,
  }
}

/** Barcha yoqilg'i turlari (faol bo'lmaganlari ham), tartib bo'yicha */
export async function fetchFuelCategories(): Promise<FuelCategory[]> {
  const { data, error } = await requireClient()
    .from('fuel_categories')
    .select(CATEGORY_COLUMNS)
    .order('sort_order', { ascending: true })
    .order('name_uz', { ascending: true })
  if (error) throw toAppError(error)
  return data.map(mapCategory)
}

/** Yangi tur uchun rang: hali band bo'lmagan birinchi rang (1..8) */
export function nextColorSlot(existing: readonly Pick<FuelCategory, 'colorSlot'>[]): number {
  const used = new Set(existing.map((item) => item.colorSlot))
  for (let slot = 1; slot <= 8; slot += 1) if (!used.has(slot)) return slot
  return (existing.length % 8) + 1
}

export async function createFuelCategory(
  input: FuelCategoryInput,
  existing: readonly FuelCategory[],
): Promise<void> {
  const { error } = await requireClient()
    .from('fuel_categories')
    .insert({
      kind: input.kind,
      name_uz: input.nameUz,
      name_ru: input.nameRu,
      unit: input.unit,
      price_per_unit: input.price,
      tank_capacity: input.capacity,
      is_active: input.isActive,
      color_slot: nextColorSlot(existing),
      sort_order: existing.reduce((max, item) => Math.max(max, item.sortOrder), 0) + 1,
    })
  if (error) throw toAppError(error)
}

export async function updateFuelCategory(id: string, input: FuelCategoryInput): Promise<void> {
  const { data, error } = await requireClient()
    .from('fuel_categories')
    .update({
      kind: input.kind,
      name_uz: input.nameUz,
      name_ru: input.nameRu,
      unit: input.unit,
      price_per_unit: input.price,
      tank_capacity: input.capacity,
      is_active: input.isActive,
    })
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function setFuelCategoryActive(id: string, isActive: boolean): Promise<void> {
  const { data, error } = await requireClient()
    .from('fuel_categories')
    .update({ is_active: isActive })
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

/** O'chirish: sotuv yoki qabul bog'langan bo'lsa baza rad etadi (xato: inUse) */
export async function deleteFuelCategory(id: string): Promise<void> {
  const { data, error } = await requireClient()
    .from('fuel_categories')
    .delete()
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

/** Har bir tur bo'yicha hisobdagi qoldiq */
export async function fetchFuelStock(): Promise<FuelStock[]> {
  const { data, error } = await requireClient()
    .from('fuel_stock')
    .select('fuel_category_id, stock, last_counted_at')
  if (error) throw toAppError(error)
  return data.map((row) => ({
    categoryId: row.fuel_category_id,
    stock: toNumber(row.stock),
    lastCountedAt: row.last_counted_at,
  }))
}

export async function fetchDeliveries({
  categoryId,
  page,
  pageSize,
}: {
  categoryId: string | null
  page: number
  pageSize: number
}): Promise<DeliveriesPage> {
  let query = requireClient()
    .from('fuel_deliveries')
    .select(
      'id, fuel_category_id, quantity, unit_cost, total_cost, sale_price, supplier, document_number, delivered_at, notes, creator:profiles!fuel_deliveries_created_by_fkey(full_name)',
      { count: 'exact' },
    )
    .order('delivered_at', { ascending: false })
    .order('id', { ascending: false })
    .range(page * pageSize, page * pageSize + pageSize - 1)
  if (categoryId) query = query.eq('fuel_category_id', categoryId)

  const { data, error, count } = await query
  if (error) throw toAppError(error)
  return {
    total: count ?? data.length,
    rows: data.map((row) => ({
      id: row.id,
      categoryId: row.fuel_category_id,
      quantity: toNumber(row.quantity),
      unitCost: toNullableNumber(row.unit_cost),
      totalCost: toNullableNumber(row.total_cost),
      salePrice: toNullableNumber(row.sale_price),
      supplier: row.supplier,
      documentNumber: row.document_number,
      deliveredAt: row.delivered_at,
      notes: row.notes,
      createdByName: row.creator?.full_name || null,
    })),
  }
}

function deliveryValues(input: FuelDeliveryInput) {
  return {
    fuel_category_id: input.categoryId,
    quantity: input.quantity,
    unit_cost: input.unitCost,
    total_cost: input.totalCost,
    sale_price: input.salePrice,
    supplier: input.supplier,
    document_number: input.documentNumber,
    delivered_at: input.deliveredAt,
    notes: input.notes,
  }
}

export async function createDelivery(input: FuelDeliveryInput): Promise<void> {
  const { error } = await requireClient().from('fuel_deliveries').insert(deliveryValues(input))
  if (error) throw toAppError(error)
}

export async function updateDelivery(id: string, input: FuelDeliveryInput): Promise<void> {
  const { data, error } = await requireClient()
    .from('fuel_deliveries')
    .update(deliveryValues(input))
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function deleteDelivery(id: string): Promise<void> {
  const { data, error } = await requireClient()
    .from('fuel_deliveries')
    .delete()
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

/** So'nggi o'lchovlar (eng yangisi birinchi) */
export async function fetchStockCounts(limit = 10): Promise<StockCount[]> {
  const { data, error } = await requireClient()
    .from('fuel_stock_counts')
    .select(
      'id, fuel_category_id, measured_quantity, book_quantity, difference, counted_at, notes, creator:profiles!fuel_stock_counts_created_by_fkey(full_name)',
    )
    .order('counted_at', { ascending: false })
    .limit(limit)
  if (error) throw toAppError(error)
  return data.map((row) => ({
    id: row.id,
    categoryId: row.fuel_category_id,
    measured: toNumber(row.measured_quantity),
    book: toNumber(row.book_quantity),
    difference: toNumber(row.difference),
    countedAt: row.counted_at,
    notes: row.notes,
    createdByName: row.creator?.full_name || null,
  }))
}

/** O'lchov natijasini yozadi; hisobdagi qoldiq serverda hisoblanadi */
export async function recordStockCount(input: StockCountInput): Promise<void> {
  const { error } = await requireClient().rpc('record_fuel_count', {
    p_fuel_category_id: input.categoryId,
    p_measured_quantity: input.measured,
    p_counted_at: input.countedAt,
    p_notes: input.notes,
  })
  if (error) throw toAppError(error)
}
