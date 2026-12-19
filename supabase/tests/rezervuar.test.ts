import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { handleAi, type TankAnswer, tankReport } from '../../api/ai.ts'
import { GET, handleIngest, MAX_BODY_BYTES } from '../../api/rezervuar.ts'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * J-bosqich: rezervuarlar.
 *   - rezervuarni ega sozlaydi, kassir o'lchov va qabul kiritadi;
 *   - daraja yoki bosimdan hajm rezervuar shakliga qarab hisoblanadi;
 *   - sensor kalit bilan ma'lumot yuboradi, yoqilg'i qabuli o'zi topiladi;
 *   - tekshiruvlar panelda ham, AI nazoratda ham bir xil;
 *   - boshqa shoxobcha hech narsa ko'rmaydi.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

interface Check {
  code: string
  status: 'ok' | 'warn' | 'critical' | 'unknown'
  params: Record<string, unknown>
}
interface Overview {
  fuels: Record<string, unknown>[]
  tanks: {
    id: string
    name: string
    key_hint: string | null
    state: Record<string, unknown>
    checks: Check[]
  }[]
  refills: { id: string; status: string; quantity: number }[]
  alerts: { kind: string; params: Record<string, unknown> }[]
  report: { content: { status: string } } | null
}

let db: PGlite
const users = { admin: '', owner: '', cashier: '', operator: '', accountant: '' }
let petrolId = ''
let propaneId = ''
let methaneId = ''
let tankId = ''
let propaneTankId = ''
let gasTankId = ''
let key = ''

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

/** Sinov ma'lumotini tozalash: yozuv o'chirilmaydi, sabab bilan bekor qilinadi (M bosqich) */
async function purge(sql: string, params: unknown[] = []) {
  await db.exec('begin')
  try {
    await db.query("select set_config('app.void_reason', 'Sinov tozalash', true)")
    await db.query(sql, params)
    await db.exec('commit')
  } catch (error) {
    await db.exec('rollback')
    throw error
  }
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

/** Hozirdan necha daqiqa oldin (ISO) */
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

const ingest = (body: unknown, withKey = key) =>
  one<{ saved: number; duplicates: number }>(
    'anon',
    'select public.tank_ingest($1, $2::jsonb) as v',
    [withKey, JSON.stringify(body)],
  )

const overview = (actor: Actor = users.owner) =>
  one<Overview>(actor, 'select public.tank_overview() as v')

async function checkOf(tank: string, code: string): Promise<Check | undefined> {
  const data = await overview()
  return data.tanks.find((item) => item.id === tank)?.checks.find((item) => item.code === code)
}

async function openAlerts(): Promise<string[]> {
  const result = await db.query<{ kind: string }>(
    'select kind from public.ai_alerts where resolved_at is null order by kind',
  )
  return result.rows.map((row) => row.kind)
}

async function fuel(kind: string, name: string, unit: string, capacity: number | null = null) {
  return raw<string>(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit, tank_capacity)
     values ($1::public.fuel_kind, $2, $2, $3::public.fuel_unit, 10000, $4) returning id as v`,
    [kind, name, unit, capacity],
  )
}

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.operator = await makeStaff('operator@example.com', 'operator')
  users.accountant = await makeStaff('buxgalter@example.com', 'accountant')
  petrolId = await fuel('petrol', 'AI-92', 'l', 5000)
  propaneId = await fuel('propane', 'Propan', 'l')
  methaneId = await fuel('methane', 'Metan', 'm3')
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('Rezervuarni sozlash', () => {
  const add = `insert into public.fuel_tanks
      (name, fuel_category_id, shape, capacity, height_mm, length_mm, pressure_min, pressure_max)
    values ($1, $2, $3, $4, $5, $6, $7, $8) returning id as v`

  it("ega qo'shadi, kassir va operator qo'sha olmaydi", async () => {
    tankId = await one(users.owner, add, [
      ' AI-92 №1 ',
      petrolId,
      'horizontal',
      20000,
      2000,
      6400,
      null,
      null,
    ])
    propaneTankId = await one(users.owner, add, [
      'Propan',
      propaneId,
      'horizontal',
      10000,
      1600,
      5000,
      2,
      16,
    ])
    gasTankId = await one(users.owner, add, [
      'Metan ballonlari',
      methaneId,
      'cascade',
      2000,
      null,
      null,
      100,
      250,
    ])
    expect(await raw('select name as v from public.fuel_tanks where id = $1', [tankId])).toBe(
      'AI-92 №1',
    )
    for (const user of [users.cashier, users.operator]) {
      await expect(
        one(user, add, ['X', petrolId, 'vertical', 1000, 1000, null, null, null]),
      ).rejects.toThrow(/row-level security/)
    }
    await expect(
      one(users.owner, add, ['AI-92 №1', petrolId, 'vertical', 1000, 1000, null, null, null]),
    ).rejects.toThrow(/fuel_tanks_name_key/)
    // Gaz ballonlarida hajm bosimdan hisoblanadi — eng katta bosimsiz bo'lmaydi
    await expect(
      one(users.owner, add, ['Gaz 2', methaneId, 'cascade', 1000, null, null, null, null]),
    ).rejects.toThrow(/fuel_tanks_cascade_check/)
  })

  it("yoqilg'i turining sig'imi rezervuarlar yig'indisiga teng", async () => {
    const capacity = async () =>
      Number(
        await raw<string>('select tank_capacity as v from public.fuel_categories where id = $1', [
          petrolId,
        ]),
      )
    expect(await capacity()).toBe(20000)
    const second = await one<string>(users.owner, add, [
      'AI-92 №2',
      petrolId,
      'vertical',
      5000,
      2500,
      null,
      null,
      null,
    ])
    expect(await capacity()).toBe(25000)
    // Qo'lda boshqa son yozilsa ham, rezervuarlardagi haqiqiy sig'im qoladi
    await rows(users.owner, 'update public.fuel_categories set tank_capacity = 1 where id = $1', [
      petrolId,
    ])
    expect(await capacity()).toBe(25000)
    await rows(users.owner, 'delete from public.fuel_tanks where id = $1', [second])
    expect(await capacity()).toBe(20000)
  })
})

describe("O'lchovlar", () => {
  const measure = `insert into public.tank_readings
      (tank_id, level_mm, pressure, temperature, volume, water_mm)
    values ($1, $2, $3, $4, $5, $6) returning volume::float8 as v`

  it('daraja va bosimdan hajm hisoblanadi', async () => {
    // Yotiq silindr: yarim daraja — yarim hajm, chorak daraja — 19.55%
    expect(await one(users.cashier, measure, [tankId, 1000, null, 14, null, null])).toBe(10000)
    expect(
      await one<number>(users.cashier, measure, [tankId, 500, null, null, null, null]),
    ).toBeCloseTo(3910, 0)
    // Gaz ballonlari: 15 °C da bosim yarmi — hajm yarmi
    expect(await one(users.cashier, measure, [gasTankId, null, 125, 15, null, null])).toBe(1000)
    // Aniq hajm berilsa — o'sha yoziladi
    expect(await one(users.cashier, measure, [tankId, null, null, null, 12345, 5])).toBe(12345)
    expect(Number(await raw(`select private.tank_fraction('sphere', 0.25) as v`))).toBe(0.15625)
    expect(Number(await raw(`select private.tank_fraction('vertical', 0.25) as v`))).toBe(0.25)
  })

  it("xato o'lchov rad etiladi; buxgalter kirita olmaydi", async () => {
    const attempt = (actor: Actor, ...values: (number | null)[]) =>
      one(actor, measure, [tankId, ...values])
    await expect(attempt(users.cashier, 2500, null, null, null, null)).rejects.toThrow(
      /TANK_LEVEL_TOO_HIGH/,
    )
    await expect(attempt(users.cashier, null, null, null, 30000, null)).rejects.toThrow(
      /TANK_OVER_CAPACITY/,
    )
    await expect(attempt(users.cashier, null, null, null, null, null)).rejects.toThrow(
      /tank_readings_not_empty/,
    )
    await expect(
      rows(
        users.cashier,
        `insert into public.tank_readings (tank_id, volume, recorded_at)
         values ($1, 5, now() + interval '1 hour')`,
        [tankId],
      ),
    ).rejects.toThrow(/TIME_IN_FUTURE/)
    await expect(attempt(users.accountant, 100, null, null, null, null)).rejects.toThrow(
      /row-level security/,
    )
  })

  it("odam sensor yozuvini soxtalashtira olmaydi va o'lchovni o'zgartira olmaydi", async () => {
    const source = await one(
      users.cashier,
      `insert into public.tank_readings (tank_id, volume, source, device_ref)
       values ($1, 12000, 'device', 'x') returning source as v`,
      [tankId],
    )
    expect(source).toBe('manual')
    await expect(
      rows(users.owner, 'update public.tank_readings set volume = 1 where tank_id = $1', [tankId]),
    ).rejects.toThrow(/permission denied/)
    // Kassir o'zi hozir kiritganini sabab bilan bekor qiladi, operator birovnikini — yo'q
    const target = await raw<string>(
      'select id as v from public.tank_readings where tank_id = $1 and volume = 12000',
      [tankId],
    )
    const remove = "select public.void_record('tank_readings', $1, 'Xato oʻlchov')"
    await expect(rows(users.operator, remove, [target])).rejects.toThrow(/NOT_FOUND/)
    await rows(users.cashier, remove, [target])
    expect(
      await raw('select count(*)::int as v from public.tank_readings where id = $1', [target]),
    ).toBe(0)
  })
})

describe('Sensor', () => {
  it('kalitni faqat admin yaratadi va faqat admin koʻradi', async () => {
    const issue = 'select public.tank_key_issue($1) as v'
    await expect(one(users.owner, issue, [tankId])).rejects.toThrow(/ONLY_ADMIN/)
    key = await one(users.admin, issue, [tankId])
    expect(key).toMatch(/^zr_[0-9a-f]{64}$/)
    const hint = async (actor: Actor) =>
      (await overview(actor)).tanks.find((item) => item.id === tankId)?.key_hint
    expect(await hint(users.admin)).toBe(`zr_…${key.slice(-4)}`)
    expect(await hint(users.owner)).toBeNull()
    await expect(rows(users.admin, 'select * from private.tank_device_keys')).rejects.toThrow(
      /permission denied/,
    )
  })

  it("noto'g'ri kalit va xato ma'lumot rad etiladi", async () => {
    await expect(ingest({ volume: 1 }, `zr_${'0'.repeat(64)}`)).rejects.toThrow(/TANK_KEY_INVALID/)
    await expect(ingest([])).rejects.toThrow(/READINGS_EMPTY/)
    await expect(ingest([{ volume: 100 }, { level: 'x' }])).rejects.toThrow(/READING_INVALID 2/)
    await expect(ingest([{ note: 'x' }])).rejects.toThrow(/READING_INVALID 1/)
    await expect(ingest([{ level: 9000 }])).rejects.toThrow(/READING_INVALID 1/)
    await expect(ingest(Array.from({ length: 201 }, () => ({ volume: 1 })))).rejects.toThrow(
      /TOO_MANY/,
    )
  })

  it('yoqilgʻi quyilganini oʻzi topadi; xodim tasdiqlaydi', async () => {
    await purge('delete from data.tank_readings where tank_id = $1', [tankId])
    // 2 soat oldin: 6000 l, 20 daqiqada 14 000 l gacha to'ldi, keyin sekin kamaydi
    const result = await ingest([
      { time: ago(130), volume: 6050, temperature: 12, id: 'a1' },
      { time: ago(120), volume: 6000, id: 'a2' },
      { time: ago(112), volume: 9000, id: 'a3' },
      { time: ago(106), volume: 12000, id: 'a4' },
      { time: ago(100), volume: 14000, id: 'a5' },
      { time: ago(95), volume: 13990, id: 'a6' },
    ])
    expect(result).toMatchObject({ saved: 6, duplicates: 0 })
    expect((await overview()).refills).toMatchObject([{ status: 'filling', quantity: 8000 }])
    // Takror yuborilsa — hech narsa o'zgarmaydi; 10 daqiqa o'smasa — tugagan
    expect(await ingest([{ time: ago(95), volume: 13990, id: 'a6' }])).toMatchObject({
      duplicates: 1,
    })
    await ingest([{ time: ago(80), volume: 13900, id: 'a7' }])
    const [refill] = (await overview()).refills
    expect(refill).toMatchObject({ status: 'pending', quantity: 8000 })

    const accept = `insert into public.fuel_deliveries
        (fuel_category_id, quantity, refill_id, document_quantity)
      values ($1, 8000, $2, 8200) returning tank_id, entry_method, volume_before::float8`
    expect(await rows(users.cashier, accept, [petrolId, refill?.id])).toEqual([
      { tank_id: tankId, entry_method: 'sensor', volume_before: 6000 },
    ])
    expect((await overview()).refills).toHaveLength(0)
    await expect(rows(users.cashier, accept, [petrolId, refill?.id])).rejects.toThrow(
      /REFILL_NOT_PENDING/,
    )
    // Qabul bekor qilinsa — yana tasdiq kutadi; "bu qabul emas" deb yopish mumkin
    await rows(
      users.owner,
      "select public.void_record('fuel_deliveries', d.id, 'Xato qabul') from public.fuel_deliveries d where d.refill_id = $1",
      [refill?.id],
    )
    expect((await overview()).refills).toMatchObject([{ status: 'pending' }])
    const dismiss = 'select public.tank_refill_dismiss($1)'
    await expect(rows(users.accountant, dismiss, [refill?.id])).rejects.toThrow(/FORBIDDEN/)
    await rows(users.cashier, dismiss, [refill?.id])
    expect((await overview()).refills).toHaveLength(0)
  })

  it('qoʻlda yozilgan qabul va sensor topgani ikki marta hisoblanmaydi', async () => {
    await ingest([
      { time: ago(70), volume: 13000, id: 'b1' },
      { time: ago(65), volume: 15000, id: 'b2' },
    ])
    // Quyish tugamasdan kassir qo'lda yozdi — sensor tugaganini aytganda bittaga bog'lanadi
    await rows(
      users.cashier,
      `insert into public.fuel_deliveries (fuel_category_id, quantity, delivered_at)
       values ($1, 2050, $2)`,
      [petrolId, ago(66)],
    )
    await ingest([{ time: ago(50), volume: 14900, id: 'b3' }])
    const linked = await db.query(
      `select d.quantity::float8 as quantity, r.status
       from public.fuel_deliveries d join public.tank_refills r on r.id = d.refill_id`,
    )
    expect(linked.rows).toEqual([{ quantity: 2050, status: 'accepted' }])
    expect((await overview()).refills).toHaveLength(0)
  })

  it('"avtomatik yozish" yoqilgan boʻlsa, qabul oʻzi yoziladi', async () => {
    const setAuto = 'update public.fuel_tanks set auto_delivery = $2 where id = $1'
    await rows(users.owner, setAuto, [tankId, true])
    await ingest([
      { time: ago(40), volume: 14800, id: 'c1' },
      { time: ago(35), volume: 17800, id: 'c2' },
    ])
    // Sensor shundan keyin jim qoldi — muntazam tekshiruv yopadi
    await db.query('select private.ai_run_checks()')
    const auto = await db.query(
      `select quantity::float8 as quantity, created_by from public.fuel_deliveries
       where entry_method = 'sensor'`,
    )
    expect(auto.rows).toEqual([{ quantity: 3000, created_by: null }])
    await rows(users.owner, setAuto, [tankId, false])
  })

  it('/api/rezervuar sensor soʻrovini bazaga uzatadi', async () => {
    const env = {
      VITE_SUPABASE_URL: 'https://demo.supabase.co/',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    }
    const urls: string[] = []
    const fakeFetch = async (url: string, init: RequestInit): Promise<Response> => {
      urls.push(url)
      const body = JSON.parse(String(init.body)) as { p_key: string; p_readings: unknown }
      try {
        return new Response(JSON.stringify(await ingest(body.p_readings, body.p_key)))
      } catch (error) {
        return new Response(JSON.stringify({ message: (error as Error).message }), { status: 400 })
      }
    }
    const post = (
      body: string,
      headers: Record<string, string> = { authorization: `Bearer ${key}` },
    ) =>
      handleIngest(
        new Request('https://x.test/api/rezervuar', { method: 'POST', headers, body }),
        env,
        fakeFetch,
      )

    const ok = await post(JSON.stringify({ level: 1500, temperature: 11, id: 'api-1' }))
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({
      ok: true,
      tank: 'AI-92 №1',
      received: 1,
      saved: 1,
      duplicates: 0,
    })
    expect(urls[0]).toBe('https://demo.supabase.co/rest/v1/rpc/tank_ingest')
    expect((await post('{"level":1500}', { 'x-rezervuar-key': key })).status).toBe(200)
    expect((await post('{"level":1}', {})).status).toBe(401)
    // Kolonka kaliti rezervuarga to'g'ri kelmaydi
    const pumpKey = { authorization: `Bearer zk_${'0'.repeat(64)}` }
    expect((await post('{"level":1}', pumpKey)).status).toBe(401)
    expect(urls).toHaveLength(2)
    const invalid = await post('[{"level":1500},{"pressure":900}]')
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toMatchObject({ error: 'READING_INVALID', index: 2 })
    expect((await post('x'.repeat(MAX_BODY_BYTES + 1))).status).toBe(413)
    expect(await GET().text()).not.toMatch(/sb_|zr_[0-9a-f]{8}/)
  })
})

describe("Yoqilg'i qabuli", () => {
  it("bitta rezervuar bo'lsa o'zi tanlanadi; boshqa yoqilg'i rezervuari rad etiladi", async () => {
    const tank = await one(
      users.cashier,
      `insert into public.fuel_deliveries (fuel_category_id, quantity)
       values ($1, 1000) returning tank_id as v`,
      [propaneId],
    )
    expect(tank).toBe(propaneTankId)
    await expect(
      rows(
        users.cashier,
        `insert into public.fuel_deliveries (fuel_category_id, quantity, tank_id)
         values ($1, 10, $2)`,
        [petrolId, propaneTankId],
      ),
    ).rejects.toThrow(/TANK_FUEL_MISMATCH/)
    await expect(
      rows(
        users.cashier,
        `insert into public.fuel_deliveries
           (fuel_category_id, quantity, entry_method, volume_before, volume_after)
         values ($1, 10, 'levels', 500, 400)`,
        [propaneId],
      ),
    ).rejects.toThrow(/DELIVERY_LEVELS_INVALID/)
    // Kassir qabulni o'zgartira va o'chira olmaydi
    expect(
      await rows(users.cashier, 'update public.fuel_deliveries set quantity = 1 returning id'),
    ).toHaveLength(0)
    expect(
      await rows(users.cashier, 'delete from public.fuel_deliveries returning id'),
    ).toHaveLength(0)
  })
})

describe('Tekshiruvlar va AI nazorat', () => {
  const reading = (tank: string, values: Record<string, number | string>) => {
    const keys = Object.keys(values)
    return db.query(
      `insert into data.tank_readings (branch_id, tank_id, ${keys.join(', ')})
       select branch_id, id, ${keys.map((_, index) => `$${index + 2}`).join(', ')}
       from data.fuel_tanks where id = $1`,
      [tank, ...Object.values(values)],
    )
  }
  const problems = [
    'tank_low',
    'tank_pressure',
    'tank_temperature',
    'tank_water',
    'tank_inspection',
  ]

  it('daraja, bosim, suv, harorat va koʻrik — panelda va AI nazoratda bir xil', async () => {
    const inspection = `update public.fuel_tanks set inspection_due = current_date + $2::int where id = $1`
    await reading(propaneTankId, { volume: 500, pressure: 17, temperature: 47, water_mm: 35 })
    await rows(users.owner, inspection, [propaneTankId, -5])
    expect(await checkOf(propaneTankId, 'level')).toMatchObject({
      status: 'critical',
      params: { percent: 5, side: 'low' },
    })
    expect(await checkOf(propaneTankId, 'pressure')).toMatchObject({
      status: 'critical',
      params: { side: 'high' },
    })
    expect(await checkOf(propaneTankId, 'temperature')).toMatchObject({ status: 'warn' })
    expect(await checkOf(propaneTankId, 'water')).toMatchObject({ status: 'warn' })
    expect(await checkOf(propaneTankId, 'inspection')).toMatchObject({ status: 'critical' })
    expect(await checkOf(tankId, 'pressure')).toMatchObject({ status: 'unknown' })

    await rows(users.cashier, 'select public.tank_check_now()')
    expect(await openAlerts()).toEqual(expect.arrayContaining(problems))
    expect((await overview(users.cashier)).alerts.length).toBeGreaterThan(4)

    // Muammo tuzatilsa — ogohlantirish o'zi yopiladi
    await reading(propaneTankId, {
      volume: 6000,
      pressure: 8,
      temperature: 15,
      water_mm: 0,
      recorded_at: ago(-1),
    })
    await rows(users.owner, inspection, [propaneTankId, 90])
    await rows(users.owner, 'select public.tank_check_now()')
    const after = await openAlerts()
    expect(problems.filter((kind) => after.includes(kind))).toEqual([])
  })

  it('kechagi balansda yoʻqolgan yoqilgʻi va kam kelgan qabul topiladi', async () => {
    const dayStart = await raw<Date | string>(
      'select private.tashkent_day_start(private.tashkent_date(now())) as v',
    )
    const at = (hours: number) =>
      new Date(new Date(dayStart).getTime() + hours * 3_600_000).toISOString()
    await purge('delete from data.tank_readings where tank_id = $1', [propaneTankId])
    await purge('delete from data.fuel_deliveries where fuel_category_id = $1', [propaneId])
    await reading(propaneTankId, { volume: 5000, recorded_at: at(-24) })
    await reading(propaneTankId, { volume: 5500, recorded_at: at(-0.01) })
    await db.query(
      `insert into public.fuel_deliveries (fuel_category_id, quantity, document_quantity, delivered_at)
       values ($1, 2000, 2100, $2)`,
      [propaneId, at(-12)],
    )
    await db.query(
      `insert into public.fuel_transactions
         (fuel_category_id, quantity, unit_price, amount, payment_method, sold_at)
       values ($1, 1000, 10000, 10000000, 'cash', $2)`,
      [propaneId, at(-6)],
    )
    // 5000 + 2000 − 1000 = 6000 bo'lishi kerak edi, o'lchov 5500
    expect(await checkOf(propaneTankId, 'balance')).toMatchObject({
      status: 'critical',
      params: { expected: 6000, measured: 5500, diff: -500 },
    })
    await rows(users.owner, 'select public.tank_check_now()')
    expect(await openAlerts()).toEqual(expect.arrayContaining(['tank_loss', 'delivery_short']))
  })

  it('sensor jim qolsa — aytiladi', async () => {
    await db.query(`update private.tank_device_keys set last_seen_at = now() - interval '4 hours'`)
    expect(await checkOf(tankId, 'data')).toMatchObject({
      status: 'critical',
      params: { mode: 'device' },
    })
    await rows(users.owner, 'select public.tank_check_now()')
    expect(await openAlerts()).toContain('tank_silent')
  })

  it('tarix grafik uchun siqiladi', async () => {
    const history = await rows(users.operator, 'select * from public.tank_history($1, $2, now())', [
      tankId,
      ago(200),
    ])
    expect(history.length).toBeGreaterThan(5)
    expect(history.length).toBeLessThanOrEqual(161)
  })

  it('/api/ai?task=tanks: Claude hisoboti saqlanadi va panelda koʻrinadi (soxta Claude)', async () => {
    const two = (uz: string, ru: string) => ({ uz, ru })
    const answer: TankAnswer = {
      title: two('Suvni chiqaring', 'Слейте воду'),
      summary: two('Umuman yaxshi.', 'В целом хорошо.'),
      findings: [
        { status: 'ok', title: two('Propan', 'Пропан'), text: two('Normada.', 'В норме.') },
        { status: 'warn', title: two('AI-92', 'АИ-92'), text: two('Tubida suv.', 'Вода на дне.') },
      ],
      actions: [two('Suvni chiqarib tashlang', 'Слейте воду')],
    }
    const seen: unknown[] = []
    const writer = {
      model: 'claude-opus-5-5',
      payroll: async () => Promise.reject(new Error('not used')),
      explain: async () => [],
      summarize: async () => Promise.reject(new Error('not used')),
      answer: async () => Promise.reject(new Error('not used')),
      chat: async () => Promise.reject(new Error('not used')),
      tanks: async (context: unknown) => {
        seen.push(context)
        return answer
      },
      shift: async () => {
        throw new Error('not used')
      },
      receipt: async () => {
        throw new Error('not used')
      },
      slip: async () => {
        throw new Error('not used')
      },
    }
    const tokens: Record<string, Actor> = {
      'token-cashier-xxxxxxxxxxxxxx': users.cashier,
      'token-accountant-xxxxxxxxxxx': users.accountant,
    }
    const fakeFetch = async (url: string, init: RequestInit): Promise<Response> => {
      const bearer = String((init.headers as Record<string, string>).Authorization).slice(7)
      const actor = tokens[bearer] ?? 'anon'
      const args = JSON.parse(String(init.body)) as { p_content?: unknown; p_model?: string }
      try {
        const value = url.endsWith('/tank_ai_save')
          ? await one(actor, 'select public.tank_ai_save($1::jsonb, $2) as v', [
              JSON.stringify(args.p_content),
              args.p_model,
            ])
          : await one(actor, 'select public.tank_ai_context() as v')
        return new Response(JSON.stringify(value), { status: 200 })
      } catch (error) {
        return new Response(JSON.stringify({ message: String(error) }), { status: 400 })
      }
    }
    const call = (headers: Record<string, string>, withAi: typeof writer | null = writer) =>
      handleAi(
        new Request('https://perol-station.test/api/ai?task=tanks', { method: 'POST', headers }),
        { VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_pub_x' },
        { fetch: fakeFetch, writer: withAi },
      )
    const cashier = { authorization: 'Bearer token-cashier-xxxxxxxxxxxxxx' }

    // Kalitsiz, baza kaliti bilan yoki AI ulanmagan boʻlsa — Claude chaqirilmaydi
    expect((await call({})).status).toBe(401)
    expect((await call({ 'x-ai-secret': 'a'.repeat(64) })).status).toBe(400)
    expect(await (await call(cashier, null)).json()).toMatchObject({ error: 'AI_NOT_CONFIGURED' })
    expect(seen).toHaveLength(0)

    const response = await call(cashier)
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ ok: true, status: 'warn' })
    expect(seen[0]).toMatchObject({ state: { tanks: expect.any(Array) } })
    const report = (await overview()).report as { content: unknown } | null
    expect(report?.content).toEqual(tankReport(answer))
    expect(report?.content).toMatchObject({
      status: 'warn',
      ru: { findings: [{ status: 'ok' }, { status: 'warn', title: 'АИ-92' }] },
    })

    // Claude javob bermasa — hisobot yozilmaydi
    const broken = { ...writer, tanks: async () => Promise.reject(new Error('AI_REFUSED')) }
    const failed = await call(cashier, broken)
    expect(failed.status).toBe(502)
    expect(await failed.json()).toEqual({ ok: false, error: 'AI_REFUSED' })
    await db.query('delete from data.ai_tank_reports')
  })

  it('Juda uzun AI javobi ham bazaga sigʻadi', async () => {
    const long = { uz: 'oʻ'.repeat(5000), ru: 'ж'.repeat(5000) }
    const content = tankReport({
      title: long,
      summary: long,
      findings: Array.from({ length: 30 }, () => ({
        status: 'critical' as const,
        title: long,
        text: long,
      })),
      actions: Array.from({ length: 30 }, () => long),
    })
    expect(content.status).toBe('critical')
    await rows(users.cashier, 'select public.tank_ai_save($1::jsonb, $2)', [
      JSON.stringify(content),
      'model',
    ])
    await db.query('delete from data.ai_tank_reports')
  })

  it('AI hisoboti: maʼlumot, kunlik chegara va saqlash', async () => {
    const context = await one<Record<string, unknown>>(
      users.cashier,
      'select public.tank_ai_context() as v',
    )
    expect(Object.keys(context)).toEqual(
      expect.arrayContaining([
        'state',
        'balance_last_7_days',
        'deliveries_last_14_days',
        'open_alerts',
      ]),
    )
    expect(JSON.stringify(context)).not.toMatch(/@example|supplier/)
    const content = JSON.stringify({ status: 'warn', uz: { title: 'x' }, ru: { title: 'x' } })
    const save = () =>
      rows(users.cashier, 'select public.tank_ai_save($1::jsonb, $2)', [content, 'model'])
    await save()
    expect((await overview()).report).toMatchObject({ content: { status: 'warn' } })
    for (let index = 0; index < 9; index += 1) await save()
    await expect(save()).rejects.toThrow(/AI_TANK_LIMIT/)
    await expect(rows(users.cashier, 'select public.tank_ai_context()')).rejects.toThrow(
      /AI_TANK_LIMIT/,
    )
  })

  it('AI kun xulosasiga ham rezervuarlar tushadi', async () => {
    const secret = await raw<string>('select tick_secret as v from private.ai_config')
    const branch = await raw<string>('select id as v from public.branches where is_main')
    const snapshot = await one<{ tanks: { tanks: unknown[] } }>(
      'anon',
      'select public.ai_snapshot($1, current_date, $2) as v',
      [secret, branch],
    )
    expect(snapshot.tanks.tanks).toHaveLength(3)
  })
})

describe('Sahifadagi hisob bazadagi bilan bir xil', () => {
  interface Size {
    shape: string
    capacity: number
    heightMm: number | null
    pressureMax: number | null
  }
  interface Geometry {
    fillFraction: (shape: string, level: number) => number
    volumeFromLevel: (tank: Size, levelMm: number) => number | null
    volumeFromPressure: (tank: Size, pressure: number, temperature: number | null) => number | null
  }
  // Sayt kodi boshqa tsconfig'da — shuning uchun manzil orqali yuklanadi
  const file = new URL('../../src/features/rezervuar/geometry.ts', import.meta.url).href
  let geometry: Geometry
  beforeAll(async () => {
    geometry = (await import(/* @vite-ignore */ file)) as Geometry
  })

  it('daraja → hajm', async () => {
    for (const shape of ['horizontal', 'vertical', 'rect', 'sphere']) {
      for (const level of [0, 0.07, 0.25, 0.5, 0.81, 1]) {
        const value = await raw<string>('select private.tank_fraction($1, $2) as v', [shape, level])
        expect(geometry.fillFraction(shape, level)).toBeCloseTo(Number(value), 5)
      }
    }
    const tank = {
      shape: 'horizontal',
      capacity: 20_000,
      heightMm: 2_000,
      pressureMax: null,
    } as const
    const volume = await raw<string>(
      "select private.tank_volume('horizontal', 20000, 2000, null, 1234, null, null) as v",
    )
    expect(geometry.volumeFromLevel(tank, 1234)).toBeCloseTo(Number(volume), 1)
  })

  it('bosim → hajm', async () => {
    const tank = { shape: 'cascade', capacity: 2_400, heightMm: null, pressureMax: 250 } as const
    for (const temperature of [-15, 0, 15, 38, null]) {
      const volume = await raw<string>(
        "select private.tank_volume('cascade', 2400, null, 250, null, 187.5, $1) as v",
        [temperature],
      )
      expect(geometry.volumeFromPressure(tank, 187.5, temperature)).toBeCloseTo(Number(volume), 1)
    }
  })
})

describe('Kassa: kolonka qurilmasidan avtomatik olish', () => {
  it('oxirgi hisoblagich va oxirgi kiritishdan beri quyilgan hajm', async () => {
    const pump = await raw<string>(
      `insert into public.pumps (name, fuel_category_id) values ('1-kolonka', $1) returning id as v`,
      [methaneId],
    )
    const pumpKey = await one<string>(users.admin, 'select public.pump_key_issue($1) as v', [pump])
    await one('anon', 'select public.pump_ingest($1, $2::jsonb) as v', [
      pumpKey,
      JSON.stringify([
        { time: ago(0.2), volume: 10, meter: 5010 },
        { time: ago(0.1), volume: 15.5, meter: 5025.5 },
      ]),
    ])
    const meters = await one<Record<string, unknown>[]>(
      users.cashier,
      'select public.pump_meters() as v',
    )
    expect(meters).toMatchObject([{ pump_id: pump, meter: 5025.5, volume: 25.5 }])
    await expect(one(users.operator, 'select public.pump_meters() as v')).rejects.toThrow(
      /FORBIDDEN/,
    )
  })
})

describe('Boshqa shoxobcha', () => {
  it("rezervuar va o'lchovlarni ko'rmaydi, o'ziniki bo'lmaganiga yoza olmaydi", async () => {
    const other = await raw<string>(
      `insert into public.branches (name_uz, name_ru, address_uz, address_ru)
       values ('Ikkinchi', 'Второй', 'x', 'x') returning id as v`,
    )
    const stranger = await makeStaff('begona@example.com', 'manager')
    await rows(users.admin, 'select public.admin_set_user_branches($1, $2)', [stranger, [other]])
    const data = await overview(stranger)
    expect(data.tanks).toEqual([])
    expect(data.refills).toEqual([])
    expect(data.alerts).toEqual([])
    expect(await rows(stranger, 'select * from public.tank_readings')).toHaveLength(0)
    await expect(
      rows(stranger, 'insert into public.tank_readings (tank_id, volume) values ($1, 1)', [tankId]),
    ).rejects.toThrow(/TANK_NOT_FOUND/)
    await expect(
      rows(
        stranger,
        `insert into public.fuel_tanks (name, fuel_category_id, capacity) values ('X', $1, 10)`,
        [petrolId],
      ),
    ).rejects.toThrow(/FUEL_NOT_FOUND/)
  })
})
