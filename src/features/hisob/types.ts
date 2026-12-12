import type { FuelUnit } from '@/lib/format'

/**
 * Hisob markazi: bir kunning hamma hisobi bitta joyda (bazadagi public.calc_audit).
 * Manbalar (kim qayerdan kiritdi) → formulalar (qanday qo'shiladi) → panellar (qayerda ko'rinadi)
 * va tekshiruvlar: panellardagi raqamlar bir-biriga mosmi.
 */

export type AuditStatus = 'ok' | 'warn' | 'fail' | 'unknown'

export type AuditCode =
  | 'revenue_link'
  | 'split'
  | 'terminal_sales'
  | 'credit_sales'
  | 'cash'
  | 'stock_negative'
  | 'stock_tanks'
  | 'fifo'
  | 'unknown_cost'
  | 'meters'
  | 'closing'

/** Tekshiruvdagi yoqilg'i qatori (ro'yxatli tekshiruvlarda) */
export interface AuditFuelLine {
  nameUz: string
  nameRu: string
  unit: FuelUnit
  book: number | null
  tanks: number | null
  fifo: number | null
  credit: number | null
  sold: number | null
  diff: number | null
  ok: boolean | null
}

export interface AuditCheck {
  code: AuditCode
  status: AuditStatus
  /** Raqamli parametrlar (summa, farq ...) */
  values: Record<string, number | null>
  fuels: AuditFuelLine[]
}

export interface SourceSum {
  amount: number
  quantity: number
  count: number
}

export interface AuditSources {
  /** Kassir paneli (kolonka hisoblagichi bo'yicha kunlik savdo) */
  kassa: SourceSum
  /** Kolonka qurilmasi o'zi yuborgan savdo */
  device: SourceSum
  /** Mashina raqami bilan yozilgan sotuv */
  vehicles: SourceSum
  terminal: { paid: number; refunded: number; fuel: number }
  credit: { given: number; backCash: number; backCard: number; backTransfer: number }
  income: { total: number; cash: number }
  expense: { total: number; cash: number; fuelPurchase: number }
  deliveries: { quantity: number; cost: number; count: number }
  cash: { opening: number | null; closing: number | null; in: number; out: number }
}

export interface AuditTotals {
  revenue: number
  cash: number
  card: number
  transfer: number
  credit: number
  kassaSales: number
  kassaExpected: number
  cashFlow: number
  cashExpected: number | null
  cashGap: number | null
}

export interface AuditProfit {
  revenue: number
  unknownRevenue: number
  cost: number
  gross: number
  income: number
  expense: number
  fuelPurchase: number
  commission: number
  profit: number
  complete: boolean
}

export interface AuditFuel {
  id: string
  nameUz: string
  nameRu: string
  unit: FuelUnit
  colorSlot: number
  sold: number
  came: number
  credit: number
  /** Hisobdagi qoldiq (qabul − sotuv, inventarizatsiyadan keyin) */
  book: number
  hasBook: boolean
  hasCounts: boolean
  /** Partiyalarda (FIFO) qolgan yoqilg'i */
  fifo: number
  tanks: number
  tanksCapacity: number | null
  /** Rezervuarlardagi hozirgi hajm (faqat bugun) */
  tanksLive: number | null
  tanksReading: boolean | null
}

export interface CalcAudit {
  day: string
  today: string
  sources: AuditSources
  totals: AuditTotals
  profit: AuditProfit
  fuels: AuditFuel[]
  checks: AuditCheck[]
}
