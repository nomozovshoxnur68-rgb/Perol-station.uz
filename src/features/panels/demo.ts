import { addDays, dateFromKey, toDateKey } from '@/lib/dates'
import { demoRole as demoRoleOf } from '@/lib/demo'
import { AppError } from '@/lib/errors'
import { currentItem, priceAt } from '@/features/narx/calc'
import type {
  PriceHistory,
  PriceItem,
  SaveMarkInput,
  SetPriceInput,
  SetPriceResult,
} from '@/features/narx/types'
import { estimateMark, markProblem, previewSteps, type PriceStep } from './kunlik/calc'
import type {
  RahbarDay,
  BankArrival,
  Correction,
  DailyLine,
  DailyMode,
  DailyPart,
  DailyRow,
  DailySaleInput,
  FuelBatch,
  KassaDay,
  KassaFuel,
  KunlikDay,
  LinePrices,
  PriceMark,
  Pump,
  PumpMeter,
  TerminalDayRow,
  TerminalKind,
  TerminalPayment,
} from './types'

/**
 * Namuna ma'lumotlar — FAQAT ishlab chiqishda (?demo=1) panellar dizaynini ko'rish uchun.
 * Haqiqiy ilovada hech qachon ishlatilmaydi. Raqamlar sanadan hosil qilinadi.
 */

function seeded(key: string): () => number {
  let seed = [...key].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 2654435761), 7)
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const FUELS: Omit<KassaFuel, 'quantity' | 'amount' | 'entries'>[] = [
  {
    id: 'demo-methane',
    name: { uz: 'Metan', ru: 'Метан' },
    kind: 'methane',
    unit: 'm3',
    colorSlot: 3, // ranglar reports/demo-data.ts dagi bilan bir xil
    price: 4500,
    isActive: true,
  },
  {
    id: 'demo-propane',
    name: { uz: 'Propan', ru: 'Пропан' },
    kind: 'propane',
    unit: 'l',
    colorSlot: 1,
    price: 6500,
    isActive: true,
  },
  {
    id: 'demo-ai92',
    name: { uz: 'AI-92', ru: 'АИ-92' },
    kind: 'petrol',
    unit: 'l',
    colorSlot: 2,
    price: 12500,
    isActive: true,
  },
]

export const DEMO_PUMPS: Pump[] = [
  {
    id: 'demo-p1',
    name: '1-kolonka',
    fuelId: 'demo-methane',
    hasMeter: true,
    initialMeter: 182_400,
    tankId: null,
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 'demo-p2',
    name: '2-kolonka',
    fuelId: 'demo-methane',
    hasMeter: true,
    initialMeter: 96_120,
    tankId: null,
    sortOrder: 2,
    isActive: true,
  },
  {
    id: 'demo-p3',
    name: 'Propan',
    fuelId: 'demo-propane',
    hasMeter: true,
    initialMeter: 40_315.5,
    tankId: null,
    sortOrder: 3,
    isActive: true,
  },
]

const KINDS: TerminalKind[] = ['uzcard', 'humo', 'click', 'payme']

export function demoPayments(from: string, to: string): TerminalPayment[] {
  const out: TerminalPayment[] = []
  for (let key = to; key >= from; key = toDateKey(addDays(dateFromKey(key), -1))) {
    const rand = seeded(`pay-${key}`)
    const count = 6 + Math.floor(rand() * 10)
    for (let index = 0; index < count; index += 1) {
      const minutes = 7 * 60 + Math.floor(rand() * 14 * 60)
      const at = new Date(dateFromKey(key).getTime() - 12 * 3_600_000 + minutes * 60_000)
      const refund = rand() < 0.06
      const kind = KINDS[Math.floor(rand() * KINDS.length)] ?? 'uzcard'
      const payment: TerminalPayment = {
        id: `demo-pay-${key}-${index}`,
        kind,
        // Namuna banklari: terminal/demo.ts (karta — 1- yoki 2-bank, QR — 3-bank)
        bankId:
          kind === 'click' || kind === 'payme'
            ? 'demo-bank-3'
            : rand() < 0.6
              ? 'demo-bank-1'
              : 'demo-bank-2',
        amount: Math.round((40_000 + rand() * 360_000) / 1000) * 1000,
        isRefund: refund,
        paidAt: at.toISOString(),
        receiptNo: rand() < 0.5 ? String(10_000 + Math.floor(rand() * 89_999)) : null,
        note: null,
        editReason: index === 2 && key === to ? 'Chek boʻyicha summa tuzatildi' : null,
        createdByName: 'Dilnoza (kassir)',
        createdAt: at.toISOString(),
        isAuto: false,
        isOwn: true,
      }
      // Bugungi kunda hali kelmagan vaqtdagi to'lov ko'rsatilmaydi
      if (at.getTime() <= Date.now()) out.push(payment)
    }
    if (out.length > 400) break
  }
  // Namuna rejimida chekdan qo'shilganlar (sahifa xotirasida)
  out.push(
    ...addedPayments.filter((item) => {
      const key = toDateKey(new Date(item.paidAt))
      return key >= from && key <= to
    }),
  )
  return out.sort((a, b) => b.paidAt.localeCompare(a.paidAt))
}

const addedPayments: TerminalPayment[] = []
/** Namuna rejimi: chekdan qo'shilgan to'lov sahifa yangilanguncha ro'yxatda turadi */
export function demoAddPayment(payment: TerminalPayment): void {
  addedPayments.push(payment)
}

export function demoKassaDay(day: string | null, now: Date): KassaDay {
  const today = toDateKey(now)
  const key = day ?? today
  const rand = seeded(`kassa-${key}`)
  const entries: KassaDay['entries'] = []
  const pumps = DEMO_PUMPS.map((pump) => ({
    id: pump.id,
    name: pump.name,
    fuelId: pump.fuelId,
    hasMeter: pump.hasMeter,
    isActive: pump.isActive,
    lastMeter: pump.initialMeter,
  }))
  for (const pump of pumps) {
    if (key === today && rand() < 0.4) continue
    const quantity = Math.round((180 + rand() * 520) * 10) / 10
    const price = FUELS.find((fuel) => fuel.id === pump.fuelId)?.price ?? 0
    entries.push({
      id: `demo-sale-${pump.id}`,
      fuelId: pump.fuelId,
      pumpId: pump.id,
      pumpName: pump.name,
      quantity,
      unitPrice: price,
      amount: Math.round(quantity * price),
      meterStart: pump.lastMeter,
      meterEnd: pump.lastMeter + quantity,
      soldAt: new Date(dateFromKey(key).getTime() + 3 * 3_600_000).toISOString(),
      notes: null,
      editReason: null,
      createdByName: 'Dilnoza (kassir)',
      createdAt: new Date(dateFromKey(key).getTime() + 3 * 3_600_000 + 7 * 60_000).toISOString(),
    })
    pump.lastMeter += quantity
  }
  const petrolQuantity = Math.round((60 + rand() * 140) * 10) / 10
  entries.push({
    id: 'demo-sale-ai92',
    fuelId: 'demo-ai92',
    pumpId: null,
    pumpName: null,
    quantity: petrolQuantity,
    unitPrice: 12_500,
    amount: Math.round(petrolQuantity * 12_500),
    meterStart: null,
    meterEnd: null,
    soldAt: new Date(dateFromKey(key).getTime() + 2 * 3_600_000).toISOString(),
    notes: 'Kunduzgi smena',
    editReason: key === today ? null : 'Miqdor kolonka chekiga moslab tuzatildi',
    createdByName: 'Dilnoza (kassir)',
    createdAt: new Date(dateFromKey(key).getTime() + 2 * 3_600_000 + 12 * 60_000).toISOString(),
  })

  const payments = demoPayments(key, key)
  const terminal = KINDS.map((kind) => {
    const own = payments.filter((payment) => payment.kind === kind)
    return {
      kind,
      count: own.filter((payment) => !payment.isRefund).length,
      paid: own.filter((p) => !p.isRefund).reduce((sum, p) => sum + p.amount, 0),
      refunded: own.filter((p) => p.isRefund).reduce((sum, p) => sum + p.amount, 0),
    }
  }).filter((line) => line.count > 0 || line.refunded > 0)
  const salesTotal = entries.reduce((sum, entry) => sum + entry.amount, 0)
  const terminalNet = terminal.reduce((sum, line) => sum + line.paid - line.refunded, 0)

  return {
    day: key,
    today,
    salesTotal,
    terminalNet,
    terminalFuel: terminalNet,
    credit: { given: 0, backCash: 0, backCard: 0, backTransfer: 0 },
    cashExpected: salesTotal - terminalNet,
    otherSales: { cash: 0, card: 0, transfer: 0 },
    fuels: FUELS.map((fuel) => {
      const own = entries.filter((entry) => entry.fuelId === fuel.id)
      return {
        ...fuel,
        price: demoFuelPrice(fuel.id),
        quantity: own.reduce((sum, entry) => sum + entry.quantity, 0),
        amount: own.reduce((sum, entry) => sum + entry.amount, 0),
        entries: own.length,
      }
    }),
    pumps,
    entries,
    terminal,
    zreports:
      key === today
        ? []
        : terminal.map((line, index) => ({
            id: `demo-z-${key}-${line.kind}`,
            kind: line.kind,
            zTotal: line.paid - line.refunded - (index === 0 ? 12_000 : 0),
            zCount: line.count,
          })),
  }
}

export function demoTerminalDays(from: string, to: string, now: Date): TerminalDayRow[] {
  const today = toDateKey(now)
  const rows: TerminalDayRow[] = []
  for (let key = to; key >= from; key = toDateKey(addDays(dateFromKey(key), -1))) {
    const day = demoKassaDay(key, now)
    for (const line of day.terminal) {
      const net = line.paid - line.refunded
      const z = day.zreports.find((report) => report.kind === line.kind)
      const arrived = key < toDateKey(addDays(now, -1)) ? Math.round(net * 0.99) : null
      rows.push({
        day: key,
        kind: line.kind,
        count: line.count,
        paid: line.paid,
        refundCount: line.refunded > 0 ? 1 : 0,
        refunded: line.refunded,
        net,
        zTotal: z?.zTotal ?? null,
        zCount: z?.zCount ?? null,
        zDiff: z ? z.zTotal - net : null,
        arrived,
        arrivedOn: arrived === null ? null : toDateKey(addDays(dateFromKey(key), 1)),
        commission: arrived === null ? null : net - arrived,
      })
    }
    if (key < toDateKey(addDays(dateFromKey(today), -40))) break
  }
  return rows
}

export function demoBankArrivals(from: string, to: string, now: Date): BankArrival[] {
  return demoTerminalDays(from, to, now)
    .filter((row) => row.arrived !== null)
    .map((row) => ({
      id: `demo-bank-${row.day}-${row.kind}`,
      kind: row.kind,
      salesDay: row.day,
      arrivedOn: row.arrivedOn ?? row.day,
      amount: row.arrived ?? 0,
      note: null,
    }))
}

export function demoBatches(now: Date): FuelBatch[] {
  const at = (days: number) => addDays(now, -days).toISOString()
  return [
    {
      id: 'demo-b1',
      fuelId: 'demo-propane',
      deliveredAt: at(18),
      quantity: 8000,
      unitCost: 5200,
      totalCost: 41_600_000,
      salePrice: 6500,
      supplier: 'Uzbekneftegaz',
      documentNumber: 'TTN-1182',
      sold: 8000,
      remaining: 0,
      revenue: 52_000_000,
      costOfSold: 41_600_000,
      profit: 10_400_000,
      firstSaleAt: at(18),
      finishedAt: at(7),
    },
    {
      id: 'demo-b2',
      fuelId: 'demo-propane',
      deliveredAt: at(8),
      quantity: 9000,
      unitCost: 5350,
      totalCost: 48_150_000,
      salePrice: 6500,
      supplier: 'Uzbekneftegaz',
      documentNumber: 'TTN-1240',
      sold: 5320.5,
      remaining: 3679.5,
      revenue: 34_583_250,
      costOfSold: 28_464_675,
      profit: 6_118_575,
      firstSaleAt: at(7),
      finishedAt: null,
    },
    {
      id: 'demo-b3',
      fuelId: 'demo-ai92',
      deliveredAt: at(3),
      quantity: 12_000,
      unitCost: 10_900,
      totalCost: 130_800_000,
      salePrice: 12_500,
      supplier: 'Saneg',
      documentNumber: 'TTN-2210',
      sold: 610,
      remaining: 11_390,
      revenue: 7_625_000,
      costOfSold: 6_649_000,
      profit: 976_000,
      firstSaleAt: at(3),
      finishedAt: null,
    },
  ]
}

export function demoCorrections(now: Date): Correction[] {
  return [
    {
      id: 'demo-c1',
      table: 'fuel_transactions',
      action: 'update',
      at: addDays(now, -1).toISOString(),
      recordId: 'demo-sale-ai92',
      actorId: null,
      actorName: 'Akmal (ega)',
      reason: 'Miqdor kolonka chekiga moslab tuzatildi',
      oldAmount: 1_437_500,
      newAmount: 1_375_000,
    },
    {
      id: 'demo-c2',
      table: 'terminal_payments',
      action: 'delete',
      at: addDays(now, -2).toISOString(),
      recordId: 'demo-pay-x',
      actorId: null,
      actorName: 'Akmal (ega)',
      reason: 'Ikki marta kiritilgan',
      oldAmount: 150_000,
      newAmount: null,
    },
  ]
}

// ── Narx tarixi (namuna) ───────────────────────────────────────────────────
// Metan narxi bugun (2 soat oldin), propan narxi kecha 14:30 da o'zgargan.

const dayStart = (key: string) => new Date(dateFromKey(key).getTime() - 12 * 3_600_000)

function demoPrice(
  id: string,
  fuelId: string,
  oldPrice: number | null,
  price: number,
  at: Date,
  note: string | null = null,
): PriceItem {
  return {
    id,
    fuelId,
    oldPrice,
    price,
    startsAt: at.toISOString(),
    createdAt: at.toISOString(),
    note,
    byName: OWNER_NAME,
    cancelledAt: null,
    cancelReason: null,
    isLast: false,
  }
}

let priceStore: PriceItem[] | null = null
const markStore = new Map<string, PriceMark>()

function demoPrices(): PriceItem[] {
  if (priceStore) return priceStore
  const now = new Date()
  const start = new Date(now.getTime() - 60 * 24 * 3_600_000)
  const yesterday = toDateKey(addDays(now, -1))
  const morning = dayStart(toDateKey(now)).getTime() + 30 * 60_000
  priceStore = [
    demoPrice('demo-price-1', 'demo-methane', null, 4300, start),
    demoPrice('demo-price-2', 'demo-propane', null, 6300, start),
    demoPrice('demo-price-3', 'demo-ai92', null, 12_500, start),
    demoPrice(
      'demo-price-4',
      'demo-propane',
      6300,
      6500,
      new Date(dateFromKey(yesterday).getTime() + 2.5 * 3_600_000),
      'Yetkazib beruvchi narxi oshdi',
    ),
    demoPrice(
      'demo-price-5',
      'demo-methane',
      4300,
      4500,
      new Date(Math.max(morning, now.getTime() - 2 * 3_600_000)),
    ),
  ]
  return priceStore
}

function demoFuelPrice(fuelId: string, at: Date | string = new Date()): number {
  return priceAt(demoPrices(), fuelId, at) ?? FUELS.find((fuel) => fuel.id === fuelId)?.price ?? 0
}

/** Yoqilg'i turlari hozirgi narxi bilan — mijozlar sahifasi (customer/demo.ts) shundan oladi */
export function demoCurrentFuels() {
  return FUELS.map(({ id, name, kind, unit, isActive }) => ({
    id,
    name,
    kind,
    unit,
    isActive,
    price: demoFuelPrice(id),
  }))
}

/** Shu oraliqdagi narx o'zgarishlari (eskisidan yangisiga); fuelId bo'sh — hamma yoqilg'i */
function demoChanges(fuelId: string, from: string, to: string): PriceItem[] {
  return demoPrices()
    .filter(
      (item) =>
        (fuelId === '' || item.fuelId === fuelId) &&
        item.oldPrice !== null &&
        item.cancelledAt === null &&
        item.startsAt > from &&
        item.startsAt <= to,
    )
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
}

export function demoPriceHistory(now: Date): PriceHistory {
  const items = demoPrices()
  const last = new Set(
    FUELS.map(
      (fuel) =>
        items
          .filter((item) => item.fuelId === fuel.id && item.cancelledAt === null)
          .sort((a, b) => b.startsAt.localeCompare(a.startsAt))[0]?.id,
    ),
  )
  const today = toDateKey(now)
  const device = demoPumpMeters(now)[0]
  return {
    canEdit: demoRole() === 'manager',
    items: items
      .map((item) => ({ ...item, isLast: last.has(item.id) }))
      .sort((a, b) => b.startsAt.localeCompare(a.startsAt)),
    pumps: DEMO_PUMPS.map((pump) => ({
      id: pump.id,
      name: pump.name,
      fuelId: pump.fuelId,
      hasMeter: pump.hasMeter,
      lastMeter: demoRowOf(today, pump.id, now)?.currReading ?? demoPrevMeter(pump.id, today, now),
      deviceMeter: device?.pumpId === pump.id ? device.meter : null,
    })),
  }
}

/** Namuna: narxni o'zgartirish (serverdagi fuel_price_set qoidalari bilan) */
export function demoSetPrice(input: SetPriceInput, now: Date): SetPriceResult {
  if (demoRole() !== 'manager') throw new AppError('forbidden')
  const at = input.at ? new Date(input.at) : now
  const current = currentItem(demoPriceHistory(now).items, input.fuelId)
  if (input.price <= 0) throw new AppError('noPrice')
  if (current?.price === input.price) throw new AppError('priceSame')
  if (at.getTime() > now.getTime() + 120_000) throw new AppError('timeInFuture')
  if (current && current.startsAt >= at.toISOString()) throw new AppError('priceOrder')
  const id = `demo-price-${demoPrices().length + 1}`
  demoPrices().push(
    demoPrice(id, input.fuelId, current?.price ?? null, input.price, at, input.note),
  )
  for (const mark of input.marks) {
    demoSaveMark({ changeId: id, ...mark }, now)
  }
  return { startsAt: at.toISOString(), laterSales: 0 }
}

export function demoCancelPrice(id: string, reason: string, now: Date): void {
  if (demoRole() !== 'manager') throw new AppError('forbidden')
  const item = demoPrices().find((price) => price.id === id)
  if (!item) throw new AppError('notFound')
  const used = [...dailyStore.values()].some(
    (row) => row.fuelId === item.fuelId && row.soldAt >= item.startsAt,
  )
  if (used) throw new AppError('priceUsed')
  item.cancelledAt = now.toISOString()
  item.cancelReason = reason
}

/** Namuna: narx o'zgargan paytdagi ko'rsatkichni yozib qo'yish */
export function demoSaveMark(input: SaveMarkInput, now: Date): void {
  const item = demoPrices().find((price) => price.id === input.changeId)
  if (!item) throw new AppError('notFound')
  markStore.set(`${input.changeId}|${input.pumpId ?? item.fuelId}`, {
    mode: input.mode,
    value: input.value,
    source: input.source,
    mine: true,
    byName: demoRole() === 'manager' ? OWNER_NAME : CASHIER_NAME,
    at: now.toISOString(),
  })
}

// ── Kunlik sotuv (namuna) ──────────────────────────────────────────────────
// Saqlash, qulflash va ochish namuna rejimida ham ishlaydi (sahifa xotirasida, qayta yuklanguncha).

const DAILY_START_DAYS = 40
const dailyStore = new Map<string, DailyRow>()
// Namuna rejimidagi kirgan odam ismi bilan bir xil (auth/appGateway DEMO_NAMES)
const CASHIER_NAME = 'Nodira Aliyeva'
const OWNER_NAME = 'Rustam Karimov'

/** Namuna kolonkasining shu kungi sotuvi */
function demoDailyQuantity(pumpId: string, key: string): number {
  const rand = seeded(`daily-${pumpId}-${key}`)
  return Math.round((180 + rand() * 520) * 10) / 10
}

/** Kun boshidagi (avvalgi kunning yakuniy) ko'rsatkich */
function demoPrevMeter(pumpId: string, key: string, now: Date): number {
  const pump = DEMO_PUMPS.find((item) => item.id === pumpId)
  let meter = pump?.initialMeter ?? 0
  for (
    let day = toDateKey(addDays(now, -DAILY_START_DAYS));
    day < key;
    day = toDateKey(addDays(dateFromKey(day), 1))
  ) {
    const saved = dailyStore.get(`${day}|${pumpId}`)
    meter = saved?.currReading ?? roundMeter(meter + demoDailyQuantity(pumpId, day))
  }
  return meter
}

const roundMeter = (value: number) => Math.round(value * 1000) / 1000

function demoRole(): 'manager' | 'cashier' {
  const role = demoRoleOf()
  return role === 'admin' || role === 'owner' ? 'manager' : 'cashier'
}

/** Namunadagi kiritish qatorlari: hamma kolonkalar + kolonkasi yo'q AI-92 */
function demoLines(): Omit<DailyLine, 'prevReading' | 'hasLater' | 'prices' | 'row'>[] {
  const pumps = DEMO_PUMPS.filter((pump) => pump.isActive).map((pump) => ({
    key: pump.id,
    fuelId: pump.fuelId,
    pumpId: pump.id,
    pumpName: pump.name,
    hasMeter: pump.hasMeter,
    isActive: true,
  }))
  const pumpless = FUELS.filter((fuel) => !DEMO_PUMPS.some((pump) => pump.fuelId === fuel.id)).map(
    (fuel) => ({
      key: fuel.id,
      fuelId: fuel.id,
      pumpId: null,
      pumpName: null,
      hasMeter: false,
      isActive: true,
    }),
  )
  return [...pumps, ...pumpless]
}

/** Namunadagi kunlik yozuv vaqti: bugun — ertalab 09:12, o'tgan kun — 20:54 */
const generatedAt = (key: string, today: string) =>
  new Date(dateFromKey(key).getTime() + (key === today ? -2.8 : 8.9) * 3_600_000)

/** Oldingi ko'rsatkich olingan vaqt (hisoblagichsizda — kun boshi) */
function demoPrevAt(line: ReturnType<typeof demoLines>[number], key: string, now: Date): string {
  if (!line.hasMeter) return dayStart(key).toISOString()
  const before = toDateKey(addDays(dateFromKey(key), -1))
  return (
    dailyStore.get(`${before}|${line.key}`)?.soldAt ??
    generatedAt(before, toDateKey(now)).toISOString()
  )
}

/** Qatorga tegishli narx o'zgarishlari (serverdagi daily_line_prices kabi) */
function demoLinePrices(
  line: ReturnType<typeof demoLines>[number],
  key: string,
  row: DailyRow | null,
  now: Date,
): LinePrices | null {
  const isToday = key === toDateKey(now)
  const until =
    row?.soldAt ??
    (isToday ? now : new Date(dayStart(key).getTime() + 24 * 3_600_000 - 60_000)).toISOString()
  if (row?.isLocked && (!isToday || !line.hasMeter)) return null
  const prevAt = row?.isLocked ? row.soldAt : demoPrevAt(line, key, now)
  const to = row && isToday ? now.toISOString() : until
  return {
    prevAt,
    until,
    basePrice: demoFuelPrice(line.fuelId, prevAt),
    changes: demoChanges(line.fuelId, prevAt, to).map((item) => ({
      id: item.id,
      startsAt: item.startsAt,
      oldPrice: item.oldPrice ?? 0,
      price: item.price,
      later: row !== null && item.startsAt > row.soldAt,
      device:
        line.key === 'demo-p2' ? roundMeter(demoPrevMeter(line.key, key, now) + 96.4) : null,
      mark: markStore.get(`${item.id}|${line.key}`) ?? null,
    })),
  }
}

/** Hisob va narx bo'yicha qismlar (serverdagi daily_sale_save formulasi) */
function demoCompute(
  mode: DailyMode,
  value: number,
  prev: number | null,
  base: number,
  times: { from: string; to: string },
  changes: readonly PriceItem[],
  steps: readonly PriceStep[],
): { quantity: number; amount: number; unitPrice: number; parts: DailyPart[] } | null {
  const preview = previewSteps(mode, value, prev, base, steps)
  if (!preview) return null
  const bounds = [times.from, ...changes.map((item) => item.startsAt), times.to]
  let start = prev
  const parts = preview.parts.map((part, index): DailyPart => {
    const mark = steps[index]?.mark ?? null
    const end = mark ? mark.value : value
    const from = start
    if (mode === 'meter') start = end
    return {
      price: part.price,
      fromAt: bounds[index] ?? times.from,
      toAt: bounds[index + 1] ?? times.to,
      mode: mark?.mode ?? mode,
      from: mode === 'meter' ? from : null,
      to: mode === 'meter' ? end : null,
      quantity: part.quantity,
      amount: part.amount,
      source: mark?.source ?? null,
    }
  })
  const single = parts.length === 1 || preview.quantity === 0
  return {
    quantity: preview.quantity,
    amount: preview.amount,
    unitPrice: single
      ? (parts[parts.length - 1]?.price ?? base)
      : Math.round((preview.amount / preview.quantity) * 100) / 100,
    parts,
  }
}

function demoGeneratedRow(
  line: ReturnType<typeof demoLines>[number],
  key: string,
  now: Date,
): DailyRow | null {
  const today = toDateKey(now)
  // Bugun — faqat 1-kolonka ertalab kiritilgan; o'tgan kunlar — hammasi qulflangan
  if (key === today && line.key !== 'demo-p1') return null
  if (key > today) return null
  const sold = demoDailyQuantity(line.key, key)
  const prev = line.hasMeter ? demoPrevMeter(line.key, key, now) : null
  const at = generatedAt(key, today)
  const times = { from: demoPrevAt(line, key, now), to: at.toISOString() }
  const changes = demoChanges(line.fuelId, times.from, times.to)
  const mode: DailyMode = prev === null ? 'quantity' : 'meter'
  const curr = prev === null ? sold : roundMeter(prev + sold)
  const result = demoCompute(
    mode,
    curr,
    prev,
    demoFuelPrice(line.fuelId, times.from),
    times,
    changes,
    changes.map((change) => ({
      change,
      mark: {
        mode,
        source: 'manual',
        value:
          prev === null
            ? roundMeter(sold / 2)
            : (estimateMark(prev, curr, {
                prevAt: times.from,
                changeAt: change.startsAt,
                until: times.to,
              }) ?? prev),
      },
    })),
  )
  if (!result) return null
  const reopened = key === toDateKey(addDays(now, -1)) && line.key === 'demo-p2'
  return {
    id: `dd|${key}|${line.key}`,
    day: key,
    fuelId: line.fuelId,
    pumpId: line.pumpId,
    mode,
    visible: true,
    prevReading: prev,
    currReading: prev === null ? null : curr,
    ...result,
    manualPrice: false,
    soldAt: at.toISOString(),
    transactionId: `demo-tx-${key}-${line.key}`,
    shiftId: 'demo-shift',
    mine: demoRole() === 'cashier' && key === today,
    isLocked: true,
    lockedAt: new Date(at.getTime() + (reopened ? 40 * 60_000 : 0)).toISOString(),
    lockedByName: CASHIER_NAME,
    unlockedAt: reopened ? new Date(at.getTime() + 25 * 60_000).toISOString() : null,
    unlockedByName: reopened ? OWNER_NAME : null,
    unlockReason: reopened ? 'Raqam ikki marta yozilgan, kassir tuzatdi' : null,
    unlockCount: reopened ? 1 : 0,
    employeeName: CASHIER_NAME,
    createdByName: CASHIER_NAME,
    createdAt: at.toISOString(),
    note: null,
  }
}

function demoRowOf(key: string, lineKey: string, now: Date): DailyRow | null {
  const saved = dailyStore.get(`${key}|${lineKey}`)
  if (saved) return saved
  const line = demoLines().find((item) => item.key === lineKey)
  return line ? demoGeneratedRow(line, key, now) : null
}

export function demoKunlikDay(day: string | null, now: Date): KunlikDay {
  const today = toDateKey(now)
  const key = day ?? today
  const manager = demoRole() === 'manager'
  const base = demoKassaDay(key, now)
  const lines: DailyLine[] = demoLines().map((line) => {
    const row = demoRowOf(key, line.key, now)
    return {
      ...line,
      prevReading: line.hasMeter ? (row?.prevReading ?? demoPrevMeter(line.key, key, now)) : null,
      hasLater: line.hasMeter && key < today && !manager,
      prices: demoLinePrices(line, key, row, now),
      row,
    }
  })
  const rows = lines.flatMap((line) => (line.row ? [line.row] : []))
  const salesTotal = rows.reduce((sum, row) => sum + (row.amount ?? 0), 0)
  const rand = seeded(`daily-exp-${key}`)
  const expenses = {
    cash: 50_000 + Math.round(rand() * 150) * 1000,
    other: 40_000,
    count: 3,
  }
  const cashExpected = manager ? salesTotal - base.terminalFuel : null
  return {
    ...base,
    salesTotal,
    cashExpected,
    entries: [],
    fuels: base.fuels.map((fuel) => {
      const own = rows.filter((row) => row.fuelId === fuel.id)
      return {
        ...fuel,
        quantity: own.reduce((sum, row) => sum + (row.quantity ?? 0), 0),
        amount: own.reduce((sum, row) => sum + (row.amount ?? 0), 0),
        entries: own.length,
      }
    }),
    lines,
    priceChanges: demoChanges(
      '',
      dayStart(key).toISOString(),
      new Date(dayStart(key).getTime() + 24 * 3_600_000).toISOString(),
    ).map((item) => ({
      id: item.id,
      fuelId: item.fuelId,
      oldPrice: item.oldPrice ?? 0,
      price: item.price,
      startsAt: item.startsAt,
      byName: item.byName,
    })),
    canPrice: manager,
    manager,
    seeAll: manager,
    canCreate: true,
    canEnter: manager || key === today,
    shift: manager
      ? {
          state: 'manager',
          id: null,
          employeeName: null,
          scheduledStart: null,
          scheduledEnd: null,
          openedAt: null,
          nextStart: null,
        }
      : {
          state: 'open',
          id: 'demo-shift',
          employeeName: CASHIER_NAME,
          scheduledStart: new Date(dateFromKey(today).getTime() - 4 * 3_600_000).toISOString(),
          scheduledEnd: new Date(dateFromKey(today).getTime() + 8 * 3_600_000).toISOString(),
          openedAt: new Date(
            dateFromKey(today).getTime() - 4 * 3_600_000 + 2 * 60_000,
          ).toISOString(),
          nextStart: null,
        },
    expenses,
    cashInTill: cashExpected === null ? null : cashExpected - expenses.cash,
  }
}

/** Namuna: saqlash va qulflash (serverdagi daily_sale_save qoidalari bilan) */
export function demoSaveDaily(input: DailySaleInput, now: Date): DailyRow {
  const key = input.day ?? toDateKey(now)
  const lineKey = input.pumpId ?? input.fuelId
  const line = demoLines().find((item) => item.key === lineKey)
  if (!line) throw new AppError('pumpUnavailable')
  const existing = demoRowOf(key, lineKey, now)
  if (existing?.isLocked) throw new AppError('dayLocked')
  const prev = line.hasMeter ? (existing?.prevReading ?? demoPrevMeter(lineKey, key, now)) : null
  const mode = line.hasMeter ? 'meter' : input.mode
  const isToday = key === toDateKey(now)
  const soldAt =
    existing && !input.untilNow
      ? existing.soldAt
      : (isToday ? now : new Date(dayStart(key).getTime() + 24 * 3_600_000 - 60_000)).toISOString()
  const times = { from: demoPrevAt(line, key, now), to: soldAt }
  const fixed = input.unitPrice ?? (existing?.manualPrice ? existing.unitPrice : null)
  const changes = fixed === null ? demoChanges(line.fuelId, times.from, soldAt) : []
  for (const mark of input.marks) demoSaveMark({ ...mark, pumpId: line.pumpId }, now)
  const steps: PriceStep[] = changes.map((change) => ({
    change,
    mark: markStore.get(`${change.id}|${lineKey}`) ?? null,
  }))
  const problem = markProblem(mode, input.value, prev, steps)
  if (problem) {
    throw new AppError(problem.error === 'markRequired' ? 'priceMarkRequired' : 'markRange')
  }
  const base = fixed ?? demoFuelPrice(line.fuelId, times.from)
  const result = demoCompute(mode, input.value, prev, base, times, changes, steps)
  if (!result) throw new AppError(mode === 'meter' ? 'meterNotIncreased' : 'quantityRequired')
  const name = demoRole() === 'manager' ? OWNER_NAME : CASHIER_NAME
  const row: DailyRow = {
    id: `dd|${key}|${lineKey}`,
    day: key,
    fuelId: line.fuelId,
    pumpId: line.pumpId,
    visible: true,
    shiftId: existing?.shiftId ?? (demoRole() === 'manager' ? null : 'demo-shift'),
    note: null,
    mode,
    prevReading: prev,
    currReading: mode === 'meter' ? roundMeter(input.value) : null,
    ...result,
    manualPrice: fixed !== null,
    soldAt,
    transactionId: result.quantity > 0 ? `demo-tx-${key}-${lineKey}` : null,
    mine: true,
    isLocked: true,
    lockedAt: now.toISOString(),
    lockedByName: name,
    employeeName: existing?.employeeName ?? name,
    createdByName: existing?.createdByName ?? name,
    createdAt: existing?.createdAt ?? now.toISOString(),
    unlockedAt: existing?.unlockedAt ?? null,
    unlockedByName: existing?.unlockedByName ?? null,
    unlockReason: existing?.unlockReason ?? null,
    unlockCount: existing?.unlockCount ?? 0,
  }
  dailyStore.set(`${key}|${lineKey}`, row)
  return row
}

function demoRowById(id: string, now: Date): { storeKey: string; row: DailyRow } {
  const [, key = '', lineKey = ''] = id.split('|')
  const row = demoRowOf(key, lineKey, now)
  if (!row) throw new AppError('notFound')
  return { storeKey: `${key}|${lineKey}`, row }
}

/** Namuna: rahbar qulfni sabab bilan ochadi */
export function demoUnlockDaily(id: string, reason: string, now: Date): void {
  if (demoRole() !== 'manager') throw new AppError('forbidden')
  const { storeKey, row } = demoRowById(id, now)
  dailyStore.set(storeKey, {
    ...row,
    isLocked: false,
    unlockedAt: now.toISOString(),
    unlockedByName: OWNER_NAME,
    unlockReason: reason,
    unlockCount: row.unlockCount + 1,
  })
}

/** Namuna: rahbar ochilgan yozuvni yana qulflaydi */
export function demoLockDaily(id: string, now: Date): void {
  const { storeKey, row } = demoRowById(id, now)
  dailyStore.set(storeKey, {
    ...row,
    isLocked: true,
    lockedAt: now.toISOString(),
    lockedByName: OWNER_NAME,
  })
}

/** Birinchi kolonka qurilmaga ulangan: hisoblagichi kun boshidagi ko'rsatkichdan 214.6 oldinda */
export function demoPumpMeters(now: Date): PumpMeter[] {
  const pump = DEMO_PUMPS[1] ?? DEMO_PUMPS[0]
  const start = demoPrevMeter(pump.id, toDateKey(now), now)
  return [
    {
      pumpId: pump.id,
      meter: Math.round((start + 214.6) * 10) / 10,
      meterAt: new Date(now.getTime() - 3 * 60_000).toISOString(),
      volume: 214.6,
      volumeAt: new Date(now.getTime() - 3 * 60_000).toISOString(),
    },
  ]
}

export function demoRahbarDays(from: string, to: string, now: Date): RahbarDay[] {
  const out: RahbarDay[] = []
  for (let key = from; key <= to; key = toDateKey(addDays(dateFromKey(key), 1))) {
    const day = demoKassaDay(key, now)
    const rand = seeded(`exp-${key}`)
    out.push({
      day: key,
      sales: day.salesTotal,
      cash: day.cashExpected ?? 0,
      terminal: day.terminalNet,
      transfer: 0,
      otherIncome: Math.round(rand() * 400) * 1000,
      expense: Math.round(rand() * 2500) * 1000,
      fuels: day.fuels.map((fuel) => ({
        fuelId: fuel.id,
        quantity: fuel.quantity,
        amount: fuel.amount,
      })),
    })
  }
  return out
}

/** Namuna rejimidagi yoqilg'i turlari (Rahbar paneli nomlar uchun) */
export const DEMO_FUEL_NAMES = FUELS
