import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * Hisobotlar (report_summary) va admin panel (admin_overview) funksiyalari.
 * Sinov ma'lumotlari aniq sanalarga yoziladi (2026-12-01 … 2026-12-07, Toshkent vaqti).
 */

let db: PGlite
const users = { admin: '', manager: '', operator: '', accountant: '' }
let methaneId = ''
let propaneId = ''

interface ReportDay {
  day: string
  vehicles: number
  fuel_revenue: number
  other_income: number
  expenses: number
}

interface Report {
  from: string
  to: string
  days: ReportDay[]
  fuel_daily: { day: string; fuel_category_id: string; quantity: number; amount: number }[]
  fuel: { id: string; name_uz: string; quantity: number; amount: number }[]
  expense_categories: { id: string; name_uz: string; amount: number }[]
}

async function report(actor: Actor, from: string, to: string): Promise<Report> {
  const result = await queryAs<{ data: Report }>(
    db,
    actor,
    'select public.report_summary($1::date, $2::date) as data',
    [from, to],
  )
  const data = result.rows[0]?.data
  if (!data) throw new Error('report is empty')
  return data
}

/** Mashina va uning sotuvini aniq vaqtga yozadi (superuser — RLS'siz, faqat sinov uchun) */
async function addSale(at: string, fuelId: string, quantity: number, amount: number) {
  const vehicle = await db.query<{ id: string }>(
    'insert into public.vehicles (recorded_at) values ($1) returning id',
    [at],
  )
  await db.query(
    `insert into public.fuel_transactions (vehicle_id, fuel_category_id, quantity, unit_price, amount, sold_at)
     values ($1, $2, $3, 0, $4, $5)`,
    [vehicle.rows[0]?.id, fuelId, quantity, amount, at],
  )
}

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Bosh administrator')
  users.manager = await createAuthUser(db, 'manager@example.com', 'Menejer')
  users.operator = await createAuthUser(db, 'operator@example.com', 'Operator')
  users.accountant = await createAuthUser(db, 'accountant@example.com', 'Buxgalter')
  for (const [id, role] of [
    [users.manager, 'manager'],
    [users.operator, 'operator'],
    [users.accountant, 'accountant'],
  ] as const) {
    await db.query('update public.profiles set role = $2, is_active = true where id = $1', [
      id,
      role,
    ])
  }

  const fuel = await db.query<{ id: string }>(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit, sort_order)
     values ('methane', 'Metan', 'Метан', 'm3', 4500, 1), ('propane', 'Propan', 'Пропан', 'l', 6500, 2)
     returning id`,
  )
  methaneId = fuel.rows[0]?.id ?? ''
  propaneId = fuel.rows[1]?.id ?? ''

  // 2026-12-02: 2 ta mashina (metan + propan)
  await addSale('2026-12-02T06:00:00Z', methaneId, 30, 135_000)
  await addSale('2026-12-02T10:00:00Z', propaneId, 20, 130_000)
  // Toshkentda 2026-12-07 00:30 (UTC bo'yicha hali 6-dekabr) — 7-dekabrga tushishi kerak
  await addSale('2026-12-06T19:30:00Z', methaneId, 10, 45_000)

  const category = await db.query<{ id: string }>(
    "select id from public.finance_categories where type = 'expense' order by sort_order limit 1",
  )
  await db.query(
    "insert into public.expenses (category_id, amount, spent_at) values ($1, 70000, '2026-12-02T08:00:00Z')",
    [category.rows[0]?.id],
  )
  const incomeCategory = await db.query<{ id: string }>(
    "select id from public.finance_categories where type = 'income' order by sort_order limit 1",
  )
  await db.query(
    "insert into public.income (category_id, amount, received_at) values ($1, 50000, '2026-12-03T08:00:00Z')",
    [incomeCategory.rows[0]?.id],
  )
}, 300_000)

afterAll(async () => {
  await db?.close()
})

describe('hisobot (report_summary)', () => {
  it('har bir kun uchun bitta qator, eskidan yangiga', async () => {
    const data = await report(users.admin, '2026-12-01', '2026-12-07')
    expect(data.from).toBe('2026-12-01')
    expect(data.to).toBe('2026-12-07')
    expect(data.days.map((day) => day.day)).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
    ])
  })

  it('sanalar teskari berilsa ham ishlaydi, oraliq 800 kun bilan cheklanadi', async () => {
    const reversed = await report(users.admin, '2026-12-07', '2026-12-01')
    expect(reversed.from).toBe('2026-12-01')
    expect(reversed.days).toHaveLength(7)

    const long = await report(users.admin, '2020-01-01', '2026-12-31')
    expect(long.days).toHaveLength(800)
  })

  it('sotuv, kirim va xarajat oʻz kuniga tushadi (Toshkent yarim tuni hisobga olinadi)', async () => {
    const data = await report(users.admin, '2026-12-01', '2026-12-07')
    const byDay = Object.fromEntries(data.days.map((day) => [day.day, day]))

    expect(byDay['2026-12-02']).toMatchObject({
      vehicles: 2,
      fuel_revenue: 265000,
      expenses: 70000,
    })
    expect(byDay['2026-12-03']).toMatchObject({ vehicles: 0, other_income: 50000 })
    expect(byDay['2026-12-06']).toMatchObject({ vehicles: 0, fuel_revenue: 0 })
    expect(byDay['2026-12-07']).toMatchObject({ vehicles: 1, fuel_revenue: 45000 })

    expect(data.fuel_daily).toContainEqual({
      day: '2026-12-02',
      fuel_category_id: propaneId,
      quantity: 20,
      amount: 130000,
    })
    expect(data.fuel.map((item) => [item.name_uz, item.quantity, item.amount])).toEqual([
      ['Metan', 40, 180000],
      ['Propan', 20, 130000],
    ])
    expect(data.expense_categories).toHaveLength(1)
    expect(data.expense_categories[0]?.amount).toBe(70000)
  })

  it('raqamlar foydalanuvchi ruxsati doirasida: operator xarajatni va boshqalarning savdosini koʻrmaydi', async () => {
    // Operator faqat o'zi kiritgan sotuvni ko'radi (M bosqich) — bu sotuvlarni boshqa odam kiritgan
    const operator = await report(users.operator, '2026-12-02', '2026-12-02')
    expect(operator.days[0]).toMatchObject({ vehicles: 0, fuel_revenue: 0, expenses: 0 })
    expect(operator.expense_categories).toEqual([])

    // Buxgalter hammasini ko'radi
    const accountant = await report(users.accountant, '2026-12-02', '2026-12-02')
    expect(accountant.days[0]).toMatchObject({ vehicles: 2, fuel_revenue: 265000, expenses: 70000 })
  })

  it('tizimga kirmagan foydalanuvchi chaqira olmaydi', async () => {
    await expect(report('anon', '2026-12-01', '2026-12-07')).rejects.toThrow(/permission denied/)
  })
})

describe('admin panel (admin_overview)', () => {
  interface Overview {
    today: string
    users: { total: number; active: number; pending: number; by_role: Record<string, number> }
    activity: { day: string; vehicles: number; revenue: number; changes: number }[]
    tables: Record<string, number>
    last_change_at: string | null
  }

  async function overview(actor: Actor): Promise<Overview> {
    const result = await queryAs<{ data: Overview }>(
      db,
      actor,
      'select public.admin_overview() as data',
    )
    const data = result.rows[0]?.data
    if (!data) throw new Error('overview is empty')
    return data
  }

  it('admin: foydalanuvchilar, 14 kunlik faollik va jadvallar', async () => {
    const data = await overview(users.admin)
    expect(data.users.total).toBe(4)
    expect(data.users.active).toBe(4)
    expect(data.users.pending).toBe(0)
    expect(data.users.by_role).toMatchObject({ admin: 1, manager: 1, operator: 1, accountant: 1 })
    expect(data.activity).toHaveLength(14)
    expect(data.activity.at(-1)?.day).toBe(data.today)
    expect(data.tables).toMatchObject({ vehicles: 3, fuel_transactions: 3, fuel_categories: 2 })
    expect(data.tables.audit_logs).toBeGreaterThan(0)
  })

  it('admin boʻlmagan foydalanuvchi uchun rad etiladi', async () => {
    await expect(overview(users.manager)).rejects.toThrow(/ONLY_ADMIN/)
    await expect(overview('anon')).rejects.toThrow(/permission denied/)
  })
})
