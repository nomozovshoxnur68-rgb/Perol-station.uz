/**
 * NAMUNA MA'LUMOT — faqat ishlab chiqishda dizaynni ko'rish uchun (?demo=1).
 * Bu raqamlar haqiqiy emas. Tayyor ilovaga (npm run build) bu fayl kirmaydi.
 * Kunlik raqamlar hisobotlar namunasi bilan bir xil (src/features/reports/demo-data.ts).
 */
import { DEMO_FUELS, demoDay } from '@/features/reports/demo-data'
import type { VehicleSalesPage } from '@/features/vehicles/api'
import { addDays, monthStartKey, toDateKey, weekStartKey } from '@/lib/dates'
import type { DashboardData, SalesPoint } from './types'

const MINUTE_MS = 60 * 1000

function minutesAgo(now: Date, minutes: number): string {
  return new Date(now.getTime() - minutes * MINUTE_MS).toISOString()
}

function series(values: number[], keyFor: (stepsAgo: number) => string): SalesPoint[] {
  return values.map((revenue, index) => ({ key: keyFor(values.length - 1 - index), revenue }))
}

export function createDemoDashboard(now: Date): DashboardData {
  const todayKey = toDateKey(now)
  // So'nggi 7 kun, eng oxirgisi — bugun
  const week = Array.from({ length: 7 }, (_, index) =>
    demoDay(toDateKey(addDays(now, index - 6)), todayKey),
  )
  const revenue = week.map((detail) => detail.day.revenue)
  const expenses = week.map((detail) => detail.day.expenses)
  const vehicles = week.map((detail) => detail.day.vehicles)
  const today = week[6]

  return {
    source: 'demo',
    kpis: {
      revenue: { today: revenue[6], yesterday: revenue[5], trend: revenue },
      expenses: { today: expenses[6], yesterday: expenses[5], trend: expenses },
      vehicles: { today: vehicles[6], yesterday: vehicles[5], trend: vehicles },
    },
    fuel: DEMO_FUELS.map((item) => ({
      id: item.id,
      name: item.name,
      kind: item.kind,
      unit: item.unit,
      colorSlot: item.colorSlot,
      stock: item.stock,
      capacity: item.capacity,
      soldToday: today.fuel.find((entry) => entry.fuelId === item.id)?.quantity ?? 0,
    })),
    sales: {
      day: series(revenue, (daysAgo) => toDateKey(addDays(now, -daysAgo))),
      week: series(
        [
          88_200_000, 93_500_000, 90_100_000, 97_800_000, 101_200_000, 99_400_000, 104_600_000,
          107_300_000,
        ],
        (weeksAgo) => weekStartKey(addDays(now, -7 * weeksAgo)),
      ),
      month: series(
        [
          362_000_000, 371_000_000, 398_000_000, 405_000_000, 421_000_000, 446_000_000, 452_000_000,
          439_000_000, 428_000_000, 417_000_000, 433_000_000, 197_300_000,
        ],
        (monthsAgo) => monthStartKey(now, monthsAgo),
      ),
    },
    recent: [
      {
        id: 'op1',
        kind: 'fuel_sale',
        amount: 207_550,
        occurredAt: minutesAgo(now, 4),
        fuelName: DEMO_FUELS[0].name,
      },
      {
        id: 'op2',
        kind: 'fuel_sale',
        amount: 240_000,
        occurredAt: minutesAgo(now, 7),
        fuelName: DEMO_FUELS[1].name,
      },
      {
        id: 'op3',
        kind: 'expense',
        amount: 350_000,
        occurredAt: minutesAgo(now, 48),
        description: 'Elektr energiyasi',
      },
      {
        id: 'op4',
        kind: 'fuel_delivery',
        amount: 12_000_000,
        occurredAt: minutesAgo(now, 75),
        fuelName: DEMO_FUELS[1].name,
      },
      { id: 'op5', kind: 'salary', amount: 2_500_000, occurredAt: minutesAgo(now, 110) },
      {
        id: 'op6',
        kind: 'income',
        amount: 150_000,
        occurredAt: minutesAgo(now, 160),
        description: 'Avtomoyka',
      },
    ],
    cash: {
      cash: Math.round(revenue[6] * 0.58),
      card: Math.round(revenue[6] * 0.33),
      transfer: revenue[6] - Math.round(revenue[6] * 0.58) - Math.round(revenue[6] * 0.33),
    },
    shift: {
      id: 'demo-shift',
      employeeName: 'Operator (namuna)',
      startedAt: minutesAgo(now, 5 * 60),
    },
  }
}

/** So'nggi mashinalar (namuna): maketdagi davlat raqamlari */
const DEMO_ARRIVALS: readonly {
  plate: string
  fuel: number
  quantity: number
  minutes: number
  payment: 'cash' | 'card' | 'transfer'
}[] = [
  { plate: '01A123QA', fuel: 0, quantity: 35, minutes: 4, payment: 'cash' },
  { plate: '10B456LA', fuel: 1, quantity: 40, minutes: 7, payment: 'card' },
  { plate: '90Z789KA', fuel: 2, quantity: 50, minutes: 9, payment: 'cash' },
  { plate: '01A777AA', fuel: 0, quantity: 28, minutes: 14, payment: 'transfer' },
  { plate: '40C321BA', fuel: 1, quantity: 32, minutes: 19, payment: 'cash' },
  { plate: '30D555DA', fuel: 2, quantity: 45, minutes: 26, payment: 'card' },
  { plate: '01M888MM', fuel: 0, quantity: 30, minutes: 33, payment: 'cash' },
  { plate: '25E404EA', fuel: 1, quantity: 36, minutes: 41, payment: 'cash' },
]

/** Bugungi sotuvlar (namuna) — dashboard, kamera va mashinalar sahifalari uchun */
export function createDemoTodaySales(now: Date, limit = 6): VehicleSalesPage {
  const today = demoDay(toDateKey(now), toDateKey(now))
  const rows = DEMO_ARRIVALS.slice(0, limit).map((arrival, index) => {
    const fuel = DEMO_FUELS[arrival.fuel]
    return {
      id: `demo-vehicle-${index}`,
      rowKey: `demo-vehicle-${index}`,
      recordedAt: minutesAgo(now, arrival.minutes),
      plate: arrival.plate,
      plateFromCamera: false,
      vehicleType: 'car' as const,
      notes: null,
      categoryId: fuel.id,
      quantity: arrival.quantity,
      unitPrice: fuel.price,
      amount: arrival.quantity * fuel.price,
      paymentMethod: arrival.payment,
      employeeName: 'Operator (namuna)',
      createdByName: null,
    }
  })
  return {
    totalRows: today.day.vehicles,
    vehicleCount: today.day.vehicles,
    totalAmount: today.day.fuelRevenue,
    byFuel: today.fuel.map((entry) => ({
      categoryId: entry.fuelId,
      quantity: entry.quantity,
      amount: entry.amount,
    })),
    rows,
  }
}
