import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * K-bosqich: xodim kartasi, oylik, smenalar va AI kamera jurnali.
 *   - hujjat va oylikni kassir ko'rmaydi, faqat o'zinikini;
 *   - oylik stavka, smena va savdodan o'zi hisoblanadi;
 *   - smenani xodim o'zi boshlaydi, jadval ustma-ust tushmaydi;
 *   - kamera yozuvi xodimga faqat u ogohlantirilgan va yolg'iz navbatda bo'lsa bog'lanadi;
 *   - Claude'ga ism yuborilmaydi.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

type Json = Record<string, unknown>
interface Shift extends Json {
  id: string
  employee: string
  state: string
  mine: boolean
  work: { activity: string; minutes: number }[] | null
}

let db: PGlite
const users = { admin: '', owner: '', manager: '', cashier: '', operator: '', accountant: '' }
const staff = { cashier: '', operator: '', guard: '' }
let month = ''
let today = ''
let cameraKey = ''

async function rows<T = Json>(actor: Actor, sql: string, params: unknown[] = []): Promise<T[]> {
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
  return id
}

const save = (
  actor: Actor,
  id: string | null,
  card: Json,
  personal: Json | null = null,
  photo: string | null = null,
  rate: Json | null = null,
) =>
  one<string>(actor, 'select public.employee_save($1, $2::jsonb, $3::jsonb, $4, $5::jsonb) as v', [
    id,
    JSON.stringify(card),
    personal === null ? null : JSON.stringify(personal),
    photo,
    rate === null ? null : JSON.stringify(rate),
  ])

const board = (actor: Actor, from = today, to = today) =>
  one<{ me: Json | null; shifts: Shift[]; cameras: Json[]; templates: Json[] }>(
    actor,
    'select public.shift_board($1, $2) as v',
    [from, to],
  )

const payroll = async (actor: Actor, at = month) =>
  one<{ all: boolean; rows: Json[] }>(actor, 'select public.payroll_month($1) as v', [at])

const payOf = async (employee: string, at = month) =>
  (await payroll(users.owner, at)).rows.find((row) => row.employee_id === employee) as Json

const plan = (key = cameraKey) =>
  one<{ plates: boolean; work: { post: string } | null }>(
    'anon',
    'select public.camera_image_plan($1) as v',
    [key],
  )
const seen = (data: Json, key = cameraKey) =>
  one<Json>('anon', 'select public.camera_work_save($1, $2::jsonb) as v', [
    key,
    JSON.stringify({ confidence: 90, people: 1, ...data }),
  ])

const PHOTO = 'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.manager = await makeStaff('menejer@example.com', 'manager')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.operator = await makeStaff('operator@example.com', 'operator')
  users.accountant = await makeStaff('buxgalter@example.com', 'accountant')
  today = await raw('select private.tashkent_date(now())::text as v')
  month = `${today.slice(0, 7)}-01`
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('Xodim kartasi', () => {
  it("ega kartani hujjat, rasm va stavka bilan birga qo'shadi", async () => {
    staff.cashier = await save(
      users.owner,
      null,
      {
        full_name: 'Aliyeva Nilufar',
        position_key: 'cashier',
        phone: '+998901112233',
        profile_id: users.cashier,
        hired_on: '2024-03-01',
      },
      {
        birth_date: '1998-05-14',
        doc_number: 'AD1234567',
        doc_expires_on: '2034-01-01',
        pinfl: '41405980010011',
      },
      PHOTO,
      { kind: 'month', amount: 3_100_000, sales_percent: 1, starts_on: '2024-03-01' },
    )
    staff.operator = await save(users.manager, null, {
      full_name: 'Karimov Jasur',
      position_key: 'operator',
      profile_id: users.operator,
    })
    staff.guard = await save(users.owner, null, {
      full_name: 'Tursunov Olim',
      position_key: 'security',
    })
    const [card] = await rows(users.owner, 'select * from public.employee_private')
    expect(card).toMatchObject({ employee_id: staff.cashier, doc_number: 'AD1234567' })
  })

  it('kassir va operator hamkasbining hujjati va stavkasini ko‘rmaydi', async () => {
    expect(await rows(users.operator, 'select * from public.employee_private')).toHaveLength(0)
    expect(await rows(users.operator, 'select * from public.pay_rates')).toHaveLength(0)
    // O'ziniki ko'rinadi
    expect(await rows(users.cashier, 'select * from public.employee_private')).toHaveLength(1)
    expect(await rows(users.cashier, 'select * from public.pay_rates')).toHaveLength(1)
    // Buxgalter oylik uchun ko'radi, lekin o'zgartira olmaydi
    expect(await rows(users.accountant, 'select * from public.employee_private')).toHaveLength(1)
    expect(
      await rows(
        users.accountant,
        "update public.employee_private set address = 'x' returning employee_id",
      ),
    ).toHaveLength(0)
    // Rasm — xodimlar bo'limini ko'radigan hammaga
    expect(await rows(users.cashier, 'select * from public.employee_photos')).toHaveLength(1)
  })

  it("kassir karta qo'sha olmaydi va yarim karta qolib ketmaydi", async () => {
    await expect(save(users.cashier, null, { full_name: 'Begona' })).rejects.toThrow(/row-level/)
    await expect(
      save(users.cashier, staff.cashier, { full_name: 'Aliyeva', is_active: true }),
    ).rejects.toThrow(/FORBIDDEN/)
    // Menejer oylik qo'sha oladi, lekin noto'g'ri hujjat butun kartani bekor qiladi
    await expect(
      save(users.manager, null, { full_name: 'Yarim karta' }, { pinfl: '123' }),
    ).rejects.toThrow(/pinfl/)
    expect(
      await raw("select count(*)::int as v from public.employees where full_name = 'Yarim karta'"),
    ).toBe(0)
  })

  it("rasm va hujjat alohida o'zgaradi, jurnalga hujjat raqami tushmaydi", async () => {
    await save(
      users.owner,
      staff.cashier,
      {
        full_name: 'Aliyeva Nilufar',
        position_key: 'cashier',
        profile_id: users.cashier,
        hired_on: '2024-03-01',
      },
      { birth_date: '1998-05-14', doc_number: 'AD7654321', pinfl: '41405980010011' },
      '',
    )
    expect(await raw('select count(*)::int as v from public.employee_photos')).toBe(0)
    const log = JSON.stringify(
      (await db.query("select * from public.audit_logs where table_name = 'employee_private'"))
        .rows,
    )
    expect(log).toContain('doc_number')
    expect(log).not.toContain('AD7654321')
    expect(log).not.toContain('41405980010011')
  })

  it('rasm faqat rasm bo‘ladi', async () => {
    for (const bad of ['https://evil.example/x.jpg', 'data:image/svg+xml;base64,PHN2Zz4=']) {
      await expect(
        save(users.owner, staff.guard, { full_name: 'Tursunov Olim' }, null, bad),
      ).rejects.toThrow(/employee_photos_image_check/)
    }
  })
})

describe('Smenalar', () => {
  it("jadval tuziladi, ustma-ust tushgani o'tkazib yuboriladi", async () => {
    const day = async (offset: number, hour: number) =>
      raw<string>(
        'select (private.tashkent_day_start($1::date + $2::int) + make_interval(hours => $3))::text as v',
        [today, offset, hour],
      )
    const items = [
      { employee_id: staff.guard, start: await day(1, 8), end: await day(1, 20) },
      { employee_id: staff.guard, start: await day(1, 18), end: await day(2, 6) },
      { employee_id: staff.guard, start: await day(2, 8), end: await day(2, 20) },
    ]
    const send = (actor: Actor) =>
      one<Json>(actor, 'select public.shift_plan($1::jsonb) as v', [JSON.stringify(items)])
    await expect(send(users.cashier)).rejects.toThrow(/FORBIDDEN/)
    expect(await send(users.owner)).toEqual({ added: 2, skipped: 1 })
    expect(await send(users.owner)).toEqual({ added: 0, skipped: 3 })
    const tomorrow = await raw<string>('select ($1::date + 1)::text as v', [today])
    const data = await board(users.owner, tomorrow, tomorrow)
    expect(data.shifts).toHaveLength(1)
    // Qorovulning ish joyi — kirish
    expect(data.shifts[0]).toMatchObject({ post: 'gate', state: 'planned' })
    // Har bir shoxobchada tayyor smena turlari bor
    expect(data.templates.map((item) => item.name)).toEqual(['Kunduzgi', 'Tungi'])
  })

  it("xodim smenani o'zi boshlaydi va tugatadi, birovnikini — yo'q", async () => {
    const id = await one<string>(users.cashier, 'select public.shift_start() as v')
    await expect(one(users.cashier, 'select public.shift_start() as v')).rejects.toThrow(
      /SHIFT_ALREADY_OPEN/,
    )
    await expect(
      one(users.cashier, 'select public.shift_start($1) as v', [staff.guard]),
    ).rejects.toThrow(/FORBIDDEN/)
    const data = await board(users.cashier)
    expect(data.me).toMatchObject({ id: staff.cashier, open_shift: id })
    expect(data.shifts.find((shift) => shift.id === id)).toMatchObject({
      state: 'now',
      mine: true,
      post: 'cashbox',
    })
    // Kassirda "smenalar" ruxsati bor — hammani ko'radi; ruxsati olib qo'yilgan operator — faqat o'zinikini
    await db.query(
      "update public.role_permissions set can_view = false where role = 'operator' and module = 'shifts'",
    )
    expect((await board(users.operator)).shifts).toHaveLength(0)
    await db.query(
      "update public.role_permissions set can_view = true where role = 'operator' and module = 'shifts'",
    )
    await expect(one(users.operator, 'select public.shift_finish($1) as v', [id])).rejects.toThrow(
      /FORBIDDEN/,
    )
    await one(users.cashier, 'select public.shift_finish($1, $2) as v', [id, 'Kassa topshirildi'])
    await expect(one(users.cashier, 'select public.shift_finish($1) as v', [id])).rejects.toThrow(
      /SHIFT_NOT_OPEN/,
    )
  })

  it("rejadagi smena boshlansa, yangisi yaratilmaydi; kechikish ko'rinadi", async () => {
    const id = await raw<string>(
      `insert into public.shifts (employee_id, status, scheduled_start, scheduled_end, post)
       values ($1, 'scheduled', now() - interval '40 minutes', now() + interval '8 hours', 'pumps')
       returning id as v`,
      [staff.operator],
    )
    // Kun almashish paytida ham topilsin: ikki kunlik oraliq
    const yesterday = await raw<string>('select ($1::date - 1)::text as v', [today])
    const find = async () =>
      (await board(users.owner, yesterday, today)).shifts.find((shift) => shift.id === id)
    expect(await find()).toMatchObject({ state: 'late', late_minutes: 40 })
    expect(await one(users.operator, 'select public.shift_start() as v')).toBe(id)
    expect(await find()).toMatchObject({ state: 'now', late_minutes: 40 })
  })

  it("akkauntga bog'lanmagan odam smena ocha olmaydi", async () => {
    await expect(one(users.accountant, 'select public.shift_start() as v')).rejects.toThrow(
      /EMPLOYEE_NOT_LINKED/,
    )
  })
})

describe('AI kamera jurnali', () => {
  let camera = ''

  it('kamera ish joyiga biriktiriladi', async () => {
    camera = await one<string>(
      users.owner,
      `insert into public.cameras (name, place, watch_post, watch_every)
       values ('Kolonka kamerasi', 'other', 'pumps', 5) returning id as v`,
    )
    cameraKey = await one<string>(users.admin, 'select public.camera_key_issue($1) as v', [camera])
    await expect(plan('kz_'.padEnd(67, '0'))).rejects.toThrow(/CAMERA_KEY_INVALID/)
  })

  it('pullik so‘rov belgilangan oraliqda bir marta', async () => {
    expect(await plan()).toMatchObject({ plates: false, work: { post: 'pumps' } })
    expect((await plan()).work).toBeNull()
    await db.query(
      "update private.camera_device_keys set last_work_at = now() - interval '5 minutes'",
    )
    expect((await plan()).work).toEqual({ post: 'pumps' })
  })

  it("ogohlantirilmagan xodimga yozuv bog'lanmaydi", async () => {
    expect(await seen({ activity: 'serving', note_uz: 'Mashinaga yoqilgʻi quymoqda' })).toEqual({
      saved: true,
      merged: false,
      activity: 'serving',
    })
    expect(
      await raw('select count(*)::int as v from public.work_logs where shift_id is null'),
    ).toBe(1)
    await db.query('delete from public.work_logs')
    await db.query('update public.employees set camera_notice_on = $1 where id = $2', [
      '2024-01-01', // ancha oldin: yarim tundan keyin ham shu testlar o'tsin
      staff.operator,
    ])
    await db.query(
      "update public.shifts set opened_at = now() - interval '90 minutes', scheduled_start = now() - interval '2 hours' where employee_id = $1 and status = 'open'",
      [staff.operator],
    )
  })

  it("bir xil ish bitta yozuvga yig'iladi, ishonchsiz ko'rilgani yozilmaydi", async () => {
    await seen({ activity: 'serving', time: ago(30), note_uz: 'Quymoqda', note_ru: 'Заправляет' })
    expect(await seen({ activity: 'serving', time: ago(25) })).toMatchObject({ merged: true })
    await seen({ activity: 'serving', time: ago(20) })
    expect(await seen({ activity: 'phone', time: ago(18), confidence: 40 })).toEqual({
      saved: false,
      reason: 'LOW_CONFIDENCE',
    })
    await seen({ activity: 'cleaning', time: ago(15), note_uz: 'Supurmoqda' })
    await expect(seen({ activity: 'dancing' })).rejects.toThrow(/EVENT_INVALID/)

    const logs = await rows(users.operator, 'select * from public.work_logs order by started_at')
    expect(logs.map((log) => [log.activity, log.frames])).toEqual([
      ['serving', 3],
      ['cleaning', 1],
    ])
    expect(logs[0]).toMatchObject({ note_ru: 'Заправляет', post: 'pumps' })
    const shift = (
      await board(users.owner, await raw('select ($1::date - 1)::text as v', [today]), today)
    ).shifts.find((item) => item.employee === 'Karimov Jasur')
    expect(shift?.work?.find((item) => item.activity === 'serving')?.minutes).toBe(15)
  })

  it("jurnalni rahbar va xodimning o'zi ko'radi, hamkasbi — yo'q", async () => {
    expect(await rows(users.owner, 'select id from public.work_logs')).toHaveLength(2)
    expect(await rows(users.operator, 'select id from public.work_logs')).toHaveLength(2)
    expect(await rows(users.cashier, 'select id from public.work_logs')).toHaveLength(0)
    const yesterday = await raw<string>('select ($1::date - 1)::text as v', [today])
    const mate = (await board(users.cashier, yesterday, today)).shifts.find(
      (item) => item.employee === 'Karimov Jasur',
    )
    expect(mate?.work).toBeNull()
    // Yozuvni hech kim qo'lda soxtalashtira olmaydi
    await expect(
      rows(
        users.owner,
        "insert into public.work_logs (post, activity, started_at, ended_at) values ('pumps', 'phone', now(), now())",
      ),
    ).rejects.toThrow(/permission denied/)
  })

  it("bitta joyda ikki kishi bo'lsa, kim ekani yozilmaydi", async () => {
    const id = await one<string>(users.owner, 'select public.shift_start($1, $2) as v', [
      staff.guard,
      'pumps',
    ])
    await seen({ activity: 'waiting', people: 2 })
    expect(
      await raw("select shift_id as v from public.work_logs where activity = 'waiting'"),
    ).toBeNull()
    await one(users.owner, 'select public.shift_finish($1) as v', [id])
    await db.query("delete from public.work_logs where activity = 'waiting'")
    await db.query(
      "update public.shifts set opened_at = now() - interval '3 hours', closed_at = now() - interval '2 hours' where id = $1",
      [id],
    )
  })

  it("xodim o'zi ham qayd yozadi", async () => {
    const shift = await raw<string>(
      "select id as v from public.shifts where employee_id = $1 and status = 'open'",
      [staff.operator],
    )
    const add = (actor: Actor) =>
      one(actor, 'select public.work_note_add($1, $2) as v', [shift, 'Filtrni almashtirdim'])
    await add(users.operator)
    await expect(add(users.cashier)).rejects.toThrow(/FORBIDDEN/)
  })

  it("Claude'ga smena haqida ism va hujjatsiz ma'lumot beriladi", async () => {
    const shift = await raw<string>(
      "select id as v from public.shifts where employee_id = $1 and status = 'open'",
      [staff.operator],
    )
    const context = await one<Json>(users.owner, 'select public.shift_ai_context($1) as v', [shift])
    expect(context).toMatchObject({ position: 'operator', workplace: 'pumps' })
    expect(JSON.stringify(context)).toContain('Filtrni almashtirdim')
    expect(JSON.stringify(context)).not.toContain('Karimov')
    await expect(
      one(users.operator, 'select public.shift_ai_context($1) as v', [shift]),
    ).rejects.toThrow(/FORBIDDEN/)
    await one(users.owner, 'select public.shift_ai_save($1, $2::jsonb, $3) as v', [
      shift,
      JSON.stringify({ uz: { title: 'A' }, ru: { title: 'Б' } }),
      'test-model',
    ])
    expect(await rows(users.operator, 'select * from public.shift_reports')).toHaveLength(1)
    expect(await rows(users.cashier, 'select * from public.shift_reports')).toHaveLength(0)
  })

  it("bo'sh ish joyi, kechikish va yopilmagan smena — AI nazoratda, ismi faqat saytda", async () => {
    await db.query('delete from public.work_logs')
    for (const minutes of [22, 17, 12, 6])
      await seen({ activity: 'absent', people: 0, time: ago(minutes) })
    await raw(
      `insert into public.shifts (employee_id, status, scheduled_start, scheduled_end, post)
       values ($1, 'scheduled', now() - interval '70 minutes', now() + interval '5 hours', 'gate') returning id as v`,
      [staff.guard],
    )
    await raw(
      `insert into public.shifts (employee_id, status, opened_at, post)
       values ($1, 'open', now() - interval '17 hours', 'cashbox') returning id as v`,
      [staff.cashier],
    )
    await db.query('select private.ai_run_checks()')
    const alerts = (
      await db.query<{ kind: string; severity: string; params: Json }>(
        "select kind, severity, params from public.ai_alerts where resolved_at is null and kind in ('post_empty', 'shift_late', 'shift_long') order by kind",
      )
    ).rows
    expect(alerts.map((alert) => [alert.kind, alert.severity])).toEqual([
      ['post_empty', 'warn'],
      ['shift_late', 'critical'],
      ['shift_long', 'warn'],
    ])
    expect(alerts[0]?.params).toMatchObject({ minutes: 16, post: 'pumps' })
    expect(alerts[1]?.params).toMatchObject({ employee: 'Tursunov Olim' })
    for (const sql of [
      'select public.ai_pending() as v',
      "select public.ai_ask_context('Smenalar qanday?') as v",
    ]) {
      const text = JSON.stringify(await one(users.owner, sql))
      expect(text).toContain('shift_late')
      expect(text).not.toContain('Tursunov')
      expect(text).not.toContain('Aliyeva')
    }
  })
})

describe('Server (soxta Claude)', () => {
  const env = {
    VITE_SUPABASE_URL: 'https://project.supabase.co',
    VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  }
  const tokens: Record<string, string> = {}
  const fakeFetch = async (url: string, init: RequestInit): Promise<Response> => {
    const name = /\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url)?.[1] ?? ''
    const bearer = /^Bearer (.+)$/.exec(
      (init.headers as Record<string, string>).Authorization ?? '',
    )?.[1]
    const args = JSON.parse(String(init.body)) as Record<string, unknown>
    const names = Object.keys(args)
    try {
      const value = await one(
        (bearer && tokens[bearer]) || 'anon',
        `select public.${name}(${names.map((key, index) => `${key} => $${index + 1}`).join(', ')}) as v`,
        names.map((key) =>
          args[key] !== null && typeof args[key] === 'object'
            ? JSON.stringify(args[key])
            : args[key],
        ),
      )
      // PostgREST "returns void" uchun bo'sh javob beradi
      return new Response(value === '' || value === null ? '' : JSON.stringify(value))
    } catch (error) {
      return new Response(JSON.stringify({ message: String(error) }), { status: 400 })
    }
  }
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1])

  it('/api/kamera: ish joyi kamerasi — raqam o‘qilmaydi, ish yoziladi, oralig‘ida so‘ralmaydi', async () => {
    const { handleCamera } = await import('../../api/kamera.ts')
    await db.query('delete from public.work_logs')
    await db.query('update private.camera_device_keys set last_work_at = null')
    const asked: string[] = []
    let broken = false
    const send = () =>
      handleCamera(
        new Request('https://site.test/api/kamera', {
          method: 'POST',
          headers: { 'content-type': 'image/jpeg', authorization: `Bearer ${cameraKey}` },
          body: jpeg,
        }),
        env,
        {
          fetch: fakeFetch,
          readPlate: async () => Promise.reject(new Error('not used')),
          readWork: async (_image, post) => {
            asked.push(post)
            if (broken) throw new Error('AI')
            return {
              activity: 'repair',
              people: 1,
              confidence: 88,
              noteUz: 'Shlangni tekshirmoqda',
              noteRu: 'Проверяет шланг',
              model: 'claude-haiku-5-5',
            }
          },
        },
      )
    const first = await send()
    expect(first.status).toBe(200)
    expect(await first.json()).toMatchObject({
      plate: null,
      reason: 'WORK_ONLY',
      work: { saved: true, activity: 'repair' },
    })
    expect(await raw('select note_uz as v from public.work_logs')).toBe('Shlangni tekshirmoqda')
    // 5 daqiqa o'tmagan — Claude chaqirilmaydi
    expect(await (await send()).json()).toMatchObject({ reason: 'NOT_DUE' })
    expect(asked).toEqual(['pumps'])
    broken = true
    await db.query('update private.camera_device_keys set last_work_at = null')
    expect((await send()).status).toBe(502)
  })

  it('/api/ai?task=shift: hisobot saqlanadi; ruxsatsiz — Claude chaqirilmaydi', async () => {
    const { handleAi } = await import('../../api/ai.ts')
    const two = (uz: string, ru: string) => ({ uz, ru })
    let calls = 0
    const unused = async () => Promise.reject(new Error('not used'))
    tokens['token-owner-xxxxxxxxxxxxxxxx'] = users.owner
    tokens['token-operator-xxxxxxxxxxxxx'] = users.operator
    const shift = await raw<string>(
      "select id as v from public.shifts where employee_id = $1 and status = 'open'",
      [staff.operator],
    )
    const call = (token: string, body: unknown) =>
      handleAi(
        new Request('https://site.test/api/ai?task=shift', {
          method: 'POST',
          headers: { authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        }),
        env,
        {
          fetch: fakeFetch,
          writer: {
            model: 'claude-opus-5-5',
            payroll: unused,
            explain: unused,
            summarize: unused,
            answer: unused,
            chat: unused,
            tanks: unused,
            receipt: unused,
            slip: unused,
            shift: async () => {
              calls += 1
              return {
                title: two('Tinch smena', 'Спокойная смена'),
                summary: two('Hammasi joyida.', 'Всё в порядке.'),
                done: [two('Shlang tekshirildi', 'Проверен шланг')],
                attention: [],
              }
            },
          },
        },
      )
    expect((await call('token-operator-xxxxxxxxxxxxx', { shift })).status).toBe(403)
    expect((await call('token-owner-xxxxxxxxxxxxxxxx', { shift: 'x' })).status).toBe(400)
    expect(calls).toBe(0)
    expect((await call('token-owner-xxxxxxxxxxxxxxxx', { shift })).status).toBe(200)
    expect(await raw("select content -> 'ru' ->> 'title' as v from public.shift_reports")).toBe(
      'Спокойная смена',
    )
  })

  it('chek: AI yozgan begona turkum, kelajak sana va manfiy summa oynaga tushmaydi', async () => {
    const { cleanReceipt, receiptImage } = await import('../../api/ai.ts')
    const context = { today: '2026-12-19', categories: [{ id: 'a', name: 'Elektr' }] }
    const answer = {
      amount: 125000.004,
      date: '2026-12-18',
      method: 'card' as const,
      category_id: 'a',
      description: ' Hudud elektr ',
      recipient: ' Hududiy elektr tarmoqlari ',
      time: '09:30',
      confidence: 93.4,
    }
    expect(cleanReceipt(answer, context)).toEqual({
      ...answer,
      amount: 125000,
      description: 'Hudud elektr',
      recipient: 'Hududiy elektr tarmoqlari',
      confidence: 93,
    })
    // Kartaga o'tkazma: to'liq karta raqami ko'rinib qolsa — faqat oxirgi 4 raqam qoladi;
    // noto'g'ri soat tashlanadi
    expect(
      cleanReceipt(
        { ...answer, recipient: 'ALISHER K. 8600 1234 5678 9012', time: '25:61' },
        context,
      ),
    ).toMatchObject({ recipient: 'ALISHER K. •••• 9012', time: null })
    expect(
      cleanReceipt(
        {
          ...answer,
          amount: -5,
          date: '2027-01-01',
          category_id: 'b',
          description: ' ',
          recipient: ' ',
        },
        context,
      ),
    ).toMatchObject({
      amount: null,
      date: null,
      category_id: null,
      description: null,
      recipient: null,
    })
    expect(receiptImage('data:image/jpeg;base64,/9j/4AAQ')).toMatchObject({
      mediaType: 'image/jpeg',
    })
    expect(receiptImage('data:image/svg+xml;base64,AAAA')).toBeNull()
    expect(receiptImage('https://site.test/a.jpg')).toBeNull()
  })
})

describe('Oylik', () => {
  it('oylik maosh kunlarga, foiz savdoga qarab hisoblanadi', async () => {
    await db.query(
      `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
       values ('petrol', 'AI-92', 'АИ-92', 'l', 10000)`,
    )
    await db.query(
      `insert into public.fuel_transactions (fuel_category_id, quantity, unit_price, amount, payment_method, sold_at, employee_id)
       select id, 100, 10000, 1000000, 'cash', now(), $1 from public.fuel_categories limit 1`,
      [staff.cashier],
    )
    const row = await payOf(staff.cashier)
    const [year, index] = month.split('-').map(Number) as [number, number]
    const days = new Date(Date.UTC(year, index, 0)).getUTCDate()
    const passed = Number(today.slice(8))
    expect(Number(row.base_full)).toBe(3_100_000)
    expect(Number(row.base_now)).toBe(Math.round((3_100_000 / days) * passed))
    expect(Number(row.percent)).toBe(10_000)
    expect(Number(row.total_full)).toBe(3_110_000)
  })

  it("oy o'rtasida ishga kirgan va ketgan xodim faqat ishlagan kunlari uchun oladi", async () => {
    const id = await save(
      users.owner,
      null,
      { full_name: 'Yarim oy', hired_on: '2026-06-11', left_on: '2026-06-20', is_active: false },
      null,
      null,
      { kind: 'month', amount: 3_000_000, starts_on: '2026-06-01' },
    )
    // Iyunda 30 kun: 10 kun ishlagan
    expect(Number((await payOf(id, '2026-06-01')).base_full)).toBe(1_000_000)
    // Stavka oy o'rtasida oshsa, har bir kun o'z stavkasi bilan
    await one(
      users.owner,
      "insert into public.pay_rates (employee_id, starts_on, kind, amount) values ($1, '2026-06-16', 'month', 6000000) returning id as v",
      [id],
    )
    expect(Number((await payOf(id, '2026-06-01')).base_full)).toBe(1_500_000)
    expect(await payOf(id, '2026-08-01')).toBeUndefined()
  })

  it("smenaga va soatiga to'lanadi", async () => {
    await one(
      users.owner,
      "insert into public.pay_rates (employee_id, starts_on, kind, amount) values ($1, '2026-05-01', 'shift', 150000) returning id as v",
      [staff.guard],
    )
    await db.query(
      `insert into public.shifts (employee_id, status, scheduled_start, scheduled_end, opened_at, closed_at) values
        ($1, 'closed', '2026-05-03 08:00+05', '2026-05-03 20:00+05', '2026-05-03 08:40+05', '2026-05-03 20:00+05'),
        ($1, 'closed', null, null, '2026-05-05 08:00+05', '2026-05-05 18:30+05')`,
      [staff.guard],
    )
    expect(await payOf(staff.guard, '2026-05-01')).toMatchObject({
      shifts: 2,
      late: 1,
      base_full: 300000,
    })
    await one(
      users.owner,
      "update public.pay_rates set kind = 'hour', amount = 20000 where employee_id = $1 returning id as v",
      [staff.guard],
    )
    // 11.33 + 10.5 soat
    expect(Number((await payOf(staff.guard, '2026-05-01')).base_full)).toBe(436_600)
  })

  it("bonus, jarima va to'lov: qolgan summa o'zi chiqadi, pul xarajatga tushadi", async () => {
    const item = (actor: Actor, kind: string, amount: number) =>
      one(
        actor,
        "insert into public.pay_items (employee_id, month, kind, amount, note) values ($1, '2026-05-01', $2, $3, 'Sabab') returning id as v",
        [staff.guard, kind, amount],
      )
    await item(users.accountant, 'bonus', 100_000)
    await item(users.owner, 'fine', 36_600)
    await expect(item(users.cashier, 'bonus', 1)).rejects.toThrow(/row-level/)

    const pay = (actor: Actor, amount: number) =>
      one<string>(actor, "select public.payroll_pay($1, '2026-05-15', $2, 'cash', 'Avans') as v", [
        staff.guard,
        amount,
      ])
    await expect(pay(users.cashier, 1000)).rejects.toThrow(/FORBIDDEN/)
    await expect(pay(users.owner, -5)).rejects.toThrow(/PAYMENT_INVALID/)
    const id = await pay(users.owner, 200_000)
    expect(await payOf(staff.guard, '2026-05-01')).toMatchObject({
      bonus: 100000,
      fine: 36600,
      total_full: 500000,
      paid: 200000,
      left_full: 300000,
    })
    const expense = await raw<Json>(
      'select to_jsonb(e) as v from public.expenses e where id = $1',
      [id],
    )
    expect(expense).toMatchObject({
      source: 'payroll',
      period_month: '2026-05-01',
      employee_id: staff.guard,
      created_by: users.owner,
    })
  })

  it("xodim faqat o'z oyligini ko'radi", async () => {
    const mine = await payroll(users.cashier)
    expect(mine.all).toBe(false)
    expect(mine.rows.map((row) => row.employee_id)).toEqual([staff.cashier])
    expect((await payroll(users.owner)).rows.length).toBeGreaterThan(1)
    // Oylik to'lovi kassirning xarajatlar ro'yxatida ham ko'rinmaydi
    expect(await rows(users.cashier, 'select id from public.expenses')).toHaveLength(0)
  })
})

describe('Shoxobchalar alohida', () => {
  it("boshqa shoxobcha xodimi, smenasi va jurnali ko'rinmaydi", async () => {
    const other = await raw<string>(
      `insert into public.branches (station_id, name_uz, name_ru)
       select station_id, 'Ikkinchi', 'Вторая' from public.branches limit 1 returning id as v`,
    )
    // Yangi shoxobchada ham tayyor smena turlari bor
    expect(
      await raw('select count(*)::int as v from data.shift_templates where branch_id = $1', [
        other,
      ]),
    ).toBe(2)
    await db.query('select set_config($1, $2, false)', ['app.branch_id', other])
    try {
      const data = await board(users.admin)
      expect(data.shifts).toHaveLength(0)
      expect((await payroll(users.admin)).rows).toHaveLength(0)
      for (const table of ['employee_private', 'pay_rates', 'work_logs', 'shift_reports']) {
        expect(await rows(users.admin, `select * from public.${table}`)).toHaveLength(0)
      }
      // Birinchi shoxobcha xodimiga ikkinchisidan stavka yozib bo'lmaydi
      await expect(
        rows(
          users.admin,
          "insert into public.pay_rates (employee_id, starts_on, kind, amount) values ($1, '2026-01-01', 'month', 1)",
          [staff.guard],
        ),
      ).rejects.toThrow(/EMPLOYEE_NOT_FOUND/)
    } finally {
      await db.query("select set_config('app.branch_id', '', false)")
    }
  })

  it('kirmagan odamga hammasi yopiq', async () => {
    for (const sql of [
      'select * from public.employee_private',
      'select * from public.work_logs',
      'select public.shift_board(current_date, current_date)',
      'select public.payroll_month()',
      'select public.day_report()',
    ]) {
      await expect(rows('anon', sql)).rejects.toThrow(/permission denied/)
    }
  })
})
