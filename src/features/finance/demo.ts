import { addDays, dateFromKey, toDateKey } from '@/lib/dates'
import type { DayClosing, FinanceCategory, MoneyRecord, RecordKind } from './api'
import { emptyDay, type FinanceDay, type Method } from './calc'

/**
 * Namuna ma'lumotlar — FAQAT ishlab chiqishda (?demo=1) dizaynni ko'rish uchun.
 * Haqiqiy ilovada hech qachon ishlatilmaydi.
 * Har bir kun uchun raqamlar sanadan hosil qilinadi: sahifa yangilansa ham o'zgarmaydi.
 */

export const DEMO_CATEGORIES: FinanceCategory[] = [
  ['demo-salary', 'expense', 'Ish haqi', 'Заработная плата', 10],
  ['demo-fuel', 'expense', 'Yoqilgʻi xaridi', 'Закупка топлива', 20],
  ['demo-power', 'expense', 'Elektr energiyasi', 'Электроэнергия', 30],
  ['demo-utilities', 'expense', 'Kommunal xizmatlar', 'Коммунальные услуги', 40],
  ['demo-repair', 'expense', 'Taʼmirlash va xizmat koʻrsatish', 'Ремонт и обслуживание', 60],
  ['demo-other-exp', 'expense', 'Boshqa xarajatlar', 'Прочие расходы', 100],
  ['demo-wash', 'income', 'Avtomoyka', 'Автомойка', 10],
  ['demo-shop', 'income', 'Doʻkon', 'Магазин', 20],
  ['demo-services', 'income', 'Xizmatlar', 'Услуги', 30],
].map(([id, type, nameUz, nameRu, sortOrder]) => ({
  id: id as string,
  code: id === 'demo-salary' ? 'salary' : null,
  type: type as FinanceCategory['type'],
  nameUz: nameUz as string,
  nameRu: nameRu as string,
  sortOrder: sortOrder as number,
  isActive: true,
}))

/** Sanadan doimiy "tasodifiy" sonlar (mulberry32) */
function seeded(key: string): () => number {
  let seed = [...key].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 2654435761), 7)
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const round = (value: number, step = 1000) => Math.round(value / step) * step

function pickMethod(random: () => number): Method {
  const value = random()
  return value < 0.62 ? 'cash' : value < 0.9 ? 'card' : 'transfer'
}

/** Bitta kunning yozuvlari (kirim, chiqim, kassa) */
function dayRecords(key: string, now: Date): MoneyRecord[] {
  const todayKey = toDateKey(now)
  if (key > todayKey) return []
  const random = seeded(key)
  // dateFromKey — Toshkentda 12:00; 12 soat oldin — kun boshi (00:00)
  const base = dateFromKey(key).getTime() - 12 * 3_600_000
  const nowHour = key === todayKey ? (now.getTime() - base) / 3_600_000 : 23.9
  const at = (hour: number) =>
    new Date(base + Math.min(hour, Math.max(nowHour - 0.2, 0.1)) * 3_600_000).toISOString()
  const records: MoneyRecord[] = []
  const push = (record: Omit<MoneyRecord, 'id' | 'employeeId' | 'createdBy'>) =>
    records.push({
      ...record,
      id: `demo-${record.kind}-${key}-${records.length}`,
      employeeId: null,
      createdBy: null,
    })

  push({
    kind: 'cash',
    categoryId: '',
    cashType: 'opening',
    amount: round(1_500_000 + random() * 1_000_000, 10_000),
    method: 'cash',
    at: at(8),
    description: null,
  })
  const incomeCount = 2 + Math.floor(random() * 4)
  for (let index = 0; index < incomeCount; index += 1) {
    const category = DEMO_CATEGORIES[6 + Math.floor(random() * 3)]
    push({
      kind: 'income',
      categoryId: category.id,
      cashType: null,
      amount: round(40_000 + random() * 260_000),
      method: pickMethod(random),
      at: at(9 + random() * 12),
      description: null,
    })
  }
  const expenseCount = 1 + Math.floor(random() * 3)
  for (let index = 0; index < expenseCount; index += 1) {
    const category = DEMO_CATEGORIES[2 + Math.floor(random() * 4)]
    push({
      kind: 'expense',
      categoryId: category.id,
      cashType: null,
      amount: round(30_000 + random() * 420_000),
      method: random() < 0.7 ? 'cash' : 'transfer',
      at: at(10 + random() * 10),
      description: null,
    })
  }
  // Oy boshida ish haqi va yoqilg'i xaridi
  if (key.endsWith('-05')) {
    push({
      kind: 'expense',
      categoryId: 'demo-salary',
      cashType: null,
      amount: 18_400_000,
      method: 'transfer',
      at: at(11),
      description: null,
    })
  }
  if (random() < 0.18) {
    push({
      kind: 'expense',
      categoryId: 'demo-fuel',
      cashType: null,
      amount: round(9_000_000 + random() * 6_000_000, 100_000),
      method: 'transfer',
      at: at(12),
      description: null,
    })
  }
  if (random() < 0.4) {
    push({
      kind: 'cash',
      categoryId: '',
      cashType: 'cash_out',
      amount: round(3_000_000 + random() * 4_000_000, 100_000),
      method: 'cash',
      at: at(17),
      description: null,
    })
  }
  return records
}

/** Yoqilg'i savdosi (yozuvsiz, faqat kunlik yig'indi) */
function fuelOf(key: string): { vehicles: number; cash: number; card: number; transfer: number } {
  const random = seeded(`fuel-${key}`)
  const weekday = dateFromKey(key).getUTCDay()
  const vehicles = Math.round((weekday === 0 ? 95 : 130) + random() * 60)
  const total = vehicles * round(42_000 + random() * 12_000, 500)
  const cash = round(total * (0.58 + random() * 0.1))
  const card = round(total * (0.3 + random() * 0.05))
  return { vehicles, cash, card, transfer: total - cash - card }
}

function buildDay(key: string, now: Date, records: readonly MoneyRecord[]): FinanceDay {
  const day = emptyDay(key)
  if (key > toDateKey(now)) return day
  const fuel = fuelOf(key)
  const share = key === toDateKey(now) ? 0.45 : 1
  day.vehicles = Math.round(fuel.vehicles * share)
  for (const method of ['cash', 'card', 'transfer'] as const) {
    day.fuel[method] = round(fuel[method] * share)
    day.fuel.total += day.fuel[method]
  }
  for (const record of records) {
    if (record.kind === 'income' || record.kind === 'expense') {
      const split = record.kind === 'income' ? day.other : day.expense
      split.total += record.amount
      split[record.method] += record.amount
    } else if (record.cashType === 'opening') {
      if (day.opening === null) day.opening = record.amount
    } else if (record.cashType === 'cash_in') day.cashIn += record.amount
    else if (record.cashType === 'cash_out') day.cashOut += record.amount
  }
  // Kun oxiridagi sanoq: o'tgan kunlarda, ba'zan ozgina farq bilan
  if (key < toDateKey(now) && day.opening !== null) {
    const random = seeded(`close-${key}`)
    const expected =
      day.opening + day.fuel.cash + day.other.cash - day.expense.cash + day.cashIn - day.cashOut
    const gap = random() < 0.4 ? round((random() - 0.6) * 120_000) : 0
    day.closing = expected + gap
  }
  return day
}

function keysBetween(from: string, to: string): string[] {
  const keys: string[] = []
  for (let date = dateFromKey(from); toDateKey(date) <= to; date = addDays(date, 1)) {
    keys.push(toDateKey(date))
  }
  return keys
}

export async function demoDailyFinance(from: string, to: string, now: Date): Promise<FinanceDay[]> {
  return keysBetween(from, to).map((key) => buildDay(key, now, dayRecords(key, now)))
}

export async function demoRecords(
  kind: RecordKind,
  from: string,
  to: string,
  now: Date,
): Promise<MoneyRecord[]> {
  return keysBetween(from, to)
    .flatMap((key) => dayRecords(key, now))
    .filter((record) => record.kind === kind)
    .sort((a, b) => b.at.localeCompare(a.at))
}

/** O'tgan kunlar yopilgan; bittasi "yopilgandan keyin o'zgargan", kechagi — hali yopilmagan */
export async function demoClosings(from: string, to: string, now: Date): Promise<DayClosing[]> {
  const yesterday = toDateKey(addDays(now, -1))
  const changedKey = toDateKey(addDays(now, -4))
  return keysBetween(from, to)
    .filter((key) => key < yesterday)
    .map((key) => {
      const data = buildDay(key, now, dayRecords(key, now))
      if (key === changedKey) {
        data.expense.total -= 150_000
        data.expense.cash -= 150_000
      }
      return {
        key,
        data,
        closedBy: null,
        // Keyingi kuni 00:05 da (Toshkent) server avtomatik yopgan
        closedAt: new Date(dateFromKey(key).getTime() + 12 * 3_600_000 + 5 * 60_000).toISOString(),
      }
    })
}
