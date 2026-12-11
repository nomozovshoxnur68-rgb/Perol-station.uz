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
 * H-bosqich: bir nechta shoxobcha.
 *   - asosiy shoxobcha avtomatik bor, hozirgi ma'lumotlar unga tegishli;
 *   - xodim faqat biriktirilgan shoxobchasini ko'radi va unga yozadi; admin va ega — hammasini
 *     (ega — o'z zapravkasidagilarni: zapravkalar.test.ts);
 *   - kirishda tanlangan shoxobcha (select_branch) — keyingi so'rovlar faqat o'shaniki;
 *   - qurilma kaliti o'z shoxobchasiga yozadi; kun har bir shoxobchada alohida yopiladi;
 *   - mijoz hamma shoxobchadagi tashriflarini ko'radi.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

let db: PGlite
const users = { admin: '', owner: '', cashierA: '', cashierB: '', customer: '' }
let mainId = ''
let otherId = ''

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

async function makeStaff(email: string, role: string): Promise<string> {
  const id = await createAuthUser(db, email, email.split('@')[0])
  await db.query(
    'update public.profiles set role = $2::public.app_role, is_active = true where id = $1',
    [id, role],
  )
  return id
}

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashierA = await makeStaff('kassir-a@example.com', 'cashier')
  users.customer = await createCustomerUser(db, 'mijoz@example.com')
  mainId = (await db.query<{ id: string }>('select id from public.branches where is_main')).rows[0]
    ?.id as string
  await db.query(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
     values ('methane', 'Metan', 'Метан', 'm3', 4500)`,
  )
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('asosiy shoxobcha va xodimlar', () => {
  it('asosiy shoxobcha avtomatik yaratilgan, bitta boʻlganda yangi xodim unga biriktiriladi', async () => {
    expect(mainId).toMatch(/[0-9a-f-]{36}/)
    const staff = await db.query<{ user_id: string }>(
      'select user_id from public.branch_staff where branch_id = $1',
      [mainId],
    )
    expect(staff.rows.map((row) => row.user_id)).toContain(users.cashierA)
    // Admin va ega roʻyxatda yoʻq — ular baribir hamma shoxobchaga kiradi
    expect(staff.rows.map((row) => row.user_id)).not.toContain(users.admin)
    expect(
      (await db.query('select branch_id from data.fuel_categories')).rows.every(
        (row) => (row as { branch_id: string }).branch_id === mainId,
      ),
    ).toBe(true)
  })

  it('ikkinchi shoxobcha: yoqilgʻi turlari nusxalanadi, yangi xodim avtomatik biriktirilmaydi', async () => {
    otherId = await one<string>(
      users.admin,
      "insert into public.branches (name_uz, name_ru) values ('Sergeli', 'Сергели') returning id as v",
    )
    const fuels = await db.query<{ name_uz: string; price_per_unit: string }>(
      'select name_uz, price_per_unit from data.fuel_categories where branch_id = $1',
      [otherId],
    )
    expect(fuels.rows).toEqual([{ name_uz: 'Metan', price_per_unit: '4500.00' }])

    users.cashierB = await makeStaff('kassir-b@example.com', 'cashier')
    expect(await rows(users.cashierB, 'select * from public.branch_staff')).toEqual([])
    expect(await one(users.cashierB, 'select public.my_branches() as v')).toEqual([])
  })

  it('faqat admin va ega xodimni shoxobchaga biriktiradi', async () => {
    await expect(
      rows(users.cashierA, 'select public.admin_set_user_branches($1, $2)', [
        users.cashierB,
        [otherId],
      ]),
    ).rejects.toThrow(/ONLY_ADMIN/)
    await rows(users.admin, 'select public.admin_set_user_branches($1, $2)', [
      users.cashierB,
      [otherId],
    ])
    const list = await one<{ id: string; current: boolean }[]>(
      users.cashierB,
      'select public.my_branches() as v',
    )
    expect(list.map((item) => item.id)).toEqual([otherId])
    expect(list[0]?.current).toBe(true)
    // Ega ham biriktira oladi; boʻsh roʻyxat — hammasidan chiqariladi
    await rows(users.owner, 'select public.admin_set_user_branches($1, $2)', [
      users.cashierB,
      [otherId, mainId],
    ])
    expect(
      (
        await rows(users.admin, 'select branch_id from public.branch_staff where user_id = $1', [
          users.cashierB,
        ])
      ).length,
    ).toBe(2)
    await rows(users.admin, 'select public.admin_set_user_branches($1, $2)', [
      users.cashierB,
      [otherId],
    ])
  })

  it('kirmagan odamga shoxobchalar roʻyxati koʻrinmaydi (I bosqichdan: kirish STIR orqali)', async () => {
    await expect(rows('anon', 'select public.login_branches()')).rejects.toThrow(/does not exist/)
    await expect(rows('anon', 'select * from public.branches')).rejects.toThrow(/permission denied/)
  })
})

describe('har bir shoxobchaning maʼlumoti alohida', () => {
  it('kassir faqat oʻz shoxobchasini koʻradi va unga yozadi', async () => {
    await rows(users.cashierA, "insert into public.vehicles (plate_number) values ('01A001AA')")
    await rows(users.cashierB, "insert into public.vehicles (plate_number) values ('01B002BB')")
    expect(await rows(users.cashierA, 'select plate_number from public.vehicles')).toEqual([
      { plate_number: '01A001AA' },
    ])
    expect(await rows(users.cashierB, 'select plate_number from public.vehicles')).toEqual([
      { plate_number: '01B002BB' },
    ])
    const stored = await db.query<{ plate_number: string; branch_id: string }>(
      'select plate_number, branch_id from data.vehicles order by plate_number',
    )
    expect(stored.rows).toEqual([
      { plate_number: '01A001AA', branch_id: mainId },
      { plate_number: '01B002BB', branch_id: otherId },
    ])
  })

  it('boshqa shoxobchaga yozib yoki koʻchirib boʻlmaydi', async () => {
    await expect(
      rows(
        users.cashierA,
        "insert into public.vehicles (plate_number, branch_id) values ('01X000XX', $1)",
        [otherId],
      ),
      // Ikki qavat himoya: jadvalning o'z qoidasi (RLS) va ko'rinish (check option)
    ).rejects.toThrow(/vehicles_only_branch|check option/)
    // Admin ham yozuvni boshqa shoxobchaga ko'chira olmaydi
    await expect(
      rows(users.admin, 'update public.vehicles set branch_id = $1', [otherId]),
    ).rejects.toThrow(/vehicles_only_branch|check option/)
    // Boshqa shoxobchaning yozuvini oʻzgartira olmaydi (koʻrmaydi ham)
    await rows(
      users.admin,
      "update public.vehicles set notes = 'x' where plate_number = '01B002BB'",
    )
    expect(
      (await db.query("select notes from data.vehicles where plate_number = '01B002BB'")).rows,
    ).toEqual([{ notes: null }])
    // Toʻgʻridan-toʻgʻri data sxemasiga mehmon umuman kira olmaydi
    await expect(rows('anon', 'select * from data.vehicles')).rejects.toThrow(/permission denied/)
  })

  it('ruxsatsiz shoxobchani tanlab boʻlmaydi; admin almashtirib koʻradi', async () => {
    await expect(
      rows(users.cashierA, 'select public.select_branch($1)', [otherId]),
    ).rejects.toThrow(/BRANCH_FORBIDDEN/)
    // Admin avval asosiyda
    expect(await rows(users.admin, 'select plate_number from public.vehicles')).toEqual([
      { plate_number: '01A001AA' },
    ])
    await rows(users.admin, 'select public.select_branch($1)', [otherId])
    expect(await rows(users.admin, 'select plate_number from public.vehicles')).toEqual([
      { plate_number: '01B002BB' },
    ])
    // Mijoz uchun tanlash — hech narsa qilmaydi, ish jadvallari unga koʻrinmaydi
    expect(await one(users.customer, 'select public.select_branch($1) as v', [mainId])).toBeNull()
    expect(await rows(users.customer, 'select * from public.vehicles')).toEqual([])
  })

  it('bir xil nomli kolonka ikki shoxobchada boʻla oladi, bittasida — yoʻq', async () => {
    // Admin hozir ikkinchi shoxobchada
    const fuelB = await one<string>(
      users.admin,
      "select id as v from public.fuel_categories where name_uz = 'Metan'",
    )
    expect(fuelB).toMatch(/[0-9a-f-]{36}/)
    await rows(
      users.admin,
      "insert into public.pumps (name, fuel_category_id) values ('1-kolonka', $1)",
      [fuelB],
    )
    await rows(users.admin, 'select public.select_branch($1)', [mainId])
    const fuelMain = await one<string>(
      users.admin,
      "select id as v from public.fuel_categories where name_uz = 'Metan'",
    )
    expect(fuelMain).not.toBe(fuelB)
    await rows(
      users.admin,
      "insert into public.pumps (name, fuel_category_id) values ('1-kolonka', $1)",
      [fuelMain],
    )
    await expect(
      rows(
        users.admin,
        "insert into public.pumps (name, fuel_category_id) values ('1-kolonka', $1)",
        [fuelMain],
      ),
    ).rejects.toThrow(/pumps_name_key/)
    expect((await db.query('select count(*)::int as n from data.pumps')).rows[0]).toEqual({ n: 2 })
  })

  it('qurilma kaliti oʻz shoxobchasiga yozadi', async () => {
    await rows(users.admin, 'select public.select_branch($1)', [otherId])
    const pumpB = await one<string>(users.admin, 'select id as v from public.pumps')
    const key = await one<string>(users.admin, 'select public.pump_key_issue($1) as v', [pumpB])
    await rows('anon', 'select public.pump_ingest($1, $2::jsonb)', [
      key,
      JSON.stringify([
        { time: new Date(Date.now() - 60_000).toISOString(), volume: 12.5, pressure: 190 },
      ]),
    ])
    const readings = await db.query<{ branch_id: string; pump_id: string }>(
      'select branch_id, pump_id from data.pump_readings',
    )
    expect(readings.rows).toEqual([{ branch_id: otherId, pump_id: pumpB }])
    // Asosiy shoxobchadagi kassir bu yozuvni koʻrmaydi
    expect(await rows(users.cashierA, 'select * from public.pump_readings')).toEqual([])
  })

  it('kun har bir shoxobchada alohida yopiladi', async () => {
    await expect(
      rows(users.admin, 'select private.close_day_all(current_date - 1)'),
    ).rejects.toThrow(/permission denied/)
    const closed = await db.query<{ n: number }>(
      'select private.close_day_all(current_date - 1) as n',
    )
    expect(closed.rows[0]?.n).toBe(2)
    const days = await db.query<{ branch_id: string }>(
      'select branch_id from data.daily_closings order by branch_id',
    )
    expect(days.rows.map((row) => row.branch_id).sort()).toEqual([mainId, otherId].sort())
  })

  it('mijoz hamma shoxobchadagi tashriflarini koʻradi', async () => {
    await rows(
      users.customer,
      "insert into public.customer_vehicles (customer_id, plate_number) values ($1, '01A777AA')",
      [users.customer],
    )
    await rows(users.cashierA, "insert into public.vehicles (plate_number) values ('01A777AA')")
    await rows(users.cashierB, "insert into public.vehicles (plate_number) values ('01A777AA')")
    const dashboard = await one<{ total: number }>(
      users.customer,
      'select public.customer_dashboard() as v',
    )
    expect(dashboard.total).toBe(2)
  })

  it('shoxobchalarni solishtirish — faqat admin va ega', async () => {
    const category = (
      await db.query<{ id: string }>(
        "select id from public.finance_categories where type = 'expense' order by sort_order limit 1",
      )
    ).rows[0]?.id
    await db.query(
      `insert into data.expenses (branch_id, category_id, amount) values ($1, $3, 1000), ($2, $3, 2000)`,
      [mainId, otherId, category],
    )
    await expect(
      rows(users.cashierA, 'select public.branches_overview(current_date - 7, current_date)'),
    ).rejects.toThrow(/FORBIDDEN/)
    const list = await one<{ id: string; vehicles: number; expense_total: number }[]>(
      users.owner,
      // current_date — UTC bo'yicha; Toshkentda yangi kun 5 soat oldin boshlanadi
      'select public.branches_overview(private.tashkent_date(now()) - 7, private.tashkent_date(now())) as v',
    )
    expect(list.map((item) => item.id)).toEqual([mainId, otherId])
    expect(list.map((item) => Number(item.expense_total))).toEqual([1000, 2000])
    expect(list.map((item) => Number(item.vehicles))).toEqual([2, 2])
  })

  it('maʼlumoti bor shoxobchani oʻchirib boʻlmaydi, boʻsh shoxobchani — mumkin', async () => {
    await expect(
      rows(users.admin, 'delete from public.branches where id = $1', [otherId]),
    ).rejects.toThrow(/foreign key/)
    const empty = await one<string>(
      users.admin,
      "insert into public.branches (name_uz) values ('Boʻsh') returning id as v",
    )
    await rows(users.admin, 'delete from public.branches where id = $1', [empty])
    expect((await db.query('select 1 from public.branches where id = $1', [empty])).rows).toEqual(
      [],
    )
  })
})

describe('AI har bir shoxobcha uchun', () => {
  it('tekshiruv hamma shoxobchada ishlaydi, ogohlantirish oʻz shoxobchasida', async () => {
    const result = await db.query<{ v: { branches: number } }>(
      'select private.ai_run_checks() as v',
    )
    expect(result.rows[0]?.v.branches).toBe(2)
    // Kolonka qurilmasi jim qolsa — faqat oʻsha shoxobchada
    await db.query("update private.pump_device_keys set last_seen_at = now() - interval '3 hours'")
    await db.query('select private.ai_run_checks()')
    const silent = await db.query<{ branch_id: string }>(
      "select branch_id from data.ai_alerts where kind = 'pump_silent' and resolved_at is null",
    )
    expect(silent.rows).toEqual([{ branch_id: otherId }])
    await rows(users.admin, 'select public.select_branch($1)', [mainId])
    expect(
      await rows(users.admin, "select * from public.ai_alerts where kind = 'pump_silent'"),
    ).toEqual([])
  })
})
