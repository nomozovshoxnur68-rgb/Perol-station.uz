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
 * N-bosqich: sotuvda raqam yozilmasa — kamera ko'rgan raqam avtomatik qo'yiladi;
 * internetsiz kiritilgan sotuv qayta yuborilsa ikki marta yozilmaydi; AI suhbati har xodim va
 * har shoxobcha uchun alohida, xodim faqat oʻziga ruxsat berilgan raqamlarni oladi.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi. Har test o'z vaqt oralig'ida
 * (bir-biridan 20+ daqiqa uzoqda) ishlaydi — kamera yozuvlari aralashmasin.
 */

type Json = Record<string, unknown>
interface Vehicle {
  id: string
  plate_number: string | null
  plate_source: string | null
}

let db: PGlite
const users = { admin: '', owner: '', cashier: '', cashier2: '' }
let mainId = ''
let otherId = ''
let fuelMain = ''
let fuelOther = ''
let keyMain = ''
let keyOther = ''

async function rows<T = Json>(actor: Actor, sql: string, params: unknown[] = []): Promise<T[]> {
  return (await queryAs<T>(db, actor, sql, params)).rows
}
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

/** Hozirdan necha daqiqa oldin (ISO) */
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

async function see(key: string, plate: string, minutesAgo: number): Promise<void> {
  const result = await one<{ saved: number }>(
    'anon',
    'select public.camera_ingest($1, $2::jsonb) as v',
    [key, JSON.stringify([{ plate, time: ago(minutesAgo) }])],
  )
  expect(result.saved).toBe(1)
}

async function sale(
  actor: Actor,
  minutesAgo: number,
  plate: string | null = null,
  fuel = fuelMain,
): Promise<string> {
  return one<string>(
    actor,
    "select public.save_vehicle_sale(null, $1, $2, 'car', $3, 10, 45000, 'cash', null) as v",
    [ago(minutesAgo), plate, fuel],
  )
}

async function vehicle(id: string): Promise<Vehicle> {
  const result = await db.query<Vehicle>(
    'select id, plate_number, plate_source from data.vehicles where id = $1',
    [id],
  )
  return result.rows[0] as Vehicle
}

async function cameraKey(name: string): Promise<string> {
  const cameraId = await one<string>(
    users.admin,
    "insert into public.cameras (name, place) values ($1, 'entrance') returning id as v",
    [name],
  )
  return one<string>(users.admin, 'select public.camera_key_issue($1) as v', [cameraId])
}

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  mainId = (await db.query<{ id: string }>('select id from public.branches where is_main')).rows[0]
    ?.id as string
  fuelMain = (
    await db.query<{ id: string }>(
      `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
       values ('methane', 'Metan', 'Метан', 'm3', 4500) returning id`,
    )
  ).rows[0]?.id as string
  keyMain = await cameraKey('Kirish')

  // Ikkinchi shoxobcha: o'z kassiri, o'z kamerasi
  otherId = await one<string>(
    users.admin,
    "insert into public.branches (name_uz, name_ru) values ('Sergeli', 'Сергели') returning id as v",
  )
  fuelOther = (
    await db.query<{ id: string }>('select id from data.fuel_categories where branch_id = $1', [
      otherId,
    ])
  ).rows[0]?.id as string
  users.cashier2 = await makeStaff('kassir2@example.com', 'cashier')
  await rows(users.admin, 'select public.admin_set_user_branches($1, $2)', [
    users.cashier2,
    [otherId],
  ])
  await rows(users.admin, 'select public.select_branch($1)', [otherId])
  keyOther = await cameraKey('Sergeli kirish')
  await rows(users.admin, 'select public.select_branch($1)', [mainId])
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('davlat raqami kameradan', () => {
  it('raqam yozilmasa — shu vaqtda kamera koʻrgan raqam qoʻyiladi va kamera yozuvi bogʻlanadi', async () => {
    await see(keyMain, '01A111AA', 121)
    const id = await sale(users.cashier, 120)
    expect(await vehicle(id)).toMatchObject({ plate_number: '01A111AA', plate_source: 'camera' })
    const linked = await db.query<{ vehicle_id: string }>(
      "select vehicle_id from data.camera_events where detected_plate = '01A111AA'",
    )
    expect(linked.rows[0]?.vehicle_id).toBe(id)

    // Roʻyxatda ham koʻrinadi: raqam qayerdan kelgani bilan
    const list = await one<{ rows: { id: string; plate_number: string; plate_source: string }[] }>(
      users.cashier,
      'select public.list_vehicle_sales($1, $2) as v',
      [ago(24 * 60), ago(-60)],
    )
    expect(list.rows.find((row) => row.id === id)).toMatchObject({
      plate_number: '01A111AA',
      plate_source: 'camera',
    })
  })

  it('odam yozgan raqamga tegilmaydi', async () => {
    await see(keyMain, '01E555EE', 101)
    const id = await sale(users.cashier, 100, '01 b 222 bb')
    expect(await vehicle(id)).toMatchObject({ plate_number: '01B222BB', plate_source: 'manual' })
    const event = await db.query<{ vehicle_id: string | null }>(
      "select vehicle_id from data.camera_events where detected_plate = '01E555EE'",
    )
    expect(event.rows[0]?.vehicle_id).toBeNull()
  })

  it('ikki mashina deyarli bir vaqtda oʻtgan boʻlsa — adashmaslik uchun qoʻyilmaydi', async () => {
    await see(keyMain, '01C333CC', 81)
    await see(keyMain, '01D444DD', 80.5)
    const id = await sale(users.cashier, 80.7)
    expect(await vehicle(id)).toMatchObject({ plate_number: null, plate_source: null })
  })

  it('kamera yozuvi sotuvdan keyin kelsa ham (kamera internetsiz qolgan) — qoʻyiladi', async () => {
    const id = await sale(users.cashier, 60)
    expect((await vehicle(id)).plate_number).toBeNull()
    await see(keyMain, '01F666FF', 61)
    expect(await vehicle(id)).toMatchObject({ plate_number: '01F666FF', plate_source: 'camera' })
  })

  it('shu raqam yaqinda boshqa sotuvda yozilgan boʻlsa — qayta ishlatilmaydi', async () => {
    await see(keyMain, '01H888HH', 21)
    await sale(users.cashier, 20, '01H888HH')
    const id = await sale(users.cashier, 19)
    expect((await vehicle(id)).plate_number).toBeNull()
  })

  it('"kameradan" belgisini qoʻlda qoʻyib boʻlmaydi; odam oʻzgartirsa — "qoʻlda" boʻladi', async () => {
    const forged = await one<string>(
      users.cashier,
      "insert into public.vehicles (plate_number, plate_source) values ('01K100KK', 'camera') returning id as v",
    )
    expect((await vehicle(forged)).plate_source).toBe('manual')

    const camera = await db.query<{ id: string }>(
      "select id from data.vehicles where plate_number = '01F666FF'",
    )
    const cameraSale = camera.rows[0]?.id as string
    await rows(users.admin, "update public.vehicles set notes = 'tekshirildi' where id = $1", [
      cameraSale,
    ])
    expect((await vehicle(cameraSale)).plate_source).toBe('camera')
    await rows(users.admin, "update public.vehicles set plate_number = '01F666FG' where id = $1", [
      cameraSale,
    ])
    expect(await vehicle(cameraSale)).toMatchObject({
      plate_number: '01F666FG',
      plate_source: 'manual',
    })
  })

  it('kamera oʻqigan raqam tuzatilsa — undan olingan sotuv raqami ham tuzaladi', async () => {
    const event = await db.query<{ id: string; vehicle_id: string }>(
      "select id, vehicle_id from data.camera_events where detected_plate = '01A111AA'",
    )
    const { id, vehicle_id: vehicleId } = event.rows[0] as { id: string; vehicle_id: string }
    await rows(
      users.admin,
      "update public.camera_events set corrected_plate = '01A111AB' where id = $1",
      [id],
    )
    expect(await vehicle(vehicleId)).toMatchObject({
      plate_number: '01A111AB',
      plate_source: 'camera',
    })
  })

  it('boshqa shoxobchaning kamerasi hisobga olinmaydi', async () => {
    await see(keyOther, '01G777GG', 41)
    const mine = await sale(users.cashier, 40)
    expect((await vehicle(mine)).plate_number).toBeNull()

    const theirs = await sale(users.cashier2, 40, null, fuelOther)
    expect(await vehicle(theirs)).toMatchObject({
      plate_number: '01G777GG',
      plate_source: 'camera',
    })
    const branch = await db.query<{ branch_id: string }>(
      'select branch_id from data.vehicles where id = $1',
      [theirs],
    )
    expect(branch.rows[0]?.branch_id).toBe(otherId)
    // Birinchi shoxobcha kassiri uni koʻrmaydi
    expect(
      await rows(users.cashier, "select id from public.vehicles where plate_number = '01G777GG'"),
    ).toEqual([])
  })

  it('bekor qilingan sotuvga raqam qoʻyilmaydi', async () => {
    const id = await sale(users.cashier, 300)
    await rows(users.admin, "select public.void_record('vehicles', $1, 'Xato yozildi')", [id])
    await see(keyMain, '01J999JJ', 300)
    expect((await vehicle(id)).plate_number).toBeNull()
  })
})

describe('internetsiz kiritilgan sotuv', () => {
  const offline = (
    actor: Actor,
    ref: string,
    minutesAgo: number,
    branch: string | null = mainId,
    fuel = fuelMain,
  ) =>
    one<string | null>(
      actor,
      `select public.save_vehicle_sale_offline($1, $2, $3, null, 'car', $4, 5, 22500, 'cash', null) as v`,
      [ref, branch, ago(minutesAgo), fuel],
    )

  it('qayta yuborilsa — ikki marta yozilmaydi', async () => {
    const ref = '0b9c2f7e-3c1d-4b8a-9a55-6f0d3e7c1a01'
    const first = await offline(users.cashier, ref, 500)
    const again = await offline(users.cashier, ref, 500)
    expect(again).toBe(first)
    const count = await db.query<{ n: number }>(
      'select count(*)::int as n from data.vehicles where client_ref = $1',
      [ref],
    )
    expect(count.rows[0]?.n).toBe(1)
    const lines = await db.query<{ n: number }>(
      'select count(*)::int as n from data.fuel_transactions where vehicle_id = $1',
      [first],
    )
    expect(lines.rows[0]?.n).toBe(1)

    const other = await offline(users.cashier, '0b9c2f7e-3c1d-4b8a-9a55-6f0d3e7c1a02', 499)
    expect(other).not.toBe(first)
  })

  it('bekor qilingani qayta yuborilsa — yangisi yozilmaydi', async () => {
    const ref = '0b9c2f7e-3c1d-4b8a-9a55-6f0d3e7c1a03'
    const id = await offline(users.cashier, ref, 480)
    await rows(users.admin, "select public.void_record('vehicles', $1, 'Xato yozildi')", [id])
    expect(await offline(users.cashier, ref, 480)).toBeNull()
    const count = await db.query<{ n: number }>(
      'select count(*)::int as n from data.vehicles where client_ref = $1',
      [ref],
    )
    expect(count.rows[0]?.n).toBe(1)
  })

  it('sotuv kiritilgan shoxobchaga tushadi; ruxsati yoʻq shoxobchaga yozib boʻlmaydi', async () => {
    // Admin hozir asosiy shoxobchada, sotuv esa Sergelida kiritilgan edi
    const id = await offline(
      users.admin,
      '0b9c2f7e-3c1d-4b8a-9a55-6f0d3e7c1a05',
      460,
      otherId,
      fuelOther,
    )
    const stored = await db.query<{ branch_id: string }>(
      'select branch_id from data.vehicles where id = $1',
      [id],
    )
    expect(stored.rows[0]?.branch_id).toBe(otherId)
    await expect(
      offline(users.cashier, '0b9c2f7e-3c1d-4b8a-9a55-6f0d3e7c1a06', 460, otherId, fuelOther),
    ).rejects.toThrow(/BRANCH_FORBIDDEN/)
  })

  it('belgisiz yuborib boʻlmaydi, tizimga kirmagan odam chaqira olmaydi', async () => {
    await expect(offline(users.cashier, null as unknown as string, 470)).rejects.toThrow(
      /CLIENT_REF_REQUIRED/,
    )
    await expect(offline('anon', '0b9c2f7e-3c1d-4b8a-9a55-6f0d3e7c1a04', 470)).rejects.toThrow(
      /permission denied/,
    )
  })
})

describe('AI bilan suhbat', () => {
  interface ChatContext {
    branch_id: string
    branch: string
    role: string
    can: { sale: boolean; income: boolean; expense: boolean; data: boolean }
    fuels: { id: string; price: number }[]
    categories: { id: string; type: string }[]
    my_today: { sales: number; amount: number }
    station: { today: unknown; last_7_days: unknown[] } | null
    history: { q: string; a: string }[]
  }
  const context = (actor: Actor, message = 'Salom') =>
    one<ChatContext>(actor, 'select public.ai_chat_context($1) as v', [message])
  const save = (actor: Actor, message: string, reply: string) =>
    one<string>(actor, "select public.ai_chat_save($1, $2, 'uz', 'claude-opus-5-5') as v", [
      message,
      reply,
    ])

  it('kassir — narxlar va oʻz sotuvlari; shoxobcha raqamlari berilmaydi', async () => {
    const ctx = await context(users.cashier)
    expect(ctx.branch_id).toBe(mainId)
    expect(ctx.role).toBe('cashier')
    expect(ctx.can).toEqual({ sale: true, income: true, expense: true, data: false })
    expect(ctx.station).toBeNull()
    expect(ctx.fuels.map((fuel) => fuel.id)).toContain(fuelMain)
    expect(ctx.fuels.map((fuel) => fuel.id)).not.toContain(fuelOther)
    expect(Number(ctx.fuels.find((fuel) => fuel.id === fuelMain)?.price)).toBe(4500)
    expect(ctx.categories.length).toBeGreaterThan(0)
    // Kassir bugun shu shoxobchada yozgan sotuvlar (oldingi testlardagi; bekor qilinganlari va
    // yoqilgʻisiz mashina yozuvlari sanalmaydi)
    const mine = await one<{ sales: number; amount: string }>(
      users.cashier,
      `select jsonb_build_object('sales', count(distinct v.id), 'amount', sum(t.amount)) as v
       from public.vehicles v join public.fuel_transactions t on t.vehicle_id = v.id
       where v.created_by = auth.uid()
         and v.recorded_at >= private.tashkent_day_start(private.tashkent_date(now()))`,
    )
    expect(mine.sales).toBeGreaterThan(3)
    expect(ctx.my_today.sales).toBe(mine.sales)
    expect(Number(ctx.my_today.amount)).toBe(Number(mine.amount))
  })

  it('ega — shoxobcha raqamlari ham beriladi', async () => {
    const ctx = await context(users.owner)
    expect(ctx.can.data).toBe(true)
    expect(ctx.station?.today).toBeTruthy()
    expect(ctx.station?.last_7_days).toHaveLength(7)
  })

  it('suhbat shu shoxobchaniki va oʻziniki: boshqasiga aralashmaydi', async () => {
    await save(users.cashier, 'Bugun nechta sotdim?', 'Bugun 3 ta sotuv.')
    await save(users.cashier2, 'Sergelida qancha?', 'Bilmayman.')
    expect((await context(users.cashier)).history.map((item) => item.q)).toEqual([
      'Bugun nechta sotdim?',
    ])
    expect((await context(users.cashier2)).history.map((item) => item.q)).toEqual([
      'Sergelida qancha?',
    ])
    expect((await context(users.cashier2)).fuels.map((fuel) => fuel.id)).toEqual([fuelOther])
    // Ega — oʻz suhbati (kassirniki emas)
    expect((await context(users.owner)).history).toEqual([])
  })

  it('mijoz va tizimga kirmagan odam foydalana olmaydi; xabar 2–1000 belgi', async () => {
    const customer = await createCustomerUser(db, 'mijoz@example.com', { full_name: 'Ali' })
    await expect(context(customer)).rejects.toThrow(/FORBIDDEN/)
    await expect(save(customer, 'Salom', 'Javob')).rejects.toThrow(/FORBIDDEN/)
    await expect(context('anon')).rejects.toThrow(/permission denied/)
    await expect(context(users.cashier, 'x')).rejects.toThrow(/AI_QUESTION_INVALID/)
  })

  it('kuniga 60 ta xabar', async () => {
    await db.query(
      `insert into data.ai_questions (branch_id, user_id, question, answer)
       select $2, $1, 'Savol ' || n, 'Javob' from generate_series(1, 59) n`,
      [users.cashier, mainId],
    )
    await expect(context(users.cashier)).rejects.toThrow(/AI_ASK_LIMIT/)
  })
})

describe('muhr', () => {
  it('kamera qoʻygan raqamlar muhrni buzmaydi', async () => {
    const seal = await one<{
      chain_ok: boolean
      changed: { count: number }
      missing: { count: number }
    }>(users.owner, 'select public.seal_check() as v')
    expect(seal.chain_ok).toBe(true)
    expect(seal.changed.count).toBe(0)
    expect(seal.missing.count).toBe(0)
  })
})
