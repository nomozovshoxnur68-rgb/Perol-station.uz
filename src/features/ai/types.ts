import type { TerminalKind } from '@/features/panels/types'

export const ALERT_KINDS = [
  'pump_silent',
  'pressure_drop',
  'pressure_cold',
  'kassa_device_gap',
  'terminal_gap',
  'zreport_gap',
  'day_loss',
  'expense_spike',
  'camera_silent',
  'weather_cold',
  'weather_hot',
  'stock_low',
  'tank_silent',
  'tank_low',
  'tank_high',
  'tank_pressure',
  'tank_water',
  'tank_temperature',
  'tank_loss',
  'tank_book',
  'tank_inspection',
  'refill_pending',
  'delivery_short',
  'post_empty',
  'shift_late',
  'shift_long',
  'cash_gap',
  'cash_uncounted',
  'doc_expiring',
  'salary_due',
  'money_pending',
  'credit_overdue',
  'credit_limit',
  'fault_stop',
  'fault_old',
  // Nazorat (M bosqich): banklar, ikki marta kiritish, qaytarish, bekor qilish, muhr
  'bank_z_gap',
  'bank_z_missing',
  'bank_auto_gap',
  'bank_short',
  'bank_late',
  'terminal_duplicate',
  'refund_spike',
  'void_spike',
  'seal_broken',
  'seal_direct',
] as const
export type AlertKind = (typeof ALERT_KINDS)[number]
export type AlertSeverity = 'info' | 'warn' | 'critical'

export interface AlertExplanation {
  uz: string
  ru: string
  model: string | null
}

export interface AiAlert {
  id: string
  kind: AlertKind
  severity: AlertSeverity
  params: Record<string, unknown>
  firstSeenAt: string
  lastSeenAt: string
  resolvedAt: string | null
  acknowledgedAt: string | null
  explanation: AlertExplanation | null
}

export interface SummaryText {
  title: string
  summary: string
  points: string[]
}

export interface AiSummary {
  day: string
  uz: SummaryText
  ru: SummaryText
  model: string | null
  createdAt: string
}

export interface DayProfit {
  revenue: number
  /** null — yoqilg'ining tannarxi noma'lum (yetkazib berish narxi kiritilmagan) */
  cost: number | null
  income: number
  expense: number
  profit: number | null
}

export interface PumpSnapshot {
  name: string
  fuelId: string
  active: boolean
  deviceConnected: boolean
  deviceLastSeenAt: string | null
  deviceVolume: number | null
  kassaQuantity: number | null
  pressure: {
    first: number | null
    last: number | null
    min: number | null
    max: number | null
    count: number
    firstAt15: number | null
    lastAt15: number | null
  } | null
}

export interface TerminalCheckRow {
  day: string
  kind: TerminalKind
  manualIn: number
  autoIn: number
  autoCount: number
  zTotal: number | null
}

export interface AiSnapshot {
  day: string
  generatedAt: string
  revenue: number
  vehicles: number
  profit: DayProfit | null
  profitPrev: DayProfit | null
  /** Oxirgi 7 kunning o'rtacha tushumi */
  revenueAvg7: number | null
  pumps: PumpSnapshot[]
  weather: { min: number | null; max: number | null; last: number | null; count: number } | null
  terminal: TerminalCheckRow[]
  cameras: { carsSeen: number; uniquePlates: number; returningPlates: number }
}

export type AnalyzeStep = 'SAVED' | 'TOO_SOON' | 'NOT_DUE' | 'AI_NOT_CONFIGURED' | string

/** AI ga berilgan savol va javobi (public.ai_questions) */
export interface AiQuestion {
  id: string
  userId: string | null
  question: string
  answer: string
  lang: 'uz' | 'ru'
  model: string
  createdAt: string
}

/** /api/ai?task=ask natijasi: javob yoki server xato kodi (ASK_LIMIT, AI_NOT_CONFIGURED, …) */
export type AskResult =
  { ok: true; id: string | null; answer: string; ai: string | null } | { ok: false; error: string }

export interface AnalyzeResult {
  ai: string | null
  temperature: number | null
  explained: number | null
  summary: AnalyzeStep
}

// ── Kameralar ───────────────────────────────────────────────────────────────

export const CAMERA_PLACES = ['entrance', 'pumps', 'exit', 'other'] as const
export type CameraPlace = (typeof CAMERA_PLACES)[number]

export interface CameraDevice {
  id: string
  name: string
  place: CameraPlace
  pumpId: string | null
  isActive: boolean
  hasKey: boolean
  keyHint: string | null
  lastSeenAt: string | null
}

export interface CameraInput {
  name: string
  place: CameraPlace
  pumpId: string | null
  isActive: boolean
}

export interface CameraVisit {
  id: string
  at: string
  cameraId: string | null
  camera: string
  plate: string
  confidence: number | null
  vehicleType: string | null
  source: 'camera' | 'manual'
  visitNo: number
  visitsTotal: number
  deviceVolume: number | null
  deviceAmount: number | null
  sale: { quantity: number; amount: number; fuelId: string; soldAt: string } | null
}
