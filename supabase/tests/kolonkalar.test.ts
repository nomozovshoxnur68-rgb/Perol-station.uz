import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { GET, handleIngest, MAX_BODY_BYTES } from '../../api/kolonka.ts'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * F-bosqich:
 *   - admin bo'limlarini boshqa xodimga berish ("Admin panelda" belgisi — can_admin);
 *   - Kolonkalar: admin va ega qo'shadi, kassir/ega/operator ko'radi, ma'lumotni faqat
 *     admin biriktirgan odam kiritadi;
 *   - kolonka qurilmasi kalit bilan ma'lumot yuboradi (pump_ingest).
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

let db: PGlite
const users = {
  admin: '',
  owner: '',
  cashier: '',
  cashier2: '',
  operator: '',
  manager: '',
  accountant: '',
}
let methaneId = ''
let pumpId = ''
let branchId = ''
let deviceKey = ''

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
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.cashier2 = await makeStaff('kassir2@example.com', 'cashier')
  users.operator = await makeStaff('operator@example.com', 'operator')
  users.manager = await makeStaff('menejer@example.com', 'manager')
  users.accountant = await makeStaff('buxgalter@example.com', 'accountant')

  const fuel = await db.query<{ id: string }>(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
     values ('methane', 'Metan', 'Метан', 'm3', 4500) returning id`,
  )
  methaneId = fuel.rows[0]?.id ?? ''
  const branch = await db.query<{ id: string }>(
    // Asosiy shoxobcha bazada avtomatik yaratilgan
    `select id from public.branches where is_main`,
  )
  branchId = branch.rows[0]?.id ?? ''
  await db.query(
    `insert into public.branch_fuels (branch_id, kind, name_uz, unit, price, pressure)
     values ($1, 'methane', 'Metan', 'm3', 4500, 200)`,
    [branchId],
  )
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe("admin bo'limlarini boshqa xodimga berish", () => {
  it("my_permissions() har bo'lim uchun 'admin' belgisini qaytaradi", async () => {
    const mine = await one<Record<string, Record<string, boolean>>>(
      users.cashier,
      'select public.my_permissions() as v',
    )
    expect(mine.branches).toEqual({
      view: false,
      create: false,
      edit: false,
      delete: false,
      admin: false,
      all: false,
    })
    expect(mine.kolonka?.view).toBe(true)
    expect(mine.kolonka?.create).toBe(false)
    const admin = await one<Record<string, Record<string, boolean>>>(
      users.admin,
      'select public.my_permissions() as v',
    )
    expect(admin.branches?.admin).toBe(true)
  })

  it("kassir Shoxobchalar bo'limisiz narxni o'zgartira olmaydi", async () => {
    const changed = await rows(
      users.cashier,
      `update public.branch_fuels set price = 4700 where branch_id = $1 returning id`,
      [branchId],
    )
    expect(changed).toHaveLength(0)
  })

  it("admin kassirga Shoxobchalar bo'limini bersa — u admin panelda ko'radi va narxni o'zgartiradi", async () => {
    await queryAs(
      db,
      users.admin,
      `insert into public.user_permissions (user_id, module, can_view, can_edit, can_admin)
       values ($1, 'branches', true, true, true)`,
      [users.cashier],
    )
    const mine = await one<Record<string, Record<string, boolean>>>(
      users.cashier,
      'select public.my_permissions() as v',
    )
    expect(mine.branches).toMatchObject({ view: true, edit: true, admin: true, delete: false })

    const changed = await rows(
      users.cashier,
      `update public.branch_fuels set price = 4700, pressure = 210 where branch_id = $1 returning id`,
      [branchId],
    )
    expect(changed).toHaveLength(1)
    // Boshqa kassirga berilmagan
    const other = await rows(
      users.cashier2,
      `update public.branch_fuels set price = 1 where branch_id = $1 returning id`,
      [branchId],
    )
    expect(other).toHaveLength(0)
    // O'chirish huquqi berilmagan
    const removed = await rows(
      users.cashier,
      'delete from public.branches where id = $1 returning id',
      [branchId],
    )
    expect(removed).toHaveLength(0)
  })

  it("rol bo'yicha ham beriladi: buxgalterga Moliya admin panelda", async () => {
    await queryAs(
      db,
      users.admin,
      `update public.role_permissions set can_admin = true where role = 'accountant' and module = 'finance'`,
    )
    const mine = await one<Record<string, Record<string, boolean>>>(
      users.accountant,
      'select public.my_permissions() as v',
    )
    expect(mine.finance?.admin).toBe(true)
    expect(mine.cash?.admin).toBe(false)
  })

  it("admin panelda sahifasi yo'q bo'limga yoki ko'rishsiz belgi qo'yib bo'lmaydi", async () => {
    await expect(
      queryAs(
        db,
        users.admin,
        `update public.role_permissions set can_admin = true where role = 'owner' and module = 'kassa'`,
      ),
    ).rejects.toThrow(/role_permissions_admin_module/)
    await expect(
      queryAs(
        db,
        users.admin,
        `update public.role_permissions set can_view = false, can_create = false, can_edit = false,
           can_delete = false, can_admin = true
         where role = 'operator' and module = 'cameras'`,
      ),
    ).rejects.toThrow(/role_permissions_view_first/)
    await expect(
      queryAs(
        db,
        users.admin,
        `insert into public.user_permissions (user_id, module, can_view, can_admin)
         values ($1, 'kolonka', true, true)`,
        [users.operator],
      ),
    ).rejects.toThrow(/user_permissions_admin_module/)
  })

  it("faqat admin bo'lim beradi: ega o'ziga ham, boshqaga ham bera olmaydi", async () => {
    await expect(
      queryAs(
        db,
        users.owner,
        `insert into public.user_permissions (user_id, module, can_view, can_admin)
         values ($1, 'customers', true, true)`,
        [users.owner],
      ),
    ).rejects.toThrow(/row-level security/)
  })

  it("Mijozlar bo'limi: ega avvalgidek ko'radi, kassir — yo'q", async () => {
    await expect(one(users.owner, 'select public.admin_customers() as v')).resolves.toEqual([])
    await expect(one(users.cashier, 'select public.admin_customers() as v')).rejects.toThrow(
      /ONLY_ADMIN/,
    )
  })

  it("buxgalter Terminal panelini ko'radi (faqat ko'rish)", async () => {
    const mine = await one<Record<string, Record<string, boolean>>>(
      users.accountant,
      'select public.my_permissions() as v',
    )
    expect(mine.terminal).toMatchObject({ view: true, create: false })
  })
})

describe('Kolonkalar', () => {
  it("kolonkani ega qo'shadi; kassir va operator qo'sha olmaydi", async () => {
    const created = await rows<{ id: string }>(
      users.owner,
      `insert into public.pumps (name, fuel_category_id, initial_meter)
       values ('1-kolonka', $1, 1000) returning id`,
      [methaneId],
    )
    pumpId = created[0]?.id ?? ''
    expect(pumpId).not.toBe('')
    for (const actor of [users.cashier, users.operator]) {
      await expect(
        queryAs(
          db,
          actor,
          `insert into public.pumps (name, fuel_category_id) values ('Begona', $1)`,
          [methaneId],
        ),
      ).rejects.toThrow(/row-level security/)
    }
  })

  it("kassir, ega va operator ko'radi; menejer Kolonkalar paneliga kira olmaydi", async () => {
    for (const actor of [users.cashier, users.owner, users.operator]) {
      const list = await one<{ id: string }[]>(actor, 'select public.pump_overview() as v')
      expect(list.map((pump) => pump.id)).toEqual([pumpId])
    }
    await expect(one(users.manager, 'select public.pump_overview() as v')).rejects.toThrow(
      /FORBIDDEN/,
    )
    await expect(one('anon', 'select public.pump_overview() as v')).rejects.toThrow(
      /permission denied/,
    )
  })

  it("ma'lumotni faqat admin biriktirgan odam kiritadi", async () => {
    await expect(
      queryAs(
        db,
        users.cashier,
        `insert into public.pump_readings (pump_id, pressure) values ($1, 198)`,
        [pumpId],
      ),
    ).rejects.toThrow(/row-level security/)

    // Ega biriktira olmaydi — faqat admin
    await expect(
      queryAs(
        db,
        users.owner,
        'insert into public.pump_access (pump_id, user_id) values ($1, $2)',
        [pumpId, users.cashier],
      ),
    ).rejects.toThrow(/row-level security/)
    // Menejer Kolonkalar paneliga kirmaydi — biriktirib bo'lmaydi
    await expect(
      queryAs(
        db,
        users.admin,
        'insert into public.pump_access (pump_id, user_id) values ($1, $2)',
        [pumpId, users.manager],
      ),
    ).rejects.toThrow(/PUMP_ACCESS_ROLE/)

    await queryAs(
      db,
      users.admin,
      'insert into public.pump_access (pump_id, user_id) values ($1, $2)',
      [pumpId, users.cashier],
    )
    const saved = await rows<{ amount: string; source: string; created_by: string }>(
      users.cashier,
      `insert into public.pump_readings (pump_id, volume, unit_price, pressure, source, device_ref)
       values ($1, 10, 4500, 198.5, 'device', 'soxta') returning amount, source, created_by`,
      [pumpId],
    )
    // Odam "qurilma" deb yoza olmaydi; summa = miqdor × narx
    expect(saved[0]).toMatchObject({
      amount: '45000.00',
      source: 'manual',
      created_by: users.cashier,
    })

    // Biriktirilmagan operator ko'radi, lekin kirita olmaydi
    const seen = await rows(users.operator, 'select id from public.pump_readings')
    expect(seen).toHaveLength(1)
    await expect(
      queryAs(
        db,
        users.operator,
        `insert into public.pump_readings (pump_id, pressure) values ($1, 200)`,
        [pumpId],
      ),
    ).rejects.toThrow(/row-level security/)
    const edited = await rows(
      users.operator,
      'update public.pump_readings set pressure = 1 returning id',
    )
    expect(edited).toHaveLength(0)

    const overview = await one<{ can_edit: boolean; editors: { id: string }[] }[]>(
      users.cashier,
      'select public.pump_overview() as v',
    )
    expect(overview[0]?.can_edit).toBe(true)
    expect(overview[0]?.editors.map((editor) => editor.id)).toEqual([users.cashier])
    const forOperator = await one<{ can_edit: boolean }[]>(
      users.operator,
      'select public.pump_overview() as v',
    )
    expect(forOperator[0]?.can_edit).toBe(false)
  })

  it('qurilma kalitini faqat admin yaratadi', async () => {
    await expect(
      one(users.owner, 'select public.pump_key_issue($1) as v', [pumpId]),
    ).rejects.toThrow(/ONLY_ADMIN/)
    deviceKey = await one<string>(users.admin, 'select public.pump_key_issue($1) as v', [pumpId])
    expect(deviceKey).toMatch(/^zk_[0-9a-f]{64}$/)
    // Bazada kalitning o'zi emas, faqat xeshi
    const stored = await db.query<{ key_hint: string; same: boolean }>(
      `select key_hint, key_hash = convert_to($1, 'UTF8') as same from private.pump_device_keys`,
      [deviceKey],
    )
    expect(stored.rows[0]).toEqual({ key_hint: `zk_…${deviceKey.slice(-4)}`, same: false })
    // Kalit jadvalini API orqali hech kim o'qiy olmaydi
    await expect(
      queryAs(db, users.admin, 'select * from private.pump_device_keys'),
    ).rejects.toThrow(/permission denied/)
  })

  it("qurilma kalit bilan ma'lumot yuboradi (tizimga kirmasdan)", async () => {
    const result = await one<Record<string, unknown>>(
      'anon',
      'select public.pump_ingest($1, $2::jsonb) as v',
      [
        deviceKey,
        JSON.stringify([
          {
            time: new Date(Date.now() - 60_000).toISOString(),
            volume: 12.5,
            price: 4500,
            pressure: 199,
            temperature: 18,
            meter: 1012.5,
            id: 'evt-1',
          },
          { volume: 8, amount: 36000, id: 'evt-2' },
          { pressure: 201.5 },
        ]),
      ],
    )
    expect(result).toEqual({ ok: true, pump: '1-kolonka', received: 3, saved: 3, duplicates: 0 })

    // Takror yuborilgan yozuv (bir xil id) ikkinchi marta saqlanmaydi
    const again = await one<Record<string, unknown>>(
      'anon',
      'select public.pump_ingest($1, $2::jsonb) as v',
      [deviceKey, JSON.stringify({ volume: 12.5, id: 'evt-1' })],
    )
    expect(again).toMatchObject({ saved: 0, duplicates: 1 })

    const device = await db.query<{ unit_price: string; amount: string }>(
      `select unit_price, amount from public.pump_readings where device_ref = 'evt-2'`,
    )
    expect(device.rows[0]).toEqual({ unit_price: '4500.00', amount: '36000.00' })

    const overview = await one<
      {
        today: { count: number; volume: number }
        last_pressure: { value: number }
        device_last_seen_at: string | null
        device_key_hint: string | null
        has_key: boolean | null
      }[]
    >(users.operator, 'select public.pump_overview() as v')
    expect(overview[0]?.today).toMatchObject({ count: 4, volume: 30.5 })
    expect(overview[0]?.last_pressure.value).toBe(201.5)
    expect(overview[0]?.device_last_seen_at).not.toBeNull()
    // Kalit haqida faqat admin biladi
    expect(overview[0]?.device_key_hint).toBeNull()
    expect(overview[0]?.has_key).toBeNull()
    const forAdmin = await one<{ has_key: boolean; device_key_hint: string }[]>(
      users.admin,
      'select public.pump_overview() as v',
    )
    expect(forAdmin[0]).toMatchObject({
      has_key: true,
      device_key_hint: `zk_…${deviceKey.slice(-4)}`,
    })
  })

  it("noto'g'ri kalit, bo'sh yoki xato ma'lumot rad etiladi", async () => {
    const ingest = (key: string, body: unknown) =>
      one('anon', 'select public.pump_ingest($1, $2::jsonb) as v', [key, JSON.stringify(body)])
    await expect(ingest(`zk_${'0'.repeat(64)}`, { volume: 1 })).rejects.toThrow(/PUMP_KEY_INVALID/)
    await expect(ingest('qisqa', { volume: 1 })).rejects.toThrow(/PUMP_KEY_INVALID/)
    await expect(ingest(deviceKey, [])).rejects.toThrow(/READINGS_EMPTY/)
    await expect(ingest(deviceKey, [{ note: 'faqat izoh' }])).rejects.toThrow(/READING_INVALID 1/)
    await expect(ingest(deviceKey, [{ volume: 1 }, { volume: 'ko‘p' }])).rejects.toThrow(
      /READING_INVALID 2/,
    )
    await expect(ingest(deviceKey, [{ pressure: 900 }])).rejects.toThrow(/READING_INVALID/)
    await expect(
      ingest(deviceKey, [{ volume: 1, time: new Date(Date.now() + 3_600_000).toISOString() }]),
    ).rejects.toThrow(/READING_INVALID/)
    await expect(
      ingest(
        deviceKey,
        Array.from({ length: 201 }, () => ({ volume: 1 })),
      ),
    ).rejects.toThrow(/TOO_MANY_READINGS/)
    // Xato bo'lsa — hech narsa saqlanmaydi (hammasi yoki hech biri)
    const count = await db.query<{ n: number }>(
      'select count(*)::int as n from public.pump_readings',
    )
    expect(count.rows[0]?.n).toBe(4)
  })

  it("qurilma yozuvini hech kim o'zgartirmaydi; bekor qilish — faqat admin, sabab bilan", async () => {
    const changed = await rows(
      users.cashier,
      `update public.pump_readings set volume = 1 where source = 'device' returning id`,
    )
    expect(changed).toHaveLength(0)
    const removedByCashier = await rows(
      users.cashier,
      `delete from public.pump_readings where device_ref = 'evt-2' returning id`,
    )
    expect(removedByCashier).toHaveLength(0)
    // Yozuv o'chirilmaydi (M bosqich): admin sabab bilan bekor qiladi
    const [target] = await rows<{ id: string }>(
      users.admin,
      `select id from public.pump_readings where device_ref = 'evt-2'`,
    )
    await rows(users.admin, "select public.void_record('pump_readings', $1, 'Sinov yozuvi')", [
      target?.id,
    ])
    expect(
      await rows(users.admin, `select id from public.pump_readings where device_ref = 'evt-2'`),
    ).toHaveLength(0)
    // Qo'lda kiritilganini biriktirilgan kassir tuzatadi
    const fixed = await rows(
      users.cashier,
      `update public.pump_readings set pressure = 199, note = ' tekshirildi ' where source = 'manual'
       returning note`,
    )
    expect(fixed).toEqual([{ note: 'tekshirildi' }])
  })

  it("Vercel funksiyasi (/api/kolonka) qurilma so'rovini bazaga uzatadi", async () => {
    const env = {
      VITE_SUPABASE_URL: 'https://demo.supabase.co/',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    }
    const calls: { url: string; headers: Record<string, string> }[] = []
    // Supabase (PostgREST) o'rnida: pump_ingest ni tizimga kirmagan holda ("anon") chaqiradi
    const fakeFetch = async (url: string, init: RequestInit): Promise<Response> => {
      calls.push({ url, headers: init.headers as Record<string, string> })
      const body = JSON.parse(String(init.body)) as { p_key: string; p_readings: unknown }
      try {
        const value = await one('anon', 'select public.pump_ingest($1, $2::jsonb) as v', [
          body.p_key,
          JSON.stringify(body.p_readings),
        ])
        return new Response(JSON.stringify(value), { status: 200 })
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        return new Response(JSON.stringify({ code: 'P0001', message }), { status: 400 })
      }
    }
    const post = (
      body: string,
      headers: Record<string, string> = { authorization: `Bearer ${deviceKey}` },
      envOverride: Record<string, string> = env,
    ) =>
      handleIngest(
        new Request('https://perol-station.test/api/kolonka', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...headers },
          body,
        }),
        envOverride,
        fakeFetch,
      )

    const ok = await post(JSON.stringify({ readings: [{ volume: 5, pressure: 200, id: 'api-1' }] }))
    expect(ok.status).toBe(200)
    expect(await ok.json()).toEqual({
      ok: true,
      pump: '1-kolonka',
      received: 1,
      saved: 1,
      duplicates: 0,
    })
    expect(calls[0]?.url).toBe('https://demo.supabase.co/rest/v1/rpc/pump_ingest')
    expect(calls[0]?.headers.apikey).toBe('sb_publishable_test')
    expect(calls[0]?.headers.Authorization).toBeUndefined()

    // X-Kolonka-Key sarlavhasi ham ishlaydi; bir xil id ikkinchi marta saqlanmaydi
    const again = await post(JSON.stringify({ volume: 5, id: 'api-1' }), {
      'x-kolonka-key': deviceKey,
    })
    expect(again.status).toBe(200)
    expect(await again.json()).toMatchObject({ saved: 0, duplicates: 1 })

    // Kalitsiz yoki noto'g'ri ko'rinishdagi kalit bazaga yetib bormaydi
    const before = calls.length
    const missing = await post('{"volume":1}', {})
    expect(missing.status).toBe(401)
    expect(await missing.json()).toMatchObject({ ok: false, error: 'KEY_MISSING' })
    expect((await post('{"volume":1}', { authorization: 'Bearer zk_abc' })).status).toBe(401)
    expect(calls.length).toBe(before)

    const unknown = await post('{"volume":1}', { authorization: `Bearer zk_${'0'.repeat(64)}` })
    expect(unknown.status).toBe(401)
    expect(await unknown.json()).toMatchObject({ error: 'PUMP_KEY_INVALID' })

    expect((await post('{volume')).status).toBe(400)
    expect((await post('"matn"')).status).toBe(400)
    expect((await post('{"readings":"x"}')).status).toBe(400)
    expect((await post('[]')).status).toBe(400)
    const invalid = await post(JSON.stringify([{ volume: 1 }, { pressure: 900 }]))
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toMatchObject({ error: 'READING_INVALID', index: 2 })
    expect((await post('x'.repeat(MAX_BODY_BYTES + 1))).status).toBe(413)

    // Maxfiy kalit yoki sozlamasiz server ishlamaydi
    expect(
      (
        await post('{"volume":1}', undefined, {
          ...env,
          VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_x',
        })
      ).status,
    ).toBe(500)
    expect((await post('{"volume":1}', undefined, {})).status).toBe(500)

    // Baza javob bermasa — 502
    const down = await handleIngest(
      new Request('https://perol-station.test/api/kolonka', {
        method: 'POST',
        headers: { authorization: `Bearer ${deviceKey}` },
        body: '{"volume":1}',
      }),
      env,
      () => Promise.reject(new Error('offline')),
    )
    expect(down.status).toBe(502)

    // GET — qanday yuborish kerakligi haqida qisqa ma'lumot (hech qanday sir yo'q)
    const usage = GET()
    expect(usage.status).toBe(200)
    expect(await usage.text()).not.toMatch(/sb_|zk_[0-9a-f]{8}/)
  })

  it("faol bo'lmagan kolonka va o'chirilgan kalit ma'lumot qabul qilmaydi", async () => {
    await queryAs(db, users.owner, 'update public.pumps set is_active = false where id = $1', [
      pumpId,
    ])
    await expect(
      one('anon', 'select public.pump_ingest($1, $2::jsonb) as v', [
        deviceKey,
        JSON.stringify({ volume: 1 }),
      ]),
    ).rejects.toThrow(/PUMP_INACTIVE/)
    await queryAs(db, users.owner, 'update public.pumps set is_active = true where id = $1', [
      pumpId,
    ])

    await queryAs(db, users.admin, 'select public.pump_key_revoke($1)', [pumpId])
    await expect(
      one('anon', 'select public.pump_ingest($1, $2::jsonb) as v', [
        deviceKey,
        JSON.stringify({ volume: 1 }),
      ]),
    ).rejects.toThrow(/PUMP_KEY_INVALID/)
  })

  it('biriktirish olib tashlansa — kassir boshqa kirita olmaydi', async () => {
    await queryAs(db, users.admin, 'delete from public.pump_access where user_id = $1', [
      users.cashier,
    ])
    await expect(
      queryAs(
        db,
        users.cashier,
        `insert into public.pump_readings (pump_id, pressure) values ($1, 198)`,
        [pumpId],
      ),
    ).rejects.toThrow(/row-level security/)
  })
})
