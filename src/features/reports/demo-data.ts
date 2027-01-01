/**
 * NAMUNA MA'LUMOT — faqat ishlab chiqishda dizaynni ko'rish uchun (?demo=1).
 * Bu raqamlar haqiqiy emas. Tayyor ilovaga (npm run build) bu fayl kirmaydi.
 *
 * Har bir kun uchun raqamlar sanadan "tasodifiy, lekin har safar bir xil" hosil qilinadi:
 * sahifani yangilaganda ham grafik o'zgarmaydi.
 */
import type { FuelKind, LocalizedText } from '@/features/dashboard/types'
import { addDays, dateFromKey, getTashkentDateParts, toDateKey } from '@/lib/dates'
import { emptyDay, type FinanceDay } from '@/features/finance/calc'
import type { FuelUnit } from '@/lib/format'
import { sumKinds, type KindTotal } from './money'
import type { ReportData, ReportDay, ReportFuelDay } from './types'

export interface DemoFuel {
  id: string
  name: LocalizedText
  kind: FuelKind
  unit: FuelUnit
  colorSlot: number
  price: number
  /** Bugungi sotuv (rasmdagi maketdagi raqamlar) */
  today: number
  /** Odatdagi kunlik sotuv va tebranish */
  base: number
  spread: number
  stock: number
  capacity: number | null
}

export const DEMO_FUELS: readonly DemoFuel[] = [
  {
    id: 'demo-methane',
    name: { uz: 'Metan', ru: 'Метан' },
    kind: 'methane',
    unit: 'm3',
    colorSlot: 3,
    price: 5_930,
    today: 2_150,
    base: 1_850,
    spread: 600,
    stock: 1_250,
    capacity: null,
  },
  {
    id: 'demo-propane',
    name: { uz: 'Propan', ru: 'Пропан' },
    kind: 'propane',
    unit: 'l',
    colorSlot: 1,
    price: 6_000,
    today: 1_420,
    base: 1_200,
    spread: 450,
    stock: 850,
    capacity: 8_000,
  },
  {
    id: 'demo-petrol',
    name: { uz: 'Benzin AI-92', ru: 'Бензин АИ-92' },
    kind: 'petrol',
    unit: 'l',
    colorSlot: 2,
    price: 8_000,
    today: 980,
    base: 900,
    spread: 350,
    stock: 620,
    capacity: 10_000,
  },
]

const DEMO_EXPENSE_CATEGORIES: readonly { id: string; name: LocalizedText; share: number }[] = [
  { id: 'demo-salary', name: { uz: 'Ish haqi', ru: 'Зарплата' }, share: 0.46 },
  { id: 'demo-power', name: { uz: 'Elektr energiyasi', ru: 'Электроэнергия' }, share: 0.24 },
  { id: 'demo-repair', name: { uz: 'Taʼmirlash', ru: 'Ремонт' }, share: 0.18 },
  { id: 'demo-other', name: { uz: 'Boshqa xarajatlar', ru: 'Прочие расходы' }, share: 0.12 },
]

/** Sana kalitidan 0..1 oralig'idagi "tasodifiy" son (har safar bir xil) */
function seeded(key: string, salt: number): number {
  let hash = 2166136261 ^ salt
  for (const char of key) {
    hash ^= char.charCodeAt(0)
    hash = Math.imul(hash, 16777619)
  }
  hash ^= hash >>> 13
  hash = Math.imul(hash, 0x5bd1e995)
  hash ^= hash >>> 15
  return (hash >>> 0) / 4294967295
}

interface DemoDayDetail {
  day: ReportDay
  fuel: ReportFuelDay[]
}

/** Bitta kun uchun namuna raqamlar. Bugun (todayKey) — maketdagi aniq raqamlar */
export function demoDay(key: string, todayKey: string): DemoDayDetail {
  if (key > todayKey) {
    return {
      day: { key, vehicles: 0, fuelRevenue: 0, otherIncome: 0, revenue: 0, expenses: 0, net: 0 },
      fuel: [],
    }
  }
  const isToday = key === todayKey
  const weekday = getTashkentDateParts(dateFromKey(key)).weekday
  const weekendBoost = weekday === 0 || weekday === 6 ? 1.12 : 1
  // Yil davomida yengil o'sish
  const growth = 0.9 + 0.1 * (Number(key.slice(5, 7)) / 12)

  const fuel = DEMO_FUELS.map((item, index) => {
    const quantity = isToday
      ? item.today
      : Math.round(
          (item.base + (seeded(key, index + 1) - 0.5) * 2 * item.spread) * weekendBoost * growth,
        )
    return { key, fuelId: item.id, quantity, amount: quantity * item.price }
  })
  const fuelRevenue = fuel.reduce((sum, item) => sum + item.amount, 0)
  const vehicles = isToday ? 245 : Math.round(fuelRevenue / 118_000)
  const otherIncome = isToday ? 150_000 : Math.round(80_000 + seeded(key, 9) * 220_000)
  const expenses = isToday
    ? 8_500_000
    : Math.round((5_800_000 + seeded(key, 11) * 3_400_000) / 10_000) * 10_000
  const revenue = fuelRevenue + otherIncome
  return {
    day: { key, vehicles, fuelRevenue, otherIncome, revenue, expenses, net: revenue - expenses },
    fuel,
  }
}

/** Hisobotdagi kunlar bilan bir xil savdo — to'lov turlariga bo'lingan holda */
export function createDemoMoney(from: string, to: string, now: Date): FinanceDay[] {
  const todayKey = toDateKey(now)
  // Tekshiruv ro'yxati ko'rinishi uchun: bitta kunda terminal kiritilmagan
  const forgotten = toDateKey(addDays(now, -3))
  const days: FinanceDay[] = []
  for (let date = dateFromKey(from); toDateKey(date) <= to; date = addDays(date, 1)) {
    const { day } = demoDay(toDateKey(date), todayKey)
    const result = emptyDay(day.key)
    const round = (value: number) => Math.round(value / 1000) * 1000
    const total = day.fuelRevenue
    const card = day.key === forgotten ? 0 : round(total * (0.34 + seeded(day.key, 21) * 0.14))
    const transfer = round(total * 0.04)
    const given = round(total * 0.03)
    result.vehicles = day.vehicles
    result.fuel = { total, card, transfer, cash: total - card - transfer - given }
    result.credit = { given, backCash: round(given * 0.6), backCard: 0, backTransfer: 0 }
    result.other = { total: day.otherIncome, cash: day.otherIncome, card: 0, transfer: 0 }
    const transferred = round(day.expenses * 0.3)
    result.expense = {
      total: day.expenses,
      cash: day.expenses - transferred,
      card: 0,
      transfer: transferred,
    }
    days.push(result)
  }
  return days
}

export function createDemoKinds(from: string, to: string, now: Date): KindTotal[] {
  return sumKinds(
    createDemoMoney(from, to, now).flatMap((day) => {
      const card = day.fuel.card
      if (card === 0) return []
      const part = (share: number) => Math.round((card * share) / 1000) * 1000
      const [humo, payme, click] = [part(0.37), part(0.09), part(0.05)]
      return [
        { kind: 'uzcard' as const, count: 46, net: card - humo - payme - click },
        { kind: 'humo' as const, count: 35, net: humo },
        { kind: 'payme' as const, count: 9, net: payme },
        { kind: 'click' as const, count: 6, net: click },
      ]
    }),
  )
}

export function createDemoReport(from: string, to: string, now: Date): ReportData {
  const todayKey = toDateKey(now)
  const days: ReportDay[] = []
  const fuelDaily: ReportFuelDay[] = []
  for (let date = dateFromKey(from); toDateKey(date) <= to; date = addDays(date, 1)) {
    const detail = demoDay(toDateKey(date), todayKey)
    days.push(detail.day)
    fuelDaily.push(...detail.fuel.filter((item) => item.quantity > 0))
  }
  const totalExpenses = days.reduce((sum, day) => sum + day.expenses, 0)

  return {
    source: 'demo',
    from,
    to,
    days,
    fuelDaily,
    fuel: DEMO_FUELS.map((item) => {
      const own = fuelDaily.filter((entry) => entry.fuelId === item.id)
      return {
        id: item.id,
        name: item.name,
        kind: item.kind,
        unit: item.unit,
        colorSlot: item.colorSlot,
        quantity: own.reduce((sum, entry) => sum + entry.quantity, 0),
        amount: own.reduce((sum, entry) => sum + entry.amount, 0),
      }
    }),
    expenseCategories: DEMO_EXPENSE_CATEGORIES.map((category) => ({
      id: category.id,
      name: category.name,
      amount: Math.round(totalExpenses * category.share),
    })),
  }
}
