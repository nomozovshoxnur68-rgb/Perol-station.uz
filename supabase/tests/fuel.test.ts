import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * 4-bosqich: mashinalar, yoqilg'i sotuvi, qabul, qoldiq va bosh sahifa raqamlari.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi va oldingi testlar
 * qo'shgan yozuvlarni hisobga oladi.
 */

let db: PGlite
const users = {
  admin: '',
  manager: '',
  cashier: '',
  operator: '',
  accountant: '',
  inactive: '',
}
let operatorEmployeeId = ''
let operatorShiftId = ''
let methaneId = ''
let propaneId = ''
let dieselId = '' // faol emas
let petrolId = '' // qoldiq testlari uchun, testning o'zida yaratiladi
let firstSaleId = ''

/** Hozirgi vaqtdan necha daqiqa oldin/keyin (ISO) */
function minutesFromNow(minutes: number): string {
  return new Date(Date.now() + minutes * 60_000).toISOString()
}

interface SaleInput {
  vehicleId?: string | null
  recordedAt?: string
  plate?: string | null
  vehicleType?: string
  fuelCategoryId?: string
  quantity?: number
  amount?: number
  paymentMethod?: string
  notes?: string | null
}

async function saveSale(actor: Actor, input: SaleInput = {}): Promise<string> {
  const result = await queryAs<{ id: string }>(
    db,
    actor,
    'select public.save_vehicle_sale($1, $2, $3, $4, $5, $6, $7, $8, $9) as id',
    [
      input.vehicleId ?? null,
      input.recordedAt ?? minutesFromNow(-1),
      input.plate ?? null,
      input.vehicleType ?? 'car',
      input.fuelCategoryId ?? propaneId,
      input.quantity ?? 10,
      input.amount ?? 65_000,
      input.paymentMethod ?? 'cash',
      input.notes ?? null,
    ],
  )
  const id = result.rows[0]?.id
  if (!id) throw new Error('sale was not saved')
  return id
}

interface SalesList {
  total_rows: number
  vehicle_count: number
  total_amount: number
  by_fuel: { fuel_category_id: string; quantity: number; amount: number }[]
  rows: {
    id: string
    recorded_at: string
    plate_number: string | null
    vehicle_type: string
    fuel_category_id: string | null
    quantity: number | null
    unit_price: number | null
    amount: number | null
    payment_method: string | null
    employee_name: string | null
    created_by_name: string | null
  }[]
}

interface ListFilters {
  from: string
  to: string
  fuelCategoryId?: string
  paymentMethod?: string
  vehicleType?: string
  plate?: string
  limit?: number
  offset?: number
}

async function listSales(actor: Actor, filters: ListFilters): Promise<SalesList> {
  const result = await queryAs<{ data: SalesList }>(
    db,
    actor,
    'select public.list_vehicle_sales($1, $2, $3, $4, $5, $6, $7, $8) as data',
    [
      filters.from,
      filters.to,
      filters.fuelCategoryId ?? null,
      filters.paymentMethod ?? null,
      filters.vehicleType ?? null,
      filters.plate ?? null,
      filters.limit ?? 20,
      filters.offset ?? 0,
    ],
  )
  const data = result.rows[0]?.data
  if (!data) throw new Error('list is empty')
  return data
}

interface Summary {
  today: string
  daily: { day: string; revenue: number; expenses: number; vehicles: number }[]
  weekly: { start: string; revenue: number }[]
  monthly: { start: string; revenue: number }[]
  fuel: {
    id: string
    name_uz: string
    kind: string
    unit: string
    capacity: number | null
    stock: number
    sold_today: number
  }[]
  cash: { cash: number; card: number; transfer: number }
  recent: {
    id: string
    kind: string
    amount: number
    occurred_at: string
    name_uz: string | null
    quantity: number | null
    unit: string | null
  }[]
  shift: { id: string; employee_name: string; opened_at: string } | null
}

async function summary(actor: Actor): Promise<Summary> {
  const result = await queryAs<{ data: Summary }>(
    db,
    actor,
    'select public.dashboard_summary() as data',
  )
  const data = result.rows[0]?.data
  if (!data) throw new Error('summary is empty')
  return data
}

async function stockOf(actor: Actor, categoryId: string): Promise<number> {
  const result = await queryAs<{ stock: number }>(
    db,
    actor,
    'select stock::float8 as stock from public.fuel_stock where fuel_category_id = $1',
    [categoryId],
  )
  const stock = result.rows[0]?.stock
  if (stock === undefined) throw new Error('stock row is missing')
  return stock
}

async function financeCategoryId(code: string): Promise<string> {
  const result = await db.query<{ id: string }>(
    'select id from public.finance_categories where code = $1',
    [code],
  )
  const id = result.rows[0]?.id
  if (!id) throw new Error(`category ${code} not found`)
  return id
}

beforeAll(async () => {
  db = await createTestDatabase()

  users.admin = await createAuthUser(db, 'admin@example.com', 'Bosh administrator')
  users.manager = await createAuthUser(db, 'manager@example.com', 'Menejer')
  users.cashier = await createAuthUser(db, 'cashier@example.com', 'Kassir Ali')
  users.operator = await createAuthUser(db, 'operator@example.com', 'Operator Vali')
  users.accountant = await createAuthUser(db, 'accountant@example.com')
  users.inactive = await createAuthUser(db, 'new.user@example.com')

  for (const [id, role] of [
    [users.manager, 'manager'],
    [users.cashier, 'cashier'],
    [users.operator, 'operator'],
    [users.accountant, 'accountant'],
  ] as const) {
    await db.query('update public.profiles set role = $2, is_active = true where id = $1', [
      id,
      role,
    ])
  }

  const employees = await db.query<{ id: string }>(
    `insert into public.employees (full_name, profile_id) values
       ('Operator Xodim', $1), ('Kassir Xodim', $2)
     returning id`,
    [users.operator, users.cashier],
  )
  operatorEmployeeId = employees.rows[0]?.id ?? ''

  const shift = await db.query<{ id: string }>(
    "insert into public.shifts (employee_id, status, opened_at) values ($1, 'open', now() - interval '6 hours') returning id",
    [operatorEmployeeId],
  )
  operatorShiftId = shift.rows[0]?.id ?? ''

  const fuel = await db.query<{ id: string }>(
    `insert into public.fuel_categories
       (kind, name_uz, name_ru, unit, price_per_unit, tank_capacity, sort_order, is_active)
     values
       ('methane', 'Metan', 'Метан', 'm3', 4500, null, 1, true),
       ('propane', 'Propan', 'Пропан', 'l', 6500, 8000, 2, true),
       ('diesel', 'Dizel', 'Дизель', 'l', 12000, 10000, 9, false)
     returning id`,
  )
  methaneId = fuel.rows[0]?.id ?? ''
  propaneId = fuel.rows[1]?.id ?? ''
  dieselId = fuel.rows[2]?.id ?? ''
}, 300_000)

afterAll(async () => {
  await db?.close()
})

describe('Toshkent vaqti', () => {
  it('kun Toshkent yarim tunida (UTC 19:00) almashadi', async () => {
    const result = await db.query<{ before: string; after: string; start_ok: boolean }>(
      `select private.tashkent_date('2026-12-06T18:59:59Z')::text as before,
              private.tashkent_date('2026-12-06T19:00:00Z')::text as after,
              private.tashkent_day_start('2026-12-07') = '2026-12-06T19:00:00Z'::timestamptz as start_ok`,
    )
    expect(result.rows[0]).toEqual({ before: '2026-12-06', after: '2026-12-07', start_ok: true })
  })
})

describe('mashina va sotuvni saqlash (save_vehicle_sale)', () => {
  it('operator saqlaydi: narx bazadan olinadi, xodim va smena avtomatik bogʻlanadi', async () => {
    firstSaleId = await saveSale(users.operator, {
      recordedAt: minutesFromNow(-10),
      plate: '01 a 777 aa',
      quantity: 20,
      amount: 130_000,
      paymentMethod: 'card',
      notes: '   ',
    })

    const vehicle = await db.query(
      `select plate_number, vehicle_type, employee_id, shift_id, notes, created_by
         from public.vehicles where id = $1`,
      [firstSaleId],
    )
    expect(vehicle.rows[0]).toEqual({
      plate_number: '01A777AA',
      vehicle_type: 'car',
      employee_id: operatorEmployeeId,
      shift_id: operatorShiftId,
      notes: null,
      created_by: users.operator,
    })

    const sale = await db.query(
      `select t.fuel_category_id, t.quantity::float8 as quantity, t.unit_price::float8 as unit_price,
              t.amount::float8 as amount, t.payment_method, t.employee_id, t.shift_id,
              t.sold_at = v.recorded_at as same_time
         from public.fuel_transactions t join public.vehicles v on v.id = t.vehicle_id
        where t.vehicle_id = $1`,
      [firstSaleId],
    )
    expect(sale.rows).toEqual([
      {
        fuel_category_id: propaneId,
        quantity: 20,
        unit_price: 6500,
        amount: 130_000,
        payment_method: 'card',
        employee_id: operatorEmployeeId,
        shift_id: operatorShiftId,
        same_time: true,
      },
    ])
  })

  it('notoʻgʻri maʼlumot qabul qilinmaydi va yarim-yorti yozuv qolmaydi', async () => {
    const count = async () =>
      (await db.query<{ n: number }>('select count(*)::int as n from public.vehicles')).rows[0]?.n
    const before = await count()

    await expect(saveSale(users.operator, { recordedAt: minutesFromNow(60) })).rejects.toThrow(
      'TIME_IN_FUTURE',
    )
    await expect(saveSale(users.operator, { fuelCategoryId: dieselId })).rejects.toThrow(
      'FUEL_CATEGORY_INACTIVE',
    )
    await expect(
      saveSale(users.operator, { fuelCategoryId: '00000000-0000-0000-0000-000000000000' }),
    ).rejects.toThrow('FUEL_CATEGORY_NOT_FOUND')
    await expect(saveSale(users.operator, { quantity: 0 })).rejects.toThrow(/check constraint/)
    await expect(saveSale(users.operator, { amount: -1 })).rejects.toThrow(/check constraint/)
    await expect(saveSale(users.operator, { plate: 'A' })).rejects.toThrow(/check constraint/)
    await expect(saveSale(users.operator, { vehicleType: 'rocket' })).rejects.toThrow(
      /invalid input value/,
    )

    expect(await count()).toBe(before)
  })

  it('buxgalter, faol boʻlmagan va tizimga kirmagan foydalanuvchi saqlay olmaydi', async () => {
    await expect(saveSale(users.accountant)).rejects.toThrow(/row-level security/)
    // Faol bo'lmagan foydalanuvchi yoqilg'i turlarini ham ko'rmaydi (RLS)
    await expect(saveSale(users.inactive)).rejects.toThrow('FUEL_CATEGORY_NOT_FOUND')
    await expect(saveSale('anon')).rejects.toThrow(/permission denied/)
  })

  it('operator oʻzgartira olmaydi; admin oʻzgartiradi, narx sotuv paytidagidek qoladi', async () => {
    await expect(
      saveSale(users.operator, { vehicleId: firstSaleId, quantity: 1, amount: 6500 }),
    ).rejects.toThrow('NOT_ALLOWED')

    // Narx keyinroq oshdi
    await queryAs(
      db,
      users.admin,
      'update public.fuel_categories set price_per_unit = 7000 where id = $1',
      [propaneId],
    )

    const yesterday = minutesFromNow(-24 * 60)
    await saveSale(users.admin, {
      vehicleId: firstSaleId,
      recordedAt: yesterday,
      plate: null,
      vehicleType: 'taxi',
      quantity: 25,
      amount: 162_500,
      paymentMethod: 'cash',
    })
    const edited = await db.query(
      `select v.plate_number, v.vehicle_type, v.employee_id, v.created_by,
              t.quantity::float8 as quantity, t.unit_price::float8 as unit_price,
              t.amount::float8 as amount, t.payment_method, t.sold_at = $2::timestamptz as moved
         from public.vehicles v join public.fuel_transactions t on t.vehicle_id = v.id
        where v.id = $1`,
      [firstSaleId, yesterday],
    )
    expect(edited.rows).toEqual([
      {
        plate_number: null,
        vehicle_type: 'taxi',
        employee_id: operatorEmployeeId,
        created_by: users.operator,
        quantity: 25,
        unit_price: 6500,
        amount: 162_500,
        payment_method: 'cash',
        moved: true,
      },
    ])

    // Boshqa yoqilg'iga o'tkazilsa — o'sha yoqilg'ining SOTUV PAYTIDAGI narxi (kecha 6 500 edi,
    // bugun 7 000 ga oshdi — narx tarixi, 20261230120000_narx_tarixi.sql)
    await saveSale(users.admin, {
      vehicleId: firstSaleId,
      recordedAt: yesterday,
      fuelCategoryId: methaneId,
      quantity: 25,
      amount: 112_500,
    })
    await saveSale(users.admin, {
      vehicleId: firstSaleId,
      recordedAt: yesterday,
      fuelCategoryId: propaneId,
      quantity: 25,
      amount: 162_500,
    })
    const price = await db.query<{ unit_price: number }>(
      'select unit_price::float8 as unit_price from public.fuel_transactions where vehicle_id = $1',
      [firstSaleId],
    )
    expect(price.rows).toEqual([{ unit_price: 6500 }])

    await expect(
      saveSale(users.admin, {
        vehicleId: firstSaleId,
        recordedAt: yesterday,
        fuelCategoryId: dieselId,
      }),
    ).rejects.toThrow('FUEL_CATEGORY_INACTIVE')
    await expect(
      saveSale(users.admin, { vehicleId: '00000000-0000-0000-0000-000000000000' }),
    ).rejects.toThrow('NOT_ALLOWED')
  })

  it('bir mashinada bir nechta yoqilgʻi qatori boʻlsa, oddiy tahrirlash rad etiladi', async () => {
    const vehicle = await db.query<{ id: string }>(
      "insert into public.vehicles (recorded_at) values (now() - interval '3 days') returning id",
    )
    const id = vehicle.rows[0]?.id ?? ''
    await db.query(
      `insert into public.fuel_transactions (vehicle_id, fuel_category_id, quantity, unit_price, amount, sold_at)
       values ($1, $2, 5, 4500, 22500, now() - interval '3 days'),
              ($1, $3, 5, 6500, 32500, now() - interval '3 days')`,
      [id, methaneId, propaneId],
    )
    await expect(saveSale(users.admin, { vehicleId: id })).rejects.toThrow('MULTI_LINE_SALE')
    // Yozuv o'chirilmaydi — sabab bilan bekor qilinadi (M bosqich)
    await db.query("select public.void_record('vehicles', $1, 'Sinov yozuvi')", [id])
  })
})

describe('mashinalar roʻyxati (list_vehicle_sales)', () => {
  // 2026-yil 10-noyabr, Toshkent vaqti bo'yicha butun kun
  const day = { from: '2026-11-09T19:00:00Z', to: '2026-11-10T19:00:00Z' }
  const ids = { a: '', b: '', c: '', d: '' }

  beforeAll(async () => {
    ids.a = await saveSale(users.cashier, {
      recordedAt: '2026-11-10T05:00:00Z',
      plate: '01A111AA',
      quantity: 10,
      amount: 65_000,
      paymentMethod: 'cash',
    })
    ids.b = await saveSale(users.cashier, {
      recordedAt: '2026-11-10T06:00:00Z',
      plate: '30B222BB',
      vehicleType: 'taxi',
      fuelCategoryId: methaneId,
      quantity: 15,
      amount: 67_500,
      paymentMethod: 'card',
    })
    ids.c = await saveSale(users.cashier, {
      recordedAt: '2026-11-10T07:00:00Z',
      vehicleType: 'truck',
      quantity: 30,
      amount: 195_000,
      paymentMethod: 'transfer',
    })
    // Ertasi kun (Toshkent bo'yicha 11-noyabr)
    ids.d = await saveSale(users.cashier, {
      recordedAt: '2026-11-10T20:00:00Z',
      plate: '01A111AA',
      quantity: 5,
      amount: 32_500,
    })
  })

  it('kun boʻyicha: qatorlar yangidan eskiga, jami summalar toʻgʻri', async () => {
    const list = await listSales(users.cashier, day)
    expect(list.total_rows).toBe(3)
    expect(list.vehicle_count).toBe(3)
    expect(list.total_amount).toBe(327_500)
    expect(list.rows.map((row) => row.id)).toEqual([ids.c, ids.b, ids.a])
    expect(list.by_fuel).toEqual([
      { fuel_category_id: propaneId, quantity: 40, amount: 260_000 },
      { fuel_category_id: methaneId, quantity: 15, amount: 67_500 },
    ])
    expect(list.rows[1]).toMatchObject({
      plate_number: '30B222BB',
      vehicle_type: 'taxi',
      fuel_category_id: methaneId,
      quantity: 15,
      unit_price: 4500,
      amount: 67_500,
      payment_method: 'card',
      employee_name: 'Kassir Xodim',
      created_by_name: 'Kassir Ali',
    })
  })

  it('filtrlar: yoqilgʻi, toʻlov, mashina turi, raqam boʻyicha qidiruv', async () => {
    const ofIds = (list: SalesList) => list.rows.map((row) => row.id)
    expect(ofIds(await listSales(users.cashier, { ...day, fuelCategoryId: methaneId }))).toEqual([
      ids.b,
    ])
    expect(ofIds(await listSales(users.cashier, { ...day, paymentMethod: 'transfer' }))).toEqual([
      ids.c,
    ])
    expect(ofIds(await listSales(users.cashier, { ...day, vehicleType: 'taxi' }))).toEqual([ids.b])
    expect(ofIds(await listSales(users.cashier, { ...day, plate: '111' }))).toEqual([ids.a])
    // Kichik harf va bo'sh joy bilan yozilsa ham topiladi; ikki kun oralig'ida
    expect(
      ofIds(
        await listSales(users.cashier, {
          from: day.from,
          to: '2026-11-11T19:00:00Z',
          plate: '01 a 111',
        }),
      ),
    ).toEqual([ids.d, ids.a])
    // Bo'sh qidiruv hech narsani filtrlamaydi (raqamsiz mashina ham chiqadi)
    expect((await listSales(users.cashier, { ...day, plate: '  ' })).total_rows).toBe(3)
  })

  it('sahifalash: limit va offset, jami esa butun roʻyxat boʻyicha', async () => {
    const first = await listSales(users.cashier, { ...day, limit: 2, offset: 0 })
    expect(first.rows.map((row) => row.id)).toEqual([ids.c, ids.b])
    expect(first.total_rows).toBe(3)
    const second = await listSales(users.cashier, { ...day, limit: 2, offset: 2 })
    expect(second.rows.map((row) => row.id)).toEqual([ids.a])
    const tooMany = await listSales(users.cashier, { ...day, limit: 100_000, offset: -5 })
    expect(tooMany.rows).toHaveLength(3)
  })

  it('faol boʻlmagan foydalanuvchi hech narsa koʻrmaydi, mehmon chaqira olmaydi', async () => {
    expect((await listSales(users.inactive, day)).total_rows).toBe(0)
    await expect(listSales('anon', day)).rejects.toThrow(/permission denied/)
  })
})

describe('yoqilgʻi qabul qilish va qoldiq', () => {
  it('menejer yangi yoqilgʻi turini qoʻshadi, operator qoʻsha olmaydi', async () => {
    await expect(
      queryAs(
        db,
        users.operator,
        "insert into public.fuel_categories (kind, name_uz, name_ru, unit) values ('petrol', 'X', 'X', 'l')",
      ),
    ).rejects.toThrow(/row-level security/)

    const created = await queryAs<{ id: string }>(
      db,
      users.manager,
      `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit, tank_capacity, sort_order)
       values ('petrol', 'Benzin AI-92', 'Бензин АИ-92', 'l', 9500, 20000, 3) returning id`,
    )
    petrolId = created.rows[0]?.id ?? ''
    expect(petrolId).not.toBe('')
    expect(await stockOf(users.operator, petrolId)).toBe(0)
  })

  it('qabul qilingandan va sotilgandan keyin qoldiq oʻzgaradi', async () => {
    const delivery = await queryAs<{ employee_id: string; shift_id: string }>(
      db,
      users.operator,
      `insert into public.fuel_deliveries (fuel_category_id, quantity, unit_cost, total_cost, supplier, delivered_at)
       values ($1, 1000, 9000, 9000000, 'Neft baza', now() - interval '3 hours')
       returning employee_id, shift_id`,
      [petrolId],
    )
    expect(delivery.rows).toEqual([{ employee_id: operatorEmployeeId, shift_id: operatorShiftId }])

    await saveSale(users.operator, {
      fuelCategoryId: petrolId,
      recordedAt: minutesFromNow(-120),
      quantity: 100,
      amount: 950_000,
    })
    expect(await stockOf(users.operator, petrolId)).toBe(900)
  })

  it('oʻlchovni faqat admin/menejer yozadi; farq hisobdagi qoldiqdan olinadi', async () => {
    const record = (actor: Actor, measured: number, at: string | null) =>
      queryAs<{ id: string }>(db, actor, 'select public.record_fuel_count($1, $2, $3, $4) as id', [
        petrolId,
        measured,
        at,
        'Oy oxiri oʻlchovi',
      ])

    await expect(record(users.operator, 880, minutesFromNow(-60))).rejects.toThrow(
      /row-level security/,
    )
    await expect(record(users.manager, 880, minutesFromNow(60))).rejects.toThrow('TIME_IN_FUTURE')
    await expect(record(users.manager, -1, minutesFromNow(-60))).rejects.toThrow(/check constraint/)

    const saved = await record(users.manager, 880, minutesFromNow(-60))
    const count = await db.query(
      `select measured_quantity::float8 as measured, book_quantity::float8 as book,
              difference::float8 as difference, created_by
         from public.fuel_stock_counts where id = $1`,
      [saved.rows[0]?.id],
    )
    expect(count.rows).toEqual([
      { measured: 880, book: 900, difference: -20, created_by: users.manager },
    ])
    expect(await stockOf(users.operator, petrolId)).toBe(880)
  })

  it('oʻlchovdan keyingi harakatlar qoʻshiladi, oldingi sanaga kiritilgani esa qoldiqni buzmaydi', async () => {
    await saveSale(users.operator, {
      fuelCategoryId: petrolId,
      recordedAt: minutesFromNow(-30),
      quantity: 30,
      amount: 285_000,
    })
    await queryAs(
      db,
      users.operator,
      "insert into public.fuel_deliveries (fuel_category_id, quantity, delivered_at) values ($1, 500, now() - interval '10 minutes')",
      [petrolId],
    )
    expect(await stockOf(users.operator, petrolId)).toBe(1350)

    // O'lchovdan oldingi vaqtga kiritilgan sotuv: u o'lchovda allaqachon hisobga olingan
    await saveSale(users.operator, {
      fuelCategoryId: petrolId,
      recordedAt: minutesFromNow(-150),
      quantity: 50,
      amount: 475_000,
    })
    expect(await stockOf(users.operator, petrolId)).toBe(1350)
  })
})

describe('bosh sahifa (dashboard_summary)', () => {
  it('tuzilma: 7 kun, 8 hafta (dushanbadan), 12 oy, faqat faol yoqilgʻi turlari', async () => {
    const data = await summary(users.admin)
    const today = await db.query<{ today: string }>(
      'select private.tashkent_date(now())::text as today',
    )
    expect(data.today).toBe(today.rows[0]?.today)
    expect(data.daily).toHaveLength(7)
    expect(data.daily.at(-1)?.day).toBe(data.today)
    expect(data.weekly).toHaveLength(8)
    for (const week of data.weekly) expect(new Date(`${week.start}T00:00:00Z`).getUTCDay()).toBe(1)
    expect(data.monthly).toHaveLength(12)
    for (const month of data.monthly) expect(month.start.endsWith('-01')).toBe(true)
    expect(data.fuel.map((item) => item.id)).toEqual([methaneId, propaneId, petrolId])
    expect(data.fuel.find((item) => item.id === petrolId)).toMatchObject({
      unit: 'l',
      capacity: 20000,
      stock: 1350,
    })
    expect(data.shift).toMatchObject({ id: operatorShiftId, employee_name: 'Operator Xodim' })
  })

  it('bugungi sotuv, kirim va xarajat raqamlarga qoʻshiladi', async () => {
    const before = await summary(users.admin)

    await saveSale(users.operator, { quantity: 10, amount: 70_000, paymentMethod: 'card' })
    await queryAs(
      db,
      users.cashier,
      "insert into public.income (category_id, amount, payment_method, description) values ($1, 50000, 'cash', 'Avtomoyka')",
      [await financeCategoryId('car_wash')],
    )
    await queryAs(
      db,
      users.admin,
      'insert into public.expenses (category_id, amount) values ($1, 30000)',
      [await financeCategoryId('electricity')],
    )
    await queryAs(
      db,
      users.admin,
      "insert into public.expenses (category_id, amount, period_month) values ($1, 2000000, date_trunc('month', now())::date)",
      [await financeCategoryId('salary')],
    )

    const after = await summary(users.admin)
    const lastDay = (data: Summary) => data.daily.at(-1)
    expect((lastDay(after)?.revenue ?? 0) - (lastDay(before)?.revenue ?? 0)).toBe(120_000)
    expect((lastDay(after)?.expenses ?? 0) - (lastDay(before)?.expenses ?? 0)).toBe(2_030_000)
    expect((lastDay(after)?.vehicles ?? 0) - (lastDay(before)?.vehicles ?? 0)).toBe(1)
    expect(after.cash.card - before.cash.card).toBe(70_000)
    expect(after.cash.cash - before.cash.cash).toBe(50_000)

    const propane = (data: Summary) => data.fuel.find((item) => item.id === propaneId)
    expect((propane(after)?.sold_today ?? 0) - (propane(before)?.sold_today ?? 0)).toBe(10)
    expect((propane(after)?.stock ?? 0) - (propane(before)?.stock ?? 0)).toBe(-10)

    expect((after.weekly.at(-1)?.revenue ?? 0) >= (lastDay(after)?.revenue ?? 0)).toBe(true)
    expect((after.monthly.at(-1)?.revenue ?? 0) >= (lastDay(after)?.revenue ?? 0)).toBe(true)

    expect(after.recent.length).toBeLessThanOrEqual(8)
    expect(after.recent.slice(0, 4).map((item) => item.kind)).toEqual([
      'salary',
      'expense',
      'income',
      'fuel_sale',
    ])
    expect(after.recent[2]).toMatchObject({ amount: 50_000 })
    expect(after.recent[3]).toMatchObject({ amount: 70_000, name_uz: 'Propan' })
    // Narxi yozilmagan qabul: summa 0, miqdor va birlik ko'rsatiladi
    expect(after.recent.find((item) => item.kind === 'fuel_delivery')).toMatchObject({
      amount: 0,
      quantity: 500,
      unit: 'l',
      name_uz: 'Benzin AI-92',
    })
    const times = after.recent.map((item) => Date.parse(item.occurred_at))
    expect([...times].sort((a, b) => b - a)).toEqual(times)
  })

  it('har bir rol faqat oʻziga ruxsat berilgan raqamlarni koʻradi', async () => {
    const byAdmin = await summary(users.admin)
    const byOperator = await summary(users.operator)

    expect(byAdmin.daily.at(-1)?.expenses).toBeGreaterThan(0)
    expect(byOperator.daily.every((day) => day.expenses === 0)).toBe(true)
    expect(byAdmin.cash.cash - byOperator.cash.cash).toBe(50_000)
    expect(
      byOperator.recent.every((item) => item.kind === 'fuel_sale' || item.kind === 'fuel_delivery'),
    ).toBe(true)

    const byInactive = await summary(users.inactive)
    expect(byInactive.fuel).toEqual([])
    expect(byInactive.recent).toEqual([])
    await expect(summary('anon')).rejects.toThrow(/permission denied/)
  })
})

describe('ruxsatlar', () => {
  it('yangi jadval va funksiyalar: mehmonga yopiq, kirgan foydalanuvchiga ochiq', async () => {
    const result = await db.query<{ name: string; allowed: boolean }>(
      `select x.name, x.allowed from (values
         ('anon fuel_stock_counts', has_table_privilege('anon', 'public.fuel_stock_counts', 'select')),
         ('anon fuel_stock', has_table_privilege('anon', 'public.fuel_stock', 'select')),
         ('auth fuel_stock_counts', has_table_privilege('authenticated', 'public.fuel_stock_counts', 'select,insert,update,delete')),
         ('auth truncate', has_table_privilege('authenticated', 'public.fuel_stock_counts', 'truncate')),
         ('auth fuel_stock', has_table_privilege('authenticated', 'public.fuel_stock', 'select')),
         ('auth fuel_stock insert', has_table_privilege('authenticated', 'public.fuel_stock', 'insert')),
         ('anon dashboard', has_function_privilege('anon', 'public.dashboard_summary()', 'execute')),
         ('anon book stock', has_function_privilege('anon', 'private.fuel_book_stock(uuid, timestamptz)', 'execute')),
         ('auth dashboard', has_function_privilege('authenticated', 'public.dashboard_summary()', 'execute')),
         ('auth record count', has_function_privilege('authenticated', 'public.record_fuel_count(uuid, numeric, timestamptz, text)', 'execute'))
       ) as x(name, allowed)`,
    )
    expect(Object.fromEntries(result.rows.map((row) => [row.name, row.allowed]))).toEqual({
      'anon fuel_stock_counts': false,
      'anon fuel_stock': false,
      'auth fuel_stock_counts': true,
      'auth truncate': false,
      'auth fuel_stock': true,
      'auth fuel_stock insert': false,
      'anon dashboard': false,
      'anon book stock': false,
      'auth dashboard': true,
      'auth record count': true,
    })
  })

  it('qoldiq oʻlchovlari audit jurnaliga yoziladi', async () => {
    const logs = await db.query<{ action: string; actor_id: string }>(
      "select action, actor_id from public.audit_logs where table_name = 'fuel_stock_counts'",
    )
    expect(logs.rows).toEqual([{ action: 'insert', actor_id: users.manager }])
  })
})
