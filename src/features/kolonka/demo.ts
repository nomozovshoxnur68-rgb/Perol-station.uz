import { DEMO_PUMPS } from '@/features/panels/demo'
import type { PumpOverview, PumpReading, PumpSale } from './types'

/**
 * Namuna rejimi (?demo=1, faqat dev): 3 ta kolonka — biri qurilmaga ulangan, biri
 * uzoq vaqt jim, biri umuman ulanmagan. Bosim 195–205 atrofida o'zgaradi.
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

const PRICES: Record<string, number> = { 'demo-methane': 4500, 'demo-propane': 6200 }

/** Bitta kolonkaning so'nggi `hours` soatdagi yozuvlari (har ~20 daqiqada) */
function readingsFor(pumpId: string, now: Date, hours: number): PumpReading[] {
  const pump = DEMO_PUMPS.find((item) => item.id === pumpId)
  if (!pump || pumpId === 'demo-p3') return []
  const rand = seeded(`kolonka-${pumpId}`)
  const price = PRICES[pump.fuelId] ?? 4500
  const out: PumpReading[] = []
  // Ikkinchi kolonka 3 soatdan beri jim (qurilma uzilgan)
  const silentFor = pumpId === 'demo-p2' ? 3 * 60 : 0
  const steps = Math.floor((hours * 60) / 20)
  let meter = pump.initialMeter + 4_000
  for (let index = steps; index >= 0; index -= 1) {
    const minutesAgo = index * 20 + Math.floor(rand() * 6)
    if (minutesAgo < silentFor) continue
    const volume = Math.round((6 + rand() * 14) * 100) / 100
    meter += volume
    out.push({
      id: `${pumpId}-r${index}`,
      pumpId,
      source: 'device',
      recordedAt: new Date(now.getTime() - minutesAgo * 60_000).toISOString(),
      volume,
      unitPrice: price,
      amount: Math.round(volume * price),
      pressure: Math.round((196 + rand() * 9) * 10) / 10,
      temperature: Math.round((4 + rand() * 6) * 10) / 10,
      meterTotal: Math.round(meter * 1000) / 1000,
      note: null,
      deviceRef: `evt-${index}`,
      createdBy: null,
      createdByName: null,
    })
  }
  out.push({
    id: `${pumpId}-manual`,
    pumpId,
    source: 'manual',
    recordedAt: new Date(now.getTime() - 95 * 60_000).toISOString(),
    volume: null,
    unitPrice: null,
    amount: null,
    pressure: 199,
    temperature: null,
    meterTotal: null,
    note: 'Manometr bilan tekshirildi',
    deviceRef: null,
    createdBy: 'demo-cashier',
    createdByName: 'Dilnoza Karimova',
  })
  return out.sort((a, b) => b.recordedAt.localeCompare(a.recordedAt))
}

export function demoPumpReadings(
  pumpId: string,
  range: { start: string; end: string },
  now: Date,
): PumpReading[] {
  return readingsFor(pumpId, now, 72).filter(
    (reading) => reading.recordedAt >= range.start && reading.recordedAt < range.end,
  )
}

export function demoPumpSales(pumpId: string, now: Date): PumpSale[] {
  if (pumpId === 'demo-p3') return []
  const pump = DEMO_PUMPS.find((item) => item.id === pumpId)
  const start = (pump?.initialMeter ?? 0) + 3_200
  return [
    {
      id: `${pumpId}-s1`,
      soldAt: new Date(now.getTime() - 30 * 60_000).toISOString(),
      quantity: 412.5,
      amount: 412.5 * (PRICES[pump?.fuelId ?? ''] ?? 4500),
      meterStart: start,
      meterEnd: start + 412.5,
    },
  ]
}

export function demoPumpOverview(now: Date, isAdmin: boolean): PumpOverview[] {
  const dayStart = new Date(now)
  dayStart.setHours(0, 0, 0, 0)
  return DEMO_PUMPS.map((pump) => {
    const readings = readingsFor(pump.id, now, 24).filter(
      (reading) => new Date(reading.recordedAt) >= dayStart,
    )
    const device = readings.filter((reading) => reading.source === 'device')
    const pressures = readings.flatMap((reading) =>
      reading.pressure === null ? [] : [reading.pressure],
    )
    const last = readings[0] ?? null
    const lastPressure = readings.find((reading) => reading.pressure !== null) ?? null
    const sales = demoPumpSales(pump.id, now)
    return {
      id: pump.id,
      name: pump.name,
      fuelId: pump.fuelId,
      hasMeter: pump.hasMeter,
      initialMeter: pump.initialMeter,
      tankId: pump.tankId,
      sortOrder: pump.sortOrder,
      isActive: pump.isActive,
      deviceKeyHint: isAdmin && pump.id !== 'demo-p3' ? `zk_…${pump.id.slice(-2)}9f` : null,
      deviceLastSeenAt: device[0]?.recordedAt ?? null,
      hasKey: isAdmin ? pump.id !== 'demo-p3' : null,
      last: last
        ? {
            recordedAt: last.recordedAt,
            source: last.source,
            volume: last.volume,
            amount: last.amount,
            pressure: last.pressure,
            temperature: last.temperature,
            meterTotal: last.meterTotal,
          }
        : null,
      lastPressure:
        lastPressure?.pressure != null
          ? { value: lastPressure.pressure, at: lastPressure.recordedAt }
          : null,
      today: {
        count: readings.length,
        volume: readings.reduce((sum, reading) => sum + (reading.volume ?? 0), 0),
        amount: readings.reduce((sum, reading) => sum + (reading.amount ?? 0), 0),
        pressureMin: pressures.length ? Math.min(...pressures) : null,
        pressureMax: pressures.length ? Math.max(...pressures) : null,
      },
      kassaToday: {
        quantity: sales.reduce((sum, sale) => sum + sale.quantity, 0),
        amount: sales.reduce((sum, sale) => sum + sale.amount, 0),
      },
      editors:
        pump.id === 'demo-p1'
          ? [{ id: 'demo-cashier', fullName: 'Dilnoza Karimova', role: 'cashier' }]
          : [],
      canEdit: isAdmin || pump.id === 'demo-p1',
    }
  })
}
