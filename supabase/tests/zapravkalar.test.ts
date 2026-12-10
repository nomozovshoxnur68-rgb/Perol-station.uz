import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type Actor,
  createAuthUser,
  createCustomerUser,
  createTestDatabase,
  queryAs,
} from './db.ts'

/**
 * I-bosqich: har bir zapravka alohida (STIR bilan).
 *   - admin zapravkani bitta amalda qo'shadi: zapravka, birinchi shoxobcha, yoqilg'ilari;
 *   - ikki zapravkaning egasi va xodimlari bir-birining HECH NARSASINI ko'rmaydi va o'zgartirmaydi;
 *   - bitta zapravkaning shoxobchalari ham alohida;
 *   - kirishda faqat o'z zapravkasining STIRi qabul qilinadi.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

let db: PGlite
const users = { admin: '', ownerA: '', cashierA: '', ownerB: '', cashierB: '', customer: '' }
const a = { station: '', branch: '' }
const b = { station: '', branch: '', second: '' }

const STIR_A = '301111111'
const STIR_B = '302222222'

async function rows<T = Record<string, unknown>>(
  actor: Actor,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return (await queryAs<T>(db, actor, sql, params)).rows
}

async function one<T>(actor: Actor, sql: string, params: unknown[] = []): Promise<T> {
  const result = await queryAs<{ v: T }>(db, actor, sql, params)
  return result.rows[0]?.v as T
}

/** Admin panelda yangi xodim: akkaunt → rol → zapravka va shoxobchalari */
async function makeStaff(email: string, role: string, station: string, branches: string[]) {
  const id = await createAuthUser(db, email, email.split('@')[0])
  await db.query(
    'update public.profiles set role = $2::public.app_role, is_active = true where id = $1',
    [id, role],
  )
  await rows(users.admin, 'select public.admin_set_user_station($1, $2, $3)', [
    id,
    station,
    branches,
  ])
  return id
}

const NEW_STATION = {
  name: 'Oltin Yoʻl',
  tax_id: STIR_B,
  address: 'Samarqand sh., Rudakiy koʻchasi 5',
  owner_first_name: 'Anvar',
  owner_last_name: 'Karimov',
  owner_phone: '+998 90 111 22 33',
  staff_count: 12,
}
const NEW_FUELS = [
  { kind: 'petrol', name_uz: 'AI-92', name_ru: 'АИ-92', unit: 'l', price: 12500 },
  { kind: 'diesel', name_uz: 'Dizel', name_ru: 'Дизель', unit: 'l', price: null },
]

const createStation = (actor: Actor, data: object, fuels: object = NEW_FUELS) =>
  one<{ station_id: string; branch_id: string }>(
    actor,
    'select public.admin_create_station($1::jsonb, $2::jsonb) as v',
    [JSON.stringify(data), JSON.stringify(fuels)],
  )

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  const first = (
    await db.query<{ id: string; station_id: string }>('select id, station_id from public.branches')
  ).rows[0]
  a.branch = first?.id ?? ''
  a.station = first?.station_id ?? ''
  users.ownerA = await makeStaff('ega-a@example.com', 'owner', a.station, [])
  users.cashierA = await makeStaff('kassir-a@example.com', 'cashier', a.station, [a.branch])
  users.customer = await createCustomerUser(db, 'mijoz@example.com')
  await db.query(
    `insert into data.fuel_categories (branch_id, kind, name_uz, name_ru, unit, price_per_unit)
     values ($1, 'methane', 'Metan', 'Метан', 'm3', 4500)`,
    [a.branch],
  )
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('birinchi zapravka va STIR', () => {
  it('eski sozlamalar birinchi zapravkaga koʻchgan; STIR kiritilmaguncha soʻralmaydi', async () => {
    expect(await rows(users.admin, 'select name, tax_id from public.stations')).toEqual([
      { name: 'Zapravka', tax_id: null },
    ])
    expect(await one(users.cashierA, 'select public.my_station() as v')).toEqual({
      id: a.station,
      name: 'Zapravka',
      needs_tax_id: false,
    })
    expect(await one(users.cashierA, "select public.enter_station('') as v")).toMatchObject({
      id: a.station,
    })
  })

  it('sozlamalar sahifasi hozirgi zapravkani oʻzgartiradi; STIRni faqat admin yozadi', async () => {
    await expect(
      rows(users.ownerA, 'update public.station_settings set tax_id = $1 where id = 1', [STIR_A]),
    ).rejects.toThrow(/ONLY_ADMIN/)
    expect(
      await rows(
        users.ownerA,
        "update public.station_settings set station_name = 'Birinchi' where id = 1 returning id",
      ),
    ).toEqual([{ id: 1 }])
    await rows(users.admin, 'update public.station_settings set tax_id = $1 where id = 1', [STIR_A])
    expect(await rows(users.cashierA, 'select name, tax_id from public.stations')).toEqual([
      { name: 'Birinchi', tax_id: STIR_A },
    ])
    // Kassir oʻzgartira olmaydi
    expect(
      await rows(users.cashierA, "update public.stations set name = 'X' returning id"),
    ).toEqual([])
    // Yozilgan STIR oʻchirib tashlanmaydi
    await expect(rows(users.admin, 'update public.stations set tax_id = null')).rejects.toThrow(
      /STATION_TAX_ID_REQUIRED/,
    )
  })
})

describe('yangi zapravka qoʻshish', () => {
  it('faqat admin qoʻshadi', async () => {
    for (const actor of [users.ownerA, users.cashierA, users.customer]) {
      await expect(createStation(actor, NEW_STATION)).rejects.toThrow(/ONLY_ADMIN/)
    }
    await expect(createStation('anon', NEW_STATION)).rejects.toThrow(/permission denied/)
    await expect(
      rows(users.admin, "insert into public.stations (name) values ('X')"),
    ).rejects.toThrow(/permission denied/)
  })

  it('toʻliq boʻlmagan maʼlumot bilan hech narsa yaratilmaydi', async () => {
    for (const bad of [
      { ...NEW_STATION, name: ' ' },
      { ...NEW_STATION, address: '' },
      { ...NEW_STATION, tax_id: '12345' },
      { ...NEW_STATION, owner_first_name: '' },
      { ...NEW_STATION, owner_last_name: null },
      { ...NEW_STATION, owner_phone: '' },
    ]) {
      await expect(createStation(users.admin, bad)).rejects.toThrow(/STATION_INVALID/)
    }
    await expect(createStation(users.admin, NEW_STATION, [])).rejects.toThrow(
      /STATION_FUELS_INVALID/,
    )
    // Bir xil STIR ikkinchi marta qabul qilinmaydi
    await expect(createStation(users.admin, { ...NEW_STATION, tax_id: STIR_A })).rejects.toThrow(
      /stations_tax_id_key/,
    )
    // Yoqilgʻida xato boʻlsa — zapravka ham yaratilmaydi
    await expect(
      createStation(users.admin, NEW_STATION, [{ kind: 'suv', name_uz: 'Suv', unit: 'l' }]),
    ).rejects.toThrow(/fuel_kind/)
    expect((await db.query('select count(*)::int as n from public.stations')).rows[0]).toEqual({
      n: 1,
    })
    expect((await db.query('select count(*)::int as n from public.branches')).rows[0]).toEqual({
      n: 1,
    })
  })

  it('zapravka, asosiy shoxobcha va tanlangan yoqilgʻilar birga yaratiladi', async () => {
    const created = await createStation(users.admin, { ...NEW_STATION, tax_id: '302 222 222' })
    b.station = created.station_id
    b.branch = created.branch_id
    expect(
      (
        await db.query(
          `select name, tax_id, address, owner_first_name, owner_last_name, owner_phone, staff_count
           from public.stations where id = $1`,
          [b.station],
        )
      ).rows,
    ).toEqual([NEW_STATION])
    expect(
      (
        await db.query(
          'select station_id, name_uz, address_uz, phone, is_main from public.branches where id = $1',
          [b.branch],
        )
      ).rows,
    ).toEqual([
      {
        station_id: b.station,
        name_uz: NEW_STATION.name,
        address_uz: NEW_STATION.address,
        // Eganing shaxsiy telefoni mijozlarga koʻrinmaydi
        phone: null,
        is_main: true,
      },
    ])
    // Faqat tanlanganlari: birinchi zapravkaning Metani koʻchmaydi
    expect(
      (
        await db.query(
          'select name_uz, price_per_unit from data.fuel_categories where branch_id = $1 order by sort_order',
          [b.branch],
        )
      ).rows,
    ).toEqual([
      { name_uz: 'AI-92', price_per_unit: '12500.00' },
      { name_uz: 'Dizel', price_per_unit: '0.00' },
    ])
    expect(
      (
        await db.query(
          'select name_uz, is_available from public.branch_fuels where branch_id = $1 order by sort_order',
          [b.branch],
        )
      ).rows,
    ).toEqual([
      { name_uz: 'AI-92', is_available: true },
      { name_uz: 'Dizel', is_available: false },
    ])
    // Birinchi zapravkaning asosiy shoxobchasi ham asosiyligicha qoladi
    expect(
      (await db.query('select count(*)::int as n from public.branches where is_main')).rows[0],
    ).toEqual({ n: 2 })
  })

  it('ikkinchi shoxobcha yoqilgʻini oʻz zapravkasidan oladi, nomi zapravka ichida takrorlanmaydi', async () => {
    b.second = await one<string>(
      users.admin,
      "insert into public.branches (station_id, name_uz) values ($1, 'Registon') returning id as v",
      [b.station],
    )
    expect(
      (
        await db.query(
          'select name_uz from data.fuel_categories where branch_id = $1 order by sort_order',
          [b.second],
        )
      ).rows,
    ).toEqual([{ name_uz: 'AI-92' }, { name_uz: 'Dizel' }])
    await expect(
      rows(
        users.admin,
        "insert into public.branches (station_id, name_uz) values ($1, 'registon')",
        [b.station],
      ),
    ).rejects.toThrow(/branches_name_uz_key/)
    // Boshqa zapravkada shu nom — mumkin
    const same = await one<string>(
      users.admin,
      "insert into public.branches (station_id, name_uz) values ($1, 'Registon') returning id as v",
      [a.station],
    )
    await rows(users.admin, 'delete from public.branches where id = $1', [same])
    // Shoxobcha boshqa zapravkaga koʻchmaydi
    await expect(
      rows(users.admin, 'update public.branches set station_id = $2 where id = $1', [
        b.second,
        a.station,
      ]),
    ).rejects.toThrow(/BRANCH_STATION_IMMUTABLE/)
  })
})

describe('xodim va zapravka', () => {
  it('zapravka bir nechta boʻlganda yangi xodim hech qayerga kira olmaydi — admin biriktirguncha', async () => {
    const id = await createAuthUser(db, 'yangi@example.com', 'Yangi')
    await db.query("update public.profiles set role = 'owner', is_active = true where id = $1", [
      id,
    ])
    expect(await one(id, 'select public.my_station() as v')).toBeNull()
    expect(await one(id, 'select public.my_branches() as v')).toEqual([])
    await expect(rows(id, 'select public.enter_station($1)', [STIR_A])).rejects.toThrow(
      /STATION_NOT_ASSIGNED/,
    )
    for (const table of ['stations', 'branches', 'vehicles', 'finance_categories', 'audit_logs']) {
      expect(await rows(id, `select * from public.${table}`), table).toEqual([])
    }
    expect(await rows(id, 'select id from public.profiles')).toEqual([{ id }])
    await db.query('delete from auth.users where id = $1', [id])
  })

  it('faqat admin biriktiradi; shoxobcha oʻsha zapravkaniki boʻlishi shart', async () => {
    users.ownerB = await makeStaff('ega-b@example.com', 'owner', b.station, [])
    users.cashierB = await makeStaff('kassir-b@example.com', 'cashier', b.station, [b.branch])
    await expect(
      rows(users.ownerB, 'select public.admin_set_user_station($1, $2, null)', [
        users.cashierB,
        b.station,
      ]),
    ).rejects.toThrow(/ONLY_ADMIN/)
    await expect(
      rows(users.admin, 'select public.admin_set_user_station($1, $2, $3)', [
        users.cashierB,
        b.station,
        [a.branch],
      ]),
    ).rejects.toThrow(/BRANCH_OTHER_STATION/)
    await expect(
      rows(users.admin, 'select public.admin_set_user_branches($1, $2)', [
        users.cashierB,
        [a.branch],
      ]),
    ).rejects.toThrow(/BRANCH_OTHER_STATION/)
    // Oʻzini boshqa zapravkaga oʻtkazib boʻlmaydi
    for (const actor of [users.ownerB, users.cashierB]) {
      await expect(
        rows(actor, 'update public.profiles set station_id = $2 where id = $1', [actor, a.station]),
      ).rejects.toThrow(/ONLY_ADMIN/)
    }
  })

  it('kirish: faqat oʻz zapravkasining STIRi', async () => {
    expect(await one(users.cashierB, 'select public.enter_station($1) as v', [STIR_B])).toEqual({
      id: b.station,
      name: NEW_STATION.name,
      needs_tax_id: true,
    })
    for (const wrong of [STIR_A, '', '999999999']) {
      await expect(
        rows(users.cashierB, 'select public.enter_station($1)', [wrong]),
        wrong,
      ).rejects.toThrow(/STATION_TAX_ID_WRONG/)
    }
    await expect(rows(users.ownerA, 'select public.enter_station($1)', [STIR_B])).rejects.toThrow(
      /STATION_TAX_ID_WRONG/,
    )
    // Mijozga STIR kerak emas; kirmagan odam tekshira olmaydi
    expect(await one(users.customer, 'select public.enter_station($1) as v', [STIR_B])).toBeNull()
    await expect(rows('anon', 'select public.enter_station($1)', [STIR_B])).rejects.toThrow(
      /permission denied/,
    )
    // Admin: STIR yozsa — oʻsha zapravkaga oʻtadi, yozmasa — hech narsa oʻzgarmaydi
    await rows(users.admin, 'select public.enter_station($1)', [STIR_B])
    expect(await rows(users.admin, 'select station_name from public.station_settings')).toEqual([
      { station_name: NEW_STATION.name },
    ])
    await rows(users.admin, 'select public.enter_station($1)', [STIR_A])
    expect(await one(users.admin, "select public.enter_station('') as v")).toBeNull()
    expect(await rows(users.admin, 'select station_name from public.station_settings')).toEqual([
      { station_name: 'Birinchi' },
    ])
  })
})

describe('ikki zapravka aralashmaydi', () => {
  it('ega faqat oʻz zapravkasining shoxobchalarini koʻradi va tanlaydi', async () => {
    const list = await one<{ id: string; station_id: string }[]>(
      users.ownerB,
      'select public.my_branches() as v',
    )
    expect(list.map((item) => item.id)).toEqual([b.branch, b.second])
    expect(new Set(list.map((item) => item.station_id))).toEqual(new Set([b.station]))
    expect(await rows(users.ownerA, 'select id from public.branches')).toEqual([{ id: a.branch }])
    expect(await rows(users.ownerA, 'select id from public.stations')).toEqual([{ id: a.station }])
    await expect(rows(users.ownerA, 'select public.select_branch($1)', [b.branch])).rejects.toThrow(
      /BRANCH_FORBIDDEN/,
    )
    expect((await one<unknown[]>(users.admin, 'select public.my_branches() as v')).length).toBe(3)
  })

  it('sotuv, mashina, yoqilgʻi va turkumlar — har kimga faqat oʻziniki', async () => {
    await rows(users.cashierA, "insert into public.vehicles (plate_number) values ('01A001AA')")
    await rows(users.cashierB, "insert into public.vehicles (plate_number) values ('30B002BB')")
    for (const [actor, plate] of [
      [users.ownerA, '01A001AA'],
      [users.cashierA, '01A001AA'],
      [users.ownerB, '30B002BB'],
      [users.cashierB, '30B002BB'],
    ] as const) {
      expect(await rows(actor, 'select plate_number from public.vehicles')).toEqual([
        { plate_number: plate },
      ])
    }
    expect(await rows(users.ownerA, 'select name_uz from public.fuel_categories')).toEqual([
      { name_uz: 'Metan' },
    ])

    // Kirim/xarajat turkumlari: ikkalasida tayyor roʻyxat bor, lekin alohida
    await rows(
      users.ownerA,
      "insert into public.finance_categories (type, name_uz, name_ru) values ('expense', 'A siri', 'A')",
    )
    const namesB = await rows<{ name_uz: string }>(
      users.ownerB,
      'select name_uz from public.finance_categories',
    )
    expect(namesB.map((row) => row.name_uz)).toContain('Ish haqi')
    expect(namesB.map((row) => row.name_uz)).not.toContain('A siri')
    expect(namesB).toHaveLength(12)
    await rows(users.ownerB, "update public.finance_categories set name_ru = 'B'")
    expect(
      await rows(users.ownerA, "select 1 from public.finance_categories where name_ru = 'B'"),
    ).toEqual([])
  })

  it('bitta zapravkaning ikki shoxobchasi ham alohida', async () => {
    await rows(users.ownerB, 'select public.select_branch($1)', [b.second])
    expect(await rows(users.ownerB, 'select * from public.vehicles')).toEqual([])
    await expect(
      rows(users.cashierB, 'select public.select_branch($1)', [b.second]),
    ).rejects.toThrow(/BRANCH_FORBIDDEN/)
    await rows(users.ownerB, 'select public.select_branch($1)', [b.branch])
  })

  it('koʻrinish chetlab oʻtilsa ham (data sxemasi) boshqa shoxobcha yopiq', async () => {
    expect(await rows(users.ownerA, 'select plate_number from data.vehicles')).toEqual([
      { plate_number: '01A001AA' },
    ])
    expect(
      await rows(users.ownerA, "update data.vehicles set notes = 'x' returning plate_number"),
    ).toEqual([{ plate_number: '01A001AA' }])
    expect(
      await rows(users.ownerA, 'select 1 from data.finance_categories where station_id = $1', [
        b.station,
      ]),
    ).toEqual([])
    // Har bir ish jadvalida shu qulf bor
    const open = await db.query(
      `select t.name from private.branch_tables t
       where not exists (
         select 1 from pg_policies p
         where p.schemaname = 'data' and p.tablename = t.name and p.permissive = 'RESTRICTIVE'
       )`,
    )
    expect(open.rows).toEqual([])
  })

  it('xodimlar: ega boshqa zapravkaning xodimini koʻrmaydi va oʻzgartira olmaydi', async () => {
    const seen = await rows<{ id: string }>(users.ownerA, 'select id from public.profiles')
    expect(seen.map((row) => row.id).sort()).toEqual([users.ownerA, users.cashierA].sort())
    expect(
      await rows(
        users.ownerA,
        'update public.profiles set is_active = false where id = $1 returning id',
        [users.cashierB],
      ),
    ).toEqual([])
    await expect(
      rows(users.ownerA, 'select public.admin_set_user_branches($1, $2)', [
        users.cashierB,
        [a.branch],
      ]),
    ).rejects.toThrow(/NOT_FOUND/)
    await expect(
      rows(users.ownerA, 'select public.admin_set_user_branches($1, $2)', [
        users.cashierA,
        [b.branch],
      ]),
    ).rejects.toThrow(/BRANCH_NOT_FOUND/)
    const staff = await rows<{ user_id: string }>(users.ownerA, 'select * from public.branch_staff')
    expect(staff.map((row) => row.user_id)).toEqual([users.cashierA])
    // Oʻz xodimini esa yoqib-oʻchira oladi
    for (const active of [false, true]) {
      expect(
        await rows(
          users.ownerA,
          'update public.profiles set is_active = $2 where id = $1 returning id',
          [users.cashierA, active],
        ),
      ).toEqual([{ id: users.cashierA }])
    }
  })

  it('faollik jurnali: ega faqat oʻz zapravkasini, admin hammasini koʻradi', async () => {
    const stationsOf = async (actor: Actor) =>
      new Set(
        (
          await rows<{ station_id: string | null }>(
            actor,
            'select distinct station_id from public.audit_logs',
          )
        ).map((row) => row.station_id),
      )
    expect(await stationsOf(users.ownerA)).toEqual(new Set([a.station]))
    expect(await stationsOf(users.ownerB)).toEqual(new Set([b.station]))
    const all = await stationsOf(users.admin)
    expect(all.has(a.station) && all.has(b.station)).toBe(true)
    const vehicles = await rows<{ branch_id: string }>(
      users.ownerB,
      "select distinct branch_id from public.audit_logs where table_name = 'vehicles'",
    )
    expect(vehicles).toEqual([{ branch_id: b.branch }])
  })

  it('shoxobchalar taqqoslashida faqat hozirgi zapravka', async () => {
    const overview = (actor: Actor) =>
      one<{ id: string }[]>(
        actor,
        'select public.branches_overview(current_date - 1, current_date) as v',
      )
    expect((await overview(users.ownerA)).map((item) => item.id)).toEqual([a.branch])
    expect((await overview(users.ownerB)).map((item) => item.id)).toEqual([b.branch, b.second])
    expect((await overview(users.admin)).map((item) => item.id)).toEqual([a.branch])
    expect(
      await one<{ users: { total: number } }>(users.admin, 'select public.admin_overview() as v'),
    ).toMatchObject({ users: { total: 3 } })
  })

  it('AI manzillari va mijozlar roʻyxati ham zapravka ichida', async () => {
    await db.query('update public.branches set latitude = 41, longitude = 69')
    const targets = async (actor: Actor) =>
      (await one<{ branch_id: string }[]>(actor, 'select public.ai_targets() as v')).map(
        (item) => item.branch_id,
      )
    expect(await targets(users.ownerA)).toEqual([a.branch])
    expect((await targets(users.ownerB)).sort()).toEqual([b.branch, b.second].sort())

    await db.query(
      `insert into public.role_permissions (role, module, can_view) values ('owner', 'customers', true)
       on conflict (role, module) do update set can_view = true`,
    )
    await rows(
      users.customer,
      "insert into public.customer_vehicles (customer_id, plate_number) values ($1, '30B002BB')",
      [users.customer],
    )
    const customers = (actor: Actor) =>
      one<{ id: string; visits: number }[]>(actor, 'select public.admin_customers() as v')
    expect(await customers(users.ownerA)).toEqual([])
    expect(await rows(users.ownerA, 'select * from public.customers')).toEqual([])
    expect(await rows(users.ownerA, 'select * from public.customer_vehicles')).toEqual([])
    expect(await customers(users.ownerB)).toMatchObject([{ id: users.customer, visits: 1 }])
    expect(await customers(users.admin)).toMatchObject([{ id: users.customer, visits: 1 }])
  })

  it('narxlar: boʻlim berilgan ega faqat oʻz shoxobchasini oʻzgartiradi', async () => {
    await db.query(
      `insert into public.role_permissions (role, module, can_view, can_create, can_edit, can_delete)
       values ('owner', 'branches', true, true, true, true)
       on conflict (role, module) do update
         set can_view = true, can_create = true, can_edit = true, can_delete = true`,
    )
    expect(
      await rows(users.ownerA, 'update public.branch_fuels set price = 1 returning id'),
    ).toEqual([])
    expect(
      await rows(users.ownerA, "update public.branches set status_note = 'x' returning id"),
    ).toEqual([{ id: a.branch }])
    await expect(
      rows(users.ownerA, "insert into public.branches (station_id, name_uz) values ($1, 'Yot')", [
        b.station,
      ]),
    ).rejects.toThrow(/row-level security/)
    await expect(
      rows(users.ownerA, 'select public.branch_fuels_import($1)', [b.branch]),
    ).rejects.toThrow(/BRANCH_FORBIDDEN/)
    // "Yoqilgʻi turlaridan olish" — shoxobchaning oʻz turlaridan, qaysi shoxobcha tanlanganidan qatʼi nazar
    expect(await one(users.admin, 'select public.branch_fuels_import($1) as v', [b.second])).toBe(2)
    expect(await one(users.admin, 'select public.branch_fuels_import($1) as v', [b.second])).toBe(0)
    expect(
      (
        await db.query('select name_uz from public.branch_fuels where branch_id = $1', [b.second])
      ).rows.map((row) => (row as { name_uz: string }).name_uz),
    ).toEqual(['AI-92', 'Dizel'])
  })

  it('mijoz hamma zapravkaning narxini koʻradi, lekin STIR va ega maʼlumotini — yoʻq', async () => {
    const list = await rows<{ title: string }>(
      users.customer,
      'select public.station_title(b) as title from public.branches b',
    )
    expect(new Set(list.map((row) => row.title))).toEqual(new Set(['Birinchi', NEW_STATION.name]))
    expect(await rows(users.customer, 'select * from public.stations')).toEqual([])
    expect(await rows(users.customer, 'select * from public.station_settings')).toEqual([])
    await expect(rows('anon', 'select * from public.stations')).rejects.toThrow(/permission denied/)
  })

  it('boshqa zapravkaning xodimi kolonkaga biriktirilmaydi', async () => {
    const pump = await one<string>(
      users.admin,
      `insert into public.pumps (name, fuel_category_id)
       select '1-kolonka', id from public.fuel_categories limit 1 returning id as v`,
    )
    await expect(
      rows(users.admin, 'insert into public.pump_access (pump_id, user_id) values ($1, $2)', [
        pump,
        users.cashierB,
      ]),
    ).rejects.toThrow(/BRANCH_OTHER_STATION/)
    await rows(users.admin, 'insert into public.pump_access (pump_id, user_id) values ($1, $2)', [
      pump,
      users.cashierA,
    ])
  })
})

describe('oʻtkazish va oʻchirish', () => {
  it('xodim boshqa zapravkaga oʻtkazilsa, eskisidagi hamma biriktirish oʻchadi', async () => {
    await rows(users.cashierA, 'select public.select_branch($1)', [a.branch])
    await rows(users.admin, 'select public.admin_set_user_station($1, $2, $3)', [
      users.cashierA,
      b.station,
      [b.second],
    ])
    expect(
      (
        await db.query('select branch_id from public.branch_staff where user_id = $1', [
          users.cashierA,
        ])
      ).rows,
    ).toEqual([{ branch_id: b.second }])
    expect(
      (await db.query('select 1 from data.pump_access where user_id = $1', [users.cashierA])).rows,
    ).toEqual([])
    // Eski zapravkaning mashinasi endi koʻrinmaydi, eski STIR oʻtmaydi
    expect(await rows(users.cashierA, 'select * from public.vehicles')).toEqual([])
    await expect(rows(users.cashierA, 'select public.enter_station($1)', [STIR_A])).rejects.toThrow(
      /STATION_TAX_ID_WRONG/,
    )
  })

  it('xodimi yoki maʼlumoti bor zapravka oʻchmaydi, boʻshi — oʻchadi (faqat admin)', async () => {
    await expect(
      rows(users.admin, 'delete from public.stations where id = $1', [b.station]),
    ).rejects.toThrow(/foreign key/)
    const empty = await createStation(users.admin, {
      ...NEW_STATION,
      name: 'Boʻsh',
      tax_id: '303333333',
    })
    expect(
      await rows(users.ownerB, 'delete from public.stations where id = $1 returning id', [
        empty.station_id,
      ]),
    ).toEqual([])
    expect(
      await rows(users.admin, 'delete from public.stations where id = $1 returning id', [
        empty.station_id,
      ]),
    ).toEqual([{ id: empty.station_id }])
    expect(
      (await db.query('select 1 from public.branches where id = $1', [empty.branch_id])).rows,
    ).toEqual([])
  })
})
