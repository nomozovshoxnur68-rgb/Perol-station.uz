import type { PGlite } from '@electric-sql/pglite'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type Actor,
  createAuthUser,
  createCustomerUser,
  createTestDatabase,
  queryAs,
} from './db.ts'

/**
 * W bosqich: mijozlar sahifasidagi narx yoqilg'i turining narxiga bog'langan.
 *   - eski (bog'lanmagan) qatorlar migratsiyada bog'lanadi va haqiqiy narxni oladi;
 *   - ikkilanadigan joyda (AI-92 / AI-95, ikkita propan) baza taxmin qilmaydi;
 *   - narx qayerdan o'zgarsa ham mijoz shu zahoti yangisini ko'radi;
 *   - bog'langan qatorga boshqa narx yozib bo'lmaydi.
 *
 * Baza avval migratsiyagacha bo'lgan holatda tayyorlanadi — jonli bazadagidek.
 */

const FILE = '20261231120000_mijoz_narxi.sql'
const MIGRATION = readFileSync(join(import.meta.dirname, '..', 'migrations', FILE), 'utf8')

interface CustomerFuel {
  name_uz: string
  price: number
  unit: string
  linked: boolean
  is_available: boolean
}

let db: PGlite
const users = { admin: '', owner: '', cashier: '', customer: '' }
const branch = { main: '', second: '' }
const fuel: Record<string, string> = {}

async function rows<T = Record<string, unknown>>(
  actor: Actor,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return (await queryAs<T>(db, actor, sql, params)).rows
}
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
  await rows(users.admin, 'select public.admin_set_user_station($1, $2, $3)', [
    id,
    await raw<string>('select station_id as v from public.branches where id = $1', [branch.main]),
    [branch.main],
  ])
  return id
}
const makeFuel = (branchId: string, kind: string, name: string, unit: string, price: number) =>
  raw<string>(
    `insert into data.fuel_categories (branch_id, kind, name_uz, name_ru, unit, price_per_unit)
     values ($1, $2::public.fuel_kind, $3, $3, $4::public.fuel_unit, $5) returning id as v`,
    [branchId, kind, name, unit, price],
  )
const makeRow = (branchId: string, kind: string, name: string, unit: string, price: number) =>
  raw<string>(
    `insert into public.branch_fuels (branch_id, kind, name_uz, unit, price)
     values ($1, $2::public.fuel_kind, $3, $4::public.fuel_unit, $5) returning id as v`,
    [branchId, kind, name, unit, price],
  )

/** Mijoz nimani ko'radi */
async function shown(branchId: string): Promise<Record<string, CustomerFuel>> {
  const list = await rows<CustomerFuel>(
    users.customer,
    `select name_uz, price::float8 as price, unit::text as unit, is_available,
       fuel_category_id is not null as linked
     from public.branch_fuels where branch_id = $1`,
    [branchId],
  )
  return Object.fromEntries(list.map((item) => [item.name_uz, item]))
}

beforeAll(async () => {
  db = await createTestDatabase((file) => file < FILE)
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  branch.main = await raw<string>('select id as v from public.branches')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.customer = await createCustomerUser(db, 'mijoz@example.com')

  // Nomi bir xil; nomi boshqacha, lekin turi bitta; benzin; mijozlar ro'yxatida yo'g'i
  fuel.metan = await makeFuel(branch.main, 'methane', 'Metan', 'm3', 5500)
  fuel.propan = await makeFuel(branch.main, 'propane', 'Propan  9', 'l', 9900)
  fuel.ai95 = await makeFuel(branch.main, 'petrol', 'AI-95', 'l', 19_500)
  fuel.dizel = await makeFuel(branch.main, 'diesel', 'Dizel', 'l', 18_500)
  await makeRow(branch.main, 'methane', 'Metan', 'm3', 9000)
  await makeRow(branch.main, 'propane', 'Propan', 'l', 5500)
  await makeRow(branch.main, 'petrol', 'AI-92', 'l', 12_500)

  // Ikkinchi shoxobcha: bir turdan ikkita — qaysi biri ekani noma'lum; birligi boshqacha
  branch.second = await raw<string>(
    `insert into public.branches (station_id, name_uz, name_ru)
     select station_id, 'Ikkinchi', 'Ikkinchi' from public.branches limit 1 returning id as v`,
  )
  await db.query('delete from data.fuel_categories where branch_id = $1', [branch.second])
  await makeFuel(branch.second, 'propane', 'Propan A', 'l', 7000)
  await makeFuel(branch.second, 'propane', 'Propan B', 'l', 7100)
  await makeFuel(branch.second, 'methane', 'Metan', 'kg', 8000)
  await makeRow(branch.second, 'propane', 'Gaz', 'l', 6000)
  await makeRow(branch.second, 'methane', 'Metan gazi', 'm3', 4000)

  await db.exec(MIGRATION)
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('eski qatorlarni bogʻlash', () => {
  it('nomi yoki yagona turi boʻyicha bogʻlanadi va haqiqiy narxni oladi', async () => {
    const list = await shown(branch.main)
    expect(list.Metan).toMatchObject({ price: 5500, linked: true })
    // "Propan" ↔ "Propan  9": shoxobchada propan bitta; mijoz koʻradigan nom oʻzgarmaydi
    expect(list.Propan).toMatchObject({ price: 9900, linked: true })
    expect(Object.keys(list).sort()).toEqual(['AI-92', 'Metan', 'Propan'])
  })

  it('benzin turi boʻyicha, ikkilanadigan va birligi boshqa yoqilgʻi taxmin qilinmaydi', async () => {
    expect((await shown(branch.main))['AI-92']).toMatchObject({ price: 12_500, linked: false })
    const second = await shown(branch.second)
    expect(second.Gaz).toMatchObject({ price: 6000, linked: false })
    expect(second['Metan gazi']).toMatchObject({ price: 4000, unit: 'm3', linked: false })
  })

  it('qayta ishga tushirish admin ataylab uzgan qatorga tegmaydi', async () => {
    await rows(
      users.admin,
      "update public.branch_fuels set fuel_category_id = null, price = 9100 where name_uz = 'Propan'",
    )
    await db.exec(MIGRATION)
    expect((await shown(branch.main)).Propan).toMatchObject({ price: 9100, linked: false })
    await rows(
      users.admin,
      "update public.branch_fuels set fuel_category_id = $1 where name_uz = 'Propan'",
      [fuel.propan],
    )
    expect((await shown(branch.main)).Propan).toMatchObject({ price: 9900, linked: true })
  })
})

describe('narx oʻzgarganda', () => {
  it('rahbar narxni oʻzgartirsa, mijoz darhol yangisini koʻradi', async () => {
    const before = await raw<Date>(
      "select price_updated_at as v from public.branch_fuels where name_uz = 'Metan'",
    )
    // Egada "Shoxobchalar" huquqi yoʻq — baribir yangilanadi
    expect(await one(users.owner, "select private.can('branches', 'edit') as v")).toBe(false)
    await rows(users.owner, 'select public.fuel_price_set($1, 5900)', [fuel.metan])
    expect((await shown(branch.main)).Metan).toMatchObject({ price: 5900 })
    const after = await raw<Date>(
      "select price_updated_at as v from public.branch_fuels where name_uz = 'Metan'",
    )
    expect(after.getTime()).toBeGreaterThan(before.getTime())
    expect((await shown(branch.main)).Propan).toMatchObject({ price: 9900 })
  })

  it('narx bekor qilinsa, mijozlarda ham oldingisi qaytadi', async () => {
    const id = await raw<string>(
      `select id as v from data.fuel_price_changes
       where fuel_category_id = $1 and cancelled_at is null order by starts_at desc limit 1`,
      [fuel.metan],
    )
    await rows(users.owner, "select public.fuel_price_cancel($1, 'Xato yozildi')", [id])
    expect((await shown(branch.main)).Metan).toMatchObject({ price: 5500 })
  })

  it('yoqilgʻi turi formasidan oʻzgarsa ham yangilanadi, birligi bilan', async () => {
    await rows(
      users.admin,
      "update public.fuel_categories set price_per_unit = 9950, unit = 'kg' where id = $1",
      [fuel.propan],
    )
    expect((await shown(branch.main)).Propan).toMatchObject({ price: 9950, unit: 'kg' })
    await rows(
      users.admin,
      "update public.fuel_categories set price_per_unit = 9900, unit = 'l' where id = $1",
      [fuel.propan],
    )
    expect((await shown(branch.main)).Propan).toMatchObject({ price: 9900, unit: 'l' })
  })

  it('bosim va "sotuvda bor" belgisi narx bilan oʻzgarmaydi', async () => {
    await rows(
      users.admin,
      "update public.branch_fuels set pressure = 210, is_available = false where name_uz = 'Metan'",
    )
    const stamp = await raw<Date>(
      "select pressure_updated_at as v from public.branch_fuels where name_uz = 'Metan'",
    )
    await rows(users.owner, 'select public.fuel_price_set($1, 5600)', [fuel.metan])
    expect((await shown(branch.main)).Metan).toMatchObject({ price: 5600, is_available: false })
    expect(
      await raw<Date>(
        "select pressure_updated_at as v from public.branch_fuels where name_uz = 'Metan' and pressure = 210",
      ),
    ).toEqual(stamp)
  })
})

describe('bogʻlangan qatorni tahrirlash', () => {
  it('boshqa narx yozilsa, baza haqiqiysini qoldiradi; bogʻlanmaganida — yoziladi', async () => {
    await rows(users.admin, "update public.branch_fuels set price = 1 where name_uz = 'Metan'")
    expect((await shown(branch.main)).Metan).toMatchObject({ price: 5600 })
    await rows(users.admin, "update public.branch_fuels set price = 13000 where name_uz = 'AI-92'")
    expect((await shown(branch.main))['AI-92']).toMatchObject({ price: 13_000 })
  })

  it('boshqa shoxobchaning yoqilgʻisiga yoki ikki marta bogʻlab boʻlmaydi', async () => {
    const other = await raw<string>(
      "select id as v from data.fuel_categories where branch_id = $1 and name_uz = 'Propan A'",
      [branch.second],
    )
    await expect(
      rows(
        users.admin,
        "update public.branch_fuels set fuel_category_id = $1 where name_uz = 'AI-92'",
        [other],
      ),
    ).rejects.toThrow(/FUEL_BRANCH_MISMATCH/)
    await expect(
      rows(
        users.admin,
        "update public.branch_fuels set fuel_category_id = $1 where name_uz = 'AI-92'",
        [fuel.metan],
      ),
    ).rejects.toThrow(/branch_fuels_category_key/)
  })

  it('tanlash uchun roʻyxat: istalgan shoxobchaniki, faqat huquqi borga', async () => {
    const list = await one<{ name_uz: string; price: number; row_id: string | null }[]>(
      users.admin,
      'select public.branch_fuel_sources($1) as v',
      [branch.main],
    )
    expect(
      Object.fromEntries(list.map((item) => [item.name_uz, [item.price, item.row_id !== null]])),
    ).toEqual({
      Metan: [5600, true],
      'Propan  9': [9900, true],
      'AI-95': [19_500, false],
      Dizel: [18_500, false],
    })
    expect(
      await one<unknown[]>(users.admin, 'select public.branch_fuel_sources($1) as v', [
        branch.second,
      ]),
    ).toHaveLength(3)
    for (const actor of [users.owner, users.cashier, users.customer]) {
      await expect(
        rows(actor, 'select public.branch_fuel_sources($1)', [branch.main]),
      ).rejects.toThrow(/BRANCH_FORBIDDEN/)
    }
    await expect(
      rows('anon', 'select public.branch_fuel_sources($1)', [branch.main]),
    ).rejects.toThrow(/permission denied/)
  })
})

describe('yoqilgʻi turlaridan olish', () => {
  it('yoʻqlarini bogʻlangan holda qoʻshadi, borini takrorlamaydi', async () => {
    const add = (id: string) =>
      one<number>(users.admin, 'select public.branch_fuels_import($1) as v', [id])
    expect(await add(branch.main)).toBe(2)
    expect(await add(branch.main)).toBe(0)
    const list = await shown(branch.main)
    expect(list['AI-95']).toMatchObject({ price: 19_500, linked: true })
    expect(list.Dizel).toMatchObject({ price: 18_500, linked: true })
    expect(list['Propan  9']).toBeUndefined()
  })

  it('narxsiz yoqilgʻi birinchi narx bilan sotuvga chiqadi', async () => {
    const id = await makeFuel(branch.main, 'petrol', 'AI-100', 'l', 0)
    await rows(users.admin, 'select public.branch_fuels_import($1)', [branch.main])
    expect((await shown(branch.main))['AI-100']).toMatchObject({ price: 0, is_available: false })
    await rows(users.owner, 'select public.fuel_price_set($1, 24500)', [id])
    expect((await shown(branch.main))['AI-100']).toMatchObject({
      price: 24_500,
      is_available: true,
    })
  })

  it('yangi zapravkaning roʻyxati boshidanoq bogʻlangan', async () => {
    const made = await one<{ branch_id: string }>(
      users.admin,
      'select public.admin_create_station($1::jsonb, $2::jsonb) as v',
      [
        JSON.stringify({
          name: 'Yangi',
          tax_id: '303333333',
          address: 'Buxoro',
          owner_first_name: 'A',
          owner_last_name: 'B',
          owner_phone: '+998 90 000 00 00',
        }),
        JSON.stringify([{ kind: 'methane', name_uz: 'Metan', unit: 'm3', price: 4700 }]),
      ],
    )
    expect((await shown(made.branch_id)).Metan).toMatchObject({ price: 4700, linked: true })
    await db.query('update data.fuel_categories set price_per_unit = 4800 where branch_id = $1', [
      made.branch_id,
    ])
    expect((await shown(made.branch_id)).Metan).toMatchObject({ price: 4800 })
    // Zapravka oʻchirilsa, bogʻlanish xalaqit bermaydi
    await db.query(
      'delete from public.stations where id = (select station_id from public.branches where id = $1)',
      [made.branch_id],
    )
    expect(
      await raw('select count(*)::int as v from public.branch_fuels where branch_id = $1', [
        made.branch_id,
      ]),
    ).toBe(0)
  })

  it('yoqilgʻi turi oʻchirilsa, qator oxirgi narxi bilan qoʻlda qoladi', async () => {
    const id = await makeFuel(branch.second, 'diesel', 'Dizel', 'l', 11_000)
    await rows(users.admin, 'select public.branch_fuels_import($1)', [branch.second])
    expect((await shown(branch.second)).Dizel).toMatchObject({ price: 11_000, linked: true })
    await db.query('delete from data.fuel_categories where id = $1', [id])
    expect((await shown(branch.second)).Dizel).toMatchObject({ price: 11_000, linked: false })
  })
})
