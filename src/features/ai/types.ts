import type { TerminalKind } from '@/features/panels/types'
import type { FuelUnitEnum, VehicleTypeEnum } from '@/types/database'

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
/** AI suhbatidan ochiladigan sahifalar (api/ai.ts dagi CHAT_PAGES bilan bir xil; navigation.ts kalitlari) */
export const CHAT_PAGES = [
  'kassa',
  'sotuv',
  'kirim',
  'chiqim',
  'cash',
  'nasiya',
  'terminal',
  'kolonka',
  'rezervuar',
  'qabul',
  'kunlik',
  'reports',
  'shifts',
  'vazifa',
  'nosozlik',
  'cameras',
  'nazorat',
  'ai',
] as const
export type ChatPage = (typeof CHAT_PAGES)[number]
export type ChatMethod = 'cash' | 'card' | 'transfer'

/** AI tayyorlagan ish — server tekshirgan; xodim "Bajarish"ni bosgandagina yoziladi */
export type ChatAction =
  | {
      type: 'sale'
      plate: string | null
      vehicleType: VehicleTypeEnum
      fuelId: string
      fuel: string
      unit: FuelUnitEnum
      price: number
      quantity: number
      amount: number
      method: ChatMethod
    }
  | {
      type: 'income' | 'expense'
      categoryId: string
      category: string
      amount: number
      method: ChatMethod
      note: string | null
    }
  | { type: 'open'; page: ChatPage }

export type ChatResult =
  | {
      ok: true
      id: string | null
      reply: string
      actions: ChatAction[]
      /** Takliflar qaysi shoxobcha uchun (boshqasiga o'tilsa — bajarilmaydi) */
      branch: string | null
    }
  | { ok: false; error: string }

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

/** Kamera saytga qanday ulangan: eski telefon (QR), IP kamera o'zi yuboradi yoki boshqa dastur */
export const CAMERA_LINKS = ['phone', 'ip', 'api'] as const
export type CameraLink = (typeof CAMERA_LINKS)[number]

/** Kamera kuzatadigan ish joyi (data.cameras.watch_post) */
export const WATCH_POSTS = ['cashbox', 'pumps', 'yard', 'gate', 'office', 'other'] as const
export type WatchPost = (typeof WATCH_POSTS)[number]

export interface CameraDevice {
  id: string
  name: string
  place: CameraPlace
  link: CameraLink
  pumpId: string | null
  /** Bo'sh — xodimlar kuzatilmaydi */
  watchPost: WatchPost | null
  /** Ish joyi necha daqiqada bir suratga olinadi */
  watchEvery: number
  isActive: boolean
  hasKey: boolean
  keyHint: string | null
  lastSeenAt: string | null
}

export type CameraInput = Pick<
  CameraDevice,
  'name' | 'place' | 'link' | 'pumpId' | 'watchPost' | 'watchEvery' | 'isActive'
>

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

// ── AI ulanishi ─────────────────────────────────────────────────────────────

export type AiProvider = 'openai' | 'claude'

/** /api/ai?task=status: ulangan AI (kalitning oʻzi hech qachon kelmaydi) */
export interface AiEngineInfo {
  provider: AiProvider
  model: string
  fast: string
  primary: boolean
  /** Tekshirilmagan boʻlsa null */
  ok: boolean | null
  error: string | null
}
