import {
  cashFlow,
  cashGap,
  expectedCash,
  groupByCategory,
  netResult,
} from '@/features/finance/calc'
import {
  DEMO_CATEGORIES,
  demoClosings,
  demoDailyFinance,
  demoRecords,
} from '@/features/finance/demo'
import { demoBoard } from '@/features/jamoa/demo'
import { DEMO_FUEL_NAMES } from '@/features/panels/demo'
import type { AiTaskResult } from '@/lib/ai-task'
import { addDays, dateFromKey, toDateKey } from '@/lib/dates'
import type {
  DayCategory,
  DayCheck,
  DayReport,
  MoneyEntry,
  MoneyKind,
  MoneyPanel,
  MoneySource,
  Receipt,
} from './types'

/** Namuna rejimi (?demo=1, faqat dev). Yozuvlar finance/demo.ts dagi bilan bir xil — sahifalar mos keladi. */

const SOURCES: Record<MoneyKind, readonly MoneySource[]> = {
  income: ['service', 'manual', 'service', 'terminal'],
  expense: ['manual', 'rule', 'manual', 'manual'],
}
const NOTES: Record<string, string> = {
  'demo-wash': 'Yengil mashina yuvish',
  'demo-shop': 'Ichimlik va shirinliklar',
  'demo-services': 'Balon damlash',
  'demo-power': 'Elektr uchun toʻlov',
  'demo-utilities': 'Suv va chiqindi',
  'demo-repair': 'Kolonka filtri almashtirildi',
  'demo-other-exp': 'Xoʻjalik mollari',
}
/** Xarajat kimga berilgan (namuna) */
const RECIPIENTS: Record<string, string> = {
  'demo-power': 'Hududiy elektr tarmoqlari',
  'demo-utilities': 'Suvsoz MCHJ',
  'demo-repair': 'Usta Botir · •••• 4417',
  'demo-other-exp': 'Mahalla doʻkoni',
}

export async function demoMoney(
  kind: MoneyKind,
  from: string,
  to: string,
  now: Date,
): Promise<MoneyEntry[]> {
  const records = await demoRecords(kind, from, to, now)
  return records.map((record, index) => {
    const salary = record.categoryId === 'demo-salary'
    const source: MoneySource = salary
      ? 'payroll'
      : (SOURCES[kind][index % SOURCES[kind].length] ?? 'manual')
    return {
      id: record.id,
      kind,
      categoryId: record.categoryId,
      amount: record.amount,
      method: source === 'terminal' ? 'card' : record.method,
      at: record.at,
      description: NOTES[record.categoryId] ?? null,
      source,
      employee: salary ? 'Akmal Namunov' : null,
      author: source === 'manual' || source === 'service' ? 'Namuna Kassir' : null,
      recipient: kind === 'expense' ? (RECIPIENTS[record.categoryId] ?? null) : null,
      hasReceipt: kind === 'expense' && record.method !== 'cash' && index % 2 === 0,
    }
  })
}

/** Namuna rejimida "AI o'qigani" (bir oz kutib) */
export async function demoReceipt(kind: MoneyKind): Promise<AiTaskResult<Receipt>> {
  await new Promise((resolve) => setTimeout(resolve, 900))
  const today = toDateKey(new Date())
  return {
    ok: true,
    data:
      kind === 'expense'
        ? {
            amount: 250_000,
            date: today,
            time: '09:05',
            recipient: 'Usta Botir · •••• 4417',
            method: 'card',
            categoryId: 'demo-repair',
            description: 'Kolonka filtri almashtirildi',
            confidence: 92,
          }
        : {
            amount: 120_000,
            date: today,
            time: null,
            recipient: null,
            method: 'cash',
            categoryId: null,
            description: 'Salon tozalash',
            confidence: 88,
          },
  }
}

/** Namuna chek rasmi: brauzerning o'zida chiziladi */
export function demoReceiptImage(): string {
  const canvas = document.createElement('canvas')
  canvas.width = 360
  canvas.height = 520
  const context = canvas.getContext('2d')
  if (!context) return ''
  context.fillStyle = '#fff'
  context.fillRect(0, 0, 360, 520)
  context.fillStyle = '#1f2937'
  context.font = 'bold 22px sans-serif'
  context.fillText('Oʻtkazma bajarildi', 28, 60)
  context.font = '16px sans-serif'
  const lines = [
    'Qabul qiluvchi: Usta Botir',
    'Karta: 8600 •••• 4417',
    'Summa: 250 000 soʻm',
    'Vaqt: 14:05',
  ]
  lines.forEach((line, index) => context.fillText(line, 28, 120 + index * 40))
  context.fillStyle = '#16a34a'
  context.fillRect(28, 300, 304, 6)
  return canvas.toDataURL('image/jpeg', 0.8)
}

export function demoMoneyPanel(now: Date): MoneyPanel {
  const today = toDateKey(now)
  const service = (
    id: number,
    name: string,
    price: number,
    categoryId: string,
    soldToday: number,
  ) => ({
    id: `demo-service-${id}`,
    name,
    price,
    categoryId,
    sortOrder: id,
    isActive: true,
    soldToday,
  })
  return {
    services: [
      service(1, 'Yengil mashina yuvish', 40_000, 'demo-wash', 7),
      service(2, 'Salon tozalash', 120_000, 'demo-wash', 1),
      service(3, 'Balon damlash', 5_000, 'demo-services', 12),
      service(4, 'Moy almashtirish', 60_000, 'demo-services', 2),
      service(5, 'Suv 0,5 l', 3_000, 'demo-shop', 18),
      service(6, 'Kofe', 12_000, 'demo-shop', 9),
    ],
    rules: [
      {
        id: 'demo-rule-1',
        type: 'expense',
        categoryId: 'demo-power',
        name: 'Elektr energiyasi',
        amount: 3_200_000,
        method: 'transfer',
        every: 'month',
        weekDay: null,
        monthDay: 5,
        startsOn: '2026-01-01',
        endsOn: null,
        auto: false,
        isActive: true,
      },
      {
        id: 'demo-rule-2',
        type: 'expense',
        categoryId: 'demo-utilities',
        name: 'Internet',
        amount: 250_000,
        method: 'transfer',
        every: 'month',
        weekDay: null,
        monthDay: 1,
        startsOn: '2026-01-01',
        endsOn: null,
        auto: true,
        isActive: true,
      },
      {
        id: 'demo-rule-3',
        type: 'income',
        categoryId: 'demo-services',
        name: 'Doʻkon ijarasi',
        amount: 1_500_000,
        method: 'transfer',
        every: 'month',
        weekDay: null,
        monthDay: 10,
        startsOn: '2026-01-01',
        endsOn: null,
        auto: true,
        isActive: true,
      },
    ],
    drafts: [
      {
        id: 'demo-draft-1',
        day: today,
        type: 'expense',
        name: 'Elektr energiyasi',
        categoryId: 'demo-power',
        amount: 3_200_000,
        method: 'transfer',
      },
    ],
    sources: [
      { id: 'demo-source-1', name: 'Kassa terminali', isActive: true, incomeCategoryId: null },
      {
        id: 'demo-source-2',
        name: 'Avtomoyka terminali',
        isActive: true,
        incomeCategoryId: 'demo-wash',
      },
    ],
  }
}

async function categories(kind: MoneyKind, day: string, now: Date): Promise<DayCategory[]> {
  const entries = await demoMoney(kind, day, day, now)
  return groupByCategory(entries).map((group) => {
    const category = DEMO_CATEGORIES.find((item) => item.id === group.categoryId)
    return {
      id: group.categoryId,
      name: { uz: category?.nameUz ?? '', ru: category?.nameRu ?? '' },
      amount: group.amount,
      count: group.count,
      auto: entries.filter(
        (entry) => entry.categoryId === group.categoryId && entry.source !== 'manual',
      ).length,
    }
  })
}

export async function demoDayReport(day: string, now: Date): Promise<DayReport> {
  const today = toDateKey(now)
  const key = (days: number) => toDateKey(addDays(dateFromKey(day), days))
  const [week, closings, cash, income, expenses] = await Promise.all([
    demoDailyFinance(key(-7), day, now),
    demoClosings(day, day, now),
    demoRecords('cash', day, day, now),
    categories('income', day, now),
    categories('expense', day, now),
  ])
  const data = week[7]
  const yesterday = week[6]
  const lastWeek = week[0]
  if (!data || !yesterday || !lastWeek) throw new Error('Namuna kuni topilmadi')
  const gap = cashGap(data)
  const past = day < today
  const closing = closings[0]
  const shares = [0.55, 0.28, 0.17]
  const hour = past
    ? 24
    : Number(new Date(now.getTime() + 5 * 3_600_000).toISOString().slice(11, 13)) + 1
  const weights = Array.from({ length: hour }, (_, index) =>
    Math.max(0.05, Math.sin(((index - 5) / 18) * Math.PI) + (index % 3) * 0.12),
  )
  const total = weights.reduce((sum, value) => sum + value, 0)
  const checks: DayCheck[] = [
    { code: 'sales', status: 'ok', params: { amount: data.fuel.total } },
    { code: 'opening', status: 'ok', params: { amount: data.opening } },
    {
      code: 'closing',
      status: data.closing === null ? 'unknown' : 'ok',
      params: { amount: data.closing, expected: expectedCash(data) },
    },
    {
      code: 'cash',
      status: gap === null ? 'unknown' : Math.abs(gap) < 1000 ? 'ok' : 'warn',
      params: { gap, expected: expectedCash(data), closing: data.closing },
    },
    {
      code: 'shifts',
      status: past ? 'ok' : 'warn',
      params: { open: past ? 0 : 2, absent: past ? 0 : 1 },
    },
    ...(day === today
      ? [{ code: 'drafts' as const, status: 'warn' as const, params: { count: 1 } }]
      : []),
  ]
  return {
    day,
    today,
    limited: false,
    canClose: true,
    data,
    cash: { flow: cashFlow(data), expected: expectedCash(data), gap },
    yesterday: {
      fuel: yesterday.fuel.total,
      income: yesterday.other.total,
      closing: yesterday.closing,
    },
    lastWeek: { fuel: lastWeek.fuel.total, income: lastWeek.other.total },
    profit: Math.round(netResult(data) * 0.18),
    profitComplete: true,
    fuels: DEMO_FUEL_NAMES.slice(0, 3).map((fuel, index) => {
      const amount = Math.round(data.fuel.total * (shares[index] ?? 0))
      return {
        id: fuel.id,
        name: fuel.name,
        unit: fuel.unit,
        colorSlot: fuel.colorSlot,
        quantity: Math.round(amount / (fuel.price || 5000)),
        amount,
      }
    }),
    income,
    expenses,
    hours: weights.map((weight, index) => ({
      hour: index,
      amount: Math.round((data.fuel.total * weight) / total / 1000) * 1000,
      count: Math.round((data.vehicles * weight) / total),
    })),
    shifts: demoBoard(day, day, now).shifts,
    cashRecords: [...cash].reverse().map((record) => ({
      id: record.id,
      type: record.cashType ?? 'cash_in',
      amount: record.amount,
      at: record.at,
      description: record.description,
      banknotes: null,
      by: 'Namuna Kassir',
    })),
    checks,
    closing: closing
      ? { closedAt: closing.closedAt, by: null, auto: true, note: null, data: closing.data }
      : null,
  }
}
