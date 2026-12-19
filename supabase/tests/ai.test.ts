import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * G-bosqich:
 *   - "ai" bo'limi: ega AI ogohlantirishlarini ko'radi, kassir ko'rmaydi;
 *   - kamera kalit bilan mashina raqamini yuboradi (camera_ingest), tashriflar sanaladi;
 *   - terminal pullari avtomatik keladi (terminal_ingest) yoki bank ko'chirmasidan yuklanadi;
 *   - AI tekshiruvlari: bosim (havo haroratiga tuzatilgan), jim kolonka, terminal va Z farqi,
 *     kun zarari; muammo yo'qolsa o'zi "hal bo'ldi" bo'ladi;
 *   - /api/ai uchun "tick" kaliti.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

let db: PGlite
const users = { admin: '', owner: '', cashier: '', accountant: '' }
let methaneId = ''
let pumpId = ''
let pumpKey = ''
let cameraId = ''
let cameraKey = ''
let sourceId = ''
let terminalKey = ''
let tickSecret = ''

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

/** Hozirdan necha daqiqa oldin (ISO) */
function ago(minutes: number): string {
  return new Date(Date.now() - minutes * 60_000).toISOString()
}

async function alerts(): Promise<
  { key: string; kind: string; severity: string; resolved: boolean }[]
> {
  const result = await db.query<{ key: string; kind: string; severity: string; resolved: boolean }>(
    'select key, kind, severity, resolved_at is not null as resolved from public.ai_alerts order by key',
  )
  return result.rows
}

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.accountant = await makeStaff('buxgalter@example.com', 'accountant')

  const fuel = await db.query<{ id: string }>(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
     values ('methane', 'Metan', 'Метан', 'm3', 4500) returning id`,
  )
  methaneId = fuel.rows[0]?.id ?? ''
  const pump = await db.query<{ id: string }>(
    `insert into public.pumps (name, fuel_category_id) values ('1-kolonka', $1) returning id`,
    [methaneId],
  )
  pumpId = pump.rows[0]?.id ?? ''
  pumpKey = await one<string>(users.admin, 'select public.pump_key_issue($1) as v', [pumpId])
  const secret = await db.query<{ tick_secret: string }>(
    'select tick_secret from private.ai_config',
  )
  tickSecret = secret.rows[0]?.tick_secret ?? ''
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('"ai" bo\'limi va ruxsatlar', () => {
  it("ega AI sahifasini ko'radi, kassir ko'rmaydi", async () => {
    const perms = await db.query<{ role: string; can_view: boolean; can_edit: boolean }>(
      `select role::text, can_view, can_edit from public.role_permissions where module = 'ai' order by role`,
    )
    expect(perms.rows.find((row) => row.role === 'owner')).toMatchObject({
      can_view: true,
      can_edit: true,
    })
    expect(perms.rows.find((row) => row.role === 'cashier')).toMatchObject({ can_view: false })

    await db.query(
      `insert into public.ai_alerts (key, kind, severity, params) values ('test', 'weather_cold', 'info', '{}')`,
    )
    expect(await rows(users.owner, 'select key from public.ai_alerts')).toHaveLength(1)
    expect(await rows(users.cashier, 'select key from public.ai_alerts')).toHaveLength(0)
    expect(
      await rows('anon', 'select 1 from public.cameras').catch((error: Error) => error.message),
    ).toMatch(/permission denied/)
    await db.query("delete from public.ai_alerts where key = 'test'")
  })

  it('"ko\'rdim" — ega belgilaydi, kassir belgilay olmaydi', async () => {
    const id = (
      await db.query<{ id: string }>(
        `insert into public.ai_alerts (key, kind, severity) values ('ack', 'weather_hot', 'info') returning id`,
      )
    ).rows[0]?.id
    await expect(rows(users.cashier, 'select public.ai_alert_ack($1)', [id])).rejects.toThrow(
      /FORBIDDEN/,
    )
    await rows(users.owner, 'select public.ai_alert_ack($1)', [id])
    const row = await db.query<{ acknowledged_by: string }>(
      'select acknowledged_by from public.ai_alerts where id = $1',
      [id],
    )
    expect(row.rows[0]?.acknowledged_by).toBe(users.owner)
    await db.query("delete from public.ai_alerts where key = 'ack'")
  })
})

describe('Kamera: mashina raqami va tashriflar', () => {
  it("kamerani admin qo'shadi va kalit beradi; kalit faqat bir marta ko'rinadi", async () => {
    cameraId = await one<string>(
      users.admin,
      `insert into public.cameras (name, place, pump_id) values ('Kirish', 'entrance', $1) returning id as v`,
      [pumpId],
    )
    await expect(
      rows(users.owner, 'select public.camera_key_issue($1)', [cameraId]),
    ).rejects.toThrow(/ONLY_ADMIN/)
    cameraKey = await one<string>(users.admin, 'select public.camera_key_issue($1) as v', [
      cameraId,
    ])
    expect(cameraKey).toMatch(/^kz_[0-9a-f]{64}$/)
    const overview = await one<{ cameras: { has_key: boolean; key_hint: string | null }[] }>(
      users.admin,
      'select public.device_keys_overview() as v',
    )
    expect(overview.cameras[0]?.has_key).toBe(true)
    expect(overview.cameras[0]?.key_hint).toBe(`kz_…${cameraKey.slice(-4)}`)
    // Kalitning o'zi bazada saqlanmaydi
    const stored = await db.query<{ n: number }>(
      `select count(*)::int as n from private.camera_device_keys where key_hint like '%' || $1`,
      [cameraKey.slice(3, 20)],
    )
    expect(stored.rows[0]?.n).toBe(0)
  })

  it('raqamni kalit bilan yuboradi (tizimga kirmasdan), raqam tozalanadi', async () => {
    const result = await one<{ saved: number }>(
      'anon',
      'select public.camera_ingest($1, $2::jsonb) as v',
      [
        cameraKey,
        JSON.stringify([
          {
            plate: '01 a 123 bc',
            time: ago(120),
            confidence: 96,
            id: 'cam-1',
            vehicle_type: 'car',
          },
          { plate: '10B555CA', time: ago(60), confidence: 88 },
        ]),
      ],
    )
    expect(result).toMatchObject({ ok: true, saved: 2, camera: 'Kirish' })
    const saved = await db.query<{ detected_plate: string; source: string; camera_id: string }>(
      `select detected_plate, source, camera_id from public.camera_events order by occurred_at`,
    )
    expect(saved.rows.map((row) => row.detected_plate)).toEqual(['01A123BC', '10B555CA'])
    expect(saved.rows[0]).toMatchObject({ source: 'camera', camera_id: cameraId })
  })

  it("bir xil yozuv (id) yoki 3 daqiqa ichida qayta ko'rilgan mashina — takror", async () => {
    const result = await one<{ saved: number; duplicates: number }>(
      'anon',
      'select public.camera_ingest($1, $2::jsonb) as v',
      [
        cameraKey,
        JSON.stringify([
          { plate: '01A123BC', time: ago(120), id: 'cam-1' },
          { plate: '10B555CA', time: ago(59) },
        ]),
      ],
    )
    expect(result).toMatchObject({ saved: 0, duplicates: 2 })
  })

  it("noto'g'ri kalit, raqam yoki vaqt — rad etiladi", async () => {
    await expect(
      rows('anon', 'select public.camera_ingest($1, $2::jsonb)', [
        `kz_${'0'.repeat(64)}`,
        JSON.stringify({ plate: '01A123BC' }),
      ]),
    ).rejects.toThrow(/CAMERA_KEY_INVALID/)
    await expect(
      rows('anon', 'select public.camera_ingest($1, $2::jsonb)', [
        cameraKey,
        JSON.stringify({ plate: '!' }),
      ]),
    ).rejects.toThrow(/EVENT_INVALID 1/)
    await expect(
      rows('anon', 'select public.camera_ingest($1, $2::jsonb)', [
        cameraKey,
        JSON.stringify([
          { plate: '01A123BC', time: new Date(Date.now() + 3_600_000).toISOString() },
        ]),
      ]),
    ).rejects.toThrow(/EVENT_INVALID 1/)
    await expect(
      rows('anon', 'select public.camera_ingest($1, $2::jsonb)', [cameraKey, '[]']),
    ).rejects.toThrow(/EVENTS_EMPTY/)
  })

  it("tashriflar: nechanchi marta kelgani va shu paytda kolonka bergan yoqilg'i", async () => {
    // Kolonka qurilmasi tashrifdan 5 daqiqa keyin 12.5 m³ berdi
    await rows('anon', 'select public.pump_ingest($1, $2::jsonb)', [
      pumpKey,
      JSON.stringify([{ time: ago(115), volume: 12.5, amount: 56250 }]),
    ])
    // Shu mashina yana keldi
    await rows('anon', 'select public.camera_ingest($1, $2::jsonb)', [
      cameraKey,
      JSON.stringify({ plate: '01A123BC', time: ago(10) }),
    ])

    const visits = await one<
      { plate: string; visit_no: number; visits_total: number; device_volume: number | null }[]
    >(
      users.owner,
      `select public.camera_visits(now() - interval '1 day', now() + interval '1 minute') as v`,
    )
    expect(visits).toHaveLength(3)
    const first = visits.find((visit) => visit.plate === '01A123BC' && visit.visit_no === 1)
    expect(first).toMatchObject({ visits_total: 2 })
    expect(Number(first?.device_volume)).toBe(12.5)
    expect(visits[0]).toMatchObject({ plate: '01A123BC', visit_no: 2 })

    const filtered = await one<unknown[]>(
      users.owner,
      `select public.camera_visits(now() - interval '1 day', now(), '10 b 555 ca') as v`,
    )
    expect(filtered).toHaveLength(1)
    // Kamera bo'limini ko'rmaydigan odamga — bo'sh
    expect(
      await one<unknown[]>(
        users.cashier,
        `select public.camera_visits(now() - interval '1 day', now()) as v`,
      ),
    ).toEqual([])
  })

  it('kamera yozuvi jurnalga tushmaydi, odamning tuzatishi tushadi', async () => {
    const before = await db.query<{ n: number }>(
      `select count(*)::int as n from public.audit_logs where table_name = 'camera_events'`,
    )
    expect(before.rows[0]?.n).toBe(0)
    await db.query(
      `update public.camera_events set corrected_plate = '01A123BD' where device_ref = 'cam-1'`,
    )
    const after = await db.query<{ n: number }>(
      `select count(*)::int as n from public.audit_logs where table_name = 'camera_events'`,
    )
    expect(after.rows[0]?.n).toBe(1)
    await db.query(
      `update public.camera_events set corrected_plate = null where device_ref = 'cam-1'`,
    )
  })
})

describe('Terminal: avtomatik kirim-chiqim', () => {
  it("manbani admin qo'shadi, kalit bilan to'lov va qaytarish keladi", async () => {
    sourceId = await one<string>(
      users.admin,
      `insert into public.terminal_sources (name, default_kind) values ('Uzcard terminal', 'uzcard') returning id as v`,
    )
    await expect(
      rows(users.owner, `insert into public.terminal_sources (name) values ('Boshqa')`),
    ).rejects.toThrow(/row-level security/)
    terminalKey = await one<string>(users.admin, 'select public.terminal_key_issue($1) as v', [
      sourceId,
    ])
    expect(terminalKey).toMatch(/^zt_[0-9a-f]{64}$/)

    const result = await one<{ saved: number }>(
      'anon',
      'select public.terminal_ingest($1, $2::jsonb) as v',
      [
        terminalKey,
        JSON.stringify([
          { id: 'rrn-1', amount: 150000, time: ago(30), card: '8600 **** **** 1234' },
          { id: 'rrn-2', amount: 90000, time: ago(20), kind: 'humo' },
          { id: 'rrn-3', amount: 20000, time: ago(10), type: 'refund' },
        ]),
      ],
    )
    expect(result).toMatchObject({ ok: true, saved: 3, source: 'Uzcard terminal' })
    const saved = await db.query<{ kind: string; direction: string; amount: string }>(
      `select kind, direction, amount::text from public.terminal_transactions order by occurred_at`,
    )
    expect(saved.rows).toEqual([
      { kind: 'uzcard', direction: 'in', amount: '150000.00' },
      { kind: 'humo', direction: 'in', amount: '90000.00' },
      { kind: 'uzcard', direction: 'out', amount: '20000.00' },
    ])
  })

  it("bir xil to'lov ikki marta kelsa — bittasi saqlanadi; xatolar rad etiladi", async () => {
    const again = await one<{ saved: number; duplicates: number }>(
      'anon',
      'select public.terminal_ingest($1, $2::jsonb) as v',
      [terminalKey, JSON.stringify({ id: 'rrn-1', amount: 150000, time: ago(30) })],
    )
    expect(again).toMatchObject({ saved: 0, duplicates: 1 })
    await expect(
      rows('anon', 'select public.terminal_ingest($1, $2::jsonb)', [
        terminalKey,
        JSON.stringify([{ amount: 'abc' }]),
      ]),
    ).rejects.toThrow(/TRANSACTION_INVALID 1/)
    await expect(
      rows('anon', 'select public.terminal_ingest($1, $2::jsonb)', [
        terminalKey,
        JSON.stringify([{ amount: 1000, kind: 'bitcoin' }]),
      ]),
    ).rejects.toThrow(/TRANSACTION_INVALID 1/)
    await expect(
      rows('anon', 'select public.terminal_ingest($1, $2::jsonb)', [
        `zt_${'1'.repeat(64)}`,
        '[{"amount":1}]',
      ]),
    ).rejects.toThrow(/TERMINAL_KEY_INVALID/)
    // Kalit bekor qilinsa — endi ishlamaydi
    const tempSource = await one<string>(
      users.admin,
      `insert into public.terminal_sources (name) values ('Vaqtinchalik') returning id as v`,
    )
    const tempKey = await one<string>(users.admin, 'select public.terminal_key_issue($1) as v', [
      tempSource,
    ])
    await rows(users.admin, 'select public.terminal_key_revoke($1)', [tempSource])
    await expect(
      rows('anon', 'select public.terminal_ingest($1, $2::jsonb)', [tempKey, '[{"amount":1}]']),
    ).rejects.toThrow(/TERMINAL_KEY_INVALID/)
  })

  it("bank ko'chirmasi: ruxsati borlar yuklaydi, takrorlar tashlanadi", async () => {
    await expect(
      rows(users.accountant, 'select public.terminal_import($1::jsonb, $2)', [
        JSON.stringify([{ amount: 1000, kind: 'click', time: ago(5) }]),
        'bank.xlsx',
      ]),
    ).rejects.toThrow(/FORBIDDEN/)
    const result = await one<{ saved: number; duplicates: number }>(
      users.admin,
      'select public.terminal_import($1::jsonb, $2) as v',
      [
        JSON.stringify([
          { amount: 45000, kind: 'click', time: ago(25), id: 'CL-7' },
          { amount: -5000, kind: 'click', time: ago(24), description: 'Komissiya' },
          { amount: 45000, kind: 'click', time: ago(25), id: 'CL-7' },
        ]),
        'bank.xlsx',
      ],
    )
    expect(result).toMatchObject({ saved: 2, duplicates: 1 })
    const out = await db.query<{ direction: string; origin: string; import_file: string }>(
      `select direction, origin, import_file from public.terminal_transactions where description = 'Komissiya'`,
    )
    expect(out.rows[0]).toEqual({ direction: 'out', origin: 'bank_file', import_file: 'bank.xlsx' })
  })

  it('solishtirish: kassir kiritgani va avtomatik kelgani yonma-yon', async () => {
    await rows(
      users.cashier,
      `insert into public.terminal_payments (kind, amount) values ('uzcard', 100000)`,
    )
    const days = await one<
      { kind: string; manual_in: number; auto_in: number; auto_out: number }[]
    >(
      users.owner,
      `select public.terminal_reconcile(private.tashkent_date(now()) - 1, private.tashkent_date(now())) as v`,
    )
    // Ikki kun qo'shiladi: yarim tundan keyin bir necha daqiqa oldingi to'lov kechaga tushadi
    const uzcard = (key: 'manual_in' | 'auto_in' | 'auto_out') =>
      days.filter((row) => row.kind === 'uzcard').reduce((sum, row) => sum + Number(row[key]), 0)
    expect(uzcard('manual_in')).toBe(100000)
    expect(uzcard('auto_in')).toBe(150000)
    expect(uzcard('auto_out')).toBe(20000)
    // Butun shoxobcha solishtiruvi — faqat "hammasini ko'radi"ganlarga (M bosqich)
    await expect(
      one<unknown[]>(
        users.cashier,
        `select public.terminal_reconcile(current_date, current_date) as v`,
      ),
    ).rejects.toThrow(/FORBIDDEN/)
  })
})

describe('AI tekshiruvlari', () => {
  it('bosim faqat sovuq sababli tushsa — "ma\'lumot", haroratni hisobga olganda ham tushsa — "ogohlantirish"', async () => {
    // Iliq paytda 200 bar (havo +25 °C)
    const readings = [300, 280, 260, 240].map((minutes, index) => ({
      time: ago(minutes),
      pressure: 200,
      id: `p-${index}`,
    }))
    await rows('anon', 'select public.pump_ingest($1, $2::jsonb)', [
      pumpKey,
      JSON.stringify(readings),
    ])
    for (const minutes of [300, 280, 260, 240]) {
      await db.query(
        `insert into public.weather_readings (observed_at, temperature) values ($1, 25)`,
        [ago(minutes)],
      )
    }
    // Hozir havo −10 °C, bosim 177 bar: o'lchovda 11.5% tushgan, lekin 15 °C ga keltirsak — deyarli bir xil
    await db.query(
      `insert into public.weather_readings (observed_at, temperature) values ($1, -10)`,
      [ago(1)],
    )
    await rows('anon', 'select public.pump_ingest($1, $2::jsonb)', [
      pumpKey,
      JSON.stringify({ time: ago(1), pressure: 177, id: 'p-cold' }),
    ])
    await db.query('select private.ai_run_checks()')
    expect(await alerts()).toEqual(
      expect.arrayContaining([
        {
          key: `pressure_cold:${pumpId}`,
          kind: 'pressure_cold',
          severity: 'info',
          resolved: false,
        },
      ]),
    )
    expect((await alerts()).some((row) => row.kind === 'pressure_drop')).toBe(false)

    // Endi bosim 150 bar — sovuqni hisobga olganda ham ~15% kam: ogohlantirish
    await rows('anon', 'select public.pump_ingest($1, $2::jsonb)', [
      pumpKey,
      JSON.stringify({ time: ago(0), pressure: 150, id: 'p-leak' }),
    ])
    await db.query('select private.ai_run_checks()')
    const now = await alerts()
    expect(now).toEqual(
      expect.arrayContaining([
        {
          key: `pressure_drop:${pumpId}`,
          kind: 'pressure_drop',
          severity: 'warn',
          resolved: false,
        },
        { key: `pressure_cold:${pumpId}`, kind: 'pressure_cold', severity: 'info', resolved: true },
      ]),
    )
    const params = await db.query<{
      params: { pressure: number; baseline: number; temperature: number }
    }>(`select params from public.ai_alerts where kind = 'pressure_drop'`)
    expect(params.rows[0]?.params).toMatchObject({ pressure: 150, baseline: 200, temperature: -10 })
  })

  it('15 °C ga keltirish formulasi', async () => {
    const result = await db.query<{ warm: string; cold: string; same: string }>(
      `select private.pressure_at_15c(200, 25)::text as warm, private.pressure_at_15c(177, -10)::text as cold,
         private.pressure_at_15c(200, null)::text as same`,
    )
    // 25 °C dagi 200 bar ≈ 15 °C dagi 193.3; −10 °C dagi 177 bar ≈ 15 °C dagi 193.9
    expect(result.rows[0]).toEqual({ warm: '193.3', cold: '193.9', same: '200' })
  })

  it("jim qolgan kolonka va kamera; terminal farqi; muammo yo'qolsa — hal bo'ldi", async () => {
    await db.query(
      `update private.pump_device_keys set last_seen_at = now() - interval '45 minutes' where pump_id = $1`,
      [pumpId],
    )
    await db.query(
      `update private.camera_device_keys set last_seen_at = now() - interval '4 hours' where camera_id = $1`,
      [cameraId],
    )
    // Kecha: kassir 300 000 kiritgan, terminal 350 000 yuborgan, Z-hisobot 320 000
    await db.query(
      `insert into public.terminal_payments (kind, amount, paid_at)
       values ('payme', 300000, private.tashkent_day_start(private.tashkent_date(now()) - 1) + interval '12 hours')`,
    )
    await db.query(
      `insert into public.terminal_transactions (origin, kind, direction, amount, occurred_at, dedup_key)
       values ('device', 'payme', 'in', 350000,
         private.tashkent_day_start(private.tashkent_date(now()) - 1) + interval '12 hours', 'test-payme')`,
    )
    await db.query(
      `insert into public.terminal_zreports (day, kind, z_total) values (private.tashkent_date(now()) - 1, 'payme', 320000)`,
    )
    const summary = await one<{ new: number }>(users.owner, 'select public.ai_run_now() as v')
    expect(summary.new).toBeGreaterThanOrEqual(4)
    const kinds = (await alerts()).filter((row) => !row.resolved).map((row) => row.kind)
    expect(kinds).toEqual(
      expect.arrayContaining(['pump_silent', 'camera_silent', 'terminal_gap', 'zreport_gap']),
    )
    await expect(rows(users.cashier, 'select public.ai_run_now()')).rejects.toThrow(/FORBIDDEN/)

    // Kolonka yana ma'lumot yubordi — "jim" muammosi o'zi hal bo'ladi
    await db.query('update private.pump_device_keys set last_seen_at = now() where pump_id = $1', [
      pumpId,
    ])
    await db.query('select private.ai_run_checks()')
    const silent = (await alerts()).find((row) => row.kind === 'pump_silent')
    expect(silent?.resolved).toBe(true)
  })

  it('kun zarar bilan yopilsa — ogohlantirish (tannarx yetkazib berishdan)', async () => {
    await db.query(
      `insert into public.fuel_deliveries (fuel_category_id, quantity, unit_cost, delivered_at)
       values ($1, 1000, 4000, now() - interval '3 days')`,
      [methaneId],
    )
    await db.query(
      `insert into public.expenses (amount, payment_method, spent_at, category_id)
       select 900000, 'cash', private.tashkent_day_start(private.tashkent_date(now()) - 1) + interval '10 hours', id
       from public.finance_categories where type = 'expense' limit 1`,
    )
    const profit = await db.query<{ v: { profit: number; expense: number } }>(
      'select private.day_profit(private.tashkent_date(now()) - 1) as v',
    )
    expect(Number(profit.rows[0]?.v.expense)).toBe(900000)
    expect(Number(profit.rows[0]?.v.profit)).toBeLessThan(0)
    await db.query('select private.ai_run_checks()')
    expect((await alerts()).some((row) => row.kind === 'day_loss' && !row.resolved)).toBe(true)
  })
})

describe('/api/ai uchun kalit ("tick")', () => {
  it("to'g'ri kalit bilan tizimga kirmasdan ishlaydi, noto'g'risi bilan — yo'q", async () => {
    expect(tickSecret).toMatch(/^[0-9a-f]{64}$/)
    const snapshot = await one<{ day: string; pumps: unknown[]; alerts: unknown[] }>(
      'anon',
      'select public.ai_snapshot($1) as v',
      [tickSecret],
    )
    expect(snapshot.pumps).toHaveLength(1)
    expect(snapshot.alerts.length).toBeGreaterThan(0)
    await expect(rows('anon', 'select public.ai_snapshot($1)', ['x'.repeat(64)])).rejects.toThrow(
      /FORBIDDEN/,
    )
    await expect(rows('anon', 'select public.ai_snapshot(null)')).rejects.toThrow(/FORBIDDEN/)
    // Ruxsati bor odam — kalitsiz
    expect(await one(users.owner, 'select public.ai_snapshot(null) is not null as v')).toBe(true)
    await expect(rows(users.cashier, 'select public.ai_pending(null)')).rejects.toThrow(/FORBIDDEN/)
    // Maxfiy sozlamani hech kim o'qiy olmaydi
    await expect(rows(users.admin, 'select * from private.ai_config')).rejects.toThrow(
      /permission denied/,
    )
  })

  it('ob-havo, tushuntirish va kunlik xulosa saqlanadi', async () => {
    const weather = await one<{ saved: number }>(
      'anon',
      'select public.ai_weather_save($1, $2::jsonb) as v',
      [
        tickSecret,
        JSON.stringify([{ time: ago(3), temperature: -11.5, humidity: 80, wind_speed: 3 }]),
      ],
    )
    expect(weather.saved).toBe(1)
    await expect(
      rows('anon', 'select public.ai_weather_save($1, $2::jsonb)', [
        tickSecret,
        JSON.stringify([{ time: ago(3), temperature: 500 }]),
      ]),
    ).rejects.toThrow(/WEATHER_INVALID/)

    const pending = await one<{ id: string }[]>('anon', 'select public.ai_pending($1) as v', [
      tickSecret,
    ])
    expect(pending.length).toBeGreaterThan(0)
    const first = pending[0]
    const saved = await one<number>(
      'anon',
      'select public.ai_explain_save($1, $2::jsonb, $3) as v',
      [
        tickSecret,
        JSON.stringify([{ id: first?.id, uz: 'Bosim tushdi', ru: 'Давление упало' }]),
        'claude-opus-5-5',
      ],
    )
    expect(saved).toBe(1)
    await expect(
      rows('anon', 'select public.ai_explain_save($1, $2::jsonb)', [
        tickSecret,
        JSON.stringify([{ id: first?.id, uz: '', ru: 'x' }]),
      ]),
    ).rejects.toThrow(/AI_RESULT_INVALID/)

    const content = {
      uz: { title: 'Kun', summary: 'Yaxshi', points: ['a'] },
      ru: { title: 'День', summary: 'Хорошо', points: ['a'] },
    }
    // Toshkent sanasi (UTC+5)
    const today = new Date(Date.now() + 5 * 3_600_000).toISOString().slice(0, 10)
    await rows('anon', 'select public.ai_summary_save($1, $2::date, $3::jsonb, $4)', [
      tickSecret,
      today,
      JSON.stringify(content),
      'claude-opus-5-5',
    ])
    const summaries = await rows<{ model: string }>(
      users.owner,
      'select model from public.ai_summaries',
    )
    expect(summaries).toEqual([{ model: 'claude-opus-5-5' }])
    await expect(
      rows('anon', 'select public.ai_summary_save($1, $2::date, $3::jsonb)', [
        tickSecret,
        today,
        JSON.stringify({ uz: 'matn' }),
      ]),
    ).rejects.toThrow(/AI_RESULT_INVALID/)
  })
})

describe('Vercel funksiyalari: /api/kamera, /api/terminal, /api/ai', () => {
  const env = {
    VITE_SUPABASE_URL: 'https://demo.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  }
  /** Foydalanuvchi tokeni → kim (haqiqiy Supabase JWT o'rniga) */
  const tokens: Record<string, string> = {}
  const calls: string[] = []

  /** PostgREST'ni taqlid qiladi: /rest/v1/rpc/<nom> → select public.<nom>(p_x => $1, ...) */
  const fakeFetch = async (url: string, init: RequestInit): Promise<Response> => {
    calls.push(url)
    if (url.startsWith('https://api.open-meteo.com/')) {
      return new Response(
        JSON.stringify({
          current: {
            time: '2026-12-15T06:15',
            temperature_2m: -7.2,
            relative_humidity_2m: 75,
            wind_speed_10m: 4,
          },
        }),
        { status: 200 },
      )
    }
    const name = /\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url)?.[1]
    if (!name) return new Response('not found', { status: 404 })
    const headers = init.headers as Record<string, string>
    const bearer = /^Bearer (.+)$/.exec(headers.Authorization ?? '')?.[1]
    const actor: Actor = bearer && tokens[bearer] ? tokens[bearer] : 'anon'
    const args = JSON.parse(String(init.body)) as Record<string, unknown>
    const names = Object.keys(args)
    const values = names.map((key) => {
      const value = args[key]
      return value !== null && typeof value === 'object' ? JSON.stringify(value) : value
    })
    const list = names.map((key, index) => `${key} => $${index + 1}`).join(', ')
    try {
      const value = await one(actor, `select public.${name}(${list}) as v`, values)
      return new Response(JSON.stringify(value), { status: 200 })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      return new Response(JSON.stringify({ code: 'P0001', message }), { status: 400 })
    }
  }

  it("/api/terminal: kalit bilan to'lov keladi, xatolar tushunarli", async () => {
    const { handleTerminal, GET } = await import('../../api/terminal.ts')
    const post = (
      body: string,
      headers: Record<string, string> = { authorization: `Bearer ${terminalKey}` },
    ) =>
      handleTerminal(
        new Request('https://perol-station.test/api/terminal', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...headers },
          body,
        }),
        env,
        fakeFetch,
      )
    const ok = await post(
      JSON.stringify({ transactions: [{ id: 'api-t-1', amount: 77000, kind: 'humo' }] }),
    )
    expect(ok.status).toBe(200)
    expect(await ok.json()).toMatchObject({ ok: true, saved: 1, source: 'Uzcard terminal' })
    expect((await post('{"amount": 1}', {})).status).toBe(401)
    expect((await post('{"amount": 1}', { 'x-terminal-key': 'zt_short' })).status).toBe(401)
    const bad = await post(JSON.stringify([{ amount: 5000 }, { amount: 'x' }]))
    expect(bad.status).toBe(400)
    expect(await bad.json()).toMatchObject({ error: 'TRANSACTION_INVALID', index: 2 })
    expect((await post('not json')).status).toBe(400)
    expect(GET().status).toBe(200)
  })

  it("/api/kamera: matnli raqam, rasm (soxta AI bilan); noto'g'ri kalit — Claude chaqirilmaydi", async () => {
    const { handleCamera, normalizePlate, sniffImage } = await import('../../api/kamera.ts')
    expect(normalizePlate(' 30 x 777 xa ')).toBe('30X777XA')
    expect(normalizePlate('?')).toBeNull()
    expect(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg')

    let reads = 0
    const readPlate = async () => {
      reads += 1
      return {
        plate: '75H001AA',
        confidence: 91,
        vehicleType: 'truck' as const,
        model: 'claude-haiku-5-5',
      }
    }
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1])
    const post = (
      body: RequestInit['body'],
      contentType: string,
      key: string = cameraKey,
      withAi = true,
    ) =>
      handleCamera(
        new Request('https://perol-station.test/api/kamera', {
          method: 'POST',
          headers: { 'content-type': contentType, authorization: `Bearer ${key}` },
          body,
        }),
        env,
        {
          fetch: fakeFetch,
          readPlate: withAi ? readPlate : null,
          // Bu kamera ish joyiga biriktirilmagan — xodimlar kuzatilmaydi
          readWork: withAi ? async () => Promise.reject(new Error('not used')) : null,
        },
      )

    const text = await post(
      JSON.stringify({ plate: '01 Z 999 ZZ', confidence: 99 }),
      'application/json',
    )
    expect(text.status).toBe(200)
    expect(await text.json()).toMatchObject({ ok: true, saved: 1 })
    expect(reads).toBe(0)

    const image = await post(jpeg, 'image/jpeg')
    expect(image.status).toBe(200)
    expect(await image.json()).toMatchObject({
      ok: true,
      saved: 1,
      plate: '75H001AA',
      confidence: 91,
    })
    expect(reads).toBe(1)
    const saved = await db.query<{ vehicle_type: string; metadata: { model: string } }>(
      `select vehicle_type, metadata from public.camera_events where detected_plate = '75H001AA'`,
    )
    expect(saved.rows[0]).toEqual({
      vehicle_type: 'truck',
      metadata: { model: 'claude-haiku-5-5' },
    })

    const wrong = await post(jpeg, 'image/jpeg', `kz_${'a'.repeat(64)}`)
    expect(wrong.status).toBe(401)
    expect(reads).toBe(1)
    expect((await post(jpeg, 'image/jpeg', cameraKey, false)).status).toBe(501)
    expect((await post(new Uint8Array([1, 2, 3, 4]), 'image/jpeg')).status).toBe(400)
    const b64 = await post(
      JSON.stringify({
        image: `data:image/jpeg;base64,${Buffer.from(jpeg).toString('base64')}`,
        id: 'snap-9',
      }),
      'application/json',
    )
    expect(b64.status).toBe(200)
    expect(reads).toBe(2)
  })

  it('/api/ai: baza kaliti bilan "tick" — ob-havo va tushuntirish (soxta Claude)', async () => {
    const { handleAi } = await import('../../api/ai.ts')
    const explained: string[] = []
    let summaries = 0
    const writer = {
      model: 'claude-opus-5-5',
      payroll: async () => Promise.reject(new Error('not used')),
      chat: async () => {
        throw new Error('not used')
      },
      tanks: async () => {
        throw new Error('not used')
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
      explain: async (list: { id: string }[]) => {
        explained.push(...list.map((item) => item.id))
        return list.map((item) => ({ id: item.id, uz: 'Tushuntirish', ru: 'Объяснение' }))
      },
      summarize: async () => {
        summaries += 1
        return {
          uz: { title: 'Kun yakuni', summary: 'Qisqa', points: ['Bir'] },
          ru: { title: 'Итог дня', summary: 'Кратко', points: ['Один'] },
        }
      },
      answer: async () => 'Javob',
    }
    const call = (task: string, headers: Record<string, string>) =>
      handleAi(
        new Request(`https://perol-station.test/api/ai?task=${task}`, { method: 'POST', headers }),
        env,
        { fetch: fakeFetch, writer },
      )

    expect((await call('tick', {})).status).toBe(401)
    expect((await call('tick', { 'x-ai-secret': 'f'.repeat(64) })).status).toBe(403)
    expect(calls.some((url) => url.includes('open-meteo'))).toBe(false)

    const tick = await call('tick', { 'x-ai-secret': tickSecret })
    expect(tick.status).toBe(200)
    const body = (await tick.json()) as {
      weather: { saved: number; temperature: number }
      explained: number
      summary: string
    }
    expect(body.weather).toEqual({ saved: 1, temperature: -7.2 })
    expect(body.explained).toBeGreaterThan(0)
    // Xulosa faqat kechqurun yoki bugun hali yozilmagan bo'lsa (bugungisi yuqorida yozildi)
    expect(body.summary).toBe('NOT_DUE')
    expect(summaries).toBe(0)

    // Ikkinchi marta — tushuntirilganlar qayta yuborilmaydi
    const before = explained.length
    await call('tick', { 'x-ai-secret': tickSecret })
    expect(explained.length).toBe(before)

    // Baza "analyze" qila olmaydi
    expect((await call('analyze', { 'x-ai-secret': tickSecret })).status).toBe(400)
  })

  it('/api/ai: ega tugmasi ("analyze") — xulosa yoziladi, 10 daqiqada bir marta', async () => {
    const { handleAi } = await import('../../api/ai.ts')
    tokens['token-owner-xxxxxxxxxxxxxxxx'] = users.owner
    tokens['token-cashier-xxxxxxxxxxxxxx'] = users.cashier
    let summaries = 0
    const writer = {
      model: 'claude-opus-5-5',
      payroll: async () => Promise.reject(new Error('not used')),
      chat: async () => {
        throw new Error('not used')
      },
      tanks: async () => {
        throw new Error('not used')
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
      explain: async () => [],
      summarize: async () => {
        summaries += 1
        return {
          uz: { title: 'Yangi xulosa', summary: 'Matn', points: [] },
          ru: { title: 'Новый итог', summary: 'Текст', points: [] },
        }
      },
      answer: async () => 'Javob',
    }
    const call = (token: string, withAi = true) =>
      handleAi(
        new Request('https://perol-station.test/api/ai?task=analyze', {
          method: 'POST',
          headers: { authorization: `Bearer ${token}` },
        }),
        env,
        { fetch: fakeFetch, writer: withAi ? writer : null },
      )

    expect((await call('token-cashier-xxxxxxxxxxxxxx')).status).toBe(403)
    expect((await call('sb_publishable_test')).status).toBe(401)

    const soon = (await (await call('token-owner-xxxxxxxxxxxxxxxx')).json()) as { summary: string }
    expect(soon.summary).toBe('TOO_SOON')
    await db.query(`update public.ai_summaries set created_at = now() - interval '11 minutes'`)
    const done = (await (await call('token-owner-xxxxxxxxxxxxxxxx')).json()) as { summary: string }
    expect(done.summary).toBe('SAVED')
    expect(summaries).toBe(1)
    const saved = await rows<{ title: string }>(
      users.owner,
      `select content -> 'uz' ->> 'title' as title from public.ai_summaries`,
    )
    expect(saved).toEqual([{ title: 'Yangi xulosa' }])

    const noAi = (await (await call('token-owner-xxxxxxxxxxxxxxxx', false)).json()) as {
      summary: string
      ai: null
    }
    expect(noAi).toMatchObject({ summary: 'AI_NOT_CONFIGURED', ai: null })
  })

  it('/api/ai: AI ga savol ("ask") — javob saqlanadi, kassir va baza kaliti soʻray olmaydi', async () => {
    const { handleAi } = await import('../../api/ai.ts')
    tokens['token-owner-xxxxxxxxxxxxxxxx'] = users.owner
    tokens['token-cashier-xxxxxxxxxxxxxx'] = users.cashier
    const seen: { question: string; lang: string; context: { branch?: string } }[] = []
    const writer = {
      model: 'claude-opus-5-5',
      payroll: async () => Promise.reject(new Error('not used')),
      chat: async () => {
        throw new Error('not used')
      },
      tanks: async () => {
        throw new Error('not used')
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
      explain: async () => [],
      summarize: async () => {
        throw new Error('not used')
      },
      answer: async (question: string, lang: string, context: unknown) => {
        seen.push({ question, lang, context: context as { branch?: string } })
        return 'Bugun tushum 100 000 soʻm.'
      },
    }
    const call = (headers: Record<string, string>, body: unknown, withAi = true) =>
      handleAi(
        new Request('https://perol-station.test/api/ai?task=ask', {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...headers },
          body: JSON.stringify(body),
        }),
        env,
        { fetch: fakeFetch, writer: withAi ? writer : null },
      )
    const owner = { authorization: 'Bearer token-owner-xxxxxxxxxxxxxxxx' }

    expect((await call(owner, { question: 'x' })).status).toBe(400)
    expect((await call(owner, { question: 'Bugun qancha?' }, false)).status).toBe(503)
    expect(
      (await call({ authorization: 'Bearer token-cashier-xxxxxxxxxxxxxx' }, { question: 'Foyda?' }))
        .status,
    ).toBe(403)
    expect((await call({ 'x-ai-secret': tickSecret }, { question: 'Foyda?' })).status).toBe(400)

    const response = await call(owner, { question: 'Bugun tushum qancha?', lang: 'ru' })
    expect(response.status).toBe(200)
    const body = (await response.json()) as { answer: string; id: string }
    expect(body.answer).toBe('Bugun tushum 100 000 soʻm.')
    expect(seen.at(-1)).toMatchObject({ question: 'Bugun tushum qancha?', lang: 'ru' })
    expect(seen.at(-1)?.context.branch).toBeTruthy()

    const history = await rows<{ question: string; lang: string }>(
      users.owner,
      'select question, lang from public.ai_questions',
    )
    expect(history).toEqual([{ question: 'Bugun tushum qancha?', lang: 'ru' }])
    // Boshqa odam (admin emas) birovning savolini koʻrmaydi
    expect(await rows(users.cashier, 'select * from public.ai_questions')).toEqual([])

    // Kuniga 30 tadan ortiq emas
    await db.query(
      `insert into data.ai_questions (branch_id, user_id, question, answer)
       select private.main_branch(), $1, 'Savol ' || n, 'Javob' from generate_series(1, 29) n`,
      [users.owner],
    )
    expect((await call(owner, { question: 'Yana bitta?' })).status).toBe(429)
  })

  it('/api/ai: AI bilan suhbat ("chat") — takliflar tekshiriladi, summa narxdan hisoblanadi', async () => {
    const { handleAi } = await import('../../api/ai.ts')
    type ChatAnswer = import('../../api/ai.ts').ChatAnswer
    type ChatContext = import('../../api/ai.ts').ChatContext
    tokens['token-cashier-xxxxxxxxxxxxxx'] = users.cashier
    tokens['token-accountant-xxxxxxxxxxx'] = users.accountant
    const expense = await one<string>(
      users.cashier,
      "select id as v from public.finance_categories where type = 'expense' and is_active limit 1",
    )
    const empty = {
      plate: null,
      vehicle_type: null,
      fuel_id: null,
      quantity: null,
      amount: null,
      method: null,
      category_id: null,
      note: null,
      page: null,
    }
    let next: ChatAnswer = { reply: '', actions: [] }
    const seen: { message: string; lang: string; context: ChatContext }[] = []
    const writer = {
      model: 'claude-opus-5-5',
      payroll: async () => Promise.reject(new Error('not used')),
      explain: async () => [],
      summarize: async () => Promise.reject(new Error('not used')),
      answer: async () => Promise.reject(new Error('not used')),
      tanks: async () => Promise.reject(new Error('not used')),
      shift: async () => Promise.reject(new Error('not used')),
      receipt: async () => Promise.reject(new Error('not used')),
      slip: async () => Promise.reject(new Error('not used')),
      chat: async (message: string, lang: string, context: ChatContext) => {
        seen.push({ message, lang, context })
        return next
      },
    }
    const call = (token: string, body: unknown, withAi = true) =>
      handleAi(
        new Request('https://perol-station.test/api/ai?task=chat', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        }),
        env,
        { fetch: fakeFetch, writer: withAi ? writer : null },
      )
    const cashier = 'token-cashier-xxxxxxxxxxxxxx'

    expect((await call(cashier, { message: 'x' })).status).toBe(400)
    expect((await call(cashier, { message: 'Salom' }, false)).status).toBe(503)

    next = {
      reply: 'Sotuv va xarajatni tayyorladim, tekshirib tasdiqlang.',
      actions: [
        { ...empty, type: 'sale', fuel_id: methaneId, quantity: 20, plate: '01 a 123 bc' },
        // Notanish yoqilgʻi — tashlanadi
        { ...empty, type: 'sale', fuel_id: '00000000-0000-4000-8000-000000000000', quantity: 5 },
        // Faqat summa aytilgan — miqdor narxdan hisoblanadi
        { ...empty, type: 'sale', fuel_id: methaneId, amount: 50000, method: 'card' },
        { ...empty, type: 'expense', category_id: expense, amount: 120000, note: 'Elektr' },
        // 3 tadan ortigʻi tashlanadi
        { ...empty, type: 'open', page: 'kassa' },
      ],
    }
    const response = await call(cashier, {
      message: 'Nexia 20 kub, 01A123BC; yana 50 ming karta',
      lang: 'ru',
    })
    expect(response.status).toBe(200)
    const body = (await response.json()) as {
      reply: string
      actions: unknown[]
      branch: string
      id: string
    }
    expect(body.reply).toBe('Sotuv va xarajatni tayyorladim, tekshirib tasdiqlang.')
    expect(body.actions).toEqual([
      {
        type: 'sale',
        plate: '01A123BC',
        vehicleType: 'car',
        fuelId: methaneId,
        fuel: 'Metan',
        unit: 'm3',
        price: 4500,
        quantity: 20,
        amount: 90000,
        method: 'cash',
      },
      {
        type: 'sale',
        plate: null,
        vehicleType: 'car',
        fuelId: methaneId,
        fuel: 'Metan',
        unit: 'm3',
        price: 4500,
        quantity: 11.111,
        amount: 50000,
        method: 'card',
      },
      {
        type: 'expense',
        categoryId: expense,
        category: expect.any(String),
        amount: 120000,
        method: 'cash',
        note: 'Elektr',
      },
    ])
    const main = await one<string>(users.cashier, 'select private.main_branch() as v')
    expect(body.branch).toBe(main)
    // Kassirga shoxobcha raqamlari berilmaydi; tarix — oʻz xabarlari
    const context = seen.at(-1)?.context
    expect(seen.at(-1)?.lang).toBe('ru')
    expect(context?.can).toEqual({ sale: true, income: true, expense: true, data: false })
    expect(context?.station).toBeNull()
    const saved = await rows<{ question: string }>(
      users.cashier,
      'select question from public.ai_questions where user_id = auth.uid()',
    )
    expect(saved.map((row) => row.question)).toContain('Nexia 20 kub, 01A123BC; yana 50 ming karta')

    // Buxgalter sotuv yoza olmaydi — sotuv taklifi tashlanadi, xarajat qoladi
    next = {
      reply: 'Tayyor.',
      actions: [
        { ...empty, type: 'sale', fuel_id: methaneId, quantity: 10 },
        { ...empty, type: 'expense', category_id: expense, amount: 1000 },
        // Kirim turkumi xarajat oʻrniga — tashlanadi
        { ...empty, type: 'income', category_id: expense, amount: 1000 },
      ],
    }
    const accountant = (await (
      await call('token-accountant-xxxxxxxxxxx', { message: 'Xarajat 1000' })
    ).json()) as { actions: { type: string }[] }
    expect(accountant.actions.map((action) => action.type)).toEqual(['expense'])

    // Javob ham, taklif ham boʻlmasa — xato; faqat taklif boʻlsa — tayyor matn
    next = { reply: '  ', actions: [] }
    expect((await call(cashier, { message: 'Salom' })).status).toBe(502)
    next = { reply: '', actions: [{ ...empty, type: 'open', page: 'sotuv' }] }
    const opened = (await (await call(cashier, { message: 'Sotuvlarni och' })).json()) as {
      reply: string
      actions: unknown[]
    }
    expect(opened.reply).toMatch(/Bajarish/)
    expect(opened.actions).toEqual([{ type: 'open', page: 'sotuv' }])
  })
})

// Jonli bazada (PostgreSQL 17) "Bugungi holat" shu hisob tufayli ochilmagan edi (42803) —
// migratsiya 20261226120000_moslik.sql. Natija oldingi bilan bir xil boʻlishi shart.
describe('Bugungi holat: kamera raqamlari', () => {
  it('qaytib kelgan mashina — bugun ham, avval ham koʻrilgan raqam', async () => {
    const cameras = () =>
      one<{ cars_seen: number; unique_plates: number; returning_plates: number }>(
        users.owner,
        "select public.ai_snapshot(null) -> 'cameras' as v",
      )
    const before = await cameras()
    // Bir xil raqam: bugun ikki marta, 3 kun oldin bir marta; boshqa raqam faqat bugun
    await db.query(
      `insert into public.camera_events
         select (jsonb_populate_record(null::public.camera_events, to_jsonb(e) || jsonb_build_object(
           'id', gen_random_uuid(), 'device_ref', null, 'corrected_plate', null,
           'detected_plate', v.plate, 'occurred_at', now() - v.back, 'status', 'new',
           'event_type', 'vehicle_arrival'))).*
         from (select * from public.camera_events limit 1) e,
           (values ('77Q777QQ', interval '0'), ('77Q777QQ', interval '1 minute'),
                   ('77Q777QQ', interval '3 days'), ('78Q778QQ', interval '0')) v(plate, back)`,
    )
    const after = await cameras()
    expect(after.cars_seen - before.cars_seen).toBe(3)
    expect(after.unique_plates - before.unique_plates).toBe(2)
    expect(after.returning_plates - before.returning_plates).toBe(1)
  })
})
