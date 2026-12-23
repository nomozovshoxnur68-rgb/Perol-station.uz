import type { NavKey } from '@/app/navigation'
import type { FuelUnit } from '@/lib/format'
import type { AppRole } from '@/types/database'

/**
 * Ish tartibi: bosh sahifa ("Mening ishim"), vazifalar, nasiya, nosozliklar, avtomatika.
 * Baza: supabase/migrations/20261220120000_ish_tartibi.sql
 */

// ── Bugungi ishlar (bazadagi private.work_checks) ───────────────────────────

export const CHECK_KEYS = [
  'opening',
  'closing',
  'sales',
  'pumps',
  'zreport',
  'tanks',
  'refills',
  'drafts',
  'day_closed',
  'team',
  'plan',
  'salary',
  'faults',
  'credit',
  'alerts',
] as const
export type CheckKey = (typeof CHECK_KEYS)[number]

export interface CheckState {
  done: boolean
  /** Nechta qilingan / nechta kutilyapti (tekshiruvga qarab) */
  count: number
  total: number | null
  /** Qo'shimcha raqam: to'xtagan uskuna, muhim ogohlantirish, kechikkan xodim, qarz summasi */
  extra: number | null
}

export const WORK_AREAS = [
  'pump_sales',
  'terminal',
  'refills',
  'shift_open',
  'shift_close',
  'day_close',
] as const
export type WorkArea = (typeof WORK_AREAS)[number]
export type WorkMode = 'auto' | 'manual'

export interface MyShift {
  id: string
  status: 'open' | 'scheduled'
  post: string | null
  openedAt: string | null
  scheduledStart: string | null
  scheduledEnd: string | null
  /** Yopilgan tanaffuslar, daqiqa */
  breakMinutes: number
  /** Hozir tanaffusda bo'lsa — qachondan */
  breakStartedAt: string | null
}

export interface SetupState {
  taxId: boolean
  address: boolean
  fuels: number
  noPrice: number
  pumps: number
  tanks: number
  employees: number
  unlinked: number
  accounts: number
  deliveries: number
  sales: number
}

export const TASK_REPEATS = ['once', 'day', 'week'] as const
export type TaskRepeat = (typeof TASK_REPEATS)[number]

export interface StaffTask {
  id: string
  title: string
  note: string | null
  role: Exclude<AppRole, 'admin'> | null
  profileId: string | null
  person: string | null
  repeat: TaskRepeat
  /** 1 — dushanba ... 7 — yakshanba */
  weekDay: number | null
  dueOn: string
  urgent: boolean
  isActive: boolean
  doneAt: string | null
  doneBy: string | null
}

export interface MyWork {
  day: string
  employee: { id: string; name: string; positionKey: string } | null
  shift: MyShift | null
  checks: Partial<Record<CheckKey, CheckState>>
  tasks: StaffTask[]
  modes: Record<Exclude<WorkArea, 'refills'>, WorkMode>
  setup: SetupState | null
}

/** Rolning bitta vazifasi (saytdagi ro'yxat, holati bazadagi tekshiruvdan) */
export const DUTY_KEYS = [
  'shiftStart',
  'opening',
  'pumps',
  'sales',
  'credit',
  'terminal',
  'zreport',
  'closing',
  'shiftEnd',
  'pumpsCheck',
  'tanks',
  'refills',
  'faultsReport',
  'yard',
  'alerts',
  'dayClosed',
  'team',
  'drafts',
  'creditOverdue',
  'faultsFix',
  'plan',
  'salary',
  'salesWatch',
  'cashCheck',
] as const
export type DutyKey = (typeof DUTY_KEYS)[number]
export type DutyPhase = 'start' | 'day' | 'end'
export interface Duty {
  key: DutyKey
  phase: DutyPhase
  /** Bajarilganini baza o'zi tekshiradi */
  check?: CheckKey
  /** Qaysi sahifada qilinadi */
  to?: NavKey
  /** Shu ish avtomatik rejimda o'zi bajariladi */
  auto?: Exclude<WorkArea, 'refills'>
}

// ── Vazifalar sahifasi ──────────────────────────────────────────────────────

export interface TaskRow extends StaffTask {
  dueToday: boolean
  doneWeek: number
}
export interface TasksPanel {
  today: string
  tasks: TaskRow[]
  people: { id: string; name: string; role: AppRole }[]
}
export interface TaskInput {
  id: string | null
  title: string
  note: string | null
  role: Exclude<AppRole, 'admin'> | null
  profileId: string | null
  repeat: TaskRepeat
  weekDay: number | null
  dueOn: string
  urgent: boolean
  isActive: boolean
}

// ── Jonli zapravka (3D) ─────────────────────────────────────────────────────

export const PUMP_STATES = ['busy', 'ready', 'manual', 'silent', 'fault', 'off'] as const
export type PumpState = (typeof PUMP_STATES)[number]

export interface LiveFuel {
  id: string
  nameUz: string
  nameRu: string
  unit: FuelUnit
  price: number | null
  colorSlot: number
}
export interface LivePump {
  id: string
  name: string
  fuelId: string
  /** Qaysi rezervuardan oladi (null — ulanmagan) */
  tankId: string | null
  state: PumpState
  pressure: number | null
  lastAt: string | null
  /** Bugun shu kolonkadan sotilgani */
  soldToday: number
}
export interface LiveTank {
  id: string
  name: string
  fuelId: string
  shape: string
  /** above — yer ustida; under — yer ostida */
  placement: 'above' | 'under'
  /** Hozirgi to'lganlik (oxirgi o'lchov + qabul − sotuv) */
  percent: number | null
  volume: number | null
  capacity: number | null
  low: number
  lastAt: string | null
}
export interface StationLive {
  fuels: LiveFuel[]
  pumps: LivePump[]
  tanks: LiveTank[]
}

// ── Avtomatika ──────────────────────────────────────────────────────────────

export interface DeviceGroup {
  total: number
  linked: number
  live: number
  lastAt: string | null
}
export interface AreaState {
  mode: WorkMode
  since: string | null
  lastRunAt: string | null
  lastCount: number
  /** Faqat yoqilg'i qabuli: nechta rezervuarda avtomatik */
  auto?: number
  total?: number
}
export interface ModesPanel {
  canEdit: boolean
  areas: Record<WorkArea, AreaState>
  devices: Record<'pumps' | 'tanks' | 'terminals' | 'cameras', DeviceGroup>
  rules: { total: number; auto: number }
  ai: { alerts: number; lastSummary: string | null }
}

// ── Nasiya ──────────────────────────────────────────────────────────────────

export interface CreditClient {
  id: string
  name: string
  kind: 'person' | 'company'
  phone: string | null
  taxId: string | null
  plates: string | null
  creditLimit: number | null
  dueDays: number
  note: string | null
  isActive: boolean
  taken: number
  paid: number
  /** Manfiy — oldindan to'lagan */
  balance: number
  overdue: number
  overdueSince: string | null
  lastAt: string | null
}
export interface CreditPanel {
  today: string
  /** Bugungi jami — faqat "hammasini ko'radi"ganlarga, boshqalarga null */
  givenToday: number | null
  backToday: number | null
  clients: CreditClient[]
  fuels: LiveFuel[]
}
export interface CreditEntry {
  id: string
  type: 'sale' | 'payment'
  amount: number
  fuelId: string | null
  quantity: number | null
  unitPrice: number | null
  plate: string | null
  dueOn: string | null
  method: 'cash' | 'terminal' | 'transfer' | null
  note: string | null
  happenedAt: string
  by: string | null
  cancelledAt: string | null
  cancelReason: string | null
}
export interface CreditClientInput {
  id: string | null
  name: string
  kind: 'person' | 'company'
  phone: string | null
  taxId: string | null
  plates: string | null
  creditLimit: number | null
  dueDays: number
  note: string | null
  isActive: boolean
}
export interface CreditSaleInput {
  clientId: string
  amount: number | null
  fuelId: string | null
  quantity: number | null
  plate: string | null
  note: string | null
  force: boolean
}
export const TERMINAL_KINDS = [
  'uzcard',
  'humo',
  'visa',
  'mastercard',
  'unionpay',
  'click',
  'payme',
  'uzum',
  'other',
] as const
export interface CreditPayInput {
  clientId: string
  amount: number
  method: 'cash' | 'terminal' | 'transfer'
  kind: (typeof TERMINAL_KINDS)[number] | null
  note: string | null
}

// ── Nosozliklar ─────────────────────────────────────────────────────────────

export const EQUIPMENT = [
  'pump',
  'tank',
  'compressor',
  'terminal',
  'camera',
  'electric',
  'building',
  'other',
] as const
export type Equipment = (typeof EQUIPMENT)[number]
export const FAULT_PRIORITIES = ['stop', 'normal', 'low'] as const
export type FaultPriority = (typeof FAULT_PRIORITIES)[number]
export const FAULT_STATUSES = ['open', 'work', 'done'] as const
export type FaultStatus = (typeof FAULT_STATUSES)[number]

export interface Fault {
  id: string
  title: string
  note: string | null
  equipment: Equipment
  pumpId: string | null
  pump: string | null
  tankId: string | null
  tank: string | null
  priority: FaultPriority
  status: FaultStatus
  createdAt: string
  by: string | null
  startedAt: string | null
  fixedAt: string | null
  fixedBy: string | null
  result: string | null
  cost: number | null
  inExpenses: boolean
}
export interface FaultsPanel {
  faults: Fault[]
  pumps: { id: string; name: string }[]
  tanks: { id: string; name: string }[]
}
export interface FaultInput {
  id: string | null
  title: string
  note: string | null
  equipment: Equipment
  pumpId: string | null
  tankId: string | null
  priority: FaultPriority
}
export interface FaultMove {
  id: string
  status: FaultStatus
  result: string | null
  cost: number | null
  method: 'cash' | 'card' | 'transfer'
}
