import { DEMO_FUEL_NAMES } from '@/features/panels/demo'
import { levelFromFraction } from './geometry'
import type {
  CheckCode,
  CheckStatus,
  Tank,
  TankCheck,
  TankFuel,
  TankHistoryPoint,
  TankOverview,
  TankReading,
  TankVolumeAt,
} from './types'

/**
 * Namuna rejimi (?demo=1, faqat dev): metan ballonlari, propan va ikkita AI-92 rezervuari.
 * Bitta sensorga ulangan va to'lyapti, bittasida bosim baland, bittasi qo'lda o'lchanadi.
 */

const HOUR = 3_600_000
const DAY = 24 * HOUR

const check = (
  code: CheckCode,
  status: CheckStatus,
  params: Record<string, unknown> = {},
): TankCheck => ({ code, status, params })

type DemoTank = Omit<Tank, 'keyHint' | 'checks' | 'state'> & {
  volume: number
  pressure: number | null
  temperature: number
  water: number | null
  device: boolean
  rate: number | null
}

const base = {
  widthMm: null,
  cylinders: null,
  minPercent: 15,
  maxPercent: 95,
  pressureMin: null,
  pressureMax: null,
  autoDelivery: false,
  inspectionDue: null,
  note: null,
  isActive: true,
} as const

const TANKS: DemoTank[] = [
  {
    ...base,
    id: 'demo-tank-propane',
    name: 'Propan №1',
    fuelId: 'demo-propane',
    shape: 'horizontal',
    placement: 'above',
    capacity: 20_000,
    heightMm: 2_000,
    lengthMm: 6_400,
    maxPercent: 85,
    pressureMin: 2,
    pressureMax: 16,
    sortOrder: 1,
    volume: 12_840,
    pressure: 8.4,
    temperature: 14.2,
    water: 4,
    device: true,
    rate: 310,
  },
  {
    ...base,
    id: 'demo-tank-ai92',
    name: 'AI-92 №1',
    fuelId: 'demo-petrol',
    shape: 'horizontal',
    placement: 'under',
    capacity: 25_000,
    heightMm: 2_400,
    lengthMm: 5_530,
    sortOrder: 2,
    volume: 2_900,
    pressure: null,
    temperature: 11.6,
    water: 38,
    device: true,
    rate: 185,
  },
  {
    ...base,
    id: 'demo-tank-ai92-2',
    name: 'AI-92 №2',
    fuelId: 'demo-petrol',
    shape: 'vertical',
    placement: 'above',
    capacity: 10_000,
    heightMm: 3_200,
    widthMm: 2_000,
    lengthMm: null,
    sortOrder: 3,
    volume: 7_150,
    pressure: null,
    temperature: 12,
    water: 0,
    device: false,
    rate: null,
  },
  {
    ...base,
    id: 'demo-tank-methane',
    name: 'Metan ballonlari',
    fuelId: 'demo-methane',
    shape: 'cascade',
    placement: 'above',
    capacity: 2_400,
    heightMm: null,
    lengthMm: null,
    cylinders: 12,
    pressureMin: 100,
    pressureMax: 250,
    sortOrder: 4,
    volume: 1_950,
    pressure: 203,
    temperature: 15,
    water: null,
    device: true,
    rate: 95,
  },
]

function checksOf(tank: DemoTank, now: Date): TankCheck[] {
  const percent = Math.round((tank.volume / tank.capacity) * 1000) / 10
  const since = new Date(now.getTime() - (tank.device ? 2 : 5 * 60) * 60_000).toISOString()
  const low = percent <= tank.minPercent
  return [
    check('data', 'ok', { mode: tank.device ? 'device' : 'manual', since }),
    check('level', low ? 'warn' : 'ok', {
      percent,
      volume: tank.volume,
      min: tank.minPercent,
      max: tank.maxPercent,
      side: low ? 'low' : null,
    }),
    check('pressure', tank.pressure === null ? 'unknown' : 'ok', {
      pressure: tank.pressure,
      min: tank.pressureMin,
      max: tank.pressureMax,
    }),
    check('temperature', 'ok', { temperature: tank.temperature }),
    ...(tank.shape === 'cascade'
      ? []
      : [
          check('water', (tank.water ?? 0) >= 30 ? 'warn' : 'ok', { water: tank.water }),
          tank.fuelId === 'demo-petrol'
            ? check('balance', 'warn', { expected: 10_560, measured: 10_190, diff: -370 })
            : check('balance', 'ok', { expected: 13_300, measured: 13_288, diff: -12 }),
          check('book', 'ok', { measured: tank.volume, book: tank.volume + 60, diff: -60 }),
          check('refill', tank.id === 'demo-tank-propane' ? 'warn' : 'ok', {
            count: tank.id === 'demo-tank-propane' ? 1 : 0,
            since,
          }),
        ]),
    check('inspection', tank.id === 'demo-tank-ai92' ? 'warn' : 'unknown', {
      due: new Date(now.getTime() + 9 * DAY).toISOString().slice(0, 10),
      days: 9,
    }),
  ]
}

export function demoTankOverview(now: Date, admin: boolean): TankOverview {
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString()
  const tanks: Tank[] = TANKS.map(
    ({ volume, pressure, temperature, water, device, rate, ...tank }) => {
      const at = ago(device ? 2 * 60_000 : 5 * HOUR)
      // Qo'lda o'lchangan rezervuar: o'lchovdan keyin sotilgani hajmdan ayirilgan (hozirgi hajm)
      const gas = tank.shape === 'cascade'
      const sold = gas
        ? 0
        : device
          ? Math.round((rate ?? 0) / 30)
          : Math.round(tank.capacity * 0.03)
      return {
        ...tank,
        keyHint: admin && device ? 'zr_…4e1c' : null,
        state: {
          lastAt: at,
          volume,
          percent: Math.round((volume / tank.capacity) * 1000) / 10,
          liveBase: 'reading',
          soldSince: gas ? null : sold,
          cameSince: gas ? null : 0,
          liveShort: false,
          measured: volume + sold,
          measuredPercent: Math.round(((volume + sold) / tank.capacity) * 1000) / 10,
          volumeAt: at,
          volumeSource: device ? 'device' : 'manual',
          pressure,
          pressureAt: pressure === null ? null : at,
          temperature,
          temperatureAt: at,
          water,
          waterAt: water === null ? null : at,
          hasDevice: device,
          deviceLastSeenAt: device ? at : null,
          ratePerHour: rate,
        },
        checks: checksOf(
          { ...tank, volume, pressure, temperature, water, device, rate } as DemoTank,
          now,
        ),
      }
    },
  )
  // Panellar namunasida AI-92 — "demo-ai92", admin ro'yxatlarida — "demo-petrol"
  const names = DEMO_FUEL_NAMES.map((fuel) =>
    fuel.id === 'demo-ai92' ? { ...fuel, id: 'demo-petrol' } : fuel,
  )
  const fuels: TankFuel[] = names.map((fuel) => {
    const own = tanks.filter((tank) => tank.fuelId === fuel.id)
    const live = own.reduce((sum, tank) => sum + (tank.state.volume ?? 0), 0)
    const measured = own.reduce((sum, tank) => sum + (tank.state.measured ?? 0), 0)
    const perDay = fuel.id === 'demo-methane' ? 1_900 : fuel.id === 'demo-propane' ? 3_100 : 2_650
    return {
      id: fuel.id,
      kind: fuel.kind,
      name: fuel.name,
      unit: fuel.unit,
      colorSlot: fuel.colorSlot,
      price: fuel.price,
      tanks: own.length,
      gas: own.some((tank) => tank.shape === 'cascade'),
      capacity: own.reduce((sum, tank) => sum + tank.capacity, 0) || null,
      measured,
      live,
      measuredAt: ago(5 * HOUR),
      book: fuel.id === 'demo-methane' ? null : live + 60,
      soldToday: Math.round(perDay * 0.45),
      cameToday: fuel.id === 'demo-propane' ? 6_000 : 0,
      perDay,
      daysLeft: Math.round((live / perDay) * 10) / 10,
    }
  })
  return {
    fuels,
    tanks,
    refills: [
      {
        id: 'demo-refill-1',
        tankId: 'demo-tank-propane',
        status: 'pending',
        startedAt: ago(3.4 * HOUR),
        finishedAt: ago(3 * HOUR),
        volumeBefore: 7_810,
        volumeAfter: 13_790,
        quantity: 5_980,
      },
    ],
    alerts: [
      {
        id: 'demo-alert-1',
        kind: 'tank_low',
        severity: 'warn',
        entityId: 'demo-tank-ai92',
        params: {
          tank: 'AI-92 №1',
          fuel: 'AI-92',
          fuel_ru: 'АИ-92',
          unit: 'l',
          percent: 11.6,
          volume: 2_900,
          min: 15,
        },
        firstSeenAt: ago(4 * HOUR),
        explanation: {
          uz: 'Hozirgi sarf bilan yoqilgʻi ertaga tushgacha yetadi. Buyurtmani bugun bering.',
          ru: 'При текущем расходе топлива хватит до завтрашнего полудня. Закажите сегодня.',
        },
      },
      {
        id: 'demo-alert-2',
        kind: 'tank_water',
        severity: 'warn',
        entityId: 'demo-tank-ai92',
        params: { tank: 'AI-92 №1', fuel: 'AI-92', fuel_ru: 'АИ-92', unit: 'l', water: 38 },
        firstSeenAt: ago(9 * HOUR),
        explanation: null,
      },
    ],
    report: {
      status: 'warn',
      model: 'claude-opus-5-5',
      createdAt: ago(2 * HOUR),
      createdByName: 'Namuna foydalanuvchi',
      uz: {
        title: 'AI-92 ga bugun buyurtma bering',
        summary:
          'Propan va metan normada. AI-92 №1 da 11.6% qoldi va tubida 38 mm suv bor; kechagi balansda 370 l yetishmayapti.',
        findings: [
          {
            title: 'AI-92 №1',
            text: 'Daraja chegaradan past, suv qatlami 38 mm. Suv nasosga tushsa, mashinalar dvigateliga zarar yetadi.',
            status: 'warn',
          },
          {
            title: 'AI-92 balansi',
            text: 'Kecha 10 560 l boʻlishi kerak edi, oʻlchov 10 190 l. Sotuv toʻliq kiritilganini tekshiring.',
            status: 'warn',
          },
          { title: 'Propan №1', text: 'Bosim 8.4 bar, harorat 14 °C — normada.', status: 'ok' },
        ],
        actions: [
          'AI-92 uchun kamida 20 000 l buyurtma bering.',
          'AI-92 №1 tubidagi suvni chiqarib tashlang.',
          'Propan №1 ga kelgan 5 980 l qabulni tasdiqlang.',
        ],
      },
      ru: {
        title: 'Закажите АИ-92 сегодня',
        summary:
          'Пропан и метан в норме. В АИ-92 №1 осталось 11,6 %, на дне 38 мм воды; во вчерашнем балансе не хватает 370 л.',
        findings: [
          {
            title: 'АИ-92 №1',
            text: 'Уровень ниже границы, слой воды 38 мм. Вода в насосе повредит двигатели машин.',
            status: 'warn',
          },
          {
            title: 'Баланс АИ-92',
            text: 'Вчера должно было быть 10 560 л, замер — 10 190 л. Проверьте, все ли продажи внесены.',
            status: 'warn',
          },
          {
            title: 'Пропан №1',
            text: 'Давление 8,4 бар, температура 14 °C — в норме.',
            status: 'ok',
          },
        ],
        actions: [
          'Закажите не менее 20 000 л АИ-92.',
          'Слейте воду со дна АИ-92 №1.',
          'Подтвердите приём 5 980 л в Пропан №1.',
        ],
      },
    },
  }
}

/** Silliq "kunlik" o'zgarish: hajm kamayadi, har 3 kunda to'ladi; bosim va harorat tebranadi */
function pointAt(tank: DemoTank, at: number, now: number): Omit<TankHistoryPoint, 'at'> {
  const hours = (now - at) / HOUR
  const daily = Math.sin((at / DAY) * 2 * Math.PI)
  const round = (value: number, digits = 1) => Math.round(value * 10 ** digits) / 10 ** digits
  const perHour = tank.rate ?? 110
  const cycle = tank.shape === 'cascade' ? 6 : 72
  const since = hours % cycle
  const refilled = hours >= cycle ? tank.capacity * 0.45 : 0
  const volume = Math.min(
    tank.capacity * 0.93,
    tank.volume + since * perHour * 0.55 + refilled * (since / cycle),
  )
  return {
    volume: round(volume, 0),
    pressure: tank.pressure === null ? null : round(tank.pressure * (1 + daily * 0.04)),
    temperature: round(tank.temperature + daily * 3.4),
    water: tank.water,
  }
}

export function demoTankHistory(
  tankId: string,
  range: { start: string; end: string },
): TankHistoryPoint[] {
  const tank = TANKS.find((item) => item.id === tankId)
  if (!tank) return []
  const start = new Date(range.start).getTime()
  const end = Math.min(new Date(range.end).getTime(), Date.now())
  const count = tank.device ? 120 : 14
  return Array.from({ length: count }, (_, index) => {
    const at = start + ((end - start) * (index + 1)) / count
    return { at: new Date(at).toISOString(), ...pointAt(tank, at, Date.now()) }
  })
}

/** Namuna: o'tgan paytdagi hajm — hozirgidan, o'tgan soatlar uchun soatiga sotuv qo'shib */
export function demoTankVolumeAt(tankId: string, at: string, now: Date): TankVolumeAt | null {
  const tank = TANKS.find((item) => item.id === tankId)
  if (!tank || tank.shape === 'cascade') return null
  const hours = Math.max(0, (now.getTime() - new Date(at).getTime()) / HOUR)
  const perHour = (tank.rate ?? Math.round(tank.capacity * 0.012)) / 2
  const volume = Math.min(tank.capacity, Math.round(tank.volume + (hours % 72) * perHour))
  return {
    at,
    base: 'reading',
    baseAt: new Date(new Date(at).getTime() - 6 * HOUR).toISOString(),
    volume,
    percent: Math.round((volume / tank.capacity) * 1000) / 10,
  }
}

export function demoTankReadings(
  tankId: string,
  source: 'manual' | 'device',
  now: Date,
): TankReading[] {
  const tank = TANKS.find((item) => item.id === tankId)
  if (!tank || (source === 'device' && !tank.device)) return []
  const step = source === 'device' ? 10 * 60_000 : 12 * HOUR
  return Array.from({ length: source === 'device' ? 60 : 8 }, (_, index) => {
    const at = now.getTime() - (index + 0.4) * step
    const point = pointAt(tank, at, now.getTime())
    const volume = point.volume ?? 0
    return {
      id: `${tankId}-${source}-${index}`,
      tankId,
      source,
      recordedAt: new Date(at).toISOString(),
      levelMm: tank.heightMm
        ? Math.round(levelFromFraction(tank.shape, volume / tank.capacity) * tank.heightMm)
        : null,
      volume,
      pressure: point.pressure,
      temperature: point.temperature,
      waterMm: point.water,
      note: source === 'manual' && index === 0 ? 'Metroshtok bilan oʻlchandi' : null,
      createdBy: source === 'manual' ? 'demo-user' : null,
      createdByName: source === 'manual' ? 'Namuna foydalanuvchi' : null,
      createdAt: new Date(at).toISOString(),
    }
  })
}
