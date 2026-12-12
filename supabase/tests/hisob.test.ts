import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * Q bosqich: hisob-kitobni tuzatish.
 *   1) Rezervuar sotuv bilan o'zi kamayadi (oxirgi o'lchov + qabul − sotuv), kolonka rezervuarga ulanadi.
 *   2) Kassa: savdo − terminal (yoqilg'i) − nasiya + naqd qaytgan qarz = kassada bo'lishi kerak.
 *   3) Foyda FIFO tannarx bilan; kunlik hisobotdagi foyda ega panelidagi bilan bir xil.
 *   4) calc_audit: hamma panel bir xil raqam ko'rsatishini tekshiradi.
 */

type Json = Record<string, unknown>
interface TankState {
  volume: number | null
  live_volume: number | null
  live_percent: number | null
  live_base: string | null
  sold_since: number | null
  came_since: number | null
  live_short: boolean
}
interface Check {
  code: string
  status: string
  params: Json
}

let db: PGlite
const users = { admin: '', owner: '', cashier: '', accountant: '' }
let petrol = ''
let diesel = ''
let tankA = ''
let tankB = ''
let pumpLinked = ''
let pumpFree = ''
let readingA = ''
let today = ''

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
async function state(tank: string): Promise<TankState> {
  const overview = await one<{ tanks: { id: string; state: TankState }[] }>(
    users.owner,
    'select public.tank_overview() as v',
  )
  const found = overview.tanks.find((item) => item.id === tank)
  if (!found) throw new Error('tank not found')
  return found.state
}
const audit = (actor: Actor = users.owner) =>
  one<{ checks: Check[]; totals: Json; sources: Json; fuels: Json[] }>(
    actor,
    'select public.calc_audit() as v',
  )
const check = (checks: Check[], code: string) => checks.find((item) => item.code === code)

interface PageFormula {
  key: string
  ok: boolean
  sum: number
  result: number | null
}
/**
 * Hisob markazi sahifasining o'z kodi (src/features/hisob) bazadagi natijani qanday qo'shishi.
 * Sahifa kodi boshqa tsconfig'da — manzil orqali yuklanadi (src/test/pgClient.ts dagi kabi).
 */
async function pageFormulas(raw: unknown): Promise<PageFormula[]> {
  const load = (file: string) =>
    import(/* @vite-ignore */ new URL(`../../src/features/hisob/${file}`, import.meta.url).href)
  const [api, calc] = await Promise.all([load('api.ts'), load('calc.ts')])
  return calc.auditFormulas(api.mapCalcAudit(raw)) as PageFormula[]
}

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.accountant = await makeStaff('buxgalter@example.com', 'accountant')
  today = (await db.query<{ v: string }>('select private.tashkent_date(now())::text as v')).rows[0]
    ?.v as string

  petrol = await one<string>(
    users.owner,
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
     values ('petrol', 'AI-92', 'АИ-92', 'l', 10000) returning id as v`,
  )
  diesel = await one<string>(
    users.owner,
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
     values ('diesel', 'Dizel', 'Дизель', 'l', 12000) returning id as v`,
  )
  const addTank = `insert into public.fuel_tanks (name, fuel_category_id, shape, capacity)
    values ($1, $2, 'horizontal', $3) returning id as v`
  tankA = await one<string>(users.owner, addTank, ['A', petrol, 20000])
  tankB = await one<string>(users.owner, addTank, ['B', petrol, 10000])
  // 1-kolonka A rezervuardan oladi (hisoblagichli); 2-kolonka ulanmagan (hisoblagichsiz)
  pumpLinked = await one<string>(
    users.owner,
    `insert into public.pumps (name, fuel_category_id, initial_meter, tank_id)
     values ('1-kolonka', $1, 1000, $2) returning id as v`,
    [petrol, tankA],
  )
  pumpFree = await one<string>(
    users.owner,
    `insert into public.pumps (name, fuel_category_id, has_meter) values ('2-kolonka', $1, false) returning id as v`,
    [petrol],
  )
  // Ikki kun oldin 6 000 l, 8 000 so'mdan — A rezervuarga
  await queryAs(
    db,
    users.owner,
    `insert into public.fuel_deliveries (fuel_category_id, quantity, unit_cost, total_cost, delivered_at, tank_id)
     values ($1, 6000, 8000, 48000000, now() - interval '2 days', $2)`,
    [petrol, tankA],
  )
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('Rezervuar sotuv bilan kamayadi', () => {
  it("o'lchov bo'lmasa — hisobdagi qoldiq sig'im ulushi bo'yicha", async () => {
    const a = await state(tankA)
    const b = await state(tankB)
    expect(a).toMatchObject({
      volume: null,
      live_volume: 4000,
      live_base: 'book',
      live_percent: 20,
    })
    expect(b).toMatchObject({ live_volume: 2000, live_base: 'book' })
  })

  it("o'lchovdan keyingi sotuv va qabul hajmni o'zgartiradi", async () => {
    readingA = await one<string>(
      users.owner,
      `insert into public.tank_readings (tank_id, volume, recorded_at) values ($1, 5000, now() - interval '1 hour')
       returning id as v`,
      [tankA],
    )
    await queryAs(
      db,
      users.owner,
      `insert into public.tank_readings (tank_id, volume, recorded_at) values ($1, 1000, now() - interval '1 hour')`,
      [tankB],
    )
    expect(await state(tankA)).toMatchObject({
      live_volume: 5000,
      live_base: 'reading',
      sold_since: 0,
    })

    // 1-kolonka: hisoblagich 1000 → 1100 = 100 l, faqat A dan
    await queryAs(db, users.owner, 'select public.record_daily_sale($1, null, $2, 1100)', [
      petrol,
      pumpLinked,
    ])
    // 2-kolonka: 30 l, ulanmagan — A va B ga sig'im ulushi bo'yicha (20 + 10)
    await queryAs(db, users.owner, 'select public.record_daily_sale($1, 30, $2)', [
      petrol,
      pumpFree,
    ])
    // B ga 500 l qabul (9 000 so'mdan) — o'lchovdan keyin
    await queryAs(
      db,
      users.owner,
      `insert into public.fuel_deliveries (fuel_category_id, quantity, unit_cost, total_cost, delivered_at, tank_id)
       values ($1, 500, 9000, 4500000, now() - interval '30 minutes', $2)`,
      [petrol, tankB],
    )

    const a = await state(tankA)
    const b = await state(tankB)
    expect(a).toMatchObject({ volume: 5000, live_volume: 4880, sold_since: 120, came_since: 0 })
    expect(a.live_percent).toBe(24.4)
    expect(b).toMatchObject({ volume: 1000, live_volume: 1490, sold_since: 10, came_since: 500 })
    expect(a.live_short).toBe(false)
  })

  it('3D zapravka va rezervuar paneli hozirgi hajmni oladi', async () => {
    const live = await one<{ tanks: Json[]; pumps: Json[] }>(
      users.cashier,
      'select public.station_live() as v',
    )
    const a = live.tanks.find((tank) => tank.id === tankA)
    expect(a).toMatchObject({ percent: 24.4, volume: 4880, measured_percent: 25, base: 'reading' })
    expect(live.pumps.find((pump) => pump.id === pumpLinked)).toMatchObject({
      tank_id: tankA,
      sold_today: 100,
    })
    expect(live.pumps.find((pump) => pump.id === pumpFree)).toMatchObject({ tank_id: null })

    const overview = await one<{ fuels: Json[] }>(users.owner, 'select public.tank_overview() as v')
    expect(overview.fuels.find((fuel) => fuel.id === petrol)).toMatchObject({
      measured: 6000,
      live: 6370,
      book: 6370,
    })
  })

  it('kolonkani boshqa yoqilgʻi rezervuariga ulab boʻlmaydi', async () => {
    const dieselTank = await one<string>(
      users.owner,
      `insert into public.fuel_tanks (name, fuel_category_id, capacity) values ('D', $1, 5000) returning id as v`,
      [diesel],
    )
    await expect(
      queryAs(db, users.owner, 'update public.pumps set tank_id = $2 where id = $1', [
        pumpFree,
        dieselTank,
      ]),
    ).rejects.toThrow(/PUMP_TANK_MISMATCH/)
    await queryAs(db, users.owner, 'update public.fuel_tanks set is_active = false where id = $1', [
      dieselTank,
    ])
  })
})

describe('Kassa formulasi', () => {
  it('savdo − terminal − nasiya + naqd qaytgan qarz', async () => {
    // Terminal: yoqilg'i uchun 300 000
    await queryAs(
      db,
      users.owner,
      "insert into public.terminal_payments (kind, amount) values ('uzcard', 300000)",
    )
    const client = await one<string>(
      users.owner,
      `insert into public.credit_clients (name, credit_limit) values ('Ali', 5000000) returning id as v`,
    )
    // Nasiyaga 10 l (100 000) — bu litrlar kolonka hisoblagichida bor
    await queryAs(db, users.owner, 'select public.credit_sell($1, null, $2, 10)', [client, petrol])
    // Qarz qaytdi: 50 000 naqd, 20 000 terminal orqali
    await queryAs(db, users.owner, "select public.credit_pay($1, 50000, 'cash')", [client])
    await queryAs(db, users.owner, "select public.credit_pay($1, 20000, 'terminal', 'uzcard')", [
      client,
    ])

    const kassa = await one<Json>(users.owner, 'select public.kassa_day() as v')
    expect(kassa).toMatchObject({
      sales_total: 1300000,
      terminal_net: 320000,
      terminal_fuel: 300000,
      cash_expected: 950000, // 1 300 000 − 300 000 − 100 000 + 50 000
    })

    // Kunlik hisobotdagi kassa oqimi ham shunday (boshqa naqd harakat yo'q)
    const day = await one<Json>(users.owner, 'select public.day_report() as v')
    expect((day.cash as Json).flow).toBe(950000)
    const data = day.data as Json
    expect(
      Number(data.fuel_cash) +
        Number(data.fuel_card) +
        Number(data.fuel_transfer) +
        Number(data.fuel_credit),
    ).toBe(Number(data.fuel_total))
  })
})

describe('Foyda: FIFO', () => {
  it('sotuv birinchi partiyadan — tannarx 8 000 dan', async () => {
    const report = await one<{ current: Json }>(
      users.owner,
      'select public.profit_report($1::date, $1::date) as v',
      [today],
    )
    const span = report.current
    // 130 l × 8 000 = 1 040 000 (o'rtacha narx bo'lsa 1 050 000 chiqardi)
    expect(span).toMatchObject({ revenue: 1300000, cost: 1040000, gross: 260000, complete: true })
    const dayProfit = (await one<{ profit: Json }>(users.owner, 'select public.day_report() as v'))
      .profit
    expect(dayProfit).toMatchObject({ revenue: 1300000, cost: 1040000, profit: span.profit })

    const batches = (
      await queryAs<{ remaining: string; unit_cost: string }>(
        db,
        users.owner,
        'select remaining, unit_cost from public.fuel_batches($1) order by delivered_at',
        [petrol],
      )
    ).rows
    expect(batches.map((row) => Number(row.remaining))).toEqual([5870, 500])
  })
})

describe('Hisob tekshiruvi', () => {
  it('hamma bogʻin mos', async () => {
    const result = await audit()
    const failed = result.checks.filter((item) => item.status === 'fail' || item.status === 'warn')
    expect(failed).toEqual([])
    expect(check(result.checks, 'revenue_link')?.params).toMatchObject({
      daily: 1300000,
      reports: 1300000,
      profit: 1300000,
      kassa: 1300000,
    })
    expect(check(result.checks, 'stock_tanks')?.status).toBe('ok')
    expect(check(result.checks, 'fifo')?.status).toBe('ok')
    // Hisob markazi sahifasi qismlarni o'zi qo'shadi — bazadagi natijaga teng bo'lishi kerak
    const formulas = await pageFormulas(result)
    expect(formulas.map((item) => item.key)).toEqual([
      'revenue',
      'split',
      'kassa',
      'cash',
      'profit',
    ])
    expect(
      formulas
        .filter((item) => !item.ok)
        .map(({ key, sum, result: value }) => ({ key, sum, value })),
    ).toEqual([])
    expect(result.sources).toMatchObject({
      kassa: { amount: 1300000, quantity: 130, count: 2 },
      credit: { given: 100000, back_cash: 50000, back_card: 20000 },
      terminal: { paid: 320000, fuel: 300000 },
    })
  })

  it('xatolarni topadi: qoldiq manfiy, tannarx nomaʼlum, nasiya savdodan koʻp', async () => {
    // Dizel qabulsiz sotildi; nasiyaga sotilganidan ko'p berildi
    await queryAs(db, users.owner, 'select public.record_daily_sale($1, 5)', [diesel])
    const client = await one<string>(
      users.owner,
      `insert into public.credit_clients (name, credit_limit) values ('Vali', 5000000) returning id as v`,
    )
    await queryAs(db, users.owner, 'select public.credit_sell($1, null, $2, 8)', [client, diesel])

    const { checks } = await audit()
    expect(check(checks, 'stock_negative')?.status).toBe('fail')
    expect(check(checks, 'unknown_cost')?.status).toBe('warn')
    expect(check(checks, 'credit_sales')?.status).toBe('warn')
    expect(check(checks, 'revenue_link')?.status).toBe('ok')
    expect(check(checks, 'split')?.status).toBe('ok')
  })

  it('faqat ega, admin va buxgalter koʻradi', async () => {
    await expect(audit(users.cashier)).rejects.toThrow(/FORBIDDEN/)
    await expect(audit(users.accountant)).resolves.toBeTruthy()
    await expect(audit(users.admin)).resolves.toBeTruthy()
    await expect(audit('anon')).rejects.toThrow()
  })
})

describe('Bekor qilingan oʻlchov', () => {
  it('hisobga olinmaydi', async () => {
    await queryAs(
      db,
      users.owner,
      "select public.void_record('tank_readings', $1, 'Xato oʻlchov')",
      [readingA],
    )
    const a = await state(tankA)
    expect(a.volume).toBeNull()
    expect(a.live_base).toBe('book')
  })
})
