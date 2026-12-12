import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * P bosqich: ega paneli uchun foyda-zarar hisobi (public.profit_report).
 *   Tushum − tannarx + boshqa kirim − xarajat − bank komissiyasi = sof foyda.
 *   Xarid narxi noma'lum yoqilg'i foydaga qo'shilmaydi, "Yoqilg'i xaridi" xarajati ikki marta ayirilmaydi.
 */

type Json = Record<string, unknown>
interface Span {
  revenue: number
  unknown_revenue: number
  cost: number
  gross: number
  income: number
  expense: number
  fuel_purchase: number
  commission: number
  profit: number
  complete: boolean
  loss_days: number
  days: Json[] | null
  fuels: Json[] | null
  expenses: Json[] | null
  income_categories: Json[] | null
}
interface Report {
  from: string
  to: string
  current: Span
  previous: Span
  credit_balance: number
}

let db: PGlite
const users = { admin: '', owner: '', cashier: '', accountant: '' }
const category: Record<string, string> = {}
let methane = ''
let petrol = ''
let today = ''
let yesterday = ''

async function one<T>(actor: Actor, sql: string, params: unknown[] = []): Promise<T> {
  return (await queryAs<{ v: T }>(db, actor, sql, params)).rows[0]?.v as T
}
async function makeStaff(email: string, role: string): Promise<string> {
  const id = await createAuthUser(db, email, email.split('@')[0])
  await db.query(
    'update public.profiles set role = $2::public.app_role, is_active = true where id = $1',
    [id, role],
  )
  return id
}
const report = (actor: Actor, from = yesterday, to = today) =>
  one<Report>(actor, 'select public.profit_report($1::date, $2::date) as v', [from, to])

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.accountant = await makeStaff('buxgalter@example.com', 'accountant')
  today = (await db.query<{ v: string }>('select private.tashkent_date(now())::text as v')).rows[0]
    ?.v as string
  yesterday = (
    await db.query<{ v: string }>('select (private.tashkent_date(now()) - 1)::text as v')
  ).rows[0]?.v as string
  for (const row of (
    await db.query<{ id: string; code: string }>('select id, code from public.finance_categories')
  ).rows) {
    category[row.code] = row.id
  }
  methane = await one<string>(
    users.owner,
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
     values ('methane', 'Metan', 'Метан', 'm3', 4500) returning id as v`,
  )
  petrol = await one<string>(
    users.owner,
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
     values ('petrol', 'AI-92', 'АИ-92', 'l', 10000) returning id as v`,
  )
  // Metan 3 000 so'mdan olingan; benzinning xarid narxi kiritilmagan
  await queryAs(
    db,
    users.owner,
    `insert into public.fuel_deliveries (fuel_category_id, quantity, unit_cost, total_cost, delivered_at)
     values ($1, 1000, 3000, 3000000, now() - interval '3 days')`,
    [methane],
  )
  const sale = (fuel: string, quantity: number, amount: number) =>
    queryAs(
      db,
      users.owner,
      "select public.save_vehicle_sale(null, now() - interval '1 minute', null, 'car', $1, $2, $3, 'cash', null)",
      [fuel, quantity, amount],
    )
  await sale(methane, 100, 450000)
  await sale(petrol, 10, 100000)
  await queryAs(db, users.owner, 'insert into public.income (category_id, amount) values ($1, 50000)', [
    category.car_wash,
  ])
  await queryAs(
    db,
    users.owner,
    'insert into public.expenses (category_id, amount) values ($1, 80000), ($2, 3000000)',
    [category.electricity, category.fuel_purchase],
  )
  // Oldingi davr: faqat xarajat — zarar
  await queryAs(
    db,
    users.owner,
    "insert into public.expenses (category_id, amount, spent_at) values ($1, 20000, now() - interval '2 days')",
    [category.other_expense],
  )
  // Terminal 200 000, bankdan 198 000 keldi — komissiya 2 000
  await queryAs(
    db,
    users.owner,
    "insert into public.terminal_payments (kind, amount) values ('uzcard', 200000)",
  )
  await queryAs(
    db,
    users.owner,
    "insert into public.terminal_bank_arrivals (kind, sales_day, arrived_on, amount) values ('uzcard', $1, $1, 198000)",
    [today],
  )
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('Foyda va zarar', () => {
  it('sof foydani to‘g‘ri hisoblaydi', async () => {
    const { current } = await report(users.owner)
    expect(current).toMatchObject({
      revenue: 550000,
      unknown_revenue: 100000, // benzin: xarid narxi yo'q
      cost: 300000, // 100 m³ × 3 000
      gross: 150000, // 450 000 − 300 000
      income: 50000,
      expense: 80000, // "Yoqilg'i xaridi" bu yerda yo'q
      fuel_purchase: 3000000,
      commission: 2000,
      profit: 118000, // 150 000 + 50 000 − 80 000 − 2 000
      complete: false,
    })
  })

  it('kunlar, yoqilg‘i va turkumlar bo‘yicha ajratadi', async () => {
    const { current } = await report(users.owner)
    expect(current.days).toHaveLength(2)
    const todayRow = current.days?.find((day) => day.day === today)
    expect(todayRow).toMatchObject({ revenue: 550000, profit: 118000 })

    const byFuel = new Map(current.fuels?.map((fuel) => [fuel.fuel_category_id, fuel]))
    expect(byFuel.get(methane)).toMatchObject({ revenue: 450000, cost: 300000, profit: 150000 })
    expect(byFuel.get(petrol)).toMatchObject({ revenue: 100000, cost: null, profit: null })

    const expenses = new Map(current.expenses?.map((row) => [row.code, row]))
    expect(expenses.get('electricity')).toMatchObject({ amount: 80000, count: 1, in_profit: true })
    expect(expenses.get('fuel_purchase')).toMatchObject({ amount: 3000000, in_profit: false })
    expect(current.income_categories?.[0]).toMatchObject({ code: 'car_wash', amount: 50000 })
  })

  it('oldingi teng davr bilan taqqoslaydi (zarar ham ko‘rinadi)', async () => {
    const { previous, from, to } = await report(users.owner)
    expect({ from, to }).toEqual({ from: yesterday, to: today })
    expect(previous).toMatchObject({ revenue: 0, expense: 20000, profit: -20000, loss_days: 1 })
    expect(previous.days).toBeNull()
  })

  it('kassir ko‘ra olmaydi, buxgalter va admin ko‘radi', async () => {
    await expect(report(users.cashier)).rejects.toThrow(/FORBIDDEN/)
    await expect(report(users.accountant)).resolves.toMatchObject({ current: { profit: 118000 } })
    await expect(report(users.admin)).resolves.toMatchObject({ current: { profit: 118000 } })
    await expect(report('anon')).rejects.toThrow()
  })

  it('bekor qilingan yozuv hisobga olinmaydi', async () => {
    const id = (
      await db.query<{ id: string }>(
        "select e.id from data.expenses e join public.finance_categories c on c.id = e.category_id where c.code = 'electricity'",
      )
    ).rows[0]?.id
    await db.exec('begin')
    await db.query("select set_config('app.void_reason', 'Sinov', true)")
    await db.query('update data.expenses set voided_at = now() where id = $1', [id])
    await db.exec('commit')
    const { current } = await report(users.owner)
    expect(current).toMatchObject({ expense: 0, profit: 198000 })
  })
})
