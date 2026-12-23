import type { SupabaseClient } from '@supabase/supabase-js'
import { runAiTask, type AiTaskResult } from '@/lib/ai-task'
import { ensureAffected, requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import { voidRecord } from '@/lib/void'
import {
  ACTIVITIES,
  CHECK_KINDS,
  DOC_TYPES,
  PAY_ITEM_KINDS,
  POSITIONS,
  POSTS,
  CARS_SOURCES,
  RATE_KINDS,
  type Account,
  type Activity,
  type AttendanceFix,
  type CameraWatch,
  type CheckSeverity,
  type Employee,
  type EmployeeInput,
  type EmployeePersonal,
  type PayAiReport,
  type PayAiText,
  type PayCheck,
  type PayChecks,
  type PayDay,
  type PayDetail,
  type PayItemKind,
  type PayRate,
  type PayRow,
  type Payroll,
  type PlanItem,
  type Position,
  type Post,
  type RateInput,
  type RateKind,
  type Shift,
  type ShiftBoard,
  type ShiftEdit,
  type ShiftReport,
  type ShiftReportText,
  type ShiftState,
  type ShiftTemplate,
  type Tabel,
  type TabelCell,
  type TabelRow,
  type TabelState,
  type TimeSource,
  type WorkLog,
} from './types'

/**
 * Xodimlar, oylik va smenalar — server bilan ishlash.
 *
 * Himoya bazada (supabase/migrations/20261219120000_jamoa_moliya.sql): hujjatlarni faqat
 * xodimlarni tahrirlaydigan, oylik yuritadigan odam va xodimning o'zi ko'radi; oylik — "payroll"
 * ruxsati bilan; ish jurnalini rahbar va xodimning o'zi ko'radi.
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

const position = (value: unknown): Position => pick(POSITIONS, value, 'other')
const post = (value: unknown): Post => pick(POSTS, value, 'other')
const activity = (value: unknown): Activity => pick(ACTIVITIES, value, 'other')

// ── Xodimlar ────────────────────────────────────────────────────────────────

function mapPersonal(row: Raw): EmployeePersonal {
  return {
    birthDate: strOrNull(row.birth_date),
    docType: pick(DOC_TYPES, row.doc_type, 'id_card'),
    docNumber: strOrNull(row.doc_number),
    docIssuedOn: strOrNull(row.doc_issued_on),
    docExpiresOn: strOrNull(row.doc_expires_on),
    docIssuedBy: strOrNull(row.doc_issued_by),
    pinfl: strOrNull(row.pinfl),
    address: strOrNull(row.address),
    emergencyName: strOrNull(row.emergency_name),
    emergencyPhone: strOrNull(row.emergency_phone),
  }
}

export async function fetchEmployees(): Promise<Employee[]> {
  const [employees, personal] = await Promise.all([
    untyped()
      .from('employees')
      .select(
        'id, full_name, position_key, job_title, phone, profile_id, hired_on, left_on, camera_notice_on, is_active, notes',
      )
      .order('full_name'),
    // Ruxsati yo'q odamga baza bo'sh ro'yxat (yoki faqat o'zinikini) qaytaradi
    untyped().from('employee_private').select('*'),
  ])
  if (employees.error) throw toAppError(employees.error)
  if (personal.error) throw toAppError(personal.error)
  const documents = new Map(
    list(personal.data).map((row) => [str(row.employee_id), mapPersonal(row)]),
  )
  return list(employees.data).map((row) => ({
    id: str(row.id),
    fullName: str(row.full_name),
    position: position(row.position_key),
    jobTitle: strOrNull(row.job_title),
    phone: strOrNull(row.phone),
    profileId: strOrNull(row.profile_id),
    hiredOn: strOrNull(row.hired_on),
    leftOn: strOrNull(row.left_on),
    cameraNoticeOn: strOrNull(row.camera_notice_on),
    isActive: row.is_active === true,
    notes: strOrNull(row.notes),
    personal: documents.get(str(row.id)) ?? null,
  }))
}

/** Xodim → rasm (data URL) */
export async function fetchPhotos(): Promise<Record<string, string>> {
  const { data, error } = await untyped().from('employee_photos').select('employee_id, image')
  if (error) throw toAppError(error)
  return Object.fromEntries(list(data).map((row) => [str(row.employee_id), str(row.image)]))
}

/** Karta, hujjat, rasm va stavka — bitta amalda (biri o'tmasa, hech biri saqlanmaydi) */
export async function saveEmployee(input: EmployeeInput): Promise<void> {
  const { card, personal, rate, photo } = input
  const { error } = await untyped().rpc('employee_save', {
    p_id: input.id,
    p_card: {
      full_name: card.fullName,
      position_key: card.position,
      job_title: card.jobTitle,
      phone: card.phone,
      profile_id: card.profileId,
      hired_on: card.hiredOn,
      left_on: card.leftOn,
      camera_notice_on: card.cameraNoticeOn,
      is_active: card.isActive,
      notes: card.notes,
    },
    p_private: personal && {
      birth_date: personal.birthDate,
      doc_type: personal.docType,
      doc_number: personal.docNumber,
      doc_issued_on: personal.docIssuedOn,
      doc_expires_on: personal.docExpiresOn,
      doc_issued_by: personal.docIssuedBy,
      pinfl: personal.pinfl,
      address: personal.address,
      emergency_name: personal.emergencyName,
      emergency_phone: personal.emergencyPhone,
    },
    // '' — rasm o'chiriladi, null — tegilmaydi
    p_photo: photo === undefined ? null : (photo ?? ''),
    p_rate: rate && rateValues(rate),
  })
  if (error) throw toAppError(error)
}

async function removeRow(table: string, id: string): Promise<void> {
  const { data, error } = await untyped().from(table).delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export const deleteEmployee = (id: string) => removeRow('employees', id)

/** Xodimga bog'lash uchun akkauntlar (faqat shu zapravkaniki) */
export async function fetchAccounts(stationId: string | null): Promise<Account[]> {
  const { data, error } = await untyped().from('profiles').select('*').order('full_name')
  if (error) throw toAppError(error)
  return list(data)
    .filter((row) => !stationId || row.station_id === stationId)
    .map((row) => ({ id: str(row.id), name: str(row.full_name), email: strOrNull(row.email) }))
}

// ── Oylik ───────────────────────────────────────────────────────────────────

const rateValues = (rate: RateInput) => ({
  starts_on: rate.startsOn,
  kind: rate.kind,
  amount: rate.amount,
  sales_percent: rate.salesPercent,
  overtime_rate: rate.overtimeRate > 0 ? rate.overtimeRate : null,
  ...(rate.kind === 'month' && rate.workDays ? { work_days: rate.workDays } : {}),
  note: rate.note,
})

const method = (value: unknown) => pick(['cash', 'card', 'transfer'] as const, value, 'cash')

/** Baza xizmat ma'lumotini kalit (xodim yoki smena) bo'yicha alohida qaytaradi */
const mapService = (service: Raw, id: string) => {
  const item = service[id] ? obj(service[id]) : null
  const source = CARS_SOURCES.find((value) => value === item?.source) ?? null
  return { cars: source ? toNumber(item?.cars) : null, carsSource: source }
}

export function mapPayRow(row: Raw, service: Raw = {}): PayRow {
  const rate = row.rate ? obj(row.rate) : null
  return {
    employeeId: str(row.employee_id),
    fullName: str(row.full_name),
    position: position(row.position_key),
    jobTitle: strOrNull(row.job_title),
    isActive: row.is_active === true,
    mine: row.mine === true,
    rate: rate && {
      kind: pick(RATE_KINDS, rate.kind, 'month'),
      amount: toNumber(rate.amount),
      salesPercent: toNumber(rate.sales_percent),
      overtimeRate: toNumber(rate.overtime_rate),
      workDays: toNullableNumber(rate.work_days),
      startsOn: str(rate.starts_on),
    },
    shifts: toNumber(row.shifts),
    days: toNumber(row.days),
    hours: toNumber(row.hours),
    late: toNumber(row.late),
    missed: toNumber(row.missed),
    missedDays: toNumber(row.missed_days ?? 0),
    absence: toNumber(row.absence ?? 0),
    ...mapService(service, str(row.employee_id)),
    planShifts: toNumber(row.plan_shifts),
    planHours: toNumber(row.plan_hours),
    planPay: toNumber(row.plan_pay),
    // Eski baza (forecast yo'q) — oy oxirigacha hisoblangan summa
    forecast: row.forecast === undefined ? toNumber(row.total_full) : toNumber(row.forecast),
    overtimeHours: toNumber(row.overtime_hours),
    overtimePay: toNumber(row.overtime_pay),
    openShifts: toNumber(row.open_shifts),
    monthNow: toNumber(row.month_now),
    monthFull: toNumber(row.month_full),
    shiftPay: toNumber(row.shift_pay),
    baseNow: toNumber(row.base_now),
    baseFull: toNumber(row.base_full),
    sales: toNumber(row.sales),
    percent: toNumber(row.percent),
    bonus: toNumber(row.bonus),
    allowance: toNumber(row.allowance),
    fine: toNumber(row.fine),
    totalNow: toNumber(row.total_now),
    totalFull: toNumber(row.total_full),
    paid: toNumber(row.paid),
    leftNow: toNumber(row.left_now),
    leftFull: toNumber(row.left_full),
    items: list(row.items).map((item) => ({
      id: str(item.id),
      kind: pick(PAY_ITEM_KINDS, item.kind, 'bonus'),
      amount: toNumber(item.amount),
      note: str(item.note),
      createdAt: str(item.created_at),
    })),
    payments: list(row.payments).map((item) => ({
      id: str(item.id),
      amount: toNumber(item.amount),
      method: method(item.payment_method),
      at: str(item.spent_at),
      note: strOrNull(item.description),
    })),
  }
}

export async function fetchPayroll(month: string): Promise<Payroll> {
  const { data, error } = await untyped().rpc('payroll_month', { p_month: month })
  if (error) throw toAppError(error)
  const row = obj(data)
  const service = obj(row.service ?? {})
  const budget = row.budget ? obj(row.budget) : null
  return {
    month: str(row.month),
    today: str(row.today),
    all: row.all === true,
    budget: budget && {
      amount: toNumber(budget.amount),
      note: strOrNull(budget.note),
      by: strOrNull(budget.by),
      updatedAt: str(budget.updated_at),
    },
    budgetPrev: toNullableNumber(row.budget_prev),
    rows: list(row.rows).map((item) => mapPayRow(item, service)),
  }
}

export async function paySalary(input: {
  employeeId: string
  month: string
  amount: number
  method: string
  note: string | null
}): Promise<void> {
  const { error } = await untyped().rpc('payroll_pay', {
    p_employee: input.employeeId,
    p_month: input.month,
    p_amount: input.amount,
    p_method: input.method,
    p_note: input.note,
  })
  if (error) throw toAppError(error)
}

/**
 * Noto'g'ri yozilgan to'lov sabab bilan bekor qilinadi (o'chirilmaydi): xarajatlar
 * ro'yxatida "bekor qilingan" bo'lib qoladi va hisobga kirmaydi
 */
export const deletePayment = (id: string, reason: string) => voidRecord('expenses', id, reason)

/** Oylikka ajratilgan pul (0 — belgilangan summa olib tashlanadi) */
export async function saveBudget(input: {
  month: string
  amount: number
  note: string | null
}): Promise<void> {
  const { error } = await untyped().rpc('payroll_budget_save', {
    p_month: input.month,
    p_amount: input.amount,
    p_note: input.note,
  })
  if (error) throw toAppError(error)
}

export async function addPayItem(input: {
  employeeId: string
  month: string
  kind: PayItemKind
  amount: number
  note: string
}): Promise<void> {
  const { error } = await untyped().from('pay_items').insert({
    employee_id: input.employeeId,
    month: input.month,
    kind: input.kind,
    amount: input.amount,
    note: input.note,
  })
  if (error) throw toAppError(error)
}
export const deletePayItem = (id: string) => removeRow('pay_items', id)

export async function fetchRates(employeeId: string): Promise<PayRate[]> {
  const { data, error } = await untyped()
    .from('pay_rates')
    .select('id, starts_on, kind, amount, sales_percent, overtime_rate, work_days, note')
    .eq('employee_id', employeeId)
    .order('starts_on', { ascending: false })
  if (error) throw toAppError(error)
  return list(data).map((row) => ({
    id: str(row.id),
    startsOn: str(row.starts_on),
    kind: pick(RATE_KINDS, row.kind, 'month'),
    amount: toNumber(row.amount),
    salesPercent: toNumber(row.sales_percent),
    overtimeRate: toNumber(row.overtime_rate),
    workDays: toNullableNumber(row.work_days),
    note: strOrNull(row.note),
  }))
}

export async function addRate(employeeId: string, rate: RateInput): Promise<void> {
  const { error } = await untyped()
    .from('pay_rates')
    .insert({ employee_id: employeeId, ...rateValues(rate) })
  if (error) throw toAppError(error)
}
export const deleteRate = (id: string) => removeRow('pay_rates', id)

// ── Smenalar ────────────────────────────────────────────────────────────────

const STATES: readonly ShiftState[] = ['planned', 'late', 'now', 'done', 'absent', 'cancelled']
const timeSource = (value: unknown): TimeSource | null =>
  value === 'self' || value === 'manager' || value === 'auto' || value === 'camera' ? value : null

export function mapShift(row: Raw, service: Raw = {}): Shift {
  return {
    id: str(row.id),
    employeeId: str(row.employee_id),
    employee: str(row.employee),
    position: position(row.position_key),
    jobTitle: strOrNull(row.job_title),
    mine: row.mine === true,
    post: post(row.post),
    templateId: strOrNull(row.template_id),
    scheduledStart: strOrNull(row.scheduled_start),
    scheduledEnd: strOrNull(row.scheduled_end),
    openedAt: strOrNull(row.opened_at),
    closedAt: strOrNull(row.closed_at),
    notes: strOrNull(row.notes),
    state: pick(STATES, row.state, 'planned'),
    lateMinutes: toNullableNumber(row.late_minutes),
    earlyMinutes: toNullableNumber(row.early_minutes),
    hours: toNullableNumber(row.hours),
    plannedHours: toNullableNumber(row.planned_hours),
    overtimeHours: toNullableNumber(row.overtime_hours),
    breakMinutes: toNumber(row.break_minutes),
    breakStartedAt: strOrNull(row.break_started_at),
    openSource: timeSource(row.open_source),
    closeSource: timeSource(row.close_source),
    fixedAt: strOrNull(row.fixed_at),
    fixedBy: strOrNull(row.fixed_by),
    fixReason: strOrNull(row.fix_reason),
    salesCount: toNumber(row.sales_count),
    salesAmount: toNumber(row.sales_amount),
    incomeAmount: toNumber(row.income_amount),
    ...mapService(service, str(row.id)),
    work: Array.isArray(row.work)
      ? list(row.work).map((item) => ({
          activity: activity(item.activity),
          minutes: toNumber(item.minutes),
        }))
      : null,
    hasReport: row.has_report === true,
  }
}

export async function fetchShiftBoard(from: string, to: string): Promise<ShiftBoard> {
  const { data, error } = await untyped().rpc('shift_board', { p_from: from, p_to: to })
  if (error) throw toAppError(error)
  const row = obj(data)
  const me = row.me ? obj(row.me) : null
  const service = obj(row.service ?? {})
  return {
    me: me && {
      id: str(me.id),
      fullName: str(me.full_name),
      position: position(me.position_key),
      cameraNoticeOn: strOrNull(me.camera_notice_on),
      openShift: strOrNull(me.open_shift),
    },
    shifts: list(row.shifts).map((item) => mapShift(item, service)),
    templates: list(row.templates).map((item) => ({
      id: str(item.id),
      name: str(item.name),
      startsAt: str(item.starts_at),
      endsAt: str(item.ends_at),
      colorSlot: toNumber(item.color_slot),
      sortOrder: toNumber(item.sort_order),
      isActive: item.is_active === true,
    })),
    cameras: list(row.cameras).map((item) => ({
      id: str(item.id),
      name: str(item.name),
      post: post(item.post),
      every: toNumber(item.every),
      connected: item.connected === true,
      lastSeenAt: strOrNull(item.last_seen_at),
      lastWorkAt: strOrNull(item.last_work_at),
    })),
  }
}

export async function planShifts(
  items: readonly PlanItem[],
): Promise<{ added: number; skipped: number }> {
  const { data, error } = await untyped().rpc('shift_plan', {
    p_items: items.map((item) => ({
      employee_id: item.employeeId,
      template_id: item.templateId,
      post: item.post,
      start: item.start,
      end: item.end,
    })),
  })
  if (error) throw toAppError(error)
  const row = obj(data)
  return { added: toNumber(row.added), skipped: toNumber(row.skipped) }
}

/** employeeId bo'sh — odam o'z smenasini boshlaydi */
export async function startShift(input: {
  employeeId: string | null
  post: Post | null
}): Promise<void> {
  const { error } = await untyped().rpc('shift_start', {
    p_employee: input.employeeId,
    p_post: input.post,
  })
  if (error) throw toAppError(error)
}

export async function finishShift(input: { id: string; note: string | null }): Promise<void> {
  const { error } = await untyped().rpc('shift_finish', { p_shift: input.id, p_note: input.note })
  if (error) throw toAppError(error)
}

export async function updateShift(id: string, input: ShiftEdit): Promise<void> {
  const { data, error } = await untyped()
    .from('shifts')
    .update({
      post: input.post,
      scheduled_start: input.scheduledStart,
      scheduled_end: input.scheduledEnd,
      notes: input.notes,
    })
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function cancelShift(id: string): Promise<void> {
  const { data, error } = await untyped()
    .from('shifts')
    .update({ status: 'cancelled' })
    .eq('id', id)
    .eq('status', 'scheduled')
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}
export const deleteShift = (id: string) => removeRow('shifts', id)

export async function saveTemplate(id: string | null, input: Omit<ShiftTemplate, 'id'>) {
  const values = {
    name: input.name,
    starts_at: input.startsAt,
    ends_at: input.endsAt,
    color_slot: input.colorSlot,
    sort_order: input.sortOrder,
    is_active: input.isActive,
  }
  if (id === null) {
    const { error } = await untyped().from('shift_templates').insert(values)
    if (error) throw toAppError(error)
    return
  }
  const { data, error } = await untyped()
    .from('shift_templates')
    .update(values)
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}
export const deleteTemplate = (id: string) => removeRow('shift_templates', id)

// ── Ish jurnali (AI kamera) ─────────────────────────────────────────────────

/** Bitta smenaning yoki bitta oraliqning yozuvlari (yangilari birinchi) */
export async function fetchWorkLogs(
  filter: { shiftId: string } | { start: string; end: string },
): Promise<WorkLog[]> {
  const base = untyped()
    .from('work_logs')
    .select(
      'id, shift_id, camera_id, post, source, activity, people, confidence, started_at, ended_at, frames, note_uz, note_ru',
    )
  // Kameralarni ko'rishga ruxsat bo'lmasa, nomsiz chiqadi
  const cameras = untyped().from('cameras').select('id, name')
  const logs = (
    'shiftId' in filter
      ? base.eq('shift_id', filter.shiftId)
      : base.gte('started_at', filter.start).lt('started_at', filter.end)
  )
    .order('started_at', { ascending: false })
    .limit(500)
  const [{ data, error }, names] = await Promise.all([logs, cameras])
  if (error) throw toAppError(error)
  const nameOf = new Map(list(names.data).map((row) => [str(row.id), str(row.name)]))
  return list(data).map((row) => ({
    id: str(row.id),
    shiftId: strOrNull(row.shift_id),
    cameraId: strOrNull(row.camera_id),
    cameraName: nameOf.get(str(row.camera_id)) ?? null,
    post: post(row.post),
    source: row.source === 'manual' ? 'manual' : 'camera',
    activity: activity(row.activity),
    people: toNullableNumber(row.people),
    confidence: toNullableNumber(row.confidence),
    startedAt: str(row.started_at),
    endedAt: str(row.ended_at),
    frames: toNumber(row.frames),
    note:
      str(row.note_uz) || str(row.note_ru)
        ? { uz: str(row.note_uz) || str(row.note_ru), ru: str(row.note_ru) || str(row.note_uz) }
        : null,
  }))
}

export const deleteWorkLog = (id: string) => removeRow('work_logs', id)

export async function addWorkNote(input: {
  shiftId: string
  text: string
  activity: Activity
}): Promise<void> {
  const { error } = await untyped().rpc('work_note_add', {
    p_shift: input.shiftId,
    p_text: input.text,
    p_activity: input.activity,
  })
  if (error) throw toAppError(error)
}

export async function fetchShiftReport(shiftId: string): Promise<ShiftReport | null> {
  const { data, error } = await untyped()
    .from('shift_reports')
    .select('content, created_at')
    .eq('shift_id', shiftId)
    .maybeSingle()
  if (error) throw toAppError(error)
  if (!data) return null
  const content = obj((data as Raw).content)
  const text = (value: unknown): ShiftReportText => {
    const row = obj(value)
    const lines = (items: unknown) => (Array.isArray(items) ? items.map(str).filter(Boolean) : [])
    return {
      title: str(row.title),
      summary: str(row.summary),
      done: lines(row.done),
      attention: lines(row.attention),
    }
  }
  return {
    uz: text(content.uz),
    ru: text(content.ru),
    createdAt: str((data as Raw).created_at),
  }
}

/** Claude smena hisobotini yozadi (/api/ai?task=shift) */
export const writeShiftReport = (shiftId: string): Promise<AiTaskResult<unknown>> =>
  runAiTask('shift', { shift: shiftId })

export async function fetchCameraWatch(): Promise<CameraWatch[]> {
  const { data, error } = await untyped()
    .from('cameras')
    .select('id, name, watch_post, watch_every, is_active')
    .order('name')
  if (error) throw toAppError(error)
  return list(data).map((row) => ({
    id: str(row.id),
    name: str(row.name),
    post: row.watch_post ? post(row.watch_post) : null,
    every: toNumber(row.watch_every),
    isActive: row.is_active === true,
  }))
}

export async function saveCameraWatch(input: {
  id: string
  post: Post | null
  every: number
}): Promise<void> {
  const { data, error } = await untyped()
    .from('cameras')
    .update({ watch_post: input.post, watch_every: input.every })
    .eq('id', input.id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

// ── Davomat: tanaffus va rahbar tuzatishi ──────────────────────────────────

/** Tanaffus: on = true — boshlandi, false — tugadi */
export async function shiftBreak(input: { id: string; on: boolean }): Promise<void> {
  const { error } = await untyped().rpc('shift_break', { p_shift: input.id, p_on: input.on })
  if (error) throw toAppError(error)
}

/** Kelish-ketish vaqtini sabab bilan tuzatish yoki yozilmagan ishni qo'shish */
export async function fixAttendance(input: AttendanceFix): Promise<string> {
  const { data, error } = await untyped().rpc('shift_fix', {
    p_shift: input.shiftId,
    p_opened: input.openedAt,
    p_closed: input.closedAt,
    p_break: input.breakMinutes,
    p_reason: input.reason,
    p_employee: input.employeeId,
  })
  if (error) throw toAppError(error)
  return str(data)
}

// ── Oylik paneli ────────────────────────────────────────────────────────────

const rateKind = (value: unknown): RateKind | null =>
  RATE_KINDS.find((kind) => kind === value) ?? null

export function mapPayDetail(raw: unknown): PayDetail {
  const row = obj(raw)
  const pay = row.pay ? obj(row.pay) : null
  return {
    month: str(row.month),
    today: str(row.today),
    employeeId: str(row.employee_id),
    fullName: str(row.full_name),
    position: position(row.position_key),
    jobTitle: strOrNull(row.job_title),
    hiredOn: strOrNull(row.hired_on),
    leftOn: strOrNull(row.left_on),
    pay: pay
      ? mapPayRow({
          ...pay,
          full_name: row.full_name,
          position_key: row.position_key,
          job_title: row.job_title,
          is_active: true,
        })
      : null,
    rates: list(row.rates).map((item) => ({
      id: str(item.id),
      startsOn: str(item.starts_on),
      kind: rateKind(item.kind) ?? 'month',
      amount: toNumber(item.amount),
      salesPercent: toNumber(item.sales_percent),
      overtimeRate: toNumber(item.overtime_rate),
      workDays: toNullableNumber(item.work_days),
      note: strOrNull(item.note),
    })),
    days: list(row.rows).map((item): PayDay => ({
      shiftId: str(item.shift_id),
      day: str(item.day),
      openedAt: str(item.opened_at),
      closedAt: str(item.closed_at),
      scheduledStart: strOrNull(item.scheduled_start),
      scheduledEnd: strOrNull(item.scheduled_end),
      breakMinutes: toNumber(item.break_minutes),
      hours: toNumber(item.hours),
      planned: toNullableNumber(item.planned),
      overtime: toNumber(item.overtime),
      kind: rateKind(item.kind),
      amount: toNullableNumber(item.amount),
      overtimeRate: toNullableNumber(item.overtime_rate),
      pay: toNumber(item.pay),
      overtimePay: toNumber(item.overtime_pay),
      lateMinutes: toNullableNumber(item.late_minutes),
      earlyMinutes: toNullableNumber(item.early_minutes),
      fixed: item.fixed === true,
      fixReason: strOrNull(item.fix_reason),
      openSource: timeSource(item.open_source),
      closeSource: timeSource(item.close_source),
    })),
    open: list(row.open).map((item) => ({
      id: str(item.id),
      openedAt: str(item.opened_at),
      hours: toNumber(item.hours),
    })),
  }
}

export async function fetchPayDetail(employeeId: string, month: string): Promise<PayDetail> {
  const { data, error } = await untyped().rpc('payroll_detail', {
    p_employee: employeeId,
    p_month: month,
  })
  if (error) throw toAppError(error)
  return mapPayDetail(data)
}

const TABEL_STATES: readonly TabelState[] = ['work', 'open', 'absent', 'plan']

export function mapTabel(raw: unknown): Tabel {
  const row = obj(raw)
  return {
    month: str(row.month),
    today: str(row.today),
    days: toNumber(row.days),
    all: row.all === true,
    rows: list(row.rows).map((item): TabelRow => {
      const totals = obj(item.totals)
      const cells: Record<number, TabelCell> = {}
      for (const [day, value] of Object.entries(obj(item.cells))) {
        const cell = obj(value)
        cells[Number(day)] = {
          state: TABEL_STATES.find((state) => state === cell.s) ?? null,
          hours: toNullableNumber(cell.h),
          planned: toNullableNumber(cell.p),
          late: toNullableNumber(cell.late),
          early: toNullableNumber(cell.early),
          fixed: cell.fixed === true,
          count: toNumber(cell.n),
          shiftId: strOrNull(cell.id),
        }
      }
      return {
        employeeId: str(item.employee_id),
        fullName: str(item.full_name),
        position: position(item.position_key),
        jobTitle: strOrNull(item.job_title),
        isActive: item.is_active === true,
        mine: item.mine === true,
        cells,
        totals: {
          days: toNumber(totals.days),
          hours: toNumber(totals.hours),
          planned: toNumber(totals.planned),
          late: toNumber(totals.late),
          lateMinutes: toNumber(totals.late_minutes),
          early: toNumber(totals.early),
          absent: toNumber(totals.absent),
          open: toNumber(totals.open),
        },
      }
    }),
  }
}

export async function fetchTabel(month: string): Promise<Tabel> {
  const { data, error } = await untyped().rpc('attendance_month', { p_month: month })
  if (error) throw toAppError(error)
  return mapTabel(data)
}

const SEVERITIES: readonly CheckSeverity[] = ['critical', 'warn', 'info']

export function mapPayChecks(raw: unknown): PayChecks {
  const row = obj(raw)
  const counts = obj(row.counts)
  const checked = obj(row.checked)
  return {
    month: str(row.month),
    today: str(row.today),
    all: row.all === true,
    employees: toNumber(checked.employees),
    shifts: toNumber(checked.shifts),
    counts: {
      critical: toNumber(counts.critical),
      warn: toNumber(counts.warn),
      info: toNumber(counts.info),
    },
    items: list(row.items).flatMap((item): PayCheck[] => {
      const kind = CHECK_KINDS.find((value) => value === item.kind)
      if (!kind) return []
      const params = obj(item.params)
      return [
        {
          employeeId: str(item.employee_id),
          fullName: str(item.full_name),
          kind,
          severity: pick(SEVERITIES, item.severity, 'info'),
          count: toNumber(item.count),
          minutes: toNullableNumber(item.minutes),
          amount: toNullableNumber(item.amount),
          shiftId: strOrNull(item.shift_id),
          day: strOrNull(item.day),
          hours: toNullableNumber(params.hours),
          reason: strOrNull(params.reason),
        },
      ]
    }),
  }
}

export async function fetchPayChecks(month: string): Promise<PayChecks> {
  const { data, error } = await untyped().rpc('payroll_checks', { p_month: month })
  if (error) throw toAppError(error)
  return mapPayChecks(data)
}

const AI_STATUSES = ['ok', 'info', 'warn', 'critical'] as const

function mapAiText(raw: unknown): PayAiText {
  const row = obj(raw)
  return {
    title: str(row.title),
    summary: str(row.summary),
    people: list(row.people).map((item) => ({
      code: str(item.code),
      status: pick(AI_STATUSES, item.status, 'info'),
      text: str(item.text),
    })),
    actions: (Array.isArray(row.actions) ? row.actions : []).filter(
      (item): item is string => typeof item === 'string',
    ),
  }
}

export function mapPayAi(raw: unknown): PayAiReport | null {
  if (!raw || typeof raw !== 'object') return null
  const row = obj(raw)
  const content = obj(row.content)
  const people: PayAiReport['people'] = {}
  for (const [code, value] of Object.entries(obj(row.people))) {
    const person = obj(value)
    people[code] = { employeeId: str(person.employee_id), fullName: str(person.full_name) }
  }
  return {
    id: str(row.id),
    status: pick(AI_STATUSES, content.status, 'info'),
    uz: mapAiText(content.uz),
    ru: mapAiText(content.ru),
    model: strOrNull(row.model),
    createdAt: str(row.created_at),
    people,
  }
}

export async function fetchPayAi(month: string): Promise<PayAiReport | null> {
  const { data, error } = await untyped().rpc('payroll_ai_last', { p_month: month })
  if (error) throw toAppError(error)
  return mapPayAi(data)
}

/** AI oyni tekshirib xulosa yozadi (server: /api/ai?task=payroll) */
export const writePayAi = (month: string): Promise<AiTaskResult<unknown>> =>
  runAiTask('payroll', { month })
