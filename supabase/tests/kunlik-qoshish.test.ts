import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, openCashierShift, queryAs } from './db.ts'

/**
 * AA bosqich: kunlik sotuv — istalgan paytda qo'shish va eski sanalar.
 *   - bitta kolonkaga kuniga bir necha yozuv: boshlang'ich = shu paytdan oldingi oxirgi
 *     ko'rsatkich, har yozuv alohida qulflanadi;
 *   - eski sana, vaqt va boshlang'ich ko'rsatkichni faqat Administrator / Rahbar yozadi;
 *     yozuv qo'shni yozuvlar bilan ustma-ust tushmaydi (bo'shliq bo'lishi mumkin);
 *   - ochilgan yozuv id bilan joyida tuzatiladi; noto'g'ri yozuvni rahbar sabab bilan o'chiradi;
 *   - qabul, rezervuar o'lchovi va inventarizatsiya: o'tgan kun — faqat rahbar;
 *   - tank_volume_at — rezervuarda istalgan paytda qancha bo'lgani.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

type Json = Record<string, unknown>
interface Line {
  key: string
  prev_reading: number | null
  next_reading: number | null
  has_later: boolean
  rows: Json[]
  row: Json | null
}
interface Day {
  lines: Line[]
  sales_total: number
}

let db: PGlite
const users = { owner: '', cashier: '' }
const fuel = { propane: '', petrol: '', diesel: '' }
const pump = { p1: '', p2: '', p3: '', diesel: '' }
let today = ''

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
/** Toshkent vaqti bilan: N kun oldin, soat HH:MM (UTC ISO) */
const at = (daysAgo: number, hour: number, minute = 0) =>
  raw<string>(
    `select to_char((private.tashkent_day_start(private.tashkent_date(now()) - $1::int)
       + make_interval(hours => $2::int, mins => $3::int)) at time zone 'UTC',
       'YYYY-MM-DD"T"HH24:MI:SS"Z"') as v`,
    [daysAgo, hour, minute],
  )
const dayAgo = (daysAgo: number) =>
  raw<string>('select (private.tashkent_date(now()) - $1::int)::text as v', [daysAgo])

interface SaveArgs {
  fuel: string
  pump?: string | null
  value: number | null
  mode?: string | null
  day?: string | null
  price?: number | null
  marks?: Json[] | null
  id?: string | null
  at?: string | null
  prev?: number | null
  add?: boolean
}
const save = (actor: Actor, args: SaveArgs) =>
  one<Json>(
    actor,
    `select public.daily_sale_save(
       p_fuel_category_id => $1, p_pump_id => $2, p_value => $3, p_mode => $4, p_day => $5::date,
       p_unit_price => $6, p_marks => $7::jsonb, p_id => $8, p_at => $9::timestamptz,
       p_prev => $10, p_add => $11) as v`,
    [
      args.fuel,
      args.pump ?? null,
      args.value,
      args.mode ?? null,
      args.day ?? null,
      args.price ?? null,
      args.marks ? JSON.stringify(args.marks) : null,
      args.id ?? null,
      args.at ?? null,
      args.prev ?? null,
      args.add ?? true,
    ],
  )
const kunlik = (actor: Actor, day: string | null = null) =>
  one<Day>(actor, 'select public.kunlik_sotuv($1::date) as v', [day])
const lineOf = (data: Day, key: string) => data.lines.find((line) => line.key === key) as Line
const context = (
  actor: Actor,
  args: { fuel: string; pump?: string | null; day?: string | null; at?: string | null },
) =>
  one<Json>(actor, 'select public.daily_entry_context($1, $2, $3::date, $4::timestamptz) as v', [
    args.fuel,
    args.pump ?? null,
    args.day ?? null,
    args.at ?? null,
  ])

beforeAll(async () => {
  db = await createTestDatabase()
  await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  today = await raw('select private.tashkent_date(now())::text as v')
  const fuels = await db.query<{ id: string; kind: string }>(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit, sort_order) values
       ('propane', 'Propan', 'Пропан', 'l', 10000, 1),
       ('petrol', 'AI-92', 'АИ-92', 'l', 12000, 2),
       ('diesel', 'Dizel', 'Дизель', 'l', 11000, 3)
     returning id, kind`,
  )
  for (const row of fuels.rows) fuel[row.kind as keyof typeof fuel] = row.id
  const addPump = (name: string, fuelId: string, meter: boolean, initial: number, order: number) =>
    raw<string>(
      `insert into public.pumps (name, fuel_category_id, has_meter, initial_meter, sort_order)
       values ($1, $2, $3, $4, $5) returning id as v`,
      [name, fuelId, meter, initial, order],
    )
  pump.p1 = await addPump('1-kolonka', fuel.propane, true, 1000, 1)
  pump.p2 = await addPump('2-kolonka', fuel.propane, true, 500, 2)
  pump.p3 = await addPump('Benzin kolonka', fuel.petrol, true, 0, 3)
  pump.diesel = await addPump('Dizel kolonka', fuel.diesel, false, 0, 4)
  await openCashierShift(db, users.owner, users.cashier, 'Aliyeva Nilufar')
}, 300_000)

afterAll(async () => {
  await db?.close()
})

describe('Kuniga bir necha yozuv', () => {
  it('kassir smenada ikki marta qo‘shadi: boshlang‘ich — oldingi yozuvning yakuniysi', async () => {
    const first = await save(users.cashier, { fuel: fuel.propane, pump: pump.p1, value: 1100 })
    expect(Number(first.prev_reading)).toBe(1000)
    expect(Number(first.quantity)).toBe(100)
    expect(first.is_locked).toBe(true)
    const second = await save(users.cashier, { fuel: fuel.propane, pump: pump.p1, value: 1180 })
    expect(Number(second.prev_reading)).toBe(1100)
    expect(Number(second.quantity)).toBe(80)
    expect(Number(second.amount)).toBe(800_000)
    const line = lineOf(await kunlik(users.cashier), pump.p1)
    expect(line.rows).toHaveLength(2)
    expect(line.prev_reading).toBe(1180)
    expect(line.row?.id).toBe(second.id)
    // Har biri o'z sotuv yozuvi bilan
    const sold = await raw<string>(
      'select sum(quantity)::text as v from public.fuel_transactions where pump_id = $1',
      [pump.p1],
    )
    expect(Number(sold)).toBe(180)
  })

  it('eski sayt (p_add yo‘q): qulflangan kunga ikkinchisi yozilmaydi', async () => {
    await expect(
      save(users.cashier, { fuel: fuel.propane, pump: pump.p1, value: 1200, add: false }),
    ).rejects.toThrow(/DAY_LOCKED/)
  })

  it('kolonkasiz hisob ham kuniga bir necha marta', async () => {
    await save(users.cashier, { fuel: fuel.diesel, pump: pump.diesel, value: 40 })
    await save(users.cashier, {
      fuel: fuel.diesel,
      pump: pump.diesel,
      value: 1_100_000,
      mode: 'amount',
    })
    const line = lineOf(await kunlik(users.cashier), pump.diesel)
    expect(line.rows.map((row) => Number(row.quantity))).toEqual([40, 100])
  })

  it('kassir: o‘tgan kun, vaqt va boshlang‘ich ko‘rsatkich — yo‘q', async () => {
    const yesterday = await dayAgo(1)
    await expect(
      save(users.cashier, { fuel: fuel.propane, pump: pump.p2, value: 600, day: yesterday }),
    ).rejects.toThrow(/ONLY_TODAY/)
    await expect(
      save(users.cashier, { fuel: fuel.propane, pump: pump.p2, value: 600, at: await at(0, 0, 5) }),
    ).rejects.toThrow(/FORBIDDEN/)
    await expect(
      save(users.cashier, { fuel: fuel.propane, pump: pump.p2, value: 600, prev: 400 }),
    ).rejects.toThrow(/FORBIDDEN/)
    await expect(
      context(users.cashier, { fuel: fuel.propane, pump: pump.p2, day: yesterday }),
    ).rejects.toThrow(/ONLY_TODAY/)
  })
})

describe('Eski sana: Rahbar kiritadi', () => {
  it('o‘tgan oy: vaqt tanlanadi, zanjir vaqt bo‘yicha', async () => {
    const d10 = await dayAgo(10)
    const row = await save(users.owner, {
      fuel: fuel.propane,
      pump: pump.p2,
      value: 600,
      day: d10,
      at: await at(10, 20),
    })
    expect(Number(row.prev_reading)).toBe(500)
    expect(Number(row.quantity)).toBe(100)
    expect(new Date(String(row.sold_at)).toISOString()).toBe(
      new Date(await at(10, 20)).toISOString(),
    )
    // O'sha kunga yana bir smena — 20:00 dan oldin: boshlang'ich yana 500, yakuniy 500 dan oshmaydi
    await expect(
      save(users.owner, {
        fuel: fuel.propane,
        pump: pump.p2,
        value: 550,
        day: d10,
        at: await at(10, 8),
      }),
    ).rejects.toThrow(/METER_OVERLAP_NEXT/)
  })

  it('daftardagi boshlang‘ich ko‘rsatkich: bo‘shliq mumkin, ustma-ust — yo‘q', async () => {
    const d12 = await dayAgo(12)
    const early = await save(users.owner, {
      fuel: fuel.propane,
      pump: pump.p2,
      value: 450,
      prev: 400,
      day: d12,
      at: await at(12, 23, 59),
    })
    expect(early.prev_manual).toBe(true)
    expect(Number(early.quantity)).toBe(50)
    // 11-kun: boshlang'ich — 12-kunning yakuniysi (450), yakuniy 10-kunning boshlang'ichigacha (500)
    const d11 = await dayAgo(11)
    await expect(
      save(users.owner, { fuel: fuel.propane, pump: pump.p2, value: 520, day: d11 }),
    ).rejects.toThrow(/METER_OVERLAP_NEXT/)
    const mid = await save(users.owner, { fuel: fuel.propane, pump: pump.p2, value: 500, day: d11 })
    expect(Number(mid.prev_reading)).toBe(450)
    expect(Number(mid.quantity)).toBe(50)
    // Oldingi yozuvning yakuniysidan kichik boshlang'ich — rad etiladi
    const d9 = await dayAgo(9)
    await expect(
      save(users.owner, { fuel: fuel.propane, pump: pump.p2, value: 640, prev: 590, day: d9 }),
    ).rejects.toThrow(/METER_OVERLAP_PREV/)
    const late = await save(users.owner, {
      fuel: fuel.propane,
      pump: pump.p2,
      value: 650,
      prev: 620,
      day: d9,
    })
    expect(late.prev_manual).toBe(true)
    // Kassirning bugungi yozuvi — eng oxirgi ko'rsatkichdan (650)
    expect(lineOf(await kunlik(users.cashier), pump.p2).prev_reading).toBe(650)
  })

  it('bir paytda ikkita yozuv yo‘q; vaqt shu kun ichida', async () => {
    const d10 = await dayAgo(10)
    await expect(
      save(users.owner, {
        fuel: fuel.propane,
        pump: pump.p2,
        value: 600,
        day: d10,
        at: await at(10, 20),
      }),
    ).rejects.toThrow(/ENTRY_TIME_TAKEN/)
    await expect(
      save(users.owner, {
        fuel: fuel.propane,
        pump: pump.p2,
        value: 600,
        day: d10,
        at: await at(9, 1),
      }),
    ).rejects.toThrow(/ENTRY_TIME_DAY/)
  })

  it('qo‘shish oynasi: tanlangan paytdagi oldingi va keyingi ko‘rsatkich', async () => {
    const d11 = await dayAgo(11)
    const ctx = await context(users.owner, {
      fuel: fuel.propane,
      pump: pump.p2,
      day: d11,
      at: await at(11, 12),
    })
    expect((ctx.prev as Json).reading).toBe(450)
    expect((ctx.next as Json).reading).toBe(450)
    expect(ctx.taken).toBe(false)
    const line = lineOf(await kunlik(users.owner, await dayAgo(12)), pump.p2)
    // 12-kundan keyin 11-kunning yozuvi bor: yangi yozuv uning boshlang'ichidan oshmaydi
    expect(line.has_later).toBe(true)
    expect(line.next_reading).toBe(450)
    expect(line.rows).toHaveLength(1)
    // "Sotuvlar"da shu kunga yozilgan sotuv ko'rsatiladi
    await db.query(
      `insert into public.fuel_transactions (fuel_category_id, quantity, unit_price, amount, payment_method, sold_at)
       values ($1, 30, 10000, 300000, 'cash', $2)`,
      [fuel.propane, await at(11, 15)],
    )
    const withSale = await context(users.owner, { fuel: fuel.propane, pump: pump.p2, day: d11 })
    expect(withSale.other_sales).toEqual({ count: 1, quantity: 30, amount: 300000 })
  })
})

describe('Tuzatish va o‘chirish', () => {
  it('ochilgan yozuv id bilan joyida tuzatiladi va yana qulflanadi', async () => {
    const d11 = await dayAgo(11)
    const line = lineOf(await kunlik(users.owner, d11), pump.p2)
    const row = line.rows[0] as Json
    await queryAs(db, users.owner, 'select public.daily_sale_unlock($1, $2)', [
      row.id,
      'Daftar tekshirildi',
    ])
    const fixed = await save(users.owner, {
      fuel: fuel.propane,
      pump: pump.p2,
      value: 480,
      id: String(row.id),
      add: false,
    })
    expect(fixed.id).toBe(row.id)
    expect(Number(fixed.quantity)).toBe(30)
    expect(fixed.is_locked).toBe(true)
    expect(lineOf(await kunlik(users.owner, d11), pump.p2).rows).toHaveLength(1)
  })

  it('o‘chirish: faqat Rahbar, sabab bilan; sotuv yozuvi bekor bo‘ladi', async () => {
    const d11 = await dayAgo(11)
    const row = lineOf(await kunlik(users.owner, d11), pump.p2).rows[0] as Json
    await expect(
      queryAs(db, users.cashier, 'select public.daily_sale_remove($1, $2)', [row.id, 'Xato']),
    ).rejects.toThrow(/FORBIDDEN/)
    await expect(
      queryAs(db, users.owner, 'select public.daily_sale_remove($1, $2)', [row.id, ' ']),
    ).rejects.toThrow(/REASON_REQUIRED/)
    await queryAs(db, users.owner, 'select public.daily_sale_remove($1, $2)', [
      row.id,
      'Ikki marta yozilgan',
    ])
    expect(lineOf(await kunlik(users.owner, d11), pump.p2).rows).toHaveLength(0)
    const voided = await raw<boolean>(
      'select voided_at is not null as v from data.fuel_transactions where id = $1',
      [row.transaction_id],
    )
    expect(voided).toBe(true)
    const logged = await raw<string>(
      `select old_data ->> 'unlock_reason' as v from public.audit_logs
       where table_name = 'daily_sales' and action = 'delete' and record_id = $1`,
      [row.id],
    )
    expect(logged).toContain('Ikki marta yozilgan')
  })
})

describe('Narx o‘zgargan eski kun', () => {
  it('o‘zgarish paytidagi ko‘rsatkich bilan bo‘linadi; boshqa kunning qulfi xalaqit bermaydi', async () => {
    // Narx tarixi 30 kun oldin boshlangan (yoqilg'i qo'shilgan payt)
    await db.query(
      "update data.fuel_price_changes set starts_at = now() - interval '30 days' where fuel_category_id = $1",
      [fuel.petrol],
    )
    await one<Json>(
      users.owner,
      'select public.fuel_price_set($1, 13000, $2::timestamptz, null, null) as v',
      [fuel.petrol, await at(20, 14)],
    )
    const d20 = await dayAgo(20)
    const split = await save(users.owner, {
      fuel: fuel.petrol,
      pump: pump.p3,
      value: 100,
      prev: 0,
      day: d20,
      at: await at(20, 23),
      marks: [
        {
          change_id: await raw<string>(
            'select id::text as v from data.fuel_price_changes where fuel_category_id = $1 order by starts_at desc limit 1',
            [fuel.petrol],
          ),
          value: 40,
          mode: 'meter',
          source: 'manual',
        },
      ],
    })
    // 40 L × 12 000 + 60 L × 13 000
    expect(Number(split.amount)).toBe(480_000 + 780_000)
    expect((split.parts as Json[]).length).toBe(2)
    // Undan oldingi kun (keyin qulflangan 20-kun bor) — narx o'zgarishi yo'q, saqlanadi
    const d25 = await dayAgo(25)
    const older = await save(users.owner, {
      fuel: fuel.petrol,
      pump: pump.p3,
      value: 0,
      prev: 0,
      day: d25,
    })
    expect(Number(older.quantity)).toBe(0)
  })
})

describe('Qabul va rezervuar: eski sana', () => {
  let tank = ''

  it('kassir o‘tgan kunga qabul, o‘lchov va inventarizatsiya yozmaydi; Rahbar yozadi', async () => {
    tank = await raw<string>(
      `insert into public.fuel_tanks (name, fuel_category_id, capacity) values ('Dizel 1', $1, 20000)
       returning id as v`,
      [fuel.diesel],
    )
    const yesterday = await at(1, 10)
    await expect(
      queryAs(
        db,
        users.cashier,
        'insert into public.fuel_deliveries (fuel_category_id, quantity, delivered_at) values ($1, 100, $2)',
        [fuel.diesel, yesterday],
      ),
    ).rejects.toThrow(/ONLY_TODAY/)
    await expect(
      queryAs(
        db,
        users.cashier,
        'insert into public.tank_readings (tank_id, volume, recorded_at) values ($1, 5000, $2)',
        [tank, yesterday],
      ),
    ).rejects.toThrow(/ONLY_TODAY/)
    await expect(
      queryAs(
        db,
        users.cashier,
        'select public.record_fuel_count($1, 5000, $2::timestamptz, null)',
        [fuel.diesel, yesterday],
      ),
    ).rejects.toThrow(/ONLY_TODAY/)
    // Bugungi — kassir ham yozadi
    await queryAs(
      db,
      users.cashier,
      'insert into public.fuel_deliveries (fuel_category_id, quantity) values ($1, 10)',
      [fuel.diesel],
    )
    // Rahbar — o'tgan oy ham
    await queryAs(
      db,
      users.owner,
      'insert into public.tank_readings (tank_id, volume, recorded_at) values ($1, 5000, $2)',
      [tank, await at(40, 10)],
    )
    await queryAs(
      db,
      users.owner,
      'insert into public.fuel_deliveries (fuel_category_id, quantity, delivered_at) values ($1, 2000, $2)',
      [fuel.diesel, await at(39, 12)],
    )
  })

  it('tank_volume_at: o‘sha paytdagi hajm = o‘lchov + qabul − sotuv', async () => {
    await save(users.owner, {
      fuel: fuel.diesel,
      pump: pump.diesel,
      value: 300,
      day: await dayAgo(38),
      at: await at(38, 18),
    })
    const volumeAt = async (when: string) =>
      Number(
        (
          await one<Json>(users.cashier, 'select public.tank_volume_at($1, $2::timestamptz) as v', [
            tank,
            when,
          ])
        ).volume,
      )
    expect(await volumeAt(await at(39, 11))).toBe(5000)
    expect(await volumeAt(await at(39, 13))).toBe(7000)
    expect(await volumeAt(await at(38, 20))).toBe(6700)
    expect(today).toBe(await dayAgo(0))
  })
})
