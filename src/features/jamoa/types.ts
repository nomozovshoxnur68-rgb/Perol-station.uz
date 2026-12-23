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

export const RATE_KINDS = ['month', 'day', 'shift', 'hour'] as const
export type RateKind = (typeof RATE_KINDS)[number]

export interface RateInput {
  startsOn: string
  kind: RateKind
  amount: number
  salesPercent: number
  /** Rejadan ortiq har bir soat uchun qo'shimcha, so'm (0 — yo'q) */
  overtimeRate: number
  /** Oylik maoshda oyning ish kuni: bo'lsa — kelinmagan kunga ulush ayiriladi; null — ayirilmaydi */
  workDays: number | null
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

/** Mashinalar soni qayerdan olingan: kamera, karta to'lovlari yoki sotuv yozuvlari */
export const CARS_SOURCES = ['camera', 'card', 'sale'] as const
export type CarsSource = (typeof CARS_SOURCES)[number]

export interface PayRow {
  employeeId: string
  fullName: string
  position: Position
  jobTitle: string | null
  isActive: boolean
  mine: boolean
  rate: Omit<RateInput, 'note'> | null
  shifts: number
  /** Ishlagan kunlari (yopilgan smenalar bo'yicha, takrorsiz) */
  days: number
  /** Tanaffussiz ishlagan soat (yopilgan smenalar) */
  hours: number
  late: number
  /** Jadvalda bor, vaqti o'tgan, lekin kelinmagan smenalar */
  missed: number
  /** Oylik maoshda kelinmagan kunlar va ular uchun ayirilgan pul */
  missedDays: number
  absence: number
  /** Taxminan nechta mashinaga yoqilg'i quygan; null — ma'lumot yo'q. Oylikka ta'sir qilmaydi */
  cars: number | null
  carsSource: CarsSource | null
  /** Oyning qolgan qismida rejadagi (va hozir ochiq) smenalar, ularning soati va puli */
  planShifts: number
  planHours: number
  planPay: number
  /** Oy oxiriga prognoz: oy oxirigacha hisoblangan + rejadagi smenalar puli */
  forecast: number
  /** Rejadan ortiq soat va uning ustamasi */
  overtimeHours: number
  overtimePay: number
  /** Hali yopilmagan smenalar — ketgan vaqti yozilgach oylikka tushadi */
  openShifts: number
  /** Oylik maosh qismi (bugungacha / oy oxirigacha) va smena/soat qismi */
  monthNow: number
  monthFull: number
  shiftPay: number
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
  /** Oylikka ajratilgan pul; null — belgilanmagan yoki ko'rishga ruxsat yo'q */
  budget: { amount: number; note: string | null; by: string | null; updatedAt: string } | null
  /** Oxirgi belgilangan oyning summasi — yangi oyga taklif */
  budgetPrev: number | null
  rows: PayRow[]
}

// ── Smenalar ────────────────────────────────────────────────────────────────

export type ShiftState = 'planned' | 'late' | 'now' | 'done' | 'absent' | 'cancelled'

/** Kelgan/ketgan vaqtini kim yozdi: xodimning o'zi, rahbar, tizim yoki AI kamera */
export type TimeSource = 'self' | 'manager' | 'auto' | 'camera'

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
  /** Tanaffussiz ishlagan soat */
  hours: number | null
  plannedHours: number | null
  overtimeHours: number | null
  breakMinutes: number
  /** Hozir tanaffusda bo'lsa — qachondan */
  breakStartedAt: string | null
  openSource: TimeSource | null
  closeSource: TimeSource | null
  /** Rahbar tuzatgan bo'lsa: qachon, kim, nima sababdan */
  fixedAt: string | null
  fixedBy: string | null
  fixReason: string | null
  salesCount: number
  salesAmount: number
  incomeAmount: number
  /** Taxminan nechta mashinaga xizmat qilgan (null — ma'lumot yo'q) */
  cars: number | null
  carsSource: CarsSource | null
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

// ── Davomat va oylik paneli (baza: 20261225120000_davomat.sql) ──────────────

/** Rahbar kelish-ketish vaqtini tuzatadi (sabab bilan) yoki yozilmagan ishni qo'shadi */
export interface AttendanceFix {
  /** null — yangi yozuv (employeeId kerak) */
  shiftId: string | null
  employeeId: string | null
  openedAt: string
  /** null — hali ishlayapti */
  closedAt: string | null
  breakMinutes: number
  reason: string
}

/** Bitta smenaning puli (oylik batafsili) */
export interface PayDay {
  shiftId: string
  day: string
  openedAt: string
  closedAt: string
  scheduledStart: string | null
  scheduledEnd: string | null
  breakMinutes: number
  hours: number
  planned: number | null
  overtime: number
  kind: RateKind | null
  amount: number | null
  overtimeRate: number | null
  pay: number
  overtimePay: number
  lateMinutes: number | null
  earlyMinutes: number | null
  fixed: boolean
  fixReason: string | null
  openSource: TimeSource | null
  closeSource: TimeSource | null
}

export interface PayDetail {
  month: string
  today: string
  employeeId: string
  fullName: string
  position: Position
  jobTitle: string | null
  hiredOn: string | null
  leftOn: string | null
  pay: PayRow | null
  rates: PayRate[]
  days: PayDay[]
  open: { id: string; openedAt: string; hours: number }[]
}

export type TabelState = 'work' | 'open' | 'absent' | 'plan'
export interface TabelCell {
  state: TabelState | null
  hours: number | null
  planned: number | null
  late: number | null
  early: number | null
  fixed: boolean
  count: number
  shiftId: string | null
}
export interface TabelTotals {
  days: number
  hours: number
  planned: number
  late: number
  lateMinutes: number
  early: number
  absent: number
  open: number
}
export interface TabelRow {
  employeeId: string
  fullName: string
  position: Position
  jobTitle: string | null
  isActive: boolean
  mine: boolean
  /** Kalit — oy kuni (1…31) */
  cells: Record<number, TabelCell>
  totals: TabelTotals
}
export interface Tabel {
  month: string
  today: string
  days: number
  all: boolean
  rows: TabelRow[]
}

export const CHECK_KINDS = [
  'open_long',
  'absent',
  'long_shift',
  'short_shift',
  'break_long',
  'fixed',
  'fixed_no_reason',
  'late',
  'early',
  'unplanned',
  'week_hours',
  'camera_absent',
  'sales_no_shift',
  'no_rate',
  'overpaid',
] as const
export type CheckKind = (typeof CHECK_KINDS)[number]
export type CheckSeverity = 'critical' | 'warn' | 'info'

export interface PayCheck {
  employeeId: string
  fullName: string
  kind: CheckKind
  severity: CheckSeverity
  count: number
  minutes: number | null
  amount: number | null
  shiftId: string | null
  day: string | null
  hours: number | null
  reason: string | null
}
export interface PayChecks {
  month: string
  today: string
  all: boolean
  employees: number
  shifts: number
  counts: Record<CheckSeverity, number>
  items: PayCheck[]
}

/** AI xulosasi: har bir fikr ikki tilda; odamlar X1, X2 kodlari bilan, saytda ismga qaytadi */
export interface PayAiText {
  title: string
  summary: string
  people: { code: string; status: CheckSeverity | 'ok'; text: string }[]
  actions: string[]
}
export interface PayAiReport {
  id: string
  status: CheckSeverity | 'ok'
  uz: PayAiText
  ru: PayAiText
  model: string | null
  createdAt: string
  /** Kod → xodim */
  people: Record<string, { employeeId: string; fullName: string }>
}
