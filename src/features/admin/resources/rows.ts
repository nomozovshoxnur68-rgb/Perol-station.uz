import type { VehicleSale } from '@/features/vehicles/api'
import type {
  FuelCategoryRow,
  FuelDeliveryRow,
  FuelStockCountRow,
  PaymentMethodEnum,
} from '@/types/database'

/** Admin paneldagi bo'limlar qatorlari (bazadagi ustun nomlari bilan) */

export interface EmployeeRow {
  id: string
  profile_id: string | null
  full_name: string
  job_title: string | null
  phone: string | null
  hired_on: string | null
  is_active: boolean
  notes: string | null
}

export type ShiftStatus = 'scheduled' | 'open' | 'closed' | 'cancelled'
export const SHIFT_STATUSES: readonly ShiftStatus[] = ['scheduled', 'open', 'closed', 'cancelled']

export interface ShiftRow {
  id: string
  employee_id: string
  status: ShiftStatus
  scheduled_start: string | null
  scheduled_end: string | null
  opened_at: string | null
  closed_at: string | null
  notes: string | null
}

export type FuelTypeRow = Pick<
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
>

export type DeliveryRow = Pick<
  FuelDeliveryRow,
  | 'id'
  | 'fuel_category_id'
  | 'quantity'
  | 'unit_cost'
  | 'total_cost'
  | 'sale_price'
  | 'supplier'
  | 'document_number'
  | 'delivered_at'
  | 'tank_id'
  | 'refill_id'
  | 'document_quantity'
  | 'volume_before'
  | 'volume_after'
  | 'entry_method'
  | 'employee_id'
  | 'notes'
>

export type StockCountRow = Pick<
  FuelStockCountRow,
  | 'id'
  | 'fuel_category_id'
  | 'measured_quantity'
  | 'book_quantity'
  | 'difference'
  | 'counted_at'
  | 'employee_id'
  | 'notes'
>

/** Sotuv qatori: id — ro'yxatdagi kalit, vehicleId — mashina yozuvi */
export interface SaleRow extends Omit<VehicleSale, 'id'> {
  id: string
  vehicleId: string
}

export interface IncomeRow {
  id: string
  category_id: string
  amount: number
  payment_method: PaymentMethodEnum
  received_at: string
  employee_id: string | null
  description: string | null
}

export interface ExpenseRow {
  id: string
  category_id: string
  amount: number
  payment_method: PaymentMethodEnum
  spent_at: string
  employee_id: string | null
  description: string | null
}

export type CashType = 'opening' | 'closing' | 'cash_in' | 'cash_out'
export const CASH_TYPES: readonly CashType[] = ['opening', 'closing', 'cash_in', 'cash_out']

export interface CashRow {
  id: string
  record_type: CashType
  amount: number
  recorded_at: string
  employee_id: string | null
  description: string | null
}

export type FinanceType = 'income' | 'expense'

export interface CategoryRow {
  id: string
  type: FinanceType
  name_uz: string
  name_ru: string
  sort_order: number
  is_active: boolean
}

export type CameraEventType =
  'vehicle_arrival' | 'vehicle_departure' | 'motion' | 'camera_offline' | 'camera_online' | 'other'
export const CAMERA_EVENT_TYPES: readonly CameraEventType[] = [
  'vehicle_arrival',
  'vehicle_departure',
  'motion',
  'camera_offline',
  'camera_online',
  'other',
]
export type CameraStatus = 'new' | 'confirmed' | 'dismissed'
export const CAMERA_STATUSES: readonly CameraStatus[] = ['new', 'confirmed', 'dismissed']

export interface CameraEventRow {
  id: string
  camera_name: string
  event_type: CameraEventType
  source: 'camera' | 'manual'
  status: CameraStatus
  occurred_at: string
  detected_plate: string | null
  plate_confidence: number | null
  corrected_plate: string | null
  notes: string | null
}
