import { addDays, dateFromKey, toDateKey } from '@/lib/dates'
import type {
  RahbarDay,
  BankArrival,
  Correction,
  FuelBatch,
  KassaDay,
  KassaFuel,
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
      }
      // Bugungi kunda hali kelmagan vaqtdagi to'lov ko'rsatilmaydi
      if (at.getTime() <= Date.now()) out.push(payment)
    }
    if (out.length > 400) break
  }
  return out.sort((a, b) => b.paidAt.localeCompare(a.paidAt))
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

/** Birinchi kolonka qurilmaga ulangan: hisoblagichi bugungi oxirgi yozuvdan 214.6 oldinda */
export function demoPumpMeters(now: Date): PumpMeter[] {
  const pump = demoKassaDay(toDateKey(now), now).pumps[0]
  return [
    {
      pumpId: pump.id,
      meter: Math.round((pump.lastMeter + 214.6) * 10) / 10,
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
