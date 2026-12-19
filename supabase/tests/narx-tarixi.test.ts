import type { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, openCashierShift, queryAs } from './db.ts'

/**
 * V bosqich: Narx tarixi.
 *   - narxning har bir o'zgarishi sanasi va soati bilan yoziladi, qayerdan o'zgartirilsa ham;
 *   - kunlik sotuv narx o'zgargan nuqtada bo'linadi: eski litr — eski narxda, yangisi — yangisida;
 *   - o'zgargan paytdagi ko'rsatkichsiz taxmin qilinmaydi (aniq xabar bilan to'xtaydi);
 *   - qulflangan hisob o'zgarmaydi; o'tgan kun — o'sha kundagi narxda;
 *   - mashina bo'yicha va kolonka qurilmasidan savdo ham o'sha paytdagi narxda.
 */

type Json = Record<string, unknown>
interface Part {
  price: number
  quantity: number
  amount: number
  source: string | null
  from: number | null
  to: number | null
}
interface Change {
  id: string
  starts_at: string
  old_price: number
  price: number
  later: boolean
  mark: Json | null
}
interface Line {
  key: string
  prices: { base_price: number; changes: Change[] } | null
  prev_reading: number | null
  row: Json | null
}
interface Day {
  lines: Line[]
  price_changes: Json[]
  can_price: boolean
  sales_total: number
}

let db: PGlite
const users = { admin: '', owner: '', cashier: '', cashier2: '' }
const fuel: Record<string, string> = {}
let yesterday = ''
let twoDaysAgo = ''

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
/** Yoqilg'i: narxi 30 kundan beri amalda (aks holda tarix "hozir"dan boshlanadi) */
async function makeFuel(name: string, price: number): Promise<string> {
  const id = await raw<string>(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
     values ('propane', $1, $1, 'l', $2) returning id as v`,
    [name, price],
  )
  await db.query(
    "update data.fuel_price_changes set starts_at = now() - interval '30 days' where fuel_category_id = $1",
    [id],
  )
  return id
}
const makePump = (fuelId: string, name: string, meter: number | null) =>
  raw<string>(
    `insert into public.pumps (name, fuel_category_id, has_meter, initial_meter)
     values ($1, $2, $3, $4) returning id as v`,
    [name, fuelId, meter !== null, meter ?? 0],
  )
/** Kecha / avvalgi kun soati: "14:30" (Toshkent) */
const at = (day: string, time: string) => `${day}T${time}:00+05:00`
const setPrice = (
  actor: Actor,
  fuelId: string,
  price: number,
  when: string | null = null,
  marks: Json[] | null = null,
) =>
  one<Json>(actor, 'select public.fuel_price_set($1, $2, $3::timestamptz, null, $4::jsonb) as v', [
    fuelId,
    price,
    when,
    marks ? JSON.stringify(marks) : null,
  ])
const save = (
  actor: Actor,
  args: {
    fuel: string
    pump?: string | null
    value: number
    mode?: string | null
    day?: string | null
    price?: number | null
    marks?: Json[] | null
    untilNow?: boolean
  },
) =>
  one<Json & { parts: Part[] }>(
    actor,
    'select public.daily_sale_save($1, $2, $3, $4, $5::date, $6, null, $7::jsonb, $8) as v',
    [
      args.fuel,
      args.pump ?? null,
      args.value,
      args.mode ?? null,
      args.day ?? null,
      args.price ?? null,
      args.marks ? JSON.stringify(args.marks) : null,
      args.untilNow ?? false,
    ],
  )
const day = (actor: Actor, key: string | null = null) =>
  one<Day>(actor, 'select public.kunlik_sotuv($1::date) as v', [key])
const lineOf = (data: Day, key: string) => data.lines.find((line) => line.key === key) as Line
const unlock = (id: unknown) =>
  queryAs(db, users.owner, "select public.daily_sale_unlock($1, 'Tuzatish kerak')", [id])
const txOf = (id: unknown) =>
  raw<Json>('select to_jsonb(t) as v from data.fuel_transactions t where t.id = $1', [id])

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.cashier2 = await makeStaff('kassir2@example.com', 'cashier')
  await openCashierShift(db, users.owner, users.cashier, 'Aliyeva Nilufar')
  yesterday = await raw('select (private.tashkent_date(now()) - 1)::text as v')
  twoDaysAgo = await raw('select (private.tashkent_date(now()) - 2)::text as v')
}, 300_000)

afterAll(async () => {
  await db?.close()
})

describe('Narx tarixi: sanasi va soati bilan', () => {
  it('formadan o‘zgartirilsa ham vaqti, eski narxi va kim o‘zgartirgani o‘zi yoziladi', async () => {
    const id = await makeFuel('Tarix', 4000)
    await queryAs(
      db,
      users.owner,
      'update public.fuel_categories set price_per_unit = 4200 where id = $1',
      [id],
    )
    // Boshqa maydon o'zgarsa — narx tarixiga yozilmaydi
    await queryAs(
      db,
      users.owner,
      "update public.fuel_categories set name_ru = 'История' where id = $1",
      [id],
    )
    const history = await one<{ can_edit: boolean; items: Json[] }>(
      users.owner,
      'select public.fuel_price_history() as v',
    )
    const own = history.items.filter((item) => item.fuel_category_id === id)
    expect(own).toHaveLength(2)
    expect(own[0]).toMatchObject({ old_price: 4000, price: 4200, by_name: 'ega', is_last: true })
    expect(history.can_edit).toBe(true)
    expect(
      (await one<{ can_edit: boolean }>(users.cashier, 'select public.fuel_price_history() as v'))
        .can_edit,
    ).toBe(false)
  })

  it('o‘tgan sana va soat bilan kiritiladi; kelajak, bir xil narx va tartib buzilishi — rad', async () => {
    const id = await makeFuel('Vaqt', 4000)
    const result = await setPrice(users.owner, id, 4300, at(yesterday, '14:30'))
    expect(result).toMatchObject({ old_price: 4000, price: 4300 })
    expect(new Date(String(result.starts_at)).toISOString()).toBe(
      new Date(at(yesterday, '14:30')).toISOString(),
    )
    expect(
      Number(await raw('select price_per_unit as v from data.fuel_categories where id = $1', [id])),
    ).toBe(4300)
    await expect(setPrice(users.cashier, id, 5000)).rejects.toThrow(/FORBIDDEN/)
    await expect(setPrice(users.owner, id, 4300)).rejects.toThrow(/PRICE_SAME/)
    await expect(setPrice(users.owner, id, 0)).rejects.toThrow(/NO_PRICE/)
    await expect(
      setPrice(users.owner, id, 5000, new Date(Date.now() + 3_600_000).toISOString()),
    ).rejects.toThrow(/TIME_IN_FUTURE/)
    await expect(setPrice(users.owner, id, 5000, at(yesterday, '10:00'))).rejects.toThrow(
      /PRICE_ORDER/,
    )
    expect(
      Number(await raw('select private.fuel_price_at($1, $2) as v', [id, at(yesterday, '14:29')])),
    ).toBe(4000)
    expect(
      Number(await raw('select private.fuel_price_at($1, $2) as v', [id, at(yesterday, '14:30')])),
    ).toBe(4300)
  })

  it('jadvallarga API orqali to‘g‘ridan-to‘g‘ri kirish yo‘q', async () => {
    await expect(queryAs(db, users.owner, 'select * from data.fuel_price_changes')).rejects.toThrow(
      /permission denied/,
    )
    await expect(
      queryAs(db, users.cashier, 'insert into data.fuel_price_marks default values'),
    ).rejects.toThrow(/permission denied/)
  })
})

describe('Hisoblagichli kolonka: narx kun o‘rtasida o‘zgardi', () => {
  let pump = ''
  let change = ''
  let rowId: unknown

  it('ko‘rsatkichsiz saqlanmaydi — sayt qaysi o‘zgarish ekanini biladi', async () => {
    fuel.meter = await makeFuel('Metan', 4000)
    pump = await makePump(fuel.meter, 'M-1', 1000)
    await save(users.owner, { fuel: fuel.meter, pump, value: 1100, day: twoDaysAgo })
    change = String((await setPrice(users.owner, fuel.meter, 4300, at(yesterday, '14:30'))).id)
    const line = lineOf(await day(users.owner, yesterday), pump)
    expect(line.prices?.base_price).toBe(4000)
    expect(line.prices?.changes).toMatchObject([
      { id: change, old_price: 4000, price: 4300, later: false, mark: null },
    ])
    await expect(
      save(users.owner, { fuel: fuel.meter, pump, value: 1500, day: yesterday }),
    ).rejects.toThrow(/PRICE_MARK_REQUIRED/)
  })

  it('oldingi va hozirgi ko‘rsatkich oralig‘idan tashqaridagi raqam rad etiladi', async () => {
    for (const value of [1099, 1501]) {
      await expect(
        save(users.owner, {
          fuel: fuel.meter ?? '',
          pump,
          value: 1500,
          day: yesterday,
          marks: [{ change_id: change, value }],
        }),
      ).rejects.toThrow(/MARK_RANGE/)
    }
  })

  it('eski litr eski narxda, yangisi yangi narxda; jami aniq yig‘iladi', async () => {
    const row = await save(users.owner, {
      fuel: fuel.meter ?? '',
      pump,
      value: 1500,
      day: yesterday,
      marks: [{ change_id: change, value: 1250.5 }],
    })
    rowId = row.id
    // (1250.5 − 1100) × 4000 + (1500 − 1250.5) × 4300
    expect(row.parts.map((part) => [part.price, part.quantity, part.amount])).toEqual([
      [4000, 150.5, 602_000],
      [4300, 249.5, 1_072_850],
    ])
    expect(Number(row.quantity)).toBe(400)
    expect(Number(row.amount)).toBe(1_674_850)
    expect(Number(row.unit_price)).toBe(4187.13) // o'rtacha narx
    const tx = await txOf(row.transaction_id)
    expect(Number(tx.amount)).toBe(1_674_850)
    expect(Number(tx.meter_start)).toBe(1100)
    expect(Number(tx.meter_end)).toBe(1500)
  })

  it('qulflangan hisobning ichiga yangi narx qo‘shilmaydi; keyingi vaqtga — mumkin', async () => {
    await expect(
      setPrice(users.owner, fuel.meter ?? '', 4500, at(yesterday, '18:00')),
    ).rejects.toThrow(/PRICE_AFTER_LOCK/)
    // Qulf ochilsa — kiritiladi va qayta saqlashda uch qismga bo'linadi
    await unlock(rowId)
    const second = await setPrice(users.owner, fuel.meter ?? '', 4500, at(yesterday, '18:00'), [
      { pump_id: pump, mode: 'meter', value: 1400 },
    ])
    const row = await save(users.owner, {
      fuel: fuel.meter ?? '',
      pump,
      value: 1500,
      day: yesterday,
    })
    expect(row.id).toBe(rowId)
    expect(row.parts.map((part) => [part.price, part.quantity])).toEqual([
      [4000, 150.5],
      [4300, 149.5],
      [4500, 100],
    ])
    expect(Number(row.amount)).toBe(602_000 + 642_850 + 450_000)
    expect(second.later_sales).toBe(0)
  })

  it('keyingi kun yangi narxdan boshlanadi — qo‘shimcha ko‘rsatkich so‘ralmaydi', async () => {
    const line = lineOf(await day(users.owner), pump)
    expect(line.prev_reading).toBe(1500)
    expect(line.prices).toMatchObject({ base_price: 4500, changes: [] })
    const row = await save(users.owner, { fuel: fuel.meter ?? '', pump, value: 1600 })
    expect(row.parts).toHaveLength(1)
    expect(Number(row.amount)).toBe(450_000)
  })

  it('muhr (o‘zgartirilmaganlik) zanjiri buzilmagan', async () => {
    const seal = await one<Json>(users.owner, 'select public.seal_check() as v')
    expect(JSON.stringify(seal)).not.toMatch(/"ok":\s*false/)
  })
})

describe('Kassir: narx o‘zgargan paytdagi ko‘rsatkich', () => {
  let pump = ''
  let fuelId = ''
  let change = ''

  it('smenadagi kassir darhol yozib qo‘yadi, kun oxirida o‘zi bo‘linadi', async () => {
    fuelId = await makeFuel('Kassir', 5000)
    pump = await makePump(fuelId, 'K-1', 200)
    change = String((await setPrice(users.owner, fuelId, 6000)).id)
    const mark = (actor: Actor, value: number, source = 'manual') =>
      queryAs(db, actor, "select public.fuel_price_mark_save($1, $2, $3, 'meter', $4)", [
        change,
        pump,
        value,
        source,
      ])
    await expect(mark(users.cashier2, 250)).rejects.toThrow(/NOT_ON_SHIFT/)
    await expect(mark(users.cashier, 199)).rejects.toThrow(/MARK_RANGE/)
    await mark(users.cashier, 250)
    // O'zi yozganini tuzatadi
    await mark(users.cashier, 260)
    const data = await day(users.cashier)
    expect(data.price_changes).toContainEqual(expect.objectContaining({ id: change, price: 6000 }))
    expect(data.can_price).toBe(false)
    expect(lineOf(data, pump).prices?.changes[0]?.mark).toMatchObject({ value: 260, mine: true })
    const row = await save(users.cashier, { fuel: fuelId, pump, value: 300 })
    expect(Number(row.amount)).toBe(60 * 5000 + 40 * 6000)
    expect(row.parts[0]).toMatchObject({ source: 'manual', from: 200, to: 260 })
    await expect(mark(users.cashier, 270)).rejects.toThrow(/DAY_LOCKED/)
  })

  it('rahbar yozgan ko‘rsatkichni kassir o‘zgartira olmaydi', async () => {
    const other = await makeFuel('Kassir 2', 5000)
    const own = await makePump(other, 'K-2', 0)
    const id = String(
      (await setPrice(users.owner, other, 5500, null, [{ pump_id: own, mode: 'meter', value: 40 }]))
        .id,
    )
    await expect(
      save(users.cashier, {
        fuel: other,
        pump: own,
        value: 100,
        marks: [{ change_id: id, value: 90 }],
      }),
    ).rejects.toThrow(/MARK_LOCKED/)
    const row = await save(users.cashier, { fuel: other, pump: own, value: 100 })
    expect(Number(row.amount)).toBe(40 * 5000 + 60 * 5500)
  })

  it('kunlik yozuv qulflangandan keyin narx o‘zgarsa — ko‘rsatkich ertangi hisob uchun yoziladi', async () => {
    const next = String((await setPrice(users.owner, fuelId, 6500)).id)
    const line = lineOf(await day(users.cashier), pump)
    expect(line.row?.is_locked).toBe(true)
    expect(line.prices?.changes).toMatchObject([{ id: next, later: true, mark: null }])
    await queryAs(db, users.cashier, 'select public.fuel_price_mark_save($1, $2, 320)', [
      next,
      pump,
    ])

    // Qulf ochilib faqat raqam tuzatilsa — o'sha paytdagi narxlar qoladi
    await unlock(line.row?.id)
    const fixed = await save(users.cashier, { fuel: fuelId, pump, value: 310 })
    expect(fixed.parts.map((part) => part.price)).toEqual([5000, 6000])
    // Hozirgi ko'rsatkich bo'lsa — keyingi narx ham kiradi
    await unlock(line.row?.id)
    const full = await save(users.cashier, { fuel: fuelId, pump, value: 350, untilNow: true })
    expect(full.parts.map((part) => [part.price, part.quantity])).toEqual([
      [5000, 60],
      [6000, 60],
      [6500, 30],
    ])
    expect((await txOf(full.transaction_id)).sold_at).not.toBe(
      (await txOf(full.transaction_id)).created_at,
    )
  })
})

describe('Hisoblagichsiz yoqilg‘i', () => {
  it('eski narxda va yangi narxda sotilgani alohida: biri litrda, biri so‘mda ham bo‘ladi', async () => {
    const id = await makeFuel('Hisoblagichsiz', 10_000)
    const change = (await setPrice(users.owner, id, 12_000, at(yesterday, '12:00'))).id
    await expect(save(users.owner, { fuel: id, value: 30, day: yesterday })).rejects.toThrow(
      /PRICE_MARK_REQUIRED/,
    )
    const row = await save(users.owner, {
      fuel: id,
      value: 600_000,
      mode: 'amount',
      day: yesterday,
      marks: [{ change_id: change, value: 20, mode: 'quantity' }],
    })
    expect(row.parts.map((part) => [part.quantity, part.amount])).toEqual([
      [20, 200_000],
      [50, 600_000],
    ])
    expect(Number(row.amount)).toBe(800_000)
  })

  it('o‘tgan kun — o‘sha kundagi narxda, joriy narxda emas', async () => {
    const id = await makeFuel('Eski kun', 10_000)
    await setPrice(users.owner, id, 13_000)
    const row = await save(users.owner, { fuel: id, value: 10, day: yesterday })
    expect(Number(row.amount)).toBe(100_000)
    // Rahbar boshqa narx yozsa — hammasi o'sha narxda
    const manual = await save(users.owner, { fuel: id, value: 10, day: twoDaysAgo, price: 9000 })
    expect(manual).toMatchObject({ manual_price: true })
    expect(Number(manual.amount)).toBe(90_000)
  })

  it('eski sayt yuboradigan 7 ta parametr bilan ham ishlaydi', async () => {
    const id = await makeFuel('Eski sayt', 10_000)
    const row = await one<Json>(
      users.owner,
      `select public.daily_sale_save(p_fuel_category_id => $1, p_pump_id => null, p_value => 5,
         p_mode => 'quantity', p_day => null, p_unit_price => null, p_note => null) as v`,
      [id],
    )
    expect(Number(row.amount)).toBe(50_000)
  })
})

describe('Xato narxni bekor qilish', () => {
  it('savdo yozilmagan bo‘lsa — oldingi narx qaytadi, izi qoladi', async () => {
    const id = await makeFuel('Xato', 4000)
    const change = (await setPrice(users.owner, id, 43_000)).id
    const cancel = (actor: Actor, reason: string) =>
      queryAs(db, actor, 'select public.fuel_price_cancel($1, $2)', [change, reason])
    await expect(cancel(users.cashier, 'Xato')).rejects.toThrow(/FORBIDDEN/)
    await expect(cancel(users.owner, ' ')).rejects.toThrow(/REASON_REQUIRED/)
    await cancel(users.owner, 'Nol ortiqcha yozilgan')
    expect(
      Number(await raw('select price_per_unit as v from data.fuel_categories where id = $1', [id])),
    ).toBe(4000)
    const items = (
      await one<{ items: Json[] }>(users.owner, 'select public.fuel_price_history() as v')
    ).items.filter((item) => item.fuel_category_id === id)
    expect(items).toHaveLength(2)
    expect(items[0]).toMatchObject({
      price: 43_000,
      cancel_reason: 'Nol ortiqcha yozilgan',
      is_last: false,
    })
    // To'g'risi kiritiladi va sotuv faqat bitta o'zgarishni ko'radi
    await setPrice(users.owner, id, 4300)
    const line = lineOf(await day(users.owner), id)
    expect(line.prices?.changes).toHaveLength(1)
  })

  it('shu narxda savdo bo‘lgan bo‘lsa — bekor qilinmaydi', async () => {
    const id = await makeFuel('Ishlatilgan', 4000)
    const change = (await setPrice(users.owner, id, 4100)).id
    await save(users.owner, { fuel: id, value: 1, marks: [{ change_id: change, value: 0 }] })
    await expect(
      queryAs(db, users.owner, "select public.fuel_price_cancel($1, 'Kech qoldi')", [change]),
    ).rejects.toThrow(/PRICE_USED/)
  })
})

describe('Boshqa savdo yo‘llari', () => {
  it('mashina bo‘yicha sotuv (internetsiz ham) — o‘sha paytdagi narxda', async () => {
    const id = await makeFuel('Mashina', 4000)
    await setPrice(users.owner, id, 4400, at(yesterday, '12:00'))
    const sell = async (time: string) => {
      const vehicle = await one<string>(
        users.owner,
        `select public.save_vehicle_sale_offline(gen_random_uuid(), null, $1::timestamptz, '01A111AA',
           'car', $2, 10, 40000, 'cash', null) as v`,
        [at(yesterday, time), id],
      )
      return Number(
        await raw('select unit_price as v from data.fuel_transactions where vehicle_id = $1', [
          vehicle,
        ]),
      )
    }
    expect(await sell('11:59')).toBe(4000)
    expect(await sell('12:01')).toBe(4400)
  })

  it('kolonka qurilmasidan avtomatik savdo narx o‘zgargan paytda bo‘linadi', async () => {
    const id = await makeFuel('Qurilma', 4000)
    const pump = await makePump(id, 'Q-1', 1000)
    await queryAs(db, users.admin, 'select public.pump_key_issue($1)', [pump])
    await db.query(
      `update public.work_modes set mode = 'auto', since = now() - interval '3 hours' where area = 'pump_sales'`,
    )
    if (!(await raw("select 1 as v from public.work_modes where area = 'pump_sales'"))) {
      await db.query(
        "insert into public.work_modes (area, mode, since) values ('pump_sales', 'auto', now() - interval '3 hours')",
      )
    }
    for (const [ago, meter] of [
      ['150 minutes', 1010],
      ['125 minutes', 1030],
      ['10 minutes', 1080],
    ]) {
      await db.query(
        `insert into public.pump_readings (pump_id, source, recorded_at, meter_total)
         values ($1, 'device', now() - $2::interval, $3)`,
        [pump, ago, meter],
      )
    }
    await setPrice(users.owner, id, 5000, new Date(Date.now() - 2 * 3_600_000).toISOString())
    expect(await raw<number>('select private.auto_pump_sales() as v')).toBe(2)
    const { rows } = await db.query<{ quantity: string; unit_price: string; amount: string }>(
      'select quantity, unit_price, amount from data.fuel_transactions where pump_id = $1 order by sold_at',
      [pump],
    )
    expect(
      rows.map((row) => [Number(row.quantity), Number(row.unit_price), Number(row.amount)]),
    ).toEqual([
      [30, 4000, 120_000],
      [50, 5000, 250_000],
    ])
  })

  it('Hisob markazi: hamma bo‘g‘in bir-biriga mos, hisoblagich uzilmagan', async () => {
    const audit = await one<{ checks: { code: string; status: string }[] }>(
      users.owner,
      'select public.calc_audit($1::date) as v',
      [yesterday],
    )
    for (const code of ['revenue_link', 'meters']) {
      expect(audit.checks.find((check) => check.code === code)?.status, code).toBe('ok')
    }
  })
})

describe('Jonli bazaga qo‘shish', () => {
  it('avvalgi narxlar jurnaldan tiklanadi, eski yozuv va uning muhri o‘zgarmaydi', async () => {
    const V = '20261230120000_narx_tarixi.sql'
    const old = await createTestDatabase((file) => file < V)
    try {
      await createAuthUser(old, 'admin@example.com', 'Admin')
      const owner = await createAuthUser(old, 'ega@example.com', 'Ega')
      await old.query("update public.profiles set role = 'owner', is_active = true where id = $1", [
        owner,
      ])
      const { rows } = await old.query<{ id: string }>(
        `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
         values ('methane', 'Metan', 'Метан', 'm3', 4000) returning id`,
      )
      const id = rows[0]?.id
      await queryAs(old, owner, "select public.daily_sale_save($1, null, 10, 'quantity')", [id])
      await old.query('update public.fuel_categories set price_per_unit = 4200 where id = $1', [id])
      await old.exec(readFileSync(join(import.meta.dirname, '..', 'migrations', V), 'utf8'))

      const history = await old.query<{ old_price: string | null; price: string }>(
        'select old_price, price from data.fuel_price_changes where fuel_category_id = $1 order by starts_at',
        [id],
      )
      expect(
        history.rows.map((row) => [row.old_price && Number(row.old_price), Number(row.price)]),
      ).toEqual([
        [null, 4000],
        [4000, 4200],
      ])
      const seal = await queryAs<{ v: Json }>(old, owner, 'select public.seal_check() as v')
      expect(JSON.stringify(seal.rows[0]?.v)).not.toMatch(/"ok":\s*false/)
      // Qulfi ochilgan eski yozuv saqlangan narxida qoladi
      const saved = await old.query<{ id: string }>('select id from data.daily_sales')
      await queryAs(old, owner, "select public.daily_sale_unlock($1, 'Tekshirish')", [
        saved.rows[0]?.id,
      ])
      const again = await queryAs<{ v: Json }>(
        old,
        owner,
        "select public.daily_sale_save($1, null, 12, 'quantity') as v",
        [id],
      )
      expect(Number(again.rows[0]?.v.amount)).toBe(48_000)
    } finally {
      await old.close()
    }
  }, 300_000)
})

describe('Kolonka ishlamagan kun', () => {
  it('0 sotilgan bo‘lsa — narx o‘zgargan paytdagi ko‘rsatkich so‘ralmaydi', async () => {
    const id = await makeFuel('Ishlamagan', 4000)
    const pump = await makePump(id, 'I-1', 700)
    await setPrice(users.owner, id, 4400)
    const row = await save(users.owner, { fuel: id, pump, value: 700 })
    expect(Number(row.quantity)).toBe(0)
    expect(Number(row.amount)).toBe(0)
    expect(row.parts.map((part) => [part.price, part.quantity])).toEqual([
      [4000, 0],
      [4400, 0],
    ])
  })
})
