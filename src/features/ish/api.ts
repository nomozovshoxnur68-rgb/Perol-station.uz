import type { SupabaseClient } from '@supabase/supabase-js'
import { ensureAffected, requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import type { FuelUnit } from '@/lib/format'
import type { AppRole } from '@/types/database'
import {
  CHECK_KEYS,
  EQUIPMENT,
  FAULT_PRIORITIES,
  FAULT_STATUSES,
  PUMP_STATES,
  TASK_REPEATS,
  WORK_AREAS,
  type AreaState,
  type CheckState,
  type CreditClient,
  type CreditClientInput,
  type CreditEntry,
  type CreditPanel,
  type CreditPayInput,
  type CreditSaleInput,
  type DeviceGroup,
  type Fault,
  type FaultInput,
  type FaultMove,
  type FaultsPanel,
  type LiveFuel,
  type ModesPanel,
  type MyWork,
  type SetupState,
  type StaffTask,
  type StationLive,
  type TaskInput,
  type TaskRow,
  type TasksPanel,
  type WorkArea,
  type WorkMode,
} from './types'

/**
 * Ish tartibi bilan server o'rtasidagi so'rovlar.
 * Hisob-kitob (kim nima qildi, qarz, muddat, kassa) bazada — sayt faqat ko'rsatadi va yuboradi.
 */

function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

type Raw = Record<string, unknown>
const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const obj = (value: unknown): Raw =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {}
const pick = <T extends string>(options: readonly T[], value: unknown, fallback: T): T =>
  options.find((option) => option === value) ?? fallback
const ROLES = ['owner', 'manager', 'accountant', 'cashier', 'operator'] as const
const UNITS: readonly FuelUnit[] = ['m3', 'l', 'kg']

async function rpc(name: string, args: Raw = {}): Promise<unknown> {
  const { data, error } = await untyped().rpc(name, args)
  if (error) throw toAppError(error)
  return data
}

// ── Bosh sahifa ─────────────────────────────────────────────────────────────

function mapCheck(value: unknown): CheckState {
  const raw = obj(value)
  const extra = raw.stop ?? raw.critical ?? raw.late ?? raw.amount ?? null
  return {
    done: raw.done === true,
    count: toNumber(raw.count ?? raw.now ?? 0),
    total: toNullableNumber(raw.total),
    extra: extra === null ? null : toNumber(extra),
  }
}

export function mapTask(raw: Raw): StaffTask {
  const role = raw.role
  return {
    id: str(raw.id),
    title: str(raw.title),
    note: strOrNull(raw.note),
    role: ROLES.find((value) => value === role) ?? null,
    profileId: strOrNull(raw.profile_id),
    person: strOrNull(raw.person),
    repeat: pick(TASK_REPEATS, raw.repeat, 'once'),
    weekDay: toNullableNumber(raw.week_day),
    dueOn: str(raw.due_on),
    urgent: raw.urgent === true,
    isActive: raw.is_active !== false,
    doneAt: strOrNull(raw.done_at),
    doneBy: strOrNull(raw.done_by),
  }
}

function mapSetup(value: unknown): SetupState | null {
  if (!value || typeof value !== 'object') return null
  const raw = obj(value)
  return {
    taxId: raw.tax_id === true,
    address: raw.address === true,
    fuels: toNumber(raw.fuels),
    noPrice: toNumber(raw.no_price),
    pumps: toNumber(raw.pumps),
    tanks: toNumber(raw.tanks),
    employees: toNumber(raw.employees),
    unlinked: toNumber(raw.unlinked),
    accounts: toNumber(raw.accounts),
    deliveries: toNumber(raw.deliveries),
    sales: toNumber(raw.sales),
  }
}

const mode = (value: unknown): WorkMode => (value === 'auto' ? 'auto' : 'manual')

export function mapMyWork(value: unknown): MyWork {
  const raw = obj(value)
  const checks = obj(raw.checks)
  const employee = raw.employee ? obj(raw.employee) : null
  const shift = raw.shift ? obj(raw.shift) : null
  const modes = obj(raw.modes)
  return {
    day: str(raw.day),
    employee: employee
      ? { id: str(employee.id), name: str(employee.name), positionKey: str(employee.position_key) }
      : null,
    shift: shift
      ? {
          id: str(shift.id),
          status: shift.status === 'open' ? 'open' : 'scheduled',
          post: strOrNull(shift.post),
          openedAt: strOrNull(shift.opened_at),
          scheduledStart: strOrNull(shift.scheduled_start),
          scheduledEnd: strOrNull(shift.scheduled_end),
          breakMinutes: toNumber(shift.break_minutes),
          breakStartedAt: strOrNull(shift.break_started_at),
        }
      : null,
    checks: Object.fromEntries(
      CHECK_KEYS.filter((key) => key in checks).map((key) => [key, mapCheck(checks[key])]),
    ),
    tasks: list(raw.tasks).map(mapTask),
    modes: {
      pump_sales: mode(modes.pump_sales),
      terminal: mode(modes.terminal),
      shift_open: modes.shift_open === 'manual' ? 'manual' : 'auto',
      shift_close: mode(modes.shift_close),
      day_close: modes.day_close === 'manual' ? 'manual' : 'auto',
    },
    setup: mapSetup(raw.setup),
  }
}

export async function fetchMyWork(): Promise<MyWork> {
  return mapMyWork(await rpc('my_work'))
}

function mapFuel(raw: Raw): LiveFuel {
  return {
    id: str(raw.id),
    nameUz: str(raw.name_uz),
    nameRu: str(raw.name_ru) || str(raw.name_uz),
    unit: UNITS.find((unit) => unit === raw.unit) ?? 'm3',
    price: toNullableNumber(raw.price),
    colorSlot: toNumber(raw.color_slot ?? 1) || 1,
  }
}

export function mapStationLive(value: unknown): StationLive {
  const raw = obj(value)
  return {
    fuels: list(raw.fuels).map(mapFuel),
    pumps: list(raw.pumps).map((pump) => ({
      id: str(pump.id),
      name: str(pump.name),
      fuelId: str(pump.fuel_category_id),
      tankId: strOrNull(pump.tank_id),
      state: pick(PUMP_STATES, pump.state, 'manual'),
      pressure: toNullableNumber(pump.pressure),
      lastAt: strOrNull(pump.last_at),
      soldToday: toNumber(pump.sold_today),
    })),
    tanks: list(raw.tanks).map((tank) => ({
      id: str(tank.id),
      name: str(tank.name),
      fuelId: str(tank.fuel_category_id),
      shape: str(tank.shape),
      placement: tank.placement === 'under' ? ('under' as const) : ('above' as const),
      percent: toNullableNumber(tank.percent),
      volume: toNullableNumber(tank.volume),
      capacity: toNullableNumber(tank.capacity),
      low: toNumber(tank.low ?? 15),
      lastAt: strOrNull(tank.last_at),
    })),
  }
}

export async function fetchStationLive(): Promise<StationLive> {
  return mapStationLive(await rpc('station_live'))
}

export async function markTask(input: { id: string; done: boolean }): Promise<void> {
  await rpc('task_mark', { p_task: input.id, p_done: input.done })
}

// ── Vazifalar ───────────────────────────────────────────────────────────────

export async function fetchTasksPanel(): Promise<TasksPanel> {
  const raw = obj(await rpc('tasks_panel'))
  return {
    today: str(raw.today),
    tasks: list(raw.tasks).map((row): TaskRow => ({
      ...mapTask(row),
      dueToday: row.due_today === true,
      doneWeek: toNumber(row.done_week),
    })),
    people: list(raw.people).map((row) => ({
      id: str(row.id),
      name: str(row.name),
      role: str(row.role) as AppRole,
    })),
  }
}

export async function saveTask(input: TaskInput): Promise<void> {
  const row = {
    title: input.title.trim(),
    note: input.note?.trim() || null,
    role: input.profileId ? null : input.role,
    profile_id: input.profileId,
    repeat: input.repeat,
    week_day: input.repeat === 'week' ? input.weekDay : null,
    due_on: input.dueOn,
    urgent: input.urgent,
    is_active: input.isActive,
  }
  if (!input.id) {
    // Ruxsat bo'lmasa, bazaning o'zi xato qaytaradi (RLS)
    const { error } = await untyped().from('staff_tasks').insert(row)
    if (error) throw toAppError(error)
    return
  }
  const { data, error } = await untyped()
    .from('staff_tasks')
    .update(row)
    .eq('id', input.id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function deleteTask(id: string): Promise<void> {
  const { data, error } = await untyped().from('staff_tasks').delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

// ── Avtomatika ──────────────────────────────────────────────────────────────

function mapDevices(value: unknown): DeviceGroup {
  const raw = obj(value)
  return {
    total: toNumber(raw.total),
    linked: toNumber(raw.linked),
    live: toNumber(raw.live),
    lastAt: strOrNull(raw.last_at),
  }
}

export function mapModesPanel(value: unknown): ModesPanel {
  const raw = obj(value)
  const areas = obj(raw.areas)
  const devices = obj(raw.devices)
  const rules = obj(raw.rules)
  const ai = obj(raw.ai)
  return {
    canEdit: raw.can_edit === true,
    areas: Object.fromEntries(
      WORK_AREAS.map((area) => {
        const item = obj(areas[area])
        const state: AreaState = {
          mode: mode(item.mode),
          since: strOrNull(item.since),
          lastRunAt: strOrNull(item.last_run_at),
          lastCount: toNumber(item.last_count ?? 0),
        }
        if (area === 'refills') {
          state.auto = toNumber(item.auto ?? 0)
          state.total = toNumber(item.total ?? 0)
        }
        return [area, state]
      }),
    ) as Record<WorkArea, AreaState>,
    devices: {
      pumps: mapDevices(devices.pumps),
      tanks: mapDevices(devices.tanks),
      terminals: mapDevices(devices.terminals),
      cameras: mapDevices(devices.cameras),
    },
    rules: { total: toNumber(rules.total), auto: toNumber(rules.auto) },
    ai: { alerts: toNumber(ai.alerts), lastSummary: strOrNull(ai.last_summary) },
  }
}

export async function fetchModesPanel(): Promise<ModesPanel> {
  return mapModesPanel(await rpc('work_modes_panel'))
}

export async function setWorkMode(input: { area: WorkArea; mode: WorkMode }): Promise<void> {
  await rpc('work_mode_set', { p_area: input.area, p_mode: input.mode })
}

// ── Nasiya ──────────────────────────────────────────────────────────────────

function mapClient(raw: Raw): CreditClient {
  return {
    id: str(raw.id),
    name: str(raw.name),
    kind: raw.kind === 'company' ? 'company' : 'person',
    phone: strOrNull(raw.phone),
    taxId: strOrNull(raw.tax_id),
    plates: strOrNull(raw.plates),
    creditLimit: toNullableNumber(raw.credit_limit),
    dueDays: toNumber(raw.due_days ?? 30),
    note: strOrNull(raw.note),
    isActive: raw.is_active !== false,
    taken: toNumber(raw.taken),
    paid: toNumber(raw.paid),
    balance: toNumber(raw.balance),
    overdue: toNumber(raw.overdue),
    overdueSince: strOrNull(raw.overdue_since),
    lastAt: strOrNull(raw.last_at),
  }
}

export async function fetchCreditPanel(): Promise<CreditPanel> {
  const raw = obj(await rpc('credit_panel'))
  return {
    today: str(raw.today),
    givenToday:
      raw.given_today === null || raw.given_today === undefined ? null : toNumber(raw.given_today),
    backToday:
      raw.back_today === null || raw.back_today === undefined ? null : toNumber(raw.back_today),
    clients: list(raw.clients).map(mapClient),
    fuels: list(raw.fuels).map(mapFuel),
  }
}

export async function fetchCreditHistory(clientId: string): Promise<CreditEntry[]> {
  return list(await rpc('credit_history', { p_client: clientId })).map((row) => ({
    id: str(row.id),
    type: row.type === 'payment' ? 'payment' : 'sale',
    amount: toNumber(row.amount),
    fuelId: strOrNull(row.fuel_category_id),
    quantity: toNullableNumber(row.quantity),
    unitPrice: toNullableNumber(row.unit_price),
    plate: strOrNull(row.plate),
    dueOn: strOrNull(row.due_on),
    method:
      row.method === 'cash' || row.method === 'terminal' || row.method === 'transfer'
        ? row.method
        : null,
    note: strOrNull(row.note),
    happenedAt: str(row.happened_at),
    by: strOrNull(row.by),
    cancelledAt: strOrNull(row.cancelled_at),
    cancelReason: strOrNull(row.cancel_reason),
  }))
}

export async function saveCreditClient(input: CreditClientInput): Promise<void> {
  const row = {
    name: input.name.trim(),
    kind: input.kind,
    phone: input.phone?.trim() || null,
    tax_id: input.kind === 'company' ? input.taxId?.trim() || null : null,
    plates: input.plates?.trim() || null,
    credit_limit: input.creditLimit,
    due_days: input.dueDays,
    note: input.note?.trim() || null,
    is_active: input.isActive,
  }
  if (!input.id) {
    // Ruxsat bo'lmasa, bazaning o'zi xato qaytaradi (RLS)
    const { error } = await untyped().from('credit_clients').insert(row)
    if (error) throw toAppError(error)
    return
  }
  const { data, error } = await untyped()
    .from('credit_clients')
    .update(row)
    .eq('id', input.id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function deleteCreditClient(id: string): Promise<void> {
  const { data, error } = await untyped().from('credit_clients').delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function creditSell(input: CreditSaleInput): Promise<void> {
  await rpc('credit_sell', {
    p_client: input.clientId,
    p_amount: input.amount,
    p_fuel: input.fuelId,
    p_quantity: input.quantity,
    p_plate: input.plate?.trim() || null,
    p_note: input.note?.trim() || null,
    p_force: input.force,
  })
}

export async function creditPay(input: CreditPayInput): Promise<void> {
  await rpc('credit_pay', {
    p_client: input.clientId,
    p_amount: input.amount,
    p_method: input.method,
    p_kind: input.method === 'terminal' ? input.kind : null,
    p_note: input.note?.trim() || null,
  })
}

export async function creditCancel(input: { id: string; reason: string }): Promise<void> {
  await rpc('credit_cancel', { p_entry: input.id, p_reason: input.reason.trim() })
}

// ── Nosozliklar ─────────────────────────────────────────────────────────────

export async function fetchFaults(): Promise<FaultsPanel> {
  const raw = obj(await rpc('faults_panel'))
  const named = (row: Raw) => ({ id: str(row.id), name: str(row.name) })
  return {
    faults: list(raw.faults).map((row): Fault => ({
      id: str(row.id),
      title: str(row.title),
      note: strOrNull(row.note),
      equipment: pick(EQUIPMENT, row.equipment, 'other'),
      pumpId: strOrNull(row.pump_id),
      pump: strOrNull(row.pump),
      tankId: strOrNull(row.tank_id),
      tank: strOrNull(row.tank),
      priority: pick(FAULT_PRIORITIES, row.priority, 'normal'),
      status: pick(FAULT_STATUSES, row.status, 'open'),
      createdAt: str(row.created_at),
      by: strOrNull(row.by),
      startedAt: strOrNull(row.started_at),
      fixedAt: strOrNull(row.fixed_at),
      fixedBy: strOrNull(row.fixed_by),
      result: strOrNull(row.result),
      cost: toNullableNumber(row.cost),
      inExpenses: row.in_expenses === true,
    })),
    pumps: list(raw.pumps).map(named),
    tanks: list(raw.tanks).map(named),
  }
}

export async function saveFault(input: FaultInput): Promise<void> {
  const row = {
    title: input.title.trim(),
    note: input.note?.trim() || null,
    equipment: input.equipment,
    pump_id: input.equipment === 'pump' ? input.pumpId : null,
    tank_id: input.equipment === 'tank' ? input.tankId : null,
    priority: input.priority,
  }
  if (!input.id) {
    // Ruxsat bo'lmasa, bazaning o'zi xato qaytaradi (RLS)
    const { error } = await untyped().from('faults').insert(row)
    if (error) throw toAppError(error)
    return
  }
  const { data, error } = await untyped().from('faults').update(row).eq('id', input.id).select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function deleteFault(id: string): Promise<void> {
  const { data, error } = await untyped().from('faults').delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function moveFault(input: FaultMove): Promise<void> {
  await rpc('fault_move', {
    p_id: input.id,
    p_status: input.status,
    p_result: input.result?.trim() || null,
    p_cost: input.cost,
    p_method: input.method,
  })
}
