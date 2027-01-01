// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { fetchDailyFinance } from '@/features/finance/api'
import { sumFinance } from '@/features/finance/calc'
import { addTerminalPayment } from '@/features/panels/api'
import { fetchProfitReport, profitState } from '@/features/panels/profit/profit'
import { addDays, toDateKey } from '@/lib/dates'
import { openTestDb, pgClient, session } from '@/test/pgClient'
import { fetchReport, fetchTerminalKinds } from './api'
import { previousSpan } from './calc'
import { moneyIssues, moneyRows, moneyScheme, soldFuels, sumRows } from './money'

/**
 * Hisobotlar uch xil funksiyadan o'qiydi: report_summary (litr, xarajat toifalari),
 * daily_finance (terminal, naqd, nasiya) va terminal_days (karta turlari). Bu test ularni
 * haqiqiy baza sxemasida bitta ma'lumotdan hisoblatib, bir-biriga tengligini tekshiradi.
 */

vi.mock('@/lib/api-client', async (original) => ({
  ...(await original<object>()),
  requireClient: () => pgClient,
}))
vi.mock('@/lib/supabase', async (original) => ({
  ...(await original<object>()),
  getSupabaseClient: () => pgClient,
}))

const key = (daysAgo: number) => toDateKey(addDays(new Date(), -daysAgo))
const today = key(0)
const span = { from: key(3), to: key(1) }

let admin = ''

beforeAll(async () => {
  const { db, createUser } = await openTestDb()
  admin = await createUser('admin@example.com', 'Admin')
  const owner = await createUser('ega@example.com', 'Ega')
  await db.query(
    "update public.profiles set role = 'owner'::public.app_role, is_active = true where id = $1",
    [owner],
  )
  session.actor = owner
  const run = async (sql: string, params: unknown[] = []) =>
    (await session.helpers!.queryAs(db, owner, sql, params)).rows[0]

  const fuel = async (kind: string, name: string, unit: string, price: number) =>
    String(
      (
        await run(
          `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
           values ($1::public.fuel_kind, $2, $2, $3, $4) returning id`,
          [kind, name, unit, price],
        )
      )?.id,
    )
  const propane = await fuel('propane', 'Propan', 'l', 10_000)
  const methane = await fuel('methane', 'Metan', 'm3', 5_000)
  const sell = (day: string, id: string, quantity: number, amount: number) =>
    run(
      "select public.save_vehicle_sale(null, $1::timestamptz, null, 'car', $2, $3, $4, 'cash', null)",
      [`${day}T12:00:00+05:00`, id, quantity, amount],
    )
  const pay = (day: string, kind: 'uzcard' | 'humo', amount: number, isRefund = false) =>
    addTerminalPayment({
      kind,
      amount,
      isRefund,
      receiptNo: null,
      note: null,
      paidAt: `${day}T13:00:00+05:00`,
    })
  const category = async (code: string) =>
    String((await run('select id from public.finance_categories where code = $1', [code]))?.id)
  const electricity = await category('electricity')
  const salary = await category('salary')
  const spend = (day: string, id: string, amount: number, method: string) =>
    run(
      `insert into public.expenses (category_id, amount, payment_method, spent_at)
       values ($1, $2, $3::public.payment_method, $4::timestamptz)`,
      [id, amount, method, `${day}T15:00:00+05:00`],
    )

  // Oldingi davr: uning xarajati joriy davr toifalariga qo'shilib ketmasligi kerak
  await sell(key(5), propane, 50, 500_000)
  await spend(key(5), electricity, 777_000, 'cash')
  // Joriy davr
  await sell(key(3), propane, 100, 1_000_000)
  await pay(key(3), 'uzcard', 300_000)
  await pay(key(3), 'humo', 250_000)
  await pay(key(3), 'humo', 50_000, true)
  await spend(key(3), electricity, 100_000, 'cash')
  await sell(key(2), propane, 30, 330_000) // narxi boshqa kun
  await sell(key(2), methane, 20, 100_000)
  await pay(key(2), 'humo', 200_000)
  await spend(key(2), salary, 60_000, 'transfer')
  await sell(key(1), propane, 10, 100_000) // terminal kiritilmagan kun
}, 300_000)

afterAll(async () => {
  await session.db?.close()
})

describe('hisobot: uchta manba bir xil raqam beradi', () => {
  it('savdo = terminal + naqd, karta turlari = terminal, sxema teng', async () => {
    const [report, days, kinds] = await Promise.all([
      fetchReport(span.from, span.to),
      fetchDailyFinance(span.from, span.to),
      fetchTerminalKinds(span.from, span.to),
    ])
    const total = sumRows(moneyRows(days, report.fuel, report.fuelDaily))
    expect(total).toMatchObject({
      income: 1_530_000,
      card: 700_000,
      cash: 830_000,
      expense: 160_000,
      cashLeft: 730_000, // 830 000 − naqd xarajat 100 000
      net: 1_370_000,
      volume: { l: 140, m3: 20 },
    })
    expect(kinds).toEqual([
      { kind: 'humo', count: 2, net: 400_000 },
      { kind: 'uzcard', count: 1, net: 300_000 },
    ])

    const fuels = soldFuels(report.fuel, report.fuelDaily, span)
    const steps = moneyScheme(sumFinance(days), fuels, kinds)
    expect(steps.map((step) => step.ok)).toEqual([true, true, true, true])
    // Karta turlari yig'indisi aynan terminal summasi: bog'lovchi qator kerak emas
    expect(steps[1].lines[1].parts?.every((part) => part.type === 'kind')).toBe(true)
    expect(moneyIssues(days, steps, today)).toEqual([
      { key: 'noTerminal', days: [key(1)], amount: null },
    ])
  })

  it('xarajat toifalari faqat shu davrniki, jami bilan teng; oldingi davr alohida', async () => {
    const report = await fetchReport(span.from, span.to)
    const categories = report.expenseCategories.reduce((sum, item) => sum + item.amount, 0)
    expect(categories).toBe(160_000)
    expect(categories).toBe(report.days.reduce((sum, day) => sum + day.expenses, 0))

    const before = previousSpan(span)
    const previous = await fetchReport(before.from, before.to)
    expect(previous.expenseCategories.map((item) => item.amount)).toEqual([777_000])
  })

  it("xarid narxi yo'q: bazaning «foyda»si faqat xarajat — sahifa uni zarar deb ko'rsatmaydi", async () => {
    const { current } = await fetchProfitReport(span.from, span.to)
    expect(current.profit).toBe(-160_000)
    expect(profitState(current)).toBe('unknown')
  })

  it('2 yillik oraliqda ham kunlar tushib qolmaydi (baza 400 kunda kesadi)', async () => {
    const days = await fetchDailyFinance(key(729), today)
    expect(days).toHaveLength(730)
    expect(new Set(days.map((day) => day.key)).size).toBe(730)
    expect(sumFinance(days).income.total).toBe(2_030_000)
    const kinds = await fetchTerminalKinds(key(729), today)
    expect(kinds.reduce((sum, item) => sum + item.net, 0)).toBe(700_000)
  })
})

describe('ikkita zapravka: raqamlar aralashmaydi', () => {
  it('hisobot faqat tanlangan zapravkaniki, qaytilganda birinchisi oʻzgarmagan', async () => {
    const owner = session.actor
    session.actor = admin
    const run = async (sql: string, params: unknown[] = []) =>
      (await session.helpers!.queryAs(session.db!, admin, sql, params)).rows[0]
    const totals = async () => {
      const [report, days, kinds] = await Promise.all([
        fetchReport(span.from, span.to),
        fetchDailyFinance(span.from, span.to),
        fetchTerminalKinds(span.from, span.to),
      ])
      const total = sumRows(moneyRows(days, report.fuel, report.fuelDaily))
      return {
        income: total.income,
        card: total.card,
        cash: total.cash,
        expense: total.expense,
        kinds: kinds.reduce((sum, item) => sum + item.net, 0),
        categories: report.expenseCategories.reduce((sum, item) => sum + item.amount, 0),
      }
    }
    try {
      const first = String((await run('select id from public.branches limit 1'))?.id)
      await run('select public.select_branch($1)', [first])
      const before = await totals()
      expect(before).toMatchObject({ income: 1_530_000, card: 700_000, kinds: 700_000 })

      const made = await run('select public.admin_create_station($1::jsonb, $2::jsonb) as v', [
        JSON.stringify({
          name: 'Ikkinchi',
          tax_id: '309876543',
          address: 'Samarqand sh., Rudakiy koʻchasi 5',
          owner_first_name: 'Anvar',
          owner_last_name: 'Karimov',
          owner_phone: '+998 90 111 22 33',
          staff_count: 12,
        }),
        JSON.stringify([
          { kind: 'propane', name_uz: 'Propan', name_ru: 'Пропан', unit: 'l', price: 9_000 },
        ]),
      ])
      await run('select public.select_branch($1)', [(made!.v as { branch_id: string }).branch_id])
      expect(await totals()).toEqual({
        income: 0,
        card: 0,
        cash: 0,
        expense: 0,
        kinds: 0,
        categories: 0,
      })

      const noon = `${key(2)}T12:00:00+05:00`
      const fuelId = (await run('select id from public.fuel_categories limit 1'))?.id
      await run(
        "select public.save_vehicle_sale(null, $1::timestamptz, null, 'car', $2, 10, 90000, 'cash', null)",
        [noon, fuelId],
      )
      await addTerminalPayment({
        kind: 'humo',
        amount: 40_000,
        isRefund: false,
        receiptNo: null,
        note: null,
        paidAt: noon,
      })
      const categoryId = (
        await run("select id from public.finance_categories where code = 'electricity'")
      )?.id
      await run(
        'insert into public.expenses (category_id, amount, spent_at) values ($1, 7000, $2::timestamptz)',
        [categoryId, noon],
      )
      expect(await totals()).toEqual({
        income: 90_000,
        card: 40_000,
        cash: 50_000,
        expense: 7_000,
        kinds: 40_000,
        categories: 7_000,
      })

      await run('select public.select_branch($1)', [first])
      expect(await totals()).toEqual(before)
    } finally {
      session.actor = owner
    }
  })
})
