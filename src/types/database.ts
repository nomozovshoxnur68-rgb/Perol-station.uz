/**
 * Ma'lumotlar bazasi jadvallarining TypeScript turlari.
 *
 * Manba: supabase/migrations/*.sql. Jadval o'zgarsa, shu fayl ham yangilanadi.
 * Hozircha ilova ishlatadigan jadvallar yozilgan; qolganlari o'z bosqichida qo'shiladi.
 *
 * Eslatma: numeric ustunlar (pul, miqdor) API orqali son bo'lib keladi, lekin
 * ehtiyot uchun ilovada doim toNumber() orqali o'qiladi (src/lib/api-client.ts).
 */

export type AppRole = 'admin' | 'owner' | 'manager' | 'cashier' | 'operator' | 'accountant'
/**
 * Mashina sotuvidagi to'lov turi. Bazada yana 'mixed' bor — kassir panelidagi kunlik jami sotuv;
 * u mashinasiz va faqat panellar orqali o'qiladi (features/panels), shuning uchun bu yerda yo'q.
 */
export type PaymentMethodEnum = 'cash' | 'card' | 'transfer'
export type FuelKindEnum = 'methane' | 'propane' | 'petrol' | 'diesel'
export type FuelUnitEnum = 'l' | 'm3' | 'kg'
export type VehicleTypeEnum =
  'car' | 'taxi' | 'minibus' | 'bus' | 'truck' | 'motorcycle' | 'special' | 'other'

type Enums = {
  app_role: AppRole
  payment_method: PaymentMethodEnum
  fuel_kind: FuelKindEnum
  fuel_unit: FuelUnitEnum
  shift_status: 'scheduled' | 'open' | 'closed' | 'cancelled'
  vehicle_type: VehicleTypeEnum
  finance_category_type: 'income' | 'expense'
  cash_record_type: 'opening' | 'closing' | 'cash_in' | 'cash_out'
  camera_event_type:
    | 'vehicle_arrival'
    | 'vehicle_departure'
    | 'motion'
    | 'camera_offline'
    | 'camera_online'
    | 'other'
  camera_event_source: 'camera' | 'manual'
  camera_event_status: 'new' | 'confirmed' | 'dismissed'
  report_type:
    'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom' | 'shift_closing' | 'fuel_reconciliation'
  audit_action: 'insert' | 'update' | 'delete'
}

export type ProfileRow = {
  id: string
  email: string | null
  full_name: string
  phone: string | null
  role: AppRole
  is_active: boolean
  /** Qaysi zapravkada ishlaydi (admin — null; o'zgartirish — admin_set_user_station orqali) */
  station_id: string | null
  created_at: string
  updated_at: string
}

/** stations jadvali: har biri alohida korxona (o'z STIRi, egasi, shoxobchalari, xodimlari) */
export type StationRow = {
  id: string
  name: string
  tax_id: string | null
  address: string | null
  phone: string | null
  owner_first_name: string
  owner_last_name: string
  owner_phone: string | null
  staff_count: number | null
  currency_code: string
  created_by: string | null
  created_at: string
  updated_at: string
}

/** Tanlangan zapravkaning sozlamalari (stations ustidagi ko'rinish) */
export type StationSettingsRow = {
  id: number
  station_name: string
  address: string | null
  phone: string | null
  tax_id: string | null
  currency_code: string
  updated_at: string
}

export type FuelCategoryRow = {
  id: string
  kind: FuelKindEnum
  name_uz: string
  name_ru: string
  unit: FuelUnitEnum
  price_per_unit: number
  tank_capacity: number | null
  color_slot: number
  sort_order: number
  is_active: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

type FuelCategoryWritable = Pick<
  FuelCategoryRow,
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

/** Miqdor qanday aniqlandi: yozilgan, oldin/keyin o'lchovidan yoki sensordan */
export type DeliveryEntryMethod = 'quantity' | 'levels' | 'sensor'

export type FuelDeliveryRow = {
  id: string
  fuel_category_id: string
  quantity: number
  unit_cost: number | null
  total_cost: number | null
  /** Shu partiya qanchadan sotiladi (1 birlik, so'm) — partiya foydasi uchun */
  sale_price: number | null
  supplier: string | null
  document_number: string | null
  delivered_at: string
  /** Qaysi rezervuarga quyildi */
  tank_id: string | null
  /** Sensor topgan qabul (tank_refills) */
  refill_id: string | null
  /** Yuk xatida yozilgan miqdor */
  document_quantity: number | null
  volume_before: number | null
  volume_after: number | null
  entry_method: DeliveryEntryMethod
  employee_id: string | null
  shift_id: string | null
  notes: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

type FuelDeliveryWritable = Pick<
  FuelDeliveryRow,
  | 'fuel_category_id'
  | 'quantity'
  | 'unit_cost'
  | 'total_cost'
  | 'sale_price'
  | 'supplier'
  | 'document_number'
  | 'delivered_at'
  | 'notes'
>

export type FuelStockCountRow = {
  id: string
  fuel_category_id: string
  measured_quantity: number
  book_quantity: number
  difference: number
  counted_at: string
  employee_id: string | null
  shift_id: string | null
  notes: string | null
  created_by: string | null
  created_at: string
  updated_at: string
}

export type FuelStockRow = {
  fuel_category_id: string
  stock: number
  last_counted_at: string | null
}

/** dashboard_summary() javobi */
export type DashboardSummaryJson = {
  today: string
  daily: { day: string; revenue: number; expenses: number; vehicles: number }[] | null
  weekly: { start: string; revenue: number }[] | null
  monthly: { start: string; revenue: number }[] | null
  fuel: {
    id: string
    name_uz: string
    name_ru: string
    kind: FuelKindEnum
    unit: FuelUnitEnum
    color_slot: number
    capacity: number | null
    stock: number
    sold_today: number
  }[]
  cash: Record<PaymentMethodEnum, number>
  recent: {
    id: string
    kind: 'fuel_sale' | 'fuel_delivery' | 'income' | 'expense' | 'salary'
    amount: number
    occurred_at: string
    name_uz: string | null
    name_ru: string | null
    description: string | null
    quantity: number | null
    unit: FuelUnitEnum | null
  }[]
  shift: { id: string; employee_name: string; opened_at: string } | null
}

/** list_vehicle_sales() javobi */
export type VehicleSalesJson = {
  total_rows: number
  vehicle_count: number
  total_amount: number
  by_fuel: { fuel_category_id: string; quantity: number; amount: number }[]
  rows: {
    id: string
    transaction_id: string | null
    recorded_at: string
    plate_number: string | null
    /** N bosqichdan: raqam qayerdan (eski bazada bo'lmaydi) */
    plate_source?: 'manual' | 'camera' | null
    vehicle_type: VehicleTypeEnum
    notes: string | null
    fuel_category_id: string | null
    quantity: number | null
    unit_price: number | null
    amount: number | null
    payment_method: PaymentMethodEnum | null
    employee_name: string | null
    created_by_name: string | null
  }[]
}

/** report_summary() javobi */
export type ReportSummaryJson = {
  from: string
  to: string
  days:
    | {
        day: string
        vehicles: number
        fuel_revenue: number
        other_income: number
        expenses: number
      }[]
    | null
  fuel_daily: { day: string; fuel_category_id: string; quantity: number; amount: number }[]
  fuel: {
    id: string
    name_uz: string
    name_ru: string
    kind: FuelKindEnum
    unit: FuelUnitEnum
    color_slot: number
    quantity: number
    amount: number
  }[]
  expense_categories: { id: string; name_uz: string; name_ru: string; amount: number }[]
}

/** admin_overview() javobi */
export type AdminOverviewJson = {
  today: string
  users: {
    total: number
    active: number
    pending: number
    by_role: Partial<Record<AppRole, number>>
  }
  activity: { day: string; vehicles: number; revenue: number; changes: number }[] | null
  tables: Record<string, number>
  last_change_at: string | null
}

/** audit_logs jadvali qatori */
export type AuditLogRow = {
  id: number
  occurred_at: string
  actor_id: string | null
  actor_role: AppRole | null
  action: 'insert' | 'update' | 'delete'
  table_name: string
  record_id: string | null
  old_data: Record<string, unknown> | null
  new_data: Record<string, unknown> | null
  /** Qaysi zapravka va shoxobchaga tegishli (umumiy yozuvlarda — null) */
  station_id: string | null
  branch_id: string | null
}

/** role_permissions jadvali qatori (admin roli jadvalda yo'q — unga hammasi ruxsat) */
export type RolePermissionRow = {
  id: string
  role: Exclude<AppRole, 'admin'>
  module: string
  can_view: boolean
  can_create: boolean
  can_edit: boolean
  can_delete: boolean
  /** Bo'lim admin panelda ko'rinadimi (admin boshqa xodimga beradi) */
  can_admin: boolean
  /** Hammasini ko'radi: boshqalar kiritgan yozuvlar va jami summalar */
  can_all: boolean
  updated_at: string
}

/** user_permissions jadvali qatori: null — rol bo'yicha */
export type UserPermissionRow = {
  id: string
  user_id: string
  module: string
  can_view: boolean | null
  can_create: boolean | null
  can_edit: boolean | null
  can_delete: boolean | null
  can_admin: boolean | null
  can_all: boolean | null
  updated_at: string
}

/** daily_finance() va daily_closings.data dagi bitta kun */
export type FinanceDayJson = {
  day: string
  vehicles: number
  fuel_total: number
  fuel_cash: number
  fuel_card: number
  fuel_transfer: number
  /** Kassir panelidagi kunlik sotuv (aralash to'lov) */
  fuel_mixed?: number
  /** Terminal: tushgan va qaytarilgan */
  terminal_in?: number
  terminal_refund?: number
  /** Nasiyaga berilgan yoqilg'i (pul hali tushmagan) va qaytarilgan qarz to'lov usuli bo'yicha */
  fuel_credit?: number
  credit_cash?: number
  credit_card?: number
  credit_transfer?: number
  /** Yoqilg'i turlari bo'yicha miqdor va summa */
  fuels?: { fuel_category_id: string; quantity: number; amount: number }[]
  income_total: number
  income_cash: number
  income_card: number
  income_transfer: number
  expense_total: number
  expense_cash: number
  expense_card: number
  expense_transfer: number
  cash_in: number
  cash_out: number
  opening: number | null
  closing: number | null
}

/** daily_finance() javobi */
export type DailyFinanceJson = { from: string; to: string; days: FinanceDayJson[] }

/** daily_closings jadvali qatori */
export type DailyClosingRow = {
  id: string
  day: string
  data: FinanceDayJson
  closed_by: string | null
  closed_at: string
}

/** login_events jadvali qatori (kirishlar tarixi) */
export type LoginEventRow = {
  id: number
  user_id: string
  kind:
    | 'login'
    | 'mfa_ok'
    | 'mfa_failed'
    | 'mfa_enrolled'
    | 'mfa_removed'
    | 'logout'
    | 'idle_logout'
    | 'qr_ok'
    | 'qr_denied'
    | 'qr_phone_added'
    | 'qr_phone_removed'
  ip: string | null
  user_agent: string | null
  created_at: string
}

/** security_settings jadvali (bitta qator) */
export type SecuritySettingsRow = {
  id: number
  admin_idle_minutes: number
  staff_idle_minutes: number
  updated_at: string
}

/** Yozuvni kim kiritgani: <jadval>.created_by → profiles.id */
type CreatedByRelationship<T extends string> = {
  foreignKeyName: `${T}_created_by_fkey`
  columns: ['created_by']
  isOneToOne: false
  referencedRelation: 'profiles'
  referencedColumns: ['id']
}

export type Database = {
  public: {
    Tables: {
      /** Xodim qaysi shoxobchada ishlaydi (yozish — admin_set_user_branches orqali) */
      branch_staff: {
        Row: { branch_id: string; user_id: string; created_by: string | null; created_at: string }
        Insert: never
        Update: never
        Relationships: []
      }
      /** AI ga berilgan savollar (o'qish va o'chirish; yozish — /api/ai orqali) */
      ai_questions: {
        Row: {
          id: string
          branch_id: string
          user_id: string | null
          question: string
          answer: string
          lang: 'uz' | 'ru'
          model: string
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      profiles: {
        Row: ProfileRow
        Insert: never
        Update: Partial<Pick<ProfileRow, 'full_name' | 'phone' | 'role' | 'is_active'>>
        Relationships: []
      }
      /** Yangi zapravka — faqat admin_create_station orqali */
      stations: {
        Row: StationRow
        Insert: never
        Update: Partial<
          Pick<
            StationRow,
            | 'name'
            | 'tax_id'
            | 'address'
            | 'phone'
            | 'owner_first_name'
            | 'owner_last_name'
            | 'owner_phone'
            | 'staff_count'
          >
        >
        Relationships: []
      }
      station_settings: {
        Row: StationSettingsRow
        Insert: never
        Update: Partial<Pick<StationSettingsRow, 'station_name' | 'address' | 'phone' | 'tax_id'>>
        Relationships: []
      }
      fuel_categories: {
        Row: FuelCategoryRow
        Insert: Partial<FuelCategoryWritable> &
          Pick<FuelCategoryRow, 'kind' | 'name_uz' | 'name_ru' | 'unit'>
        Update: Partial<FuelCategoryWritable>
        Relationships: []
      }
      fuel_deliveries: {
        Row: FuelDeliveryRow
        Insert: Partial<FuelDeliveryWritable> &
          Pick<FuelDeliveryRow, 'fuel_category_id' | 'quantity'>
        Update: Partial<FuelDeliveryWritable>
        Relationships: [CreatedByRelationship<'fuel_deliveries'>]
      }
      fuel_stock_counts: {
        Row: FuelStockCountRow
        Insert: never
        Update: Partial<Pick<FuelStockCountRow, 'notes'>>
        Relationships: [CreatedByRelationship<'fuel_stock_counts'>]
      }
      vehicles: {
        Row: {
          id: string
          recorded_at: string
          plate_number: string | null
          vehicle_type: VehicleTypeEnum
          employee_id: string | null
          shift_id: string | null
          notes: string | null
          created_by: string | null
          created_at: string
          updated_at: string
        }
        // Mashina va sotuv save_vehicle_sale() orqali birga yoziladi
        Insert: never
        Update: never
        Relationships: []
      }
      role_permissions: {
        Row: RolePermissionRow
        Insert: Omit<RolePermissionRow, 'id' | 'updated_at'>
        Update: Partial<
          Pick<
            RolePermissionRow,
            'can_view' | 'can_create' | 'can_edit' | 'can_delete' | 'can_admin' | 'can_all'
          >
        >
        Relationships: []
      }
      user_permissions: {
        Row: UserPermissionRow
        Insert: Omit<UserPermissionRow, 'id' | 'updated_at'>
        Update: Partial<
          Pick<
            UserPermissionRow,
            'can_view' | 'can_create' | 'can_edit' | 'can_delete' | 'can_admin' | 'can_all'
          >
        >
        Relationships: []
      }
      login_events: {
        Row: LoginEventRow
        // Faqat record_login() orqali yoziladi
        Insert: never
        Update: never
        Relationships: []
      }
      security_settings: {
        Row: SecuritySettingsRow
        Insert: never
        Update: Partial<Pick<SecuritySettingsRow, 'admin_idle_minutes' | 'staff_idle_minutes'>>
        Relationships: []
      }
      daily_closings: {
        Row: DailyClosingRow
        // Faqat close_day() orqali yoziladi
        Insert: never
        Update: never
        Relationships: []
      }
      audit_logs: {
        Row: AuditLogRow
        // Jurnalni faqat bazadagi triggerlar yozadi
        Insert: never
        Update: never
        Relationships: []
      }
    }
    Views: {
      fuel_stock: {
        Row: FuelStockRow
        Relationships: []
      }
    }
    Functions: {
      save_vehicle_sale: {
        Args: {
          p_vehicle_id: string | null
          p_recorded_at: string
          p_plate_number: string | null
          p_vehicle_type: VehicleTypeEnum
          p_fuel_category_id: string
          p_quantity: number
          p_amount: number
          p_payment_method: PaymentMethodEnum
          p_notes: string | null
        }
        Returns: string
      }
      // Internetsiz kiritilgan sotuv: client_ref bilan, qayta yuborilsa ikki marta yozilmaydi
      save_vehicle_sale_offline: {
        Args: {
          p_client_ref: string
          p_branch_id: string | null
          p_recorded_at: string
          p_plate_number: string | null
          p_vehicle_type: VehicleTypeEnum
          p_fuel_category_id: string
          p_quantity: number
          p_amount: number
          p_payment_method: PaymentMethodEnum
          p_notes: string | null
        }
        Returns: string | null
      }
      list_vehicle_sales: {
        Args: {
          p_from: string
          p_to: string
          p_fuel_category_id?: string | null
          p_payment_method?: PaymentMethodEnum | null
          p_vehicle_type?: VehicleTypeEnum | null
          p_plate?: string | null
          p_limit?: number
          p_offset?: number
        }
        Returns: VehicleSalesJson
      }
      record_fuel_count: {
        Args: {
          p_fuel_category_id: string
          p_measured_quantity: number
          p_counted_at?: string | null
          p_notes?: string | null
        }
        Returns: string
      }
      dashboard_summary: {
        Args: Record<string, never>
        Returns: DashboardSummaryJson
      }
      report_summary: {
        Args: { p_from: string; p_to: string }
        Returns: ReportSummaryJson
      }
      admin_overview: {
        Args: Record<string, never>
        Returns: AdminOverviewJson
      }
      my_permissions: {
        Args: Record<string, never>
        Returns: Record<string, Partial<Record<'view' | 'create' | 'edit' | 'delete', boolean>>>
      }
      /** Mening zapravkam; admin, mijoz yoki biriktirilmagan xodimda — null */
      my_station: {
        Args: Record<string, never>
        Returns: StationJson | null
      }
      /** Parol to'g'ri kiritilgach STIRni tekshiradi (STATION_TAX_ID_WRONG) */
      enter_station: {
        Args: { p_tax_id: string }
        Returns: StationJson | null
      }
      admin_create_station: {
        Args: { p_data: Record<string, unknown>; p_fuels: Record<string, unknown>[] }
        Returns: { station_id: string; branch_id: string }
      }
      admin_set_user_station: {
        Args: { p_user: string; p_station: string; p_branches: string[] }
        Returns: undefined
      }
      /** Shoxobchaning yoqilg'i turlari: mijozlar ro'yxatidagi narxni bog'lash uchun */
      branch_fuel_sources: {
        Args: { p_branch: string }
        Returns: Record<string, unknown>[]
      }
      branch_fuels_import: {
        Args: { p_branch: string }
        Returns: number
      }
      my_branches: {
        Args: Record<string, never>
        Returns: (BranchJson & { current: boolean })[]
      }
      select_branch: {
        Args: { p_branch: string }
        Returns: string | null
      }
      admin_set_user_branches: {
        Args: { p_user: string; p_branches: string[] }
        Returns: undefined
      }
      branches_overview: {
        Args: { p_from: string; p_to: string }
        Returns: BranchOverviewJson[]
      }
      daily_finance: {
        Args: { p_from: string; p_to: string }
        Returns: DailyFinanceJson
      }
      close_day: {
        Args: { p_day: string; p_note?: string }
        Returns: FinanceDayJson
      }
      record_login: {
        Args: { p_kind: LoginEventRow['kind']; p_user_agent?: string | null }
        Returns: undefined
      }
      // QR kod bilan kirish (20270103120000_qr_kirish.sql)
      qr_login_start: {
        Args: { p_user_agent?: string | null }
        Returns: { phones: number; token?: string }
      }
      qr_login_state: {
        Args: { p_token?: string | null }
        Returns: {
          verified: boolean
          qr: boolean
          request: 'waiting' | 'approved' | 'denied' | 'expired' | null
        }
      }
      qr_login_info: {
        Args: { p_token: string; p_key: string }
        Returns: { ip: string | null; user_agent: string | null; created_at: string }
      }
      qr_login_answer: {
        Args: { p_token: string; p_key: string; p_allow: boolean }
        Returns: undefined
      }
      qr_phones: {
        Args: Record<string, never>
        Returns: { id: string; name: string; created_at: string; last_used_at: string | null }[]
      }
      qr_phone_pair_start: {
        Args: Record<string, never>
        Returns: { code: string }
      }
      qr_phone_pair_finish: {
        Args: { p_code: string; p_name?: string | null }
        Returns: { key: string; name: string }
      }
      qr_phone_remove: {
        Args: { p_id: string }
        Returns: undefined
      }
    }
    Enums: Enums
    CompositeTypes: { [_ in never]: never }
  }
}

/** Zapravka (my_station / enter_station) */
export interface StationJson {
  id: string
  name: string
  /** STIRi kiritilgan — kirishda so'raladi */
  needs_tax_id: boolean
}

/** Shoxobcha (my_branches, branches_overview) */
export interface BranchJson {
  id: string
  name_uz: string
  name_ru: string
  is_main: boolean
  /** Faqat my_branches'da: qaysi zapravkaniki */
  station_id?: string
  station_name?: string
}

/** Shoxobchalarni solishtirish (branches_overview) */
export interface BranchOverviewJson extends BranchJson {
  vehicles: number
  fuel_total: number
  income_total: number
  expense_total: number
  /** null — tannarxi noma'lum yoqilg'i bor (yetkazib berish narxi kiritilmagan) */
  profit: number | null
  staff: number
  open_alerts: number
  critical_alerts: number
  last_sale_at: string | null
  days: { day: string; total: number }[]
}
