import { addDays, dateFromKey, toDateKey } from '@/lib/dates'
import { demoRahbarDays } from '../demo'
import type { ProfitCategory, ProfitReport, ProfitSpan } from './profit'

/**
 * Namuna foyda-zarar hisobi — FAQAT ishlab chiqishda (?demo=…) dizaynni ko'rish uchun.
 * Raqamlar namuna kunlik savdodan hosil qilinadi: tannarx — narxning ~80 %, komissiya — terminalning 1 %.
 * AI-92 ning xarid narxi "kiritilmagan" — ogohlantirish qanday ko'rinishini ko'rsatish uchun.
 */

const UNIT_COST_SHARE: Record<string, number | null> = {
  'demo-methane': 0.74,
  'demo-propane': 0.81,
  'demo-ai92': null,
}

const EXPENSES: { code: string; uz: string; ru: string; share: number; inProfit: boolean }[] = [
  { code: 'salary', uz: 'Ish haqi', ru: 'Заработная плата', share: 0.46, inProfit: true },
  { code: 'electricity', uz: 'Elektr energiyasi', ru: 'Электроэнергия', share: 0.24, inProfit: true },
  { code: 'maintenance', uz: 'Taʼmirlash', ru: 'Ремонт', share: 0.14, inProfit: true },
  { code: 'taxes', uz: 'Soliqlar va toʻlovlar', ru: 'Налоги и сборы', share: 0.1, inProfit: true },
  { code: 'other_expense', uz: 'Boshqa xarajatlar', ru: 'Прочие расходы', share: 0.06, inProfit: true },
]

function span(from: string, to: string, now: Date, detail: boolean): ProfitSpan {
  const rows = demoRahbarDays(from, to, now)
  const days = rows.map((row) => {
    let unknownRevenue = 0
    let cost = 0
    for (const fuel of row.fuels) {
      const share = UNIT_COST_SHARE[fuel.fuelId]
      if (share === null || share === undefined) unknownRevenue += fuel.amount
      else cost += Math.round(fuel.amount * share)
    }
    const commission = Math.round(row.terminal * 0.01)
    const profit = row.sales - unknownRevenue - cost + row.otherIncome - row.expense - commission
    return {
      day: row.day,
      revenue: row.sales,
      unknownRevenue,
      cost,
      income: row.otherIncome,
      expense: row.expense,
      commission,
      profit,
    }
  })
  const sum = (pick: (day: (typeof days)[number]) => number) =>
    days.reduce((total, day) => total + pick(day), 0)

  const fuels = new Map<string, { quantity: number; revenue: number; cost: number }>()
  for (const row of rows)
    for (const fuel of row.fuels) {
      const current = fuels.get(fuel.fuelId) ?? { quantity: 0, revenue: 0, cost: 0 }
      const share = UNIT_COST_SHARE[fuel.fuelId]
      fuels.set(fuel.fuelId, {
        quantity: current.quantity + fuel.quantity,
        revenue: current.revenue + fuel.amount,
        cost: current.cost + (share ? Math.round(fuel.amount * share) : 0),
      })
    }

  const expense = sum((day) => day.expense)
  const income = sum((day) => day.income)
  const expenses: ProfitCategory[] = EXPENSES.map((item, index) => ({
    id: `demo-exp-${index}`,
    code: item.code,
    name: { uz: item.uz, ru: item.ru },
    amount: Math.round(expense * item.share),
    count: Math.max(1, Math.round(days.length * item.share * 1.5)),
    inProfit: item.inProfit,
  }))
  const fuelPurchase = Math.round(sum((day) => day.cost) * 0.9)
  expenses.push({
    id: 'demo-exp-fuel',
    code: 'fuel_purchase',
    name: { uz: 'Yoqilgʻi xaridi', ru: 'Закупка топлива' },
    amount: fuelPurchase,
    count: Math.max(1, Math.round(days.length / 7)),
    inProfit: false,
  })

  const revenue = sum((day) => day.revenue)
  const unknownRevenue = sum((day) => day.unknownRevenue)
  const cost = sum((day) => day.cost)
  const commission = sum((day) => day.commission)
  return {
    from,
    to,
    revenue,
    unknownRevenue,
    cost,
    gross: revenue - unknownRevenue - cost,
    income,
    expense,
    fuelPurchase,
    commission,
    profit: sum((day) => day.profit),
    complete: unknownRevenue === 0,
    activeDays: days.filter((day) => day.revenue + day.income > 0).length,
    lossDays: days.filter((day) => day.profit < 0).length,
    days: detail ? days : [],
    fuels: detail
      ? [...fuels.entries()]
          .map(([fuelId, value]) => {
            const known = UNIT_COST_SHARE[fuelId] !== null && UNIT_COST_SHARE[fuelId] !== undefined
            return {
              fuelId,
              quantity: value.quantity,
              revenue: value.revenue,
              cost: known ? value.cost : null,
              profit: known ? value.revenue - value.cost : null,
            }
          })
          .sort((a, b) => b.revenue - a.revenue)
      : [],
    expenses: detail ? expenses.sort((a, b) => b.amount - a.amount) : [],
    incomeCategories: detail
      ? [
          {
            id: 'demo-inc-wash',
            code: 'car_wash',
            name: { uz: 'Avtomoyka', ru: 'Автомойка' },
            amount: Math.round(income * 0.7),
            count: days.length * 3,
            inProfit: true,
          },
          {
            id: 'demo-inc-shop',
            code: 'shop',
            name: { uz: 'Doʻkon', ru: 'Магазин' },
            amount: income - Math.round(income * 0.7),
            count: days.length * 5,
            inProfit: true,
          },
        ]
      : [],
  }
}

export function demoProfitReport(from: string, to: string, now: Date): ProfitReport {
  const length =
    Math.round((dateFromKey(to).getTime() - dateFromKey(from).getTime()) / 86_400_000) + 1
  const previousTo = toDateKey(addDays(dateFromKey(from), -1))
  const previousFrom = toDateKey(addDays(dateFromKey(from), -length))
  return {
    from,
    to,
    current: span(from, to, now, true),
    previous: span(previousFrom, previousTo, now, false),
    creditBalance: 3_450_000,
  }
}
