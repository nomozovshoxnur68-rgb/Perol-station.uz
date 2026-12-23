import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * 2-qism: rollar va ruxsatlar (role_permissions, user_permissions, private.can),
 * ega roli, kunlik kirim-chiqim (daily_finance) va kunni yopish (close_day).
 */

let db: PGlite
const users = { admin: '', owner: '', owner2: '', cashier: '', operator: '', pending: '' }
let incomeCategoryId = ''
let expenseCategoryId = ''
let fuelId = ''

async function activate(userId: string, role: string) {
  await db.query('update public.profiles set role = $2, is_active = true where id = $1', [
    userId,
    role,
  ])
}

async function categoryId(code: string): Promise<string> {
  const result = await db.query<{ id: string }>(
    'select id from public.finance_categories where code = $1',
    [code],
  )
  return result.rows[0]?.id ?? ''
}

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Bosh administrator')
  users.owner = await createAuthUser(db, 'owner@example.com', 'Ega')
  users.owner2 = await createAuthUser(db, 'owner2@example.com', 'Ikkinchi ega')
  users.cashier = await createAuthUser(db, 'cashier@example.com', 'Kassir')
  users.operator = await createAuthUser(db, 'operator@example.com', 'Operator')
  users.pending = await createAuthUser(db, 'new@example.com', 'Yangi xodim')
  await activate(users.owner, 'owner')
  await activate(users.owner2, 'owner')
  await activate(users.cashier, 'cashier')
  await activate(users.operator, 'operator')

  incomeCategoryId = await categoryId('car_wash')
  expenseCategoryId = await categoryId('electricity')
  const fuel = await db.query<{ id: string }>(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
     values ('methane', 'Metan', 'Метан', 'm3', 4500) returning id`,
  )
  fuelId = fuel.rows[0]?.id ?? ''
}, 300_000)

afterAll(async () => {
  await db?.close()
})

async function permissionsOf(userId: string) {
  const result = await queryAs<{ data: Record<string, Record<string, boolean>> }>(
    db,
    userId,
    'select public.my_permissions() as data',
  )
  return result.rows[0]?.data ?? {}
}

describe('rollar va ruxsatlar', () => {
  it('har bir rol uchun 23 ta boʻlim yozilgan (AI, oylik, vazifa, nasiya, nosozlik va hujjatlar bilan), admin uchun yozuv yoʻq', async () => {
    const result = await db.query<{ role: string; n: number }>(
      'select role::text, count(*)::int as n from public.role_permissions group by role order by role',
    )
    expect(result.rows).toEqual([
      { role: 'accountant', n: 23 },
      { role: 'cashier', n: 23 },
      { role: 'manager', n: 23 },
      { role: 'operator', n: 23 },
      { role: 'owner', n: 23 },
    ])
    await expect(
      db.query(
        "insert into public.role_permissions (role, module, can_view, can_create, can_edit, can_delete) values ('admin', 'finance', true, true, true, true)",
      ),
    ).rejects.toThrow(/check constraint/)
  })

  it('my_permissions: kassir moliyaga kiritadi, lekin oʻzgartira olmaydi; admin — hammasi', async () => {
    const cashier = await permissionsOf(users.cashier)
    // all: false — kassir faqat o'zi kiritgan kirim-xarajatni ko'radi (M bosqich)
    expect(cashier.finance).toEqual({
      view: true,
      create: true,
      edit: false,
      delete: false,
      admin: false,
      all: false,
    })
    expect(cashier.cameras).toEqual({
      view: false,
      create: false,
      edit: false,
      delete: false,
      admin: false,
      all: false,
    })
    const admin = await permissionsOf(users.admin)
    expect(Object.keys(admin)).toHaveLength(23)
    expect(Object.values(admin).every((flags) => Object.values(flags).every(Boolean))).toBe(true)
    // Faol emas foydalanuvchida hech qanday ruxsat yo'q
    const pending = await permissionsOf(users.pending)
    expect(Object.values(pending).some((flags) => Object.values(flags).some(Boolean))).toBe(false)
  })

  it('rol ruxsatini faqat admin oʻzgartiradi va u darhol amal qiladi', async () => {
    const insert = await queryAs<{ id: string }>(
      db,
      users.cashier,
      'insert into public.income (category_id, amount) values ($1, 70000) returning id',
      [incomeCategoryId],
    )
    const incomeId = insert.rows[0]?.id
    // Kassir o'zgartira olmaydi (RLS qatorni yashiradi — 0 ta qator)
    const denied = await queryAs(
      db,
      users.cashier,
      'update public.income set amount = 80000 where id = $1 returning id',
      [incomeId],
    )
    expect(denied.rows).toHaveLength(0)

    // Ega yoki kassir ruxsatlar jadvaliga yoza olmaydi
    const byOwner = await queryAs(
      db,
      users.owner,
      "update public.role_permissions set can_edit = true where role = 'cashier' and module = 'finance' returning id",
    )
    expect(byOwner.rows).toHaveLength(0)

    // Admin ruxsat beradi → kassir endi o'zgartira oladi
    await queryAs(
      db,
      users.admin,
      "update public.role_permissions set can_edit = true where role = 'cashier' and module = 'finance'",
    )
    const allowed = await queryAs(
      db,
      users.cashier,
      'update public.income set amount = 80000 where id = $1 returning id',
      [incomeId],
    )
    expect(allowed.rows).toHaveLength(1)

    // Qaytarib qo'yamiz
    await queryAs(
      db,
      users.admin,
      "update public.role_permissions set can_edit = false where role = 'cashier' and module = 'finance'",
    )
  })

  it('alohida odamga istisno: operatorga moliyani koʻrsatish, keyin olib tashlash', async () => {
    const before = await queryAs(db, users.operator, 'select id from public.income')
    expect(before.rows).toHaveLength(0)

    await queryAs(
      db,
      users.admin,
      "insert into public.user_permissions (user_id, module, can_view, can_all) values ($1, 'finance', true, true)",
      [users.operator],
    )
    const during = await queryAs(db, users.operator, 'select id from public.income')
    expect(during.rows.length).toBeGreaterThan(0)
    // Ko'rish va hammasini ko'rish bor, qo'shish — rol bo'yicha (operatorda yo'q)
    expect((await permissionsOf(users.operator)).finance).toEqual({
      view: true,
      create: false,
      edit: false,
      delete: false,
      admin: false,
      all: true,
    })
    // Odam o'z istisnosini ko'radi, lekin o'zgartira olmaydi
    const own = await queryAs(db, users.operator, 'select module from public.user_permissions')
    expect(own.rows).toEqual([{ module: 'finance' }])
    await expect(
      queryAs(
        db,
        users.operator,
        "insert into public.user_permissions (user_id, module, can_edit) values ($1, 'vehicles', true)",
        [users.operator],
      ),
    ).rejects.toThrow(/row-level security/)

    await queryAs(db, users.admin, 'delete from public.user_permissions where user_id = $1', [
      users.operator,
    ])
    const after = await queryAs(db, users.operator, 'select id from public.income')
    expect(after.rows).toHaveLength(0)
  })

  it('istisno rol ruxsatini olib ham qoʻya oladi (kassirdan kassani olish)', async () => {
    await queryAs(
      db,
      users.admin,
      "insert into public.user_permissions (user_id, module, can_view, can_create) values ($1, 'cash', false, false)",
      [users.cashier],
    )
    await expect(
      queryAs(
        db,
        users.cashier,
        "insert into public.cash_records (record_type, amount) values ('cash_in', 1000)",
      ),
    ).rejects.toThrow(/row-level security/)
    await queryAs(db, users.admin, 'delete from public.user_permissions where user_id = $1', [
      users.cashier,
    ])
  })
})

describe('ega (owner)', () => {
  it('ega yangi xodimni faollashtiradi va toʻxtatadi, lekin rolini oʻzgartira olmaydi', async () => {
    const on = await queryAs<{ is_active: boolean }>(
      db,
      users.owner,
      'update public.profiles set is_active = true where id = $1 returning is_active',
      [users.pending],
    )
    expect(on.rows).toEqual([{ is_active: true }])
    await expect(
      queryAs(db, users.owner, "update public.profiles set role = 'manager' where id = $1", [
        users.pending,
      ]),
    ).rejects.toThrow(/ONLY_ADMIN_CAN_CHANGE_ROLE/)
    const off = await queryAs<{ is_active: boolean }>(
      db,
      users.owner,
      'update public.profiles set is_active = false where id = $1 returning is_active',
      [users.pending],
    )
    expect(off.rows).toEqual([{ is_active: false }])
  })

  it('ega adminni, boshqa egani va oʻzini toʻxtata olmaydi', async () => {
    const admin = await queryAs(
      db,
      users.owner,
      'update public.profiles set is_active = false where id = $1 returning id',
      [users.admin],
    )
    expect(admin.rows).toHaveLength(0)
    const other = await queryAs(
      db,
      users.owner,
      'update public.profiles set is_active = false where id = $1 returning id',
      [users.owner2],
    )
    expect(other.rows).toHaveLength(0)
    await expect(
      queryAs(db, users.owner, 'update public.profiles set is_active = false where id = $1', [
        users.owner,
      ]),
    ).rejects.toThrow(/ONLY_ADMIN_CAN_CHANGE_ROLE/)
  })

  it('kassir boshqa xodimni faollashtira olmaydi', async () => {
    const result = await queryAs(
      db,
      users.cashier,
      'update public.profiles set is_active = true where id = $1 returning id',
      [users.pending],
    )
    expect(result.rows).toHaveLength(0)
  })

  it('ega shoxobcha sozlamalarini oʻzgartira oladi', async () => {
    const result = await queryAs(
      db,
      users.owner,
      "update public.station_settings set station_name = 'Ega shoxobchasi' returning id",
    )
    expect(result.rows).toHaveLength(1)
  })
})

describe('kunlik kirim-chiqim', () => {
  // 2026-12-03, Toshkent vaqti (UTC+5)
  const DAY = '2026-12-03'

  beforeAll(async () => {
    const vehicle = await db.query<{ id: string }>(
      "insert into public.vehicles (recorded_at) values ('2026-12-03 10:00+05') returning id",
    )
    await db.query(
      `insert into public.fuel_transactions (vehicle_id, fuel_category_id, quantity, unit_price, amount, payment_method, sold_at)
       values ($1, $2, 20, 4500, 90000, 'cash', '2026-12-03 10:00+05'),
              ($1, $2, 10, 4500, 45000, 'card', '2026-12-03 10:05+05')`,
      [vehicle.rows[0]?.id, fuelId],
    )
    await db.query(
      `insert into public.income (category_id, amount, payment_method, received_at)
       values ($1, 30000, 'cash', '2026-12-03 12:00+05'), ($1, 20000, 'transfer', '2026-12-03 13:00+05')`,
      [incomeCategoryId],
    )
    await db.query(
      `insert into public.expenses (category_id, amount, payment_method, spent_at)
       values ($1, 25000, 'cash', '2026-12-03 15:00+05')`,
      [expenseCategoryId],
    )
    await db.query(
      `insert into public.cash_records (record_type, amount, recorded_at) values
         ('opening', 500000, '2026-12-03 08:00+05'),
         ('cash_out', 100000, '2026-12-03 18:00+05'),
         ('closing', 490000, '2026-12-03 23:00+05'),
         -- Ertasi kun 00:30 — bu kunga kirmaydi
         ('closing', 1, '2026-12-04 00:30+05')`,
    )
  })

  it('kun avtomatik hisoblanadi: savdo, kirim, chiqim va kassa', async () => {
    const result = await queryAs<{ data: { days: Record<string, unknown>[] } }>(
      db,
      users.owner,
      'select public.daily_finance($1::date, $2::date) as data',
      ['2026-12-02', DAY],
    )
    const days = result.rows[0]?.data.days ?? []
    expect(days).toHaveLength(2)
    expect(days[0]).toMatchObject({ day: '2026-12-02', fuel_total: 0, opening: null })
    expect(days[1]).toMatchObject({
      day: DAY,
      vehicles: 1,
      fuel_total: 135000,
      fuel_cash: 90000,
      fuel_card: 45000,
      income_total: 50000,
      income_cash: 30000,
      income_transfer: 20000,
      expense_total: 25000,
      expense_cash: 25000,
      cash_in: 0,
      cash_out: 100000,
      opening: 500000,
      closing: 490000,
    })
    // Kassada bo'lishi kerak: 500 000 + 90 000 + 30 000 − 25 000 − 100 000 = 495 000 → 5 000 kam
  })

  it('operator moliyani koʻrmaydi va boshqalar kiritgan savdoni ham koʻrmaydi: hammasi nol', async () => {
    const result = await queryAs<{ data: { days: Record<string, unknown>[] } }>(
      db,
      users.operator,
      'select public.daily_finance($1::date, $1::date) as data',
      [DAY],
    )
    expect(result.rows[0]?.data.days[0]).toMatchObject({
      fuel_total: 0,
      income_total: 0,
      expense_total: 0,
      opening: null,
    })
  })

  it('kunni admin yoki ega yopadi; kassir yopa olmaydi; kelajak kun yopilmaydi', async () => {
    await expect(
      queryAs(db, users.cashier, 'select public.close_day($1::date)', [DAY]),
    ).rejects.toThrow(/NOT_ALLOWED/)
    await expect(
      queryAs(db, users.admin, 'select public.close_day(current_date + 30)'),
    ).rejects.toThrow(/TIME_IN_FUTURE/)

    await queryAs(db, users.owner, 'select public.close_day($1::date)', [DAY])
    const closing = await queryAs<{ closed_by: string; data: Record<string, unknown> }>(
      db,
      users.owner,
      'select closed_by, data from public.daily_closings where day = $1',
      [DAY],
    )
    expect(closing.rows[0]?.closed_by).toBe(users.owner)
    expect(closing.rows[0]?.data).toMatchObject({ fuel_total: 135000, expense_total: 25000 })
  })

  it('yopilgan kun keyin oʻzgarsa — nusxa eski holatda qoladi (ilova farqni koʻrsatadi)', async () => {
    await db.query(
      `insert into public.expenses (category_id, amount, payment_method, spent_at)
       values ($1, 5000, 'cash', '2026-12-03 16:00+05')`,
      [expenseCategoryId],
    )
    const live = await queryAs<{ data: { days: { expense_total: number }[] } }>(
      db,
      users.owner,
      'select public.daily_finance($1::date, $1::date) as data',
      [DAY],
    )
    const saved = await queryAs<{ total: number }>(
      db,
      users.owner,
      "select (data ->> 'expense_total')::numeric::int as total from public.daily_closings where day = $1",
      [DAY],
    )
    expect(live.rows[0]?.data.days[0]?.expense_total).toBe(30000)
    expect(saved.rows[0]?.total).toBe(25000)

    // Qayta yopish — nusxa yangilanadi
    await queryAs(db, users.admin, 'select public.close_day($1::date)', [DAY])
    const resaved = await queryAs<{ total: number; closed_by: string }>(
      db,
      users.admin,
      "select (data ->> 'expense_total')::numeric::int as total, closed_by from public.daily_closings where day = $1",
      [DAY],
    )
    expect(resaved.rows[0]).toEqual({ total: 30000, closed_by: users.admin })
  })

  it('server (cron) yopgan kunda yopgan odam boʻsh; kassir yopilgan kunlarni koʻrmaydi', async () => {
    await db.query("select private.close_day('2026-12-02'::date, null)")
    const rows = await queryAs<{ day: string; closed_by: string | null }>(
      db,
      users.admin,
      'select day::text, closed_by from public.daily_closings order by day',
    )
    expect(rows.rows).toEqual([
      { day: '2026-12-02', closed_by: null },
      { day: DAY, closed_by: users.admin },
    ])
    const byCashier = await queryAs(db, users.cashier, 'select id from public.daily_closings')
    expect(byCashier.rows).toHaveLength(0)
    // Jadvalga to'g'ridan-to'g'ri yozib bo'lmaydi — faqat close_day() orqali
    await expect(
      queryAs(
        db,
        users.admin,
        "insert into public.daily_closings (day, data) values ('2026-12-01', '{}'::jsonb)",
      ),
    ).rejects.toThrow(/permission denied/)
  })
})
