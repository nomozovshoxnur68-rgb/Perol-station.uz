import { readFileSync } from 'node:fs'
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAuthUser, createTestDatabase, openCashierShift, queryAs } from './db.ts'

/**
 * U bosqich: namuna (sinov) raqamlarini tozalash fayli (supabase/sql-editor/).
 *   - sotuv, kassa, kirim-chiqim, o'lchovlar, mukofot/jarima va o'tgan smenalar o'chadi;
 *   - sozlamalar (xodimlar, stavkalar, yoqilg'i turlari, kolonkalar) va kelajakdagi
 *     smena jadvali qoladi;
 *   - bekor qilish (void) o'rniga haqiqatan o'chadi, muhr zanjiri buzilmaydi;
 *   - "ko'rish" fayli hech narsani o'zgartirmaydi.
 */

let db: PGlite
const users = { owner: '', cashier: '' }
let employeeId = ''
let futureShift = ''

const count = async (table: string) =>
  Number(
    (await db.query<{ n: string }>(`select count(*)::text as n from data.${table}`)).rows[0]?.n,
  )
const file = (name: string) =>
  readFileSync(new URL(`../sql-editor/${name}`, import.meta.url), 'utf8')

beforeAll(async () => {
  db = await createTestDatabase()
  await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await createAuthUser(db, 'ega@example.com', 'Ega')
  users.cashier = await createAuthUser(db, 'kassir@example.com', 'Kassir')
  await db.query("update public.profiles set role = 'owner', is_active = true where id = $1", [
    users.owner,
  ])
  await db.query("update public.profiles set role = 'cashier', is_active = true where id = $1", [
    users.cashier,
  ])

  // Sozlamalar: yoqilg'i turi, kolonka, xodim va uning stavkasi
  const fuel = await db.query<{ id: string }>(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
     values ('methane', 'Metan', 'Метан', 'm3', 4500) returning id`,
  )
  const fuelId = fuel.rows[0]?.id
  await db.query(`insert into public.pumps (name, fuel_category_id) values ('1-kolonka', $1)`, [
    fuelId,
  ])

  // Namuna yozuvlar: smena, naqd pul sanog'i (kassa yozuvi bilan), sotuv, kirim, xarajat, mukofot
  await openCashierShift(db, users.owner, users.cashier, 'Aliyeva Nilufar')
  employeeId = (
    await db.query<{ id: string }>('select id from public.employees where profile_id = $1', [
      users.cashier,
    ])
  ).rows[0]?.id as string
  await queryAs(
    db,
    users.cashier,
    `select public.naqd_pul_save('{"200000": 3}'::jsonb, null, null, true, null)`,
  )
  const vehicle = await db.query<{ id: string }>(
    `insert into public.vehicles (plate_number, recorded_at) values ('01A001AA', now()) returning id`,
  )
  await db.query(
    `insert into public.fuel_transactions (vehicle_id, fuel_category_id, quantity, unit_price, amount, sold_at)
     values ($1, $2, 10, 4500, 45000, now())`,
    [vehicle.rows[0]?.id, fuelId],
  )
  await db.query(
    `insert into public.income (category_id, amount)
     select id, 1000 from public.finance_categories where type = 'income' limit 1`,
  )
  await db.query(
    `insert into public.expenses (amount, payment_method, spent_at, category_id)
     select 2000, 'cash', now(), id from public.finance_categories where type = 'expense' limit 1`,
  )
  await db.query(
    `insert into data.pay_items (employee_id, month, kind, amount, note)
     values ($1, date_trunc('month', now())::date, 'bonus', 100000, 'Namuna mukofot')`,
    [employeeId],
  )
  // Kelajakdagi smena jadvali (qolishi kerak) va o'tgan, kelinmagan smena (o'chishi kerak)
  const future = await db.query<{ id: string }>(
    `insert into public.shifts (employee_id, status, scheduled_start, scheduled_end, post)
     values ($1, 'scheduled', now() + interval '1 day', now() + interval '1 day 12 hours', 'cashbox')
     returning id`,
    [employeeId],
  )
  futureShift = future.rows[0]?.id as string
  await db.query(
    `insert into public.shifts (employee_id, status, scheduled_start, scheduled_end, post)
     values ($1, 'scheduled', now() - interval '3 days', now() - interval '2 days 12 hours', 'cashbox')`,
    [employeeId],
  )
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('Namuna yozuvlarni ko‘rish', () => {
  it('har jadvaldagi yozuvlar sonini ko‘rsatadi va hech narsani o‘zgartirmaydi', async () => {
    const before = await count('cash_records')
    const rows = (
      await db.query<{ jadval: string; yozuvlar: number | null }>(file('namunalarni-korish.sql'))
    ).rows
    const byName = Object.fromEntries(rows.map((row) => [row.jadval, Number(row.yozuvlar)]))
    expect(byName.cash_counts).toBe(1)
    expect(byName.cash_records).toBeGreaterThanOrEqual(1)
    expect(byName.vehicles).toBe(1)
    expect(byName.employees).toBeGreaterThanOrEqual(1)
    expect(await count('cash_records')).toBe(before)
  })
})

describe('Namuna raqamlarini tozalash', () => {
  beforeAll(async () => {
    await db.exec(file('namunalarni-tozalash.sql'))
  })

  it('sotuv, kassa, kirim-chiqim va mukofotlar o‘chdi (bekor qilinmadi — butunlay)', async () => {
    for (const table of [
      'vehicles',
      'fuel_transactions',
      'cash_counts',
      'cash_records',
      'income',
      'expenses',
      'pay_items',
      'daily_sales',
      'pump_readings',
    ]) {
      expect(await count(table), table).toBe(0)
    }
  })

  it('sozlamalar va kelajakdagi smena jadvali qoldi, o‘tgan smenalar o‘chdi', async () => {
    expect(await count('employees')).toBeGreaterThanOrEqual(1)
    expect(await count('fuel_categories')).toBe(1)
    expect(await count('pumps')).toBe(1)
    const shifts = await db.query<{ id: string }>('select id from data.shifts')
    expect(shifts.rows.map((row) => row.id)).toEqual([futureShift])
  })

  it('triggerlar qayta yoqilgan: o‘chirish yana "bekor qilish"ga aylanadi', async () => {
    const disabled = await db.query(
      `select t.tgname from pg_trigger t join pg_class c on c.oid = t.tgrelid
       join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'data' and not t.tgisinternal and t.tgenabled = 'D'`,
    )
    expect(disabled.rows).toEqual([])
  })

  it('muhr zanjiri buzilmagan, o‘chganlar "tizim" nomidan yozilgan', async () => {
    const seal = (
      await db.query<{ v: { ok: boolean; gone: { count: number } } }>(
        'select private.seal_run(private.main_branch()) as v',
      )
    ).rows[0]?.v
    expect(seal?.gone.count).toBe(0)
    expect(seal?.ok).toBe(true)
    const deletes = await db.query<{ via: string }>(
      "select distinct via from private.ledger where op = 'delete'",
    )
    expect(deletes.rows).toEqual([{ via: 'system' }])
  })

  it('nazorat jurnalida bitta umumiy yozuv', async () => {
    const log = await db.query<{ old_data: Record<string, number> }>(
      "select old_data from public.audit_logs where table_name = 'namuna_tozalash'",
    )
    expect(log.rows).toHaveLength(1)
    expect(log.rows[0]?.old_data.cash_counts).toBe(1)
    expect(log.rows[0]?.old_data.vehicles).toBe(1)
  })

  it('tozalangandan keyin kassir yana naqd pul kirita oladi', async () => {
    await openCashierShift(db, users.owner, users.cashier)
    const saved = await queryAs<{ v: { total: number } }>(
      db,
      users.cashier,
      `select public.naqd_pul_save('{"100000": 2}'::jsonb, null, null, false, null) as v`,
    )
    expect(Number(saved.rows[0]?.v.total)).toBe(200000)
  })
})
