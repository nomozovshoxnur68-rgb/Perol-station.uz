/** Xodimlar, oylik va smenalar (baza: 20261219120000_jamoa_moliya.sql) */

export const POSITIONS = [
  'cashier',
  'operator',
  'manager',
  'accountant',
  'security',
  'cleaner',
  'technician',
  'driver',
  'other',
] as const
export type Position = (typeof POSITIONS)[number]

/** Ish joyi: smenada odam turadi, kamera ham shunga biriktiriladi */
export const POSTS = ['cashbox', 'pumps', 'yard', 'gate', 'office', 'other'] as const
export type Post = (typeof POSTS)[number]

/** Kamera yoki xodim yozgan ish turi */
export const ACTIVITIES = [
  'serving',
  'cash',
  'cleaning',
  'unloading',
  'repair',
  'waiting',
  'phone',
  'absent',
  'other',
] as const
export type Activity = (typeof ACTIVITIES)[number]

export const DOC_TYPES = ['id_card', 'passport', 'other'] as const
export type DocType = (typeof DOC_TYPES)[number]

export interface Employee {
  id: string
  fullName: string
  position: Position
  /** Lavozimning aniq nomi (ixtiyoriy) */
  jobTitle: string | null
  phone: string | null
  /** Tizimga kiradigan akkaunti */
  profileId: string | null
  /** "2024-03-01" */
  hiredOn: string | null
  leftOn: string | null
  /** Kamera haqida qachon ogohlantirilgan (bo'sh — AI yozuvi unga bog'lanmaydi) */
  cameraNoticeOn: string | null
  isActive: boolean
  notes: string | null
  /** Shaxsiy hujjatlari; null — ko'rishga ruxsat yo'q yoki hali kiritilmagan */
  personal: EmployeePersonal | null
}

export interface EmployeePersonal {
  birthDate: string | null
  docType: DocType
  docNumber: string | null
  docIssuedOn: string | null
  docExpiresOn: string | null
  docIssuedBy: string | null
  pinfl: string | null
  address: string | null
  emergencyName: string | null
  emergencyPhone: string | null
}

export const RATE_KINDS = ['month', 'shift', 'hour'] as const
export type RateKind = (typeof RATE_KINDS)[number]

export interface RateInput {
  startsOn: string
  kind: RateKind
  amount: number
  salesPercent: number
  note: string | null
}
export interface PayRate extends RateInput {
  id: string
}

export interface EmployeeInput {
  id: string | null
  card: Omit<Employee, 'id' | 'personal'>
  /** null — hujjatlarga tegilmaydi */
  personal: EmployeePersonal | null
  /** undefined — tegilmaydi; null — o'chiriladi; matn — yangi rasm */
  photo: string | null | undefined
  /** null — stavkaga tegilmaydi */
  rate: RateInput | null
}

export interface Account {
  id: string
  name: string
  email: string | null
}

// ── Oylik ───────────────────────────────────────────────────────────────────

export const PAY_ITEM_KINDS = ['bonus', 'allowance', 'fine'] as const
export type PayItemKind = (typeof PAY_ITEM_KINDS)[number]

export interface PayItem {
  id: string
  kind: PayItemKind
  amount: number
  note: string
  createdAt: string
}
export interface PayPayment {
  id: string
  amount: number
  method: 'cash' | 'card' | 'transfer'
  at: string
  note: string | null
}

export interface PayRow {
  employeeId: string
  fullName: string
  position: Position
  jobTitle: string | null
  isActive: boolean
  mine: boolean
  rate: Omit<RateInput, 'note'> | null
  shifts: number
  hours: number
  late: number
  /** Stavka bo'yicha: bugungacha va oy oxirigacha */
  baseNow: number
  baseFull: number
  sales: number
  percent: number
  bonus: number
  allowance: number
  fine: number
  totalNow: number
  totalFull: number
  paid: number
  leftNow: number
  leftFull: number
  items: PayItem[]
  payments: PayPayment[]
}

export interface Payroll {
  /** "2026-12-01" */
  month: string
  today: string
  /** false — faqat o'ziniki */
  all: boolean
  rows: PayRow[]
}

// ── Smenalar ────────────────────────────────────────────────────────────────

export type ShiftState = 'planned' | 'late' | 'now' | 'done' | 'absent' | 'cancelled'

export interface Shift {
  id: string
  employeeId: string
  employee: string
  position: Position
  jobTitle: string | null
  mine: boolean
  post: Post
  templateId: string | null
  scheduledStart: string | null
  scheduledEnd: string | null
  openedAt: string | null
  closedAt: string | null
  notes: string | null
  state: ShiftState
  lateMinutes: number | null
  earlyMinutes: number | null
  hours: number | null
  salesCount: number
  salesAmount: number
  incomeAmount: number
  /** null — ko'rishga ruxsat yo'q yoki kamera hali yozmagan */
  work: { activity: Activity; minutes: number }[] | null
  hasReport: boolean
}

export interface ShiftTemplate {
  id: string
  name: string
  /** "08:00" */
  startsAt: string
  endsAt: string
  colorSlot: number
  sortOrder: number
  isActive: boolean
}

export interface WatchCamera {
  id: string
  name: string
  post: Post
  every: number
  connected: boolean
  lastSeenAt: string | null
  lastWorkAt: string | null
}

export interface ShiftBoard {
  me: {
    id: string
    fullName: string
    position: Position
    cameraNoticeOn: string | null
    openShift: string | null
  } | null
  shifts: Shift[]
  templates: ShiftTemplate[]
  cameras: WatchCamera[]
}

export interface PlanItem {
  employeeId: string
  templateId: string | null
  /** null — lavozimiga qarab bazaning o'zi tanlaydi */
  post: Post | null
  start: string
  end: string
}

export interface ShiftEdit {
  post: Post
  scheduledStart: string | null
  scheduledEnd: string | null
  openedAt: string | null
  closedAt: string | null
  notes: string | null
}

export interface WorkLog {
  id: string
  shiftId: string | null
  cameraId: string | null
  cameraName: string | null
  post: Post
  source: 'camera' | 'manual'
  activity: Activity
  people: number | null
  confidence: number | null
  startedAt: string
  endedAt: string
  frames: number
  note: { uz: string; ru: string } | null
}

export interface ShiftReportText {
  title: string
  summary: string
  done: string[]
  attention: string[]
}
export interface ShiftReport {
  uz: ShiftReportText
  ru: ShiftReportText
  createdAt: string
}

/** Kamerani ish joyiga biriktirish */
export interface CameraWatch {
  id: string
  name: string
  post: Post | null
  every: number
  isActive: boolean
}
