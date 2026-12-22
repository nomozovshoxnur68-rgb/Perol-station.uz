import type { SupabaseClient } from '@supabase/supabase-js'
import { spanToTimes } from '@/features/finance/api'
import { ensureAffected, requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'
import { voidRecord } from '@/lib/void'
import type { FuelUnit } from '@/lib/format'
import type { FuelKind } from '@/features/dashboard/types'
import {
  isTerminalKind,
  type BankArrivalInput,
  type Correction,
  type DailyMode,
  type DailyPart,
  type DailyRow,
  type DailySaleInput,
  type EntryContext,
  type EntryPoint,
  type FuelBatch,
  type KassaDay,
  type KunlikDay,
  type LinePrices,
  type MarkSource,
  type PaymentInput,
  type Pump,
  type PumpInput,
  type PumpMeter,
  type RahbarDay,
  type SaleCorrection,
  type SaleInput,
  type TerminalKind,
  type TerminalPayment,
  type ZReportInput,
} from './types'

/**
 * Kassa, Terminal va Rahbar panellarining server bilan ishlashi.
 *
 * Himoya bazada: panellarga faqat kassir, ega va admin kiradi (private.can), kassir kiritgan
 * yozuvni o'zgartira olmaydi, ega/admin esa faqat sabab yozib tuzatadi — har bir o'zgarish
 * audit jurnalida qoladi (supabase/migrations/20261212120000_kassa_terminal.sql).
 */

/** Yangi jadval va funksiyalar nomi satr — mijoz turlanmagan holda ishlatiladi */
function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

type Raw = Record<string, unknown>

const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null
const kindOf = (value: unknown): TerminalKind => (isTerminalKind(value) ? value : 'other')
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const creatorName = (row: Raw): string | null => {
  const creator = row.creator as { full_name?: unknown } | null | undefined
  return strOrNull(creator?.full_name)
}

// ── Kassa ──────────────────────────────────────────────────────────────────

export function mapKassaDay(raw: Raw): KassaDay {
  const other = (raw.other_sales ?? {}) as Raw
  return {
    day: str(raw.day).slice(0, 10),
    today: str(raw.today).slice(0, 10),
    salesTotal: toNumber(raw.sales_total),
    terminalNet: toNumber(raw.terminal_net),
    terminalFuel:
      raw.terminal_fuel === undefined || raw.terminal_fuel === null
        ? toNumber(raw.terminal_net)
        : toNumber(raw.terminal_fuel),
    credit: {
      given: toNumber((raw.credit as Raw | undefined)?.given),
      backCash: toNumber((raw.credit as Raw | undefined)?.back_cash),
      backCard: toNumber((raw.credit as Raw | undefined)?.back_card),
      backTransfer: toNumber((raw.credit as Raw | undefined)?.back_transfer),
    },
    cashExpected:
      raw.cash_expected === null || raw.cash_expected === undefined
        ? null
        : toNumber(raw.cash_expected),
    otherSales: {
      cash: toNumber(other.cash),
      card: toNumber(other.card),
      transfer: toNumber(other.transfer),
    },
    fuels: list(raw.fuels).map((fuel) => ({
      id: str(fuel.id),
      name: { uz: str(fuel.name_uz), ru: str(fuel.name_ru) },
      kind: str(fuel.kind) as FuelKind,
      unit: str(fuel.unit) as FuelUnit,
      colorSlot: toNumber(fuel.color_slot) || 1,
      price: toNumber(fuel.price_per_unit),
      isActive: fuel.is_active !== false,
      quantity: toNumber(fuel.quantity),
      amount: toNumber(fuel.amount),
      entries: toNumber(fuel.entries),
    })),
    pumps: list(raw.pumps).map((pump) => ({
      id: str(pump.id),
      name: str(pump.name),
      fuelId: str(pump.fuel_category_id),
      hasMeter: pump.has_meter === true,
      isActive: pump.is_active !== false,
      lastMeter: toNumber(pump.last_meter),
    })),
    entries: list(raw.entries).map((entry) => ({
      id: str(entry.id),
      fuelId: str(entry.fuel_category_id),
      pumpId: strOrNull(entry.pump_id),
      pumpName: strOrNull(entry.pump_name),
      quantity: toNumber(entry.quantity),
      unitPrice: toNumber(entry.unit_price),
      amount: toNumber(entry.amount),
      meterStart: toNullableNumber(entry.meter_start),
      meterEnd: toNullableNumber(entry.meter_end),
      soldAt: str(entry.sold_at),
      notes: strOrNull(entry.notes),
      editReason: strOrNull(entry.edit_reason),
      createdByName: strOrNull(entry.created_by_name),
      createdAt: strOrNull(entry.created_at),
    })),
    terminal: list(raw.terminal).map((line) => ({
      kind: kindOf(line.kind),
      count: toNumber(line.count),
      paid: toNumber(line.paid),
      refunded: toNumber(line.refunded),
    })),
    zreports: list(raw.zreports).map((z) => ({
      id: str(z.id),
      kind: kindOf(z.kind),
      zTotal: toNumber(z.z_total),
      zCount: toNullableNumber(z.z_count),
    })),
  }
}

const DAILY_MODES = ['meter', 'quantity', 'amount'] as const
const dailyMode = (value: unknown): DailyMode =>
  DAILY_MODES.includes(value as DailyMode) ? (value as DailyMode) : 'quantity'
const SHIFT_STATES = ['open', 'scheduled', 'none', 'manager'] as const

const MARK_SOURCES = ['manual', 'device', 'estimate'] as const
const markSource = (value: unknown): MarkSource | null =>
  MARK_SOURCES.find((item) => item === value) ?? null

function mapDailyPart(raw: Raw): DailyPart {
  return {
    price: toNumber(raw.price),
    fromAt: str(raw.from_at),
    toAt: str(raw.to_at),
    mode: dailyMode(raw.mode),
    from: toNullableNumber(raw.from),
    to: toNullableNumber(raw.to),
    quantity: toNumber(raw.quantity),
    amount: toNumber(raw.amount),
    source: markSource(raw.source),
  }
}

/** Qatorga tegishli narx o'zgarishlari (eski bazada yoki kerak bo'lmasa — null) */
function mapLinePrices(value: unknown): LinePrices | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Raw
  return {
    prevAt: str(raw.prev_at),
    until: str(raw.until),
    basePrice: toNumber(raw.base_price),
    changes: list(raw.changes).map((change) => {
      const mark = change.mark && typeof change.mark === 'object' ? (change.mark as Raw) : null
      return {
        id: str(change.id),
        startsAt: str(change.starts_at),
        oldPrice: toNumber(change.old_price),
        price: toNumber(change.price),
        later: change.later === true,
        device: toNullableNumber(change.device),
        mark: mark
          ? {
              mode: dailyMode(mark.mode),
              value: toNumber(mark.value),
              source: markSource(mark.source) ?? 'manual',
              mine: mark.mine === true,
              byName: strOrNull(mark.by_name),
              at: str(mark.at),
            }
          : null,
      }
    }),
  }
}

export function mapDailyRow(raw: Raw): DailyRow {
  return {
    id: str(raw.id),
    day: str(raw.day).slice(0, 10),
    fuelId: str(raw.fuel_category_id),
    pumpId: strOrNull(raw.pump_id),
    mode: dailyMode(raw.mode),
    visible: raw.visible !== false,
    prevReading: toNullableNumber(raw.prev_reading),
    currReading: toNullableNumber(raw.curr_reading),
    quantity: toNullableNumber(raw.quantity),
    unitPrice: toNumber(raw.unit_price),
    amount: toNullableNumber(raw.amount),
    parts: list(raw.parts).map(mapDailyPart),
    manualPrice: raw.manual_price === true,
    soldAt: str(raw.sold_at),
    prevManual: raw.prev_manual === true,
    transactionId: strOrNull(raw.transaction_id),
    shiftId: strOrNull(raw.shift_id),
    mine: raw.mine === true,
    isLocked: raw.is_locked !== false,
    lockedAt: strOrNull(raw.locked_at),
    lockedByName: strOrNull(raw.locked_by_name),
    unlockedAt: strOrNull(raw.unlocked_at),
    unlockedByName: strOrNull(raw.unlocked_by_name),
    unlockReason: strOrNull(raw.unlock_reason),
    unlockCount: toNumber(raw.unlock_count),
    employeeName: strOrNull(raw.employee_name),
    createdByName: strOrNull(raw.created_by_name),
    createdAt: strOrNull(raw.created_at),
    note: strOrNull(raw.note),
  }
}

export function mapKunlikDay(raw: Raw): KunlikDay {
  const shift = (raw.shift ?? {}) as Raw
  const expenses = (raw.expenses ?? {}) as Raw
  const state = SHIFT_STATES.find((item) => item === shift.state) ?? 'none'
  return {
    ...mapKassaDay(raw),
    lines: list(raw.lines).map((line) => {
      const row = line.row && typeof line.row === 'object' ? mapDailyRow(line.row as Raw) : null
      return {
        key: str(line.key),
        fuelId: str(line.fuel_category_id),
        pumpId: strOrNull(line.pump_id),
        pumpName: strOrNull(line.pump_name),
        hasMeter: line.has_meter === true,
        isActive: line.is_active !== false,
        initialMeter: toNullableNumber(line.initial_meter),
        prevReading: toNullableNumber(line.prev_reading),
        prevAt: strOrNull(line.prev_at),
        hasLater: line.has_later === true,
        nextReading: toNullableNumber(line.next_reading),
        nextAt: strOrNull(line.next_at),
        prices: mapLinePrices(line.prices),
        // Eski bazada (kuniga bitta yozuv) "rows" yo'q — o'sha bitta yozuv
        rows: Array.isArray(line.rows) ? list(line.rows).map(mapDailyRow) : row ? [row] : [],
        row,
      }
    }),
    priceChanges: list(raw.price_changes).map((change) => ({
      id: str(change.id),
      fuelId: str(change.fuel_category_id),
      oldPrice: toNumber(change.old_price),
      price: toNumber(change.price),
      startsAt: str(change.starts_at),
      byName: strOrNull(change.by_name),
    })),
    canPrice: raw.can_price === true,
    manager: raw.manager === true,
    seeAll: raw.see_all === true,
    canCreate: raw.can_create === true,
    canEnter: raw.can_enter === true,
    shift: {
      state,
      id: strOrNull(shift.id),
      employeeName: strOrNull(shift.employee_name),
      scheduledStart: strOrNull(shift.scheduled_start),
      scheduledEnd: strOrNull(shift.scheduled_end),
      openedAt: strOrNull(shift.opened_at),
      nextStart: strOrNull(shift.next_start),
    },
    expenses: {
      cash: toNumber(expenses.cash),
      other: toNumber(expenses.other),
      count: toNumber(expenses.count),
    },
    cashInTill: toNullableNumber(raw.cash_in_till),
  }
}

/** Kunlik sotuv sahifasi: bitta kunning hammasi (day = null — bugun) */
export async function fetchKunlikSotuv(day: string | null): Promise<KunlikDay> {
  const { data, error } = await untyped().rpc('kunlik_sotuv', { p_day: day })
  if (error) throw toAppError(error)
  return mapKunlikDay((data ?? {}) as Raw)
}

/**
 * Kunlik yozuvni saqlash — server hisoblaydi va darhol qulflaydi. id berilsa — ochilgan yozuv
 * tuzatiladi, aks holda har doim YANGI yozuv qo'shiladi (kuniga bir necha).
 */
export async function saveDailySale(input: DailySaleInput): Promise<DailyRow> {
  const { data, error } = await untyped().rpc('daily_sale_save', {
    p_fuel_category_id: input.fuelId,
    p_pump_id: input.pumpId,
    p_value: input.value,
    p_mode: input.mode,
    p_day: input.day,
    p_unit_price: input.unitPrice,
    p_note: input.note ?? null,
    ...(input.id ? { p_id: input.id } : { p_add: true }),
    ...(input.at ? { p_at: input.at } : null),
    ...(input.prev != null ? { p_prev: input.prev } : null),
    // Faqat kerak bo'lganda yuboriladi: narx o'zgarmagan kunda chaqiruv avvalgidek
    ...(input.marks.length > 0
      ? {
          p_marks: input.marks.map((mark) => ({
            change_id: mark.changeId,
            value: mark.value,
            mode: mark.mode,
            source: mark.source,
          })),
        }
      : null),
    ...(input.untilNow ? { p_until_now: true } : null),
  })
  if (error) throw toAppError(error)
  return mapDailyRow((data ?? {}) as Raw)
}

/** Administrator / Rahbar: qulfni sabab bilan vaqtincha ochish */
export async function unlockDailySale(id: string, reason: string): Promise<void> {
  const { error } = await untyped().rpc('daily_sale_unlock', { p_id: id, p_reason: reason })
  if (error) throw toAppError(error)
}

/** Administrator / Rahbar: ochilgan yozuvni o'zgartirmasdan yana qulflash */
export async function lockDailySale(id: string): Promise<void> {
  const { error } = await untyped().rpc('daily_sale_lock', { p_id: id })
  if (error) throw toAppError(error)
}

/** Administrator / Rahbar: noto'g'ri qo'shilgan yozuvni sabab bilan o'chirish (sotuvi bekor) */
export async function removeDailySale(id: string, reason: string): Promise<void> {
  const { error } = await untyped().rpc('daily_sale_remove', { p_id: id, p_reason: reason })
  if (error) throw toAppError(error)
}

function mapEntryPoint(value: unknown): EntryPoint | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Raw
  const kind = (['daily', 'sale', 'initial', 'none'] as const).find((item) => item === raw.kind)
  return { reading: toNumber(raw.reading), at: strOrNull(raw.at), kind: kind ?? 'none' }
}

export function mapEntryContext(raw: Raw): EntryContext {
  const other = (raw.other_sales ?? {}) as Raw
  return {
    day: str(raw.day).slice(0, 10),
    at: str(raw.at),
    today: raw.today === true,
    dayStart: str(raw.day_start),
    hasMeter: raw.has_meter === true,
    prev: mapEntryPoint(raw.prev),
    next: mapEntryPoint(raw.next),
    prices: mapLinePrices(raw.prices),
    taken: raw.taken === true,
    otherSales: {
      count: toNumber(other.count),
      quantity: toNumber(other.quantity),
      amount: toNumber(other.amount),
    },
  }
}

/** Qo'shish oynasi: tanlangan kun va paytdagi oldingi / keyingi ko'rsatkich va narxlar */
export async function fetchDailyEntryContext(input: {
  fuelId: string
  pumpId: string | null
  day: string | null
  at: string | null
  id: string | null
}): Promise<EntryContext> {
  const { data, error } = await untyped().rpc('daily_entry_context', {
    p_fuel: input.fuelId,
    p_pump: input.pumpId,
    p_day: input.day,
    p_at: input.at,
    p_id: input.id,
  })
  if (error) throw toAppError(error)
  return mapEntryContext((data ?? {}) as Raw)
}

/** Jadvaldagi smenasi vaqti kelgan kassir: smenani boshlaydi (smenada bo'lmasa — null) */
export async function openKassaShift(): Promise<string | null> {
  const { data, error } = await untyped().rpc('kassa_shift_open')
  if (error) throw toAppError(error)
  return strOrNull(data)
}

/** Bitta kunning hisobi (day = null — bugun) */
export async function fetchKassaDay(day: string | null): Promise<KassaDay> {
  const { data, error } = await untyped().rpc('kassa_day', { p_day: day })
  if (error) throw toAppError(error)
  return mapKassaDay((data ?? {}) as Raw)
}

/** Kunlik sotuvni kiritish — summani server hisoblaydi */
export async function recordDailySale(input: SaleInput): Promise<void> {
  const { error } = await untyped().rpc('record_daily_sale', {
    p_fuel_category_id: input.fuelId,
    p_quantity: input.quantity,
    p_pump_id: input.pumpId,
    p_meter_end: input.meterEnd,
    p_day: input.day,
    p_unit_price: input.unitPrice,
    p_note: input.note,
    // Faqat summa bilan kiritilganda yuboriladi (miqdor bilan kiritish eski bazada ham ishlaydi)
    ...(input.amount != null ? { p_amount: input.amount } : {}),
  })
  if (error) throw toAppError(error)
}

/** Ega/admin: kunlik sotuvni sabab bilan tuzatish */
export async function correctDailySale(input: SaleCorrection): Promise<void> {
  const { error } = await untyped().rpc('correct_daily_sale', {
    p_id: input.id,
    p_reason: input.reason,
    p_quantity: input.quantity,
    p_meter_end: input.meterEnd,
    p_unit_price: input.unitPrice,
  })
  if (error) throw toAppError(error)
}

/** Ega/admin: kunlik sotuvni sabab bilan o'chirish */
export async function deleteDailySale(id: string, reason: string): Promise<void> {
  const { error } = await untyped().rpc('delete_daily_sale', { p_id: id, p_reason: reason })
  if (error) throw toAppError(error)
}

// ── Terminal ───────────────────────────────────────────────────────────────

function mapPayment(row: Raw, userId: string | null): TerminalPayment {
  return {
    id: str(row.id),
    kind: kindOf(row.kind),
    amount: toNumber(row.amount),
    isRefund: row.is_refund === true,
    paidAt: str(row.paid_at),
    receiptNo: strOrNull(row.receipt_no),
    note: strOrNull(row.note),
    editReason: strOrNull(row.edit_reason),
    createdByName: creatorName(row),
    bankId: strOrNull(row.bank_id),
    createdAt: strOrNull(row.created_at),
    isAuto: strOrNull(row.transaction_id) !== null,
    isOwn: userId !== null && row.created_by === userId,
  }
}

/** Bitta so'rovda 1000 tagacha qator keladi (PostgREST chegarasi) — uzun davr bo'lib o'qiladi */
const PAYMENTS_PAGE = 1000
export const PAYMENTS_MAX = 10_000

/** Kunlar oralig'idagi terminal to'lovlari (eng yangisi birinchi) */
export async function fetchTerminalPayments(
  from: string,
  to: string,
  userId: string | null = null,
): Promise<TerminalPayment[]> {
  const { start, end } = spanToTimes(from, to)
  const rows: TerminalPayment[] = []
  for (let offset = 0; offset < PAYMENTS_MAX; offset += PAYMENTS_PAGE) {
    const { data, error } = await untyped()
      .from('terminal_payments')
      .select(
        'id, kind, amount, is_refund, paid_at, receipt_no, note, edit_reason, bank_id, transaction_id, created_by, created_at, creator:profiles!terminal_payments_created_by_fkey(full_name)',
      )
      .gte('paid_at', start)
      .lt('paid_at', end)
      .order('paid_at', { ascending: false })
      .order('id', { ascending: true })
      .range(offset, offset + PAYMENTS_PAGE - 1)
    if (error) throw toAppError(error)
    const page = ((data ?? []) as Raw[]).map((row) => mapPayment(row, userId))
    rows.push(...page)
    if (page.length < PAYMENTS_PAGE) break
  }
  return rows
}

/** Yangi to'lov. Vaqt berilmasa, server soati (hozir) */
export async function addTerminalPayment(input: PaymentInput): Promise<void> {
  const { error } = await untyped()
    .from('terminal_payments')
    .insert({
      kind: input.kind,
      amount: input.amount,
      is_refund: input.isRefund,
      receipt_no: input.receiptNo,
      note: input.note,
      ...(input.paidAt ? { paid_at: input.paidAt } : {}),
      ...(input.bankId !== undefined ? { bank_id: input.bankId } : {}),
    })
  if (error) throw toAppError(error)
}

/** Ega/admin: to'lovni sabab bilan tuzatish */
export async function updateTerminalPayment(
  id: string,
  input: PaymentInput,
  reason: string,
): Promise<void> {
  const { data, error } = await untyped()
    .from('terminal_payments')
    .update({
      kind: input.kind,
      amount: input.amount,
      is_refund: input.isRefund,
      receipt_no: input.receiptNo,
      note: input.note,
      ...(input.paidAt ? { paid_at: input.paidAt } : {}),
      ...(input.bankId !== undefined ? { bank_id: input.bankId } : {}),
      edit_reason: reason,
    })
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

/** Ega/admin: to'lovni sabab bilan o'chirish */
export async function deleteTerminalPayment(id: string, reason: string): Promise<void> {
  const { error } = await untyped().rpc('delete_terminal_payment', { p_id: id, p_reason: reason })
  if (error) throw toAppError(error)
}

/** Z-hisobot: kassir kiritadi; mavjudini ega/admin sabab bilan tuzatadi */
export async function saveZReport(
  id: string | null,
  input: ZReportInput,
  reason: string | null,
): Promise<void> {
  const values = {
    day: input.day,
    kind: input.kind,
    z_total: input.zTotal,
    z_count: input.zCount,
    ...(input.bankId !== undefined ? { bank_id: input.bankId } : {}),
  }
  if (id === null) {
    const { error } = await untyped().from('terminal_zreports').insert(values)
    if (error) throw toAppError(error)
    return
  }
  const { data, error } = await untyped()
    .from('terminal_zreports')
    .update({ ...values, edit_reason: reason })
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function saveBankArrival(id: string | null, input: BankArrivalInput): Promise<void> {
  const values = {
    kind: input.kind,
    sales_day: input.salesDay,
    arrived_on: input.arrivedOn,
    amount: input.amount,
    note: input.note,
    ...(input.bankId !== undefined ? { bank_id: input.bankId } : {}),
  }
  if (id === null) {
    const { error } = await untyped().from('terminal_bank_arrivals').insert(values)
    if (error) throw toAppError(error)
    return
  }
  const { data, error } = await untyped()
    .from('terminal_bank_arrivals')
    .update(values)
    .eq('id', id)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

/** Bank tushumi o'chirilmaydi — sabab bilan bekor qilinadi (izi qoladi) */
export async function deleteBankArrival(id: string, reason: string): Promise<void> {
  await voidRecord('terminal_bank_arrivals', id, reason)
}

// ── Partiyalar va kolonkalar ───────────────────────────────────────────────

export function mapBatch(row: Raw): FuelBatch {
  return {
    id: str(row.id),
    fuelId: str(row.fuel_category_id),
    deliveredAt: str(row.delivered_at),
    quantity: toNumber(row.quantity),
    unitCost: toNullableNumber(row.unit_cost),
    totalCost: toNullableNumber(row.total_cost),
    salePrice: toNullableNumber(row.sale_price),
    supplier: strOrNull(row.supplier),
    documentNumber: strOrNull(row.document_number),
    sold: toNumber(row.sold_quantity),
    remaining: toNumber(row.remaining),
    revenue: toNumber(row.revenue),
    costOfSold: toNullableNumber(row.cost_of_sold),
    profit: toNullableNumber(row.profit),
    firstSaleAt: strOrNull(row.first_sale_at),
    finishedAt: strOrNull(row.finished_at),
  }
}

/** Yoqilg'i partiyalari (FIFO): qoldiq, tugagan vaqt, tushum va foyda */
export async function fetchFuelBatches(fuelId: string | null = null): Promise<FuelBatch[]> {
  const { data, error } = await untyped().rpc('fuel_batches', { p_fuel_category_id: fuelId })
  if (error) throw toAppError(error)
  return list(data).map(mapBatch)
}

function mapPump(row: Raw): Pump {
  return {
    id: str(row.id),
    name: str(row.name),
    fuelId: str(row.fuel_category_id),
    hasMeter: row.has_meter === true,
    initialMeter: toNumber(row.initial_meter),
    tankId: strOrNull(row.tank_id),
    sortOrder: toNumber(row.sort_order),
    isActive: row.is_active !== false,
  }
}

export async function fetchPumps(): Promise<Pump[]> {
  const { data, error } = await untyped()
    .from('pumps')
    .select('id, name, fuel_category_id, has_meter, initial_meter, tank_id, sort_order, is_active')
    .order('sort_order')
    .order('name')
  if (error) throw toAppError(error)
  return ((data ?? []) as Raw[]).map(mapPump)
}

/** Kolonka qurilmalari ko'rsatkichi (public.pump_meters) */
export async function fetchPumpMeters(): Promise<PumpMeter[]> {
  const { data, error } = await untyped().rpc('pump_meters')
  if (error) throw toAppError(error)
  return ((data ?? []) as Raw[]).map((row) => ({
    pumpId: String(row.pump_id),
    meter: toNullableNumber(row.meter),
    meterAt: strOrNull(row.meter_at),
    volume: toNullableNumber(row.volume),
    volumeAt: strOrNull(row.volume_at),
  }))
}

export async function savePump(
  id: string | null,
  input: PumpInput,
  existing: readonly Pump[],
): Promise<void> {
  const values = {
    name: input.name,
    fuel_category_id: input.fuelId,
    has_meter: input.hasMeter,
    initial_meter: input.initialMeter,
    tank_id: input.tankId,
    is_active: input.isActive,
  }
  if (id === null) {
    const sortOrder = existing.reduce((max, pump) => Math.max(max, pump.sortOrder), 0) + 1
    const { error } = await untyped()
      .from('pumps')
      .insert({ ...values, sort_order: sortOrder })
    if (error) throw toAppError(error)
    return
  }
  const { data, error } = await untyped().from('pumps').update(values).eq('id', id).select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

/** O'chirish: sotuv bog'langan bo'lsa baza rad etadi (inUse) — unda "faol emas" qiling */
export async function deletePump(id: string): Promise<void> {
  const { data, error } = await untyped().from('pumps').delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

// ── Tuzatishlar jurnali ────────────────────────────────────────────────────

const CORRECTION_TABLES = ['fuel_transactions', 'terminal_payments', 'terminal_zreports'] as const

/** Ega/admin sabab bilan tuzatgan yoki o'chirgan yozuvlar (audit jurnalidan) */
/** branchId — faqat shu shoxobchaning tuzatishlari (null — baza hali yangilanmagan) */
export async function fetchCorrections(
  branchId: string | null = null,
  limit = 50,
): Promise<Correction[]> {
  let query = untyped()
    .from('audit_logs')
    .select('id, occurred_at, actor_id, action, table_name, record_id, old_data, new_data')
    .in('table_name', CORRECTION_TABLES)
    .in('action', ['update', 'delete'])
    .or('new_data->>edit_reason.not.is.null,old_data->>edit_reason.not.is.null')
    .order('occurred_at', { ascending: false })
    .limit(limit)
  if (branchId) query = query.eq('branch_id', branchId)
  const { data, error } = await query
  if (error) throw toAppError(error)
  const rows = (data ?? []) as Raw[]
  // Kim tuzatgani: ism-familiya profillardan
  const actorIds = [...new Set(rows.map((row) => strOrNull(row.actor_id)).filter(Boolean))]
  const names = new Map<string, string>()
  if (actorIds.length > 0) {
    const profiles = await untyped().from('profiles').select('id, full_name').in('id', actorIds)
    for (const profile of (profiles.data ?? []) as Raw[]) {
      names.set(str(profile.id), str(profile.full_name))
    }
  }
  return rows
    .map((row): Correction => {
      const oldData = (row.old_data ?? {}) as Raw
      const newData = (row.new_data ?? {}) as Raw
      const amountKey = row.table_name === 'terminal_zreports' ? 'z_total' : 'amount'
      return {
        id: String(row.id),
        table: str(row.table_name) as Correction['table'],
        action: row.action === 'delete' ? 'delete' : 'update',
        at: str(row.occurred_at),
        recordId: strOrNull(row.record_id),
        actorId: strOrNull(row.actor_id),
        actorName: names.get(str(row.actor_id)) || null,
        reason: strOrNull(newData.edit_reason) ?? strOrNull(oldData.edit_reason),
        oldAmount: toNullableNumber(oldData[amountKey]),
        newAmount: row.action === 'delete' ? null : toNullableNumber(newData[amountKey]),
      }
    })
    .filter(
      // O'chirishdan oldin sabab yoziladigan "yordamchi" o'zgarish ko'rsatilmaydi
      (item, _index, all) =>
        !(
          item.action === 'update' &&
          all.some(
            (other) =>
              other.action === 'delete' &&
              other.recordId === item.recordId &&
              other.reason === item.reason,
          )
        ),
    )
}

// ── Rahbar: kunlar bo'yicha savdo ───────────────────────────────────────────

export function mapRahbarDay(raw: Raw): RahbarDay {
  return {
    day: str(raw.day).slice(0, 10),
    sales: toNumber(raw.fuel_total),
    cash: toNumber(raw.fuel_cash),
    terminal: toNumber(raw.fuel_card),
    terminalNet: toNumber(raw.terminal_in) - toNumber(raw.terminal_refund),
    transfer: toNumber(raw.fuel_transfer),
    otherIncome: toNumber(raw.income_total),
    expense: toNumber(raw.expense_total),
    fuels: list(raw.fuels).map((fuel) => ({
      fuelId: str(fuel.fuel_category_id),
      quantity: toNumber(fuel.quantity),
      amount: toNumber(fuel.amount),
    })),
  }
}

/** Kunlar bo'yicha: yoqilg'i turlari, naqd va terminal (daily_finance) */
export async function fetchRahbarDays(from: string, to: string): Promise<RahbarDay[]> {
  const { data, error } = await untyped().rpc('daily_finance', { p_from: from, p_to: to })
  if (error) throw toAppError(error)
  return list((data as Raw | null)?.days).map(mapRahbarDay)
}
