import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * T bosqich: Kunlik sotuv (avvalgi Kassir paneli).
 *   - har kolonkaga kuniga BIR MARTA yakuniy ko'rsatkich: sotildi = hozirgi − oldingi,
 *     summa = litr × narx; hozirgi oldingisidan kichik bo'lmaydi;
 *   - saqlanganda darhol qulflanadi: na o'zgartirib, na ikkinchi yozuv qo'shib bo'lmaydi;
 *     eski yo'llar (record_daily_sale, tuzatish, o'chirish, bekor qilish) ham aylanib o'tolmaydi;
 *   - faqat Administrator / Rahbar majburiy sabab bilan ochadi, sababi jurnalda qoladi;
 *   - narx saqlangan paytda qatorga yoziladi — keyin narx o'zgarsa eski kun o'zgarmaydi;
 *   - keyingi kunning oldingi ko'rsatkichi — avvalgi kunning hozirgi ko'rsatkichi;
 *   - kassir faqat jadvaldagi smenasida kiritadi (smena avtomatik boshlanadi), boshqa
 *     xodim smenasiga aralasha olmaydi.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

type Json = Record<string, unknown>
interface Line {
  key: string
  fuel_category_id: string
  pump_id: string | null
  has_meter: boolean
  prev_reading: number | null
  has_later: boolean
  row: Json | null
}
interface Day {
  sales_total: number
  terminal_net: number
  cash_expected: number | null
  cash_in_till: number | null
  expenses: { cash: number; other: number; count: number }
  lines: Line[]
  shift: Json
  can_enter: boolean
  manager: boolean
}

let db: PGlite
const users = { owner: '', cashier: '', cashier2: '' }
const staff = { cashier: '', cashier2: '' }
const fuel = { propane: '', petrol: '', diesel: '' }
const pump = { p1: '', p2: '', diesel: '' }
let yesterday = ''
let twoDaysAgo = ''
let categoryId = ''

async function one<T>(actor: Actor, sql: string, params: unknown[] = []): Promise<T> {
  return (await queryAs<{ v: T }>(db, actor, sql, params)).rows[0]?.v as T
}
async function raw<T>(sql: string, params: unknown[] = []): Promise<T> {
  return (await db.query<{ v: T }>(sql, params)).rows[0]?.v as T
}
async function makeStaff(email: string, role: string): Promise<string> {
  const id = await createAuthUser(db, email, email.split('@')[0])
  await db.query(
    'update public.profiles set role = $2::public.app_role, is_active = true where id = $1',
    [id, role],
  )
  return id
}
const save = (
  actor: Actor,
  args: {
    fuel: string
    pump?: string | null
    value: number | null
    mode?: string | null
    day?: string | null
    price?: number | null
  },
) =>
  one<Json>(actor, 'select public.daily_sale_save($1, $2, $3, $4, $5::date, $6) as v', [
    args.fuel,
    args.pump ?? null,
    args.value,
    args.mode ?? null,
    args.day ?? null,
    args.price ?? null,
  ])
const day = (actor: Actor, at: string | null = null) =>
  one<Day>(actor, 'select public.kunlik_sotuv($1::date) as v', [at])
const lineOf = (data: Day, key: string) => data.lines.find((line) => line.key === key) as Line
const unlock = (actor: Actor, id: string, reason: string) =>
  queryAs(db, actor, 'select public.daily_sale_unlock($1, $2)', [id, reason])

beforeAll(async () => {
  db = await createTestDatabase()
  await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.cashier2 = await makeStaff('kassir2@example.com', 'cashier')
  yesterday = await raw('select (private.tashkent_date(now()) - 1)::text as v')
  twoDaysAgo = await raw('select (private.tashkent_date(now()) - 2)::text as v')
  staff.cashier = await one<string>(
    users.owner,
    'select public.employee_save(null, $1::jsonb, null, null, null) as v',
    [
      JSON.stringify({
        full_name: 'Aliyeva Nilufar',
        position_key: 'cashier',
        profile_id: users.cashier,
      }),
    ],
  )
  staff.cashier2 = await one<string>(
    users.owner,
    'select public.employee_save(null, $1::jsonb, null, null, null) as v',
    [
      JSON.stringify({
        full_name: 'Karimov Jasur',
        position_key: 'cashier',
        profile_id: users.cashier2,
      }),
    ],
  )
  const fuels = await db.query<{ id: string; kind: string }>(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit, sort_order) values
       ('propane', 'Propan', 'Пропан', 'l', 9900, 1),
       ('petrol', 'AI-92', 'АИ-92', 'l', 12500, 2),
       ('diesel', 'Dizel', 'Дизель', 'l', 11000, 3)
     returning id, kind`,
  )
  for (const row of fuels.rows) fuel[row.kind as keyof typeof fuel] = row.id
  pump.p1 = await raw(
    `insert into public.pumps (name, fuel_category_id, has_meter, initial_meter, sort_order)
     values ('1-kolonka', $1, true, 1000, 1) returning id as v`,
    [fuel.propane],
  )
  pump.p2 = await raw(
    `insert into public.pumps (name, fuel_category_id, has_meter, initial_meter, sort_order)
     values ('2-kolonka', $1, true, 500, 2) returning id as v`,
    [fuel.propane],
  )
  pump.diesel = await raw(
    `insert into public.pumps (name, fuel_category_id, has_meter, sort_order)
     values ('Dizel kolonka', $1, false, 3) returning id as v`,
    [fuel.diesel],
  )
  categoryId = await raw(
    "select id as v from public.finance_categories where type = 'expense' and is_active limit 1",
  )
}, 300_000)

afterAll(async () => {
  await db?.close()
})

describe('Smena: kim bugun kassada', () => {
  it('smenasi yo‘q kassir faqat ko‘radi', async () => {
    const data = await day(users.cashier)
    expect(data.shift).toMatchObject({ state: 'none' })
    expect(data.can_enter).toBe(false)
    await expect(
      save(users.cashier, { fuel: fuel.propane, pump: pump.p1, value: 1100 }),
    ).rejects.toThrow(/NOT_ON_SHIFT/)
    // Eski yo'l ham xuddi shunday
    await expect(
      queryAs(db, users.cashier, 'select public.record_daily_sale($1, null, $2, 1100)', [
        fuel.propane,
        pump.p1,
      ]),
    ).rejects.toThrow(/NOT_ON_SHIFT/)
  })

  it('jadvalsiz o‘zi boshlagan smena hisobga olinmaydi', async () => {
    const self = await one<string>(users.cashier, 'select public.shift_start() as v')
    await expect(
      save(users.cashier, { fuel: fuel.propane, pump: pump.p1, value: 1100 }),
    ).rejects.toThrow(/NOT_ON_SHIFT/)
    await queryAs(db, users.cashier, 'select public.shift_finish($1)', [self])
  })

  it('vaqti hali kelmagan smena — keyingi smena vaqti ko‘rsatiladi', async () => {
    await db.query(
      `insert into public.shifts (employee_id, status, scheduled_start, scheduled_end, post)
       values ($1, 'scheduled', now() + interval '9 hours', now() + interval '17 hours', 'cashbox')`,
      [staff.cashier2],
    )
    const data = await day(users.cashier2)
    expect(data.shift.state).toBe('none')
    expect(data.shift.next_start).toBeTruthy()
  })

  it('jadvaldagi smena: panel ochilganda o‘zi boshlanadi', async () => {
    const id = await raw<string>(
      `insert into public.shifts (employee_id, status, scheduled_start, scheduled_end, post)
       values ($1, 'scheduled', now() - interval '10 minutes', now() + interval '8 hours', 'cashbox')
       returning id as v`,
      [staff.cashier],
    )
    expect((await day(users.cashier)).shift).toMatchObject({ state: 'scheduled', id })
    expect(await one<string>(users.cashier, 'select public.kassa_shift_open() as v')).toBe(id)
    const shift = await raw<Json>('select to_jsonb(s) as v from public.shifts s where s.id = $1', [
      id,
    ])
    expect(shift).toMatchObject({ status: 'open', open_source: 'self', opened_by: users.cashier })
    const data = await day(users.cashier)
    expect(data.shift).toMatchObject({ state: 'open', employee_name: 'Aliyeva Nilufar' })
    expect(data.can_enter).toBe(true)
  })
})

describe('Hisoblagich: saqlash va qulflash', () => {
  let rowId = ''
  let txId = ''

  it('oldingi ko‘rsatkich — boshlang‘ich; hozirgi undan kichik bo‘lsa rad etiladi', async () => {
    expect(lineOf(await day(users.cashier), pump.p1)).toMatchObject({
      has_meter: true,
      prev_reading: 1000,
      row: null,
    })
    await expect(
      save(users.cashier, { fuel: fuel.propane, pump: pump.p1, value: 999.5 }),
    ).rejects.toThrow(/METER_NOT_INCREASED/)
  })

  it('sotildi = hozirgi − oldingi, summa = litr × narx; darhol qulflanadi', async () => {
    const row = await save(users.cashier, { fuel: fuel.propane, pump: pump.p1, value: 1150.5 })
    rowId = String(row.id)
    txId = String(row.transaction_id)
    expect(row).toMatchObject({ mode: 'meter', is_locked: true, mine: true })
    expect(Number(row.prev_reading)).toBe(1000)
    expect(Number(row.quantity)).toBe(150.5)
    expect(Number(row.unit_price)).toBe(9900)
    expect(Number(row.amount)).toBe(1_489_950)
    const tx = await raw<Json>(
      'select to_jsonb(t) as v from public.fuel_transactions t where t.id = $1',
      [txId],
    )
    expect(tx).toMatchObject({ payment_method: 'mixed', created_by: users.cashier })
    expect(Number(tx.amount)).toBe(1_489_950)
    expect(Number(tx.meter_end)).toBe(1150.5)
    const locked = await raw<Json>(
      'select to_jsonb(d) as v from data.daily_sales d where d.id = $1',
      [rowId],
    )
    expect(locked).toMatchObject({ is_locked: true, locked_by: users.cashier })
    expect(locked.shift_id).toBeTruthy()
    expect((await day(users.cashier)).sales_total).toBe(1_489_950)
  })

  it('qulflangan: ikkinchi yozuv ham, o‘zgartirish ham, eski yo‘llar ham yo‘q', async () => {
    await expect(
      save(users.cashier, { fuel: fuel.propane, pump: pump.p1, value: 1200 }),
    ).rejects.toThrow(/DAY_LOCKED/)
    // Rahbar ham avval ochishi kerak
    await expect(
      save(users.owner, { fuel: fuel.propane, pump: pump.p1, value: 1200 }),
    ).rejects.toThrow(/DAY_LOCKED/)
    await expect(
      queryAs(db, users.cashier, 'select public.record_daily_sale($1, null, $2, 1200)', [
        fuel.propane,
        pump.p1,
      ]),
    ).rejects.toThrow(/DAY_LOCKED/)
    await expect(
      queryAs(db, users.owner, "select public.correct_daily_sale($1, 'Xato raqam', null, 1200)", [
        txId,
      ]),
    ).rejects.toThrow(/USE_UNLOCK/)
    await expect(
      queryAs(db, users.owner, "select public.delete_daily_sale($1, 'Xato raqam')", [txId]),
    ).rejects.toThrow(/USE_UNLOCK/)
    await expect(
      queryAs(db, users.owner, "select public.void_record('fuel_transactions', $1, 'Xato raqam')", [
        txId,
      ]),
    ).rejects.toThrow(/USE_UNLOCK/)
    // Jadvalga to'g'ridan-to'g'ri kirish yo'q
    await expect(
      queryAs(db, users.cashier, 'update data.daily_sales set is_locked = false where id = $1', [
        rowId,
      ]),
    ).rejects.toThrow(/permission denied/)
  })

  it('faqat Rahbar / Admin ochadi, sabab majburiy va jurnalda qoladi', async () => {
    await expect(unlock(users.cashier, rowId, 'Raqam xato yozildi')).rejects.toThrow(/FORBIDDEN/)
    await expect(unlock(users.owner, rowId, '  ')).rejects.toThrow(/REASON_REQUIRED/)
    await unlock(users.owner, rowId, 'Raqam xato yozildi')
    const row = lineOf(await day(users.owner), pump.p1).row as Json
    expect(row).toMatchObject({
      is_locked: false,
      unlock_reason: 'Raqam xato yozildi',
      unlock_count: 1,
      unlocked_by_name: 'ega',
    })
    const audit = await raw<number>(
      `select count(*)::int as v from public.audit_logs
       where table_name = 'daily_sales' and record_id = $1 and new_data ->> 'unlock_reason' = 'Raqam xato yozildi'`,
      [rowId],
    )
    expect(audit).toBe(1)
  })

  it('boshqa xodim ochilgan yozuvni ko‘rmaydi va o‘zgartira olmaydi', async () => {
    await db.query(
      `insert into public.shifts (employee_id, status, scheduled_start, scheduled_end, opened_at, post)
       values ($1, 'open', now() - interval '1 hour', now() + interval '7 hours', now() - interval '1 hour', 'cashbox')`,
      [staff.cashier2],
    )
    const other = lineOf(await day(users.cashier2), pump.p1).row as Json
    expect(other).toMatchObject({ visible: false, amount: null, quantity: null, mine: false })
    await expect(
      save(users.cashier2, { fuel: fuel.propane, pump: pump.p1, value: 1200 }),
    ).rejects.toThrow(/OTHER_SHIFT/)
  })

  it('o‘sha smena xodimi qayta kiritadi: narx o‘sha kungisi, yana qulflanadi', async () => {
    // Narx o'zgardi — bu kun saqlangan narx bilan qoladi
    await db.query('update public.fuel_categories set price_per_unit = 10500 where id = $1', [
      fuel.propane,
    ])
    const row = await save(users.cashier, { fuel: fuel.propane, pump: pump.p1, value: 1200 })
    expect(row).toMatchObject({ id: rowId, is_locked: true, transaction_id: txId })
    expect(Number(row.quantity)).toBe(200)
    expect(Number(row.unit_price)).toBe(9900)
    expect(Number(row.amount)).toBe(1_980_000)
    const tx = await raw<Json>(
      'select to_jsonb(t) as v from public.fuel_transactions t where t.id = $1',
      [txId],
    )
    expect(Number(tx.amount)).toBe(1_980_000)
    expect(tx.edit_reason).toBe('Raqam xato yozildi')
  })

  it('kolonka ishlamagan kun: 0 litr bilan ham yopiladi (sotuv yozuvisiz)', async () => {
    const row = await save(users.cashier, { fuel: fuel.propane, pump: pump.p2, value: 500 })
    expect(row).toMatchObject({ is_locked: true, transaction_id: null })
    expect(Number(row.quantity)).toBe(0)
    expect(Number(row.amount)).toBe(0)
  })
})

describe('Hisoblagichsiz kolonka va kolonkasiz yoqilg‘i', () => {
  it('summa bilan: litrni baza hisoblaydi, summa aynan qoladi', async () => {
    const row = await save(users.cashier, {
      fuel: fuel.diesel,
      pump: pump.diesel,
      value: 1_000_000,
      mode: 'amount',
    })
    expect(row).toMatchObject({ mode: 'amount', prev_reading: null, is_locked: true })
    expect(Number(row.amount)).toBe(1_000_000)
    // 1 000 000 ÷ 11 000 = 90.909…
    expect(Number(row.quantity)).toBe(90.909)
  })

  it('hisoblagichli kolonkaga summa yoki kolonkasi bor yoqilg‘iga kolonkasiz yozuv — rad etiladi', async () => {
    await expect(
      save(users.owner, { fuel: fuel.propane, pump: pump.p1, value: 50_000, mode: 'amount' }),
    ).rejects.toThrow(/METER_REQUIRED/)
    await expect(save(users.owner, { fuel: fuel.propane, value: 10 })).rejects.toThrow(
      /PUMP_REQUIRED/,
    )
  })

  it('kolonkasi yo‘q yoqilg‘i: kunlik jami litr, kuniga bir marta', async () => {
    const line = lineOf(await day(users.cashier), fuel.petrol)
    expect(line).toMatchObject({ pump_id: null, has_meter: false, row: null })
    const row = await save(users.cashier, { fuel: fuel.petrol, value: 40 })
    expect(Number(row.amount)).toBe(500_000)
    await expect(save(users.cashier, { fuel: fuel.petrol, value: 5 })).rejects.toThrow(/DAY_LOCKED/)
  })
})

describe('Har bir kun alohida', () => {
  it('kassir o‘tgan kunni ochmaydi ham, kiritmaydi ham', async () => {
    await expect(day(users.cashier, yesterday)).rejects.toThrow(/ONLY_TODAY/)
    await expect(
      save(users.cashier, { fuel: fuel.petrol, value: 10, day: yesterday }),
    ).rejects.toThrow(/ONLY_TODAY/)
  })

  it('narx o‘zgarsa, eski kunning hisobi o‘zgarmaydi', async () => {
    // Kecha 12 500 so'mdan; bugungi yozuv ham 12 500 dan saqlangan
    const before = await save(users.owner, { fuel: fuel.petrol, value: 10, day: yesterday })
    expect(Number(before.amount)).toBe(125_000)
    await db.query('update public.fuel_categories set price_per_unit = 13000 where id = $1', [
      fuel.petrol,
    ])
    const old = lineOf(await day(users.owner, yesterday), fuel.petrol).row as Json
    expect(Number(old.unit_price)).toBe(12_500)
    expect(Number(old.amount)).toBe(125_000)
    const todayRow = lineOf(await day(users.owner), fuel.petrol).row as Json
    expect(Number(todayRow.amount)).toBe(500_000)
    const sold = await raw<string>(
      'select sum(amount)::text as v from public.fuel_transactions where fuel_category_id = $1',
      [fuel.petrol],
    )
    expect(Number(sold)).toBe(625_000)
  })

  it('keyingi kunning oldingi ko‘rsatkichi — avvalgi kunning hozirgisi', async () => {
    const meter = await raw<string>(
      `insert into public.pumps (name, fuel_category_id, has_meter, initial_meter, sort_order)
       values ('3-kolonka', $1, true, 2000, 4) returning id as v`,
      [fuel.propane],
    )
    expect(lineOf(await day(users.owner, twoDaysAgo), meter).prev_reading).toBe(2000)
    await save(users.owner, { fuel: fuel.propane, pump: meter, value: 2100, day: twoDaysAgo })
    expect(lineOf(await day(users.owner, yesterday), meter).prev_reading).toBe(2100)
    const mid = await save(users.owner, {
      fuel: fuel.propane,
      pump: meter,
      value: 2250,
      day: yesterday,
    })
    expect(Number(mid.quantity)).toBe(150)
    // Bugun ham, kassir uchun ham — kechagi hozirgi ko'rsatkich
    expect(lineOf(await day(users.cashier), meter).prev_reading).toBe(2250)
    // Keyingi kun undan boshlangan bo'lsa ham ochiladi (AA bosqich): qayta saqlashda yakuniy
    // keyingi kunning boshlang'ichidan oshmaydi
    const first = lineOf(await day(users.owner, twoDaysAgo), meter)
    expect(first.has_later).toBe(true)
    await unlock(users.owner, String(first.row?.id), 'Tekshirish')
    await expect(
      save(users.owner, { fuel: fuel.propane, pump: meter, value: 2120, day: twoDaysAgo }),
    ).rejects.toThrow(/METER_OVERLAP_NEXT/)
    await save(users.owner, { fuel: fuel.propane, pump: meter, value: 2100, day: twoDaysAgo })
    // Keyingi kuni bor eski kunga: yakuniy keyingi yozuvning boshlang'ichidan oshmaydi
    const old = await raw<string>(`select (private.tashkent_date(now()) - 5)::text as v`)
    await expect(
      save(users.owner, { fuel: fuel.propane, pump: meter, value: 2050, day: old }),
    ).rejects.toThrow(/METER_OVERLAP_NEXT/)
  })
})

describe('Kassa hisobi', () => {
  it('kassada naqd = sotuv − terminal − naqd xarajat (Rahbar ko‘radi, kassir — ko‘r sanoq)', async () => {
    await queryAs(
      db,
      users.cashier,
      "insert into public.terminal_payments (kind, amount) values ('uzcard', 300000)",
    )
    await queryAs(
      db,
      users.cashier,
      `insert into public.expenses (category_id, amount, payment_method, spent_at, description)
       values ($1, 100000, 'cash', now(), 'Suv'), ($1, 40000, 'card', now(), 'Internet')`,
      [categoryId],
    )
    const owner = await day(users.owner)
    expect(owner.expenses).toMatchObject({ cash: 100_000, other: 40_000, count: 2 })
    expect(owner.cash_expected).toBe(owner.sales_total - owner.terminal_net)
    expect(owner.cash_in_till).toBe(owner.sales_total - owner.terminal_net - 100_000)
    const cashier = await day(users.cashier)
    expect(cashier.cash_expected).toBeNull()
    expect(cashier.cash_in_till).toBeNull()
  })

  it('rahbar uchun smena holati — cheklovsiz', async () => {
    const owner = await day(users.owner)
    expect(owner.shift).toMatchObject({ state: 'manager' })
    expect(owner).toMatchObject({ manager: true, can_enter: true })
  })
})
