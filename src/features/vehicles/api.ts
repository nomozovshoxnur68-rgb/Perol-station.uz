import type { PaymentMethod } from '@/features/dashboard/types'
import { requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import type { TimeRange } from '@/lib/dates'
import { toAppError } from '@/lib/errors'
import { voidRecord } from '@/lib/void'
import type { VehicleSalesJson, VehicleTypeEnum } from '@/types/database'

/**
 * Mashinalar bo'limining server bilan ishlashi.
 * Mashina va uning sotuvi bitta funksiya (save_vehicle_sale) orqali birga yoziladi:
 * yarmi saqlanib, yarmi saqlanmay qolmaydi. Narx brauzerdan yuborilmaydi —
 * server yoqilg'i turining joriy narxini o'zi oladi.
 */

export type VehicleType = VehicleTypeEnum

export const VEHICLE_TYPES: readonly VehicleType[] = [
  'car',
  'taxi',
  'minibus',
  'bus',
  'truck',
  'motorcycle',
  'special',
  'other',
]

export const PAYMENT_METHODS: readonly PaymentMethod[] = ['cash', 'card', 'transfer']

export interface VehicleSale {
  id: string
  /** Ro'yxatdagi kalit (bir mashinada bir nechta sotuv bo'lsa ham takrorlanmaydi) */
  rowKey: string
  recordedAt: string
  plate: string | null
  /** Raqamni kamera ko'rib avtomatik qo'ygan */
  plateFromCamera: boolean
  vehicleType: VehicleType
  notes: string | null
  categoryId: string | null
  quantity: number | null
  unitPrice: number | null
  amount: number | null
  paymentMethod: PaymentMethod | null
  employeeName: string | null
  createdByName: string | null
}

export interface VehicleSalesPage {
  totalRows: number
  vehicleCount: number
  totalAmount: number
  byFuel: { categoryId: string; quantity: number; amount: number }[]
  rows: VehicleSale[]
}

export interface VehicleSalesFilters {
  range: TimeRange
  categoryId: string | null
  paymentMethod: PaymentMethod | null
  vehicleType: VehicleType | null
  plate: string | null
  page: number
  pageSize: number
}

export function mapVehicleSales(data: VehicleSalesJson): VehicleSalesPage {
  return {
    totalRows: toNumber(data.total_rows),
    vehicleCount: toNumber(data.vehicle_count),
    totalAmount: toNumber(data.total_amount),
    byFuel: (data.by_fuel ?? []).map((item) => ({
      categoryId: item.fuel_category_id,
      quantity: toNumber(item.quantity),
      amount: toNumber(item.amount),
    })),
    rows: (data.rows ?? []).map((row) => ({
      id: row.id,
      rowKey: row.transaction_id ?? row.id,
      recordedAt: row.recorded_at,
      plate: row.plate_number,
      plateFromCamera: row.plate_source === 'camera',
      vehicleType: row.vehicle_type,
      notes: row.notes,
      categoryId: row.fuel_category_id,
      quantity: toNullableNumber(row.quantity),
      unitPrice: toNullableNumber(row.unit_price),
      amount: toNullableNumber(row.amount),
      paymentMethod: row.payment_method,
      employeeName: row.employee_name,
      createdByName: row.created_by_name,
    })),
  }
}

export async function listVehicleSales(filters: VehicleSalesFilters): Promise<VehicleSalesPage> {
  const { data, error } = await requireClient().rpc('list_vehicle_sales', {
    p_from: filters.range.start,
    p_to: filters.range.end,
    p_fuel_category_id: filters.categoryId,
    p_payment_method: filters.paymentMethod,
    p_vehicle_type: filters.vehicleType,
    p_plate: filters.plate,
    p_limit: filters.pageSize,
    p_offset: filters.page * filters.pageSize,
  })
  if (error) throw toAppError(error)
  return mapVehicleSales(data)
}

export interface VehicleSaleInput {
  /** null — yangi yozuv */
  id: string | null
  /** ISO vaqt */
  recordedAt: string
  plate: string | null
  vehicleType: VehicleType
  categoryId: string
  quantity: number
  amount: number
  paymentMethod: PaymentMethod
  notes: string | null
}

/** Mashina va sotuvni saqlaydi; yozuv id sini qaytaradi */
export async function saveVehicleSale(input: VehicleSaleInput): Promise<string> {
  const { data, error } = await requireClient().rpc('save_vehicle_sale', {
    p_vehicle_id: input.id,
    p_recorded_at: input.recordedAt,
    p_plate_number: input.plate,
    p_vehicle_type: input.vehicleType,
    p_fuel_category_id: input.categoryId,
    p_quantity: input.quantity,
    p_amount: input.amount,
    p_payment_method: input.paymentMethod,
    p_notes: input.notes,
  })
  if (error) throw toAppError(error)
  return data
}

/**
 * Yangi sotuv o'z belgisi (ref) bilan: javob yetib kelmay qolib qayta yuborilsa ham bazada
 * bitta bo'ladi. branchId — sotuv kiritilgan shoxobcha. Bekor qilingan bo'lsa — null.
 */
export async function saveVehicleSaleOnce(
  ref: string,
  branchId: string | null,
  input: VehicleSaleInput,
): Promise<string | null> {
  const { data, error } = await requireClient().rpc('save_vehicle_sale_offline', {
    p_client_ref: ref,
    p_branch_id: branchId,
    p_recorded_at: input.recordedAt,
    p_plate_number: input.plate,
    p_vehicle_type: input.vehicleType,
    p_fuel_category_id: input.categoryId,
    p_quantity: input.quantity,
    p_amount: input.amount,
    p_payment_method: input.paymentMethod,
    p_notes: input.notes,
  })
  if (error) throw toAppError(error)
  return data
}

/** Mashina yozuvini sabab bilan bekor qiladi (unga bog'liq sotuvlar ham bekor bo'ladi) */
export async function deleteVehicle(id: string, reason: string): Promise<void> {
  await voidRecord('vehicles', id, reason)
}
