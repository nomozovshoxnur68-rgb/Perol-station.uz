import type { AlertKind, AlertSeverity } from '@/features/ai/types'
import type { FuelKind, LocalizedText } from '@/features/dashboard/types'
import type { FuelUnit } from '@/lib/format'

/** Rezervuar shakli; cascade — gaz ballonlari (hajm bosimdan hisoblanadi) */
export const TANK_SHAPES = ['horizontal', 'vertical', 'rect', 'sphere', 'cascade'] as const
export type TankShape = (typeof TANK_SHAPES)[number]
export type TankPlacement = 'above' | 'under'

/**
 * Rezervuarning holati (private.tank_state).
 *   volume / percent — HOZIRGI hajm: oxirgi o'lchov + undan keyin kelgan qabul − sotilgani
 *   (o'lchov bo'lmasa — hisobdagi qoldiq). Har bir sotuvdan keyin o'zi kamayadi.
 *   measured / measuredAt — oxirgi o'lchovning o'zi (sensor yoki qo'lda).
 */
export interface TankState {
  lastAt: string | null
  volume: number | null
  percent: number | null
  /** reading — oxirgi o'lchovdan hisoblangan; book — o'lchov yo'q, hisobdagi qoldiqdan */
  liveBase: 'reading' | 'book' | null
  /** O'lchovdan keyin sotilgani va kelgani (book bo'lsa — null) */
  soldSince: number | null
  cameSince: number | null
  /** Hisob bo'yicha rezervuardagidan ko'p sotilgan — o'lchash kerak */
  liveShort: boolean
  measured: number | null
  measuredPercent: number | null
  volumeAt: string | null
  volumeSource: 'device' | 'manual' | null
  pressure: number | null
  pressureAt: string | null
  temperature: number | null
  temperatureAt: string | null
  water: number | null
  waterAt: string | null
  hasDevice: boolean
  deviceLastSeenAt: string | null
  /** Soatiga qancha kamayyapti (musbat — sarf); null — sensor yo'q yoki ma'lumot kam */
  ratePerHour: number | null
}

export const CHECK_CODES = [
  'data',
  'level',
  'pressure',
  'temperature',
  'water',
  'balance',
  'book',
  'refill',
  'inspection',
] as const
export type CheckCode = (typeof CHECK_CODES)[number]
export type CheckStatus = 'ok' | 'warn' | 'critical' | 'unknown'

/** Bitta tekshiruv natijasi (private.tank_checks) — AI nazorat ham shulardan ogohlantiradi */
export interface TankCheck {
  code: CheckCode
  status: CheckStatus
  params: Record<string, unknown>
}

export interface Tank {
  id: string
  name: string
  fuelId: string
  shape: TankShape
  placement: TankPlacement
  capacity: number
  heightMm: number | null
  lengthMm: number | null
  widthMm: number | null
  cylinders: number | null
  minPercent: number
  maxPercent: number
  pressureMin: number | null
  pressureMax: number | null
  autoDelivery: boolean
  inspectionDue: string | null
  note: string | null
  sortOrder: number
  isActive: boolean
  /** Faqat admin ko'radi: "zr_…9f3a" */
  keyHint: string | null
  state: TankState
  checks: TankCheck[]
}

export interface TankInput {
  name: string
  fuelId: string
  shape: TankShape
  placement: TankPlacement
  capacity: number
  heightMm: number | null
  lengthMm: number | null
  widthMm: number | null
  cylinders: number | null
  minPercent: number
  maxPercent: number
  pressureMin: number | null
  pressureMax: number | null
  autoDelivery: boolean
  inspectionDue: string | null
  note: string | null
  isActive: boolean
}

/** Yoqilg'i turi: rezervuarlardagi jami, hisobdagi qoldiq, necha kunga yetadi */
export interface TankFuel {
  id: string
  kind: FuelKind
  name: LocalizedText
  unit: FuelUnit
  colorSlot: number
  price: number
  tanks: number
  /** Gaz ballonlari bor (balans hisoblanmaydi) */
  gas: boolean
  capacity: number | null
  measured: number | null
  /** Rezervuarlardagi hozirgi hajm jami (o'lchov + qabul − sotuv) */
  live: number | null
  measuredAt: string | null
  book: number | null
  soldToday: number
  cameToday: number
  perDay: number
  daysLeft: number | null
}

/** Sensor o'zi topgan qabul */
export interface TankRefill {
  id: string
  tankId: string
  status: 'filling' | 'pending'
  startedAt: string
  finishedAt: string
  volumeBefore: number
  volumeAfter: number
  quantity: number
}

export interface TankAlert {
  id: string
  kind: AlertKind
  severity: AlertSeverity
  entityId: string | null
  params: Record<string, unknown>
  firstSeenAt: string
  explanation: LocalizedText | null
}

export interface TankReportText {
  title: string
  summary: string
  /** Har bir rezervuar yoki mavzu bo'yicha topilma */
  findings: { title: string; text: string; status: 'ok' | 'warn' | 'critical' }[]
  /** Nima qilish kerak */
  actions: string[]
}

/** AI (Claude) yozgan hisobot */
export interface TankReport {
  status: 'ok' | 'warn' | 'critical'
  uz: TankReportText
  ru: TankReportText
  model: string | null
  createdAt: string
  createdByName: string | null
}

export interface TankOverview {
  fuels: TankFuel[]
  tanks: Tank[]
  refills: TankRefill[]
  alerts: TankAlert[]
  report: TankReport | null
}

export interface TankHistoryPoint {
  at: string
  volume: number | null
  pressure: number | null
  temperature: number | null
  water: number | null
}

export type TankMetric = 'volume' | 'pressure' | 'temperature' | 'water'

export interface TankReading {
  id: string
  tankId: string
  source: 'device' | 'manual'
  recordedAt: string
  levelMm: number | null
  volume: number | null
  pressure: number | null
  temperature: number | null
  waterMm: number | null
  note: string | null
  createdBy: string | null
  createdByName: string | null
  createdAt: string
}

/** Rezervuarda o'tgan paytda qancha bo'lgani (eski qabul / o'lchov uchun) */
export interface TankVolumeAt {
  at: string
  /** reading — oxirgi o'lchovdan; book — hisobdagi qoldiqdan; none — ma'lumot yo'q */
  base: 'reading' | 'book' | 'none'
  baseAt: string | null
  volume: number | null
  percent: number | null
}

export interface TankReadingInput {
  tankId: string
  recordedAt: string
  levelMm: number | null
  volume: number | null
  pressure: number | null
  temperature: number | null
  waterMm: number | null
  note: string | null
}

/** AI tekshiruvi natijasi: hisobot saqlandi yoki server xato kodi */
export type TankAiResult = { ok: true } | { ok: false; error: string }

/** Sensor ulangan deb hisoblanadi: oxirgi 30 daqiqada ma'lumot yuborgan (bazadagi chegara bilan bir xil) */
export const SENSOR_ONLINE_MINUTES = 30
