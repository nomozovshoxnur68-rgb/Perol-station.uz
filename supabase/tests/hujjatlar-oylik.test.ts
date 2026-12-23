import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * AC bosqich: zapravka hujjatlari, oylik sxemalari, budjet, xizmat ko'rsatilgan mashinalar
 * va AI yozadigan kelish vaqti.
 *
 * Oylik testlari o'tgan oyda (2026-mart, 31 kun): kutilgan summalar qo'lda hisoblangan.
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

type Json = Record<string, unknown>

let db: PGlite
const users = { admin: '', owner: '', manager: '', accountant: '', cashier: '', operator: '' }
const MARCH = '2026-03-01'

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
const hire = (name: string, rate: Json | null, card: Json = {}) =>
  one<string>(
    users.owner,
    'select public.employee_save(null, $1::jsonb, null, null, $2::jsonb) as v',
    [
      JSON.stringify({ full_name: name, position_key: 'operator', ...card }),
      rate && JSON.stringify({ starts_on: '2026-01-01', ...rate }),
    ],
  )
/** Toshkent vaqti: t(5, 8) → 5-mart soat 08:00 */
const t = (day: number, hour: number, minute = 0) =>
  `2026-03-${String(day).padStart(2, '0')}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+05:00`
interface ShiftArgs {
  plan?: [string, string]
  came?: [string, string]
  pause?: number
  post?: string
  status?: string
}
const shift = (employee: string, args: ShiftArgs) =>
  raw<string>(
    `insert into public.shifts
       (employee_id, status, scheduled_start, scheduled_end, opened_at, closed_at, break_minutes, post)
     values ($1, $2::public.shift_status, $3, $4, $5, $6, $7, $8) returning id as v`,
    [
      employee,
      args.status ?? (args.came ? 'closed' : 'scheduled'),
      args.plan?.[0] ?? null,
      args.plan?.[1] ?? null,
      args.came?.[0] ?? null,
      args.came?.[1] ?? null,
      args.pause ?? 0,
      args.post ?? 'pumps',
    ],
  )
interface Payroll {
  budget: Json | null
  budget_prev: number | null
  service: Record<string, { cars: number; source: string | null; shared: number }>
  rows: Json[]
}
const payroll = (month = MARCH, actor: Actor = users.owner) =>
  one<Payroll>(actor, 'select public.payroll_month($1) as v', [month])
const payOf = async (employee: string, month = MARCH) =>
  (await payroll(month)).rows.find((row) => row.employee_id === employee) as Json

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.manager = await makeStaff('menejer@example.com', 'manager')
  users.accountant = await makeStaff('buxgalter@example.com', 'accountant')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.operator = await makeStaff('operator@example.com', 'operator')
}, 300_000)

afterAll(async () => {
  await db?.close()
})

describe('oylik sxemalari: qo‘lda hisoblangan summalar', () => {
  it('oylik: kelinmagan kun ayiriladi, faqat ish kunlari belgilangan bo‘lsa', async () => {
    const cut = await hire('Kesiladi', { kind: 'month', amount: 2_600_000, work_days: 26 })
    const full = await hire('Kesilmaydi', { kind: 'month', amount: 2_600_000 })
    for (const id of [cut, full]) {
      await shift(id, { plan: [t(2, 8), t(2, 20)], came: [t(2, 8), t(2, 20)] })
      // 3-mart: kelmagan. 4-mart: ikkala smenaga ham kelmagan — bitta kun
      await shift(id, { plan: [t(3, 8), t(3, 20)] })
      await shift(id, { plan: [t(4, 8), t(4, 13)] })
      await shift(id, { plan: [t(4, 14), t(4, 20)] })
      // 5-mart: ertalabkisiga kelmagan, lekin kechqurun ishlagan — ayirilmaydi
      await shift(id, { plan: [t(5, 8), t(5, 12)] })
      await shift(id, { came: [t(5, 14), t(5, 20)] })
      // 6-mart: ta'til — rahbar smenani bekor qilgan
      await shift(id, { plan: [t(6, 8), t(6, 20)], status: 'cancelled' })
    }
    expect(await payOf(cut)).toMatchObject({
      month_now: 2_600_000,
      missed: 4,
      missed_days: 2,
      absence: 200_000,
      total_now: 2_400_000,
      total_full: 2_400_000,
    })
    expect(await payOf(full)).toMatchObject({ missed_days: 2, absence: 0, total_now: 2_600_000 })
  })

  it('ayirma oylikdan oshmaydi', async () => {
    const id = await hire('Umuman kelmagan', { kind: 'month', amount: 1_000_000, work_days: 1 })
    await shift(id, { plan: [t(3, 8), t(3, 20)] })
    await shift(id, { plan: [t(4, 8), t(4, 20)] })
    expect(await payOf(id)).toMatchObject({ absence: 1_000_000, total_now: 0 })
  })

  it('kunlik: bir kunda ikki smena — bitta pul', async () => {
    const id = await hire('Kunlik', { kind: 'day', amount: 180_000 })
    await shift(id, { came: [t(2, 8), t(2, 12)] })
    await shift(id, { came: [t(2, 14), t(2, 20)] })
    await shift(id, { came: [t(3, 8), t(3, 20)] })
    expect(await payOf(id)).toMatchObject({
      shifts: 3,
      days: 2,
      shift_pay: 360_000,
      total_now: 360_000,
    })
    const detail = await one<{ rows: { pay: number }[] }>(
      users.owner,
      'select public.payroll_detail($1, $2) as v',
      [id, MARCH],
    )
    expect(detail.rows.map((row) => Number(row.pay))).toEqual([180_000, 0, 180_000])
  })

  it('smenabay va soatbay: tanaffus, ustama, foiz, mukofot, jarima, avans', async () => {
    const perShift = await hire('Smenabay', {
      kind: 'shift',
      amount: 150_000,
      overtime_rate: 15_000,
      sales_percent: 1,
    })
    // 12 soat rejada, 14 soat ishladi: 150 000 + 2 × 15 000
    await shift(perShift, { plan: [t(2, 8), t(2, 20)], came: [t(2, 8), t(2, 22)] })
    await shift(perShift, { plan: [t(3, 8), t(3, 20)], came: [t(3, 8), t(3, 20)] })
    const fuel = await raw<string>(
      `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
       values ('propane', 'Propan', 'Пропан', 'l', 6500) returning id as v`,
    )
    await db.query(
      `insert into public.fuel_transactions (fuel_category_id, quantity, unit_price, amount, sold_at, employee_id)
       values ($1, 100, 6500, 650000, $2, $3)`,
      [fuel, t(2, 12), perShift],
    )
    for (const [kind, amount] of [
      ['bonus', 50_000],
      ['allowance', 20_000],
      ['fine', 30_000],
    ]) {
      await db.query(
        'insert into public.pay_items (employee_id, month, kind, amount, note) values ($1, $2, $3, $4, $5)',
        [perShift, MARCH, kind, amount, 'Test sababi'],
      )
    }
    await one(users.owner, 'select public.payroll_pay($1, $2, $3, $4, $5) as v', [
      perShift,
      MARCH,
      100_000,
      'cash',
      'avans',
    ])
    // 300 000 + 30 000 + 6 500 + 50 000 + 20 000 − 30 000 = 376 500
    expect(await payOf(perShift)).toMatchObject({
      shift_pay: 300_000,
      overtime_hours: 2,
      overtime_pay: 30_000,
      percent: 6_500,
      total_now: 376_500,
      paid: 100_000,
      left_now: 276_500,
    })

    const perHour = await hire('Soatbay', { kind: 'hour', amount: 20_000 })
    // 12 soat − 1 soat tanaffus = 11 soat
    await shift(perHour, { came: [t(2, 8), t(2, 20)], pause: 60 })
    expect(await payOf(perHour)).toMatchObject({ hours: 11, total_now: 220_000 })
  })

  it('oy o‘rtasida sxema o‘zgarsa — har kun o‘z stavkasi bilan', async () => {
    const id = await hire('O‘zgargan', { kind: 'month', amount: 3_100_000 })
    await db.query(
      "insert into public.pay_rates (employee_id, starts_on, kind, amount) values ($1, '2026-03-11', 'day', 200000)",
      [id],
    )
    await shift(id, { came: [t(5, 8), t(5, 20)] })
    await shift(id, { came: [t(12, 8), t(12, 20)] })
    // 10 kun × 100 000 + 1 kun × 200 000
    expect(await payOf(id)).toMatchObject({
      month_now: 1_000_000,
      shift_pay: 200_000,
      total_now: 1_200_000,
    })
  })

  it('prognoz: ertangi ikki smenali kunlik — bitta kun puli', async () => {
    const id = await hire('Rejali', { kind: 'day', amount: 100_000 })
    const day = await raw<string>('select (private.tashkent_date(now()) + 1)::text as v')
    await shift(id, { plan: [`${day}T08:00:00+05:00`, `${day}T12:00:00+05:00`] })
    await shift(id, { plan: [`${day}T14:00:00+05:00`, `${day}T18:00:00+05:00`] })
    expect(await payOf(id, `${day.slice(0, 7)}-01`)).toMatchObject({
      plan_shifts: 2,
      plan_pay: 100_000,
      forecast: 100_000,
    })
  })

  it('ochiq smena faqat o‘z oyida ko‘rinadi', async () => {
    const id = await hire('Ochiq', { kind: 'shift', amount: 100_000 })
    await db.query(
      "insert into public.shifts (employee_id, status, opened_at, post) values ($1, 'open', now(), 'yard')",
      [id],
    )
    const month = await raw<string>(
      "select to_char(private.tashkent_date(now()), 'YYYY-MM-01') as v",
    )
    expect((await payOf(id, month)).open_shifts).toBe(1)
    expect((await payOf(id)).open_shifts).toBe(0)
  })

  it('ish kunlari faqat oylik sxemaga yoziladi', async () => {
    await expect(hire('Xato', { kind: 'shift', amount: 1, work_days: 26 })).rejects.toThrow(
      /pay_rates_work_days_check/,
    )
  })
})

describe('oylikka ajratilgan pul', () => {
  const save = (actor: Actor, month: string, amount: number) =>
    one(actor, 'select public.payroll_budget_save($1, $2, $3) as v', [month, amount, null])

  it('rahbar belgilaydi, kassir belgilay olmaydi va ko‘rmaydi', async () => {
    await save(users.owner, MARCH, 20_000_000)
    expect((await payroll()).budget).toMatchObject({ amount: 20_000_000 })
    await expect(save(users.cashier, MARCH, 1)).rejects.toThrow(/FORBIDDEN/)
    expect(await payroll(MARCH, users.cashier)).toMatchObject({ budget: null, budget_prev: null })
    expect(await payroll('2026-04-01')).toMatchObject({ budget: null, budget_prev: 20_000_000 })
  })

  it('0 — belgilangan summani olib tashlaydi; manfiy — xato', async () => {
    await save(users.owner, MARCH, 0)
    expect((await payroll()).budget).toBeNull()
    await expect(save(users.owner, MARCH, -5)).rejects.toThrow(/AMOUNT_INVALID/)
  })
})

describe('kim nechta mashinaga xizmat qildi', () => {
  it('mashinalar smenadagilarga bo‘linadi, xodimsiz sotuv — ishlagan soatiga qarab', async () => {
    const a = await hire('Birinchi', { kind: 'shift', amount: 1 })
    const b = await hire('Ikkinchi', { kind: 'shift', amount: 1 })
    const till = await hire('Kassir', { kind: 'shift', amount: 1 }, { position_key: 'cashier' })
    const first = await shift(a, { came: [t(20, 8), t(20, 20)] })
    await shift(b, { came: [t(20, 14), t(20, 20)] })
    await shift(till, { came: [t(20, 7), t(20, 20)], post: 'cashbox' })
    const arrive = (hour: number, status = 'new') =>
      db.query(
        `insert into public.camera_events (camera_name, event_type, status, occurred_at)
         values ('Kirish', 'vehicle_arrival', $2::public.camera_event_status, $1)`,
        [t(20, hour), status],
      )
    // 07:30 — kolonkada hech kim yo'q → kassir; 10, 11 — birinchi; 15, 16 — ikkalasiga yarimdan
    await db.query(
      `insert into public.camera_events (camera_name, event_type, occurred_at)
       values ('Kirish', 'vehicle_arrival', $1)`,
      [t(20, 7, 30)],
    )
    for (const hour of [10, 11, 15, 16]) await arrive(hour)
    await arrive(17, 'dismissed')
    await arrive(23)
    const fuel = await raw<string>('select id as v from public.fuel_categories limit 1')
    await db.query(
      `insert into public.fuel_transactions (fuel_category_id, quantity, unit_price, amount, sold_at)
       values ($1, 100, 9000, 900000, $2)`,
      [fuel, t(20, 21)],
    )
    const { service, rows } = await payroll()
    // 12 soat : 6 soat → 600 000 : 300 000
    expect(service[a]).toEqual({ cars: 3, source: 'camera', shared: 600_000 })
    expect(service[b]).toEqual({ cars: 1, source: 'camera', shared: 300_000 })
    expect(service[till]).toEqual({ cars: 1, source: 'camera', shared: 0 })
    // Taxminiy savdo foizga va oylikka tushmaydi
    expect(rows.find((row) => row.employee_id === a)).toMatchObject({ sales: 0, total_now: 1 })

    const board = await one<{ service: Payroll['service'] }>(
      users.manager,
      "select public.shift_board('2026-03-20', '2026-03-20') as v",
    )
    expect(board.service[first]).toEqual({ cars: 3, source: 'camera', shared: 600_000 })
  })

  it('boshqa xodimning ma’lumoti oddiy xodimga ko‘rinmaydi', async () => {
    expect((await payroll(MARCH, users.operator)).service).toEqual({})
    const board = await one<{ service: Json }>(
      users.operator,
      "select public.shift_board('2026-03-20', '2026-03-20') as v",
    )
    expect(board.service).toEqual({})
  })
})

describe('AI kelgan vaqtni yozadi', () => {
  let camera = ''
  let key = ''
  const plan = () =>
    one<{ work: Json | null }>('anon', 'select public.camera_image_plan($1) as v', [key])
  const seen = (data: Json) =>
    one<Json>('anon', 'select public.camera_work_save($1, $2::jsonb) as v', [
      key,
      JSON.stringify({ confidence: 90, people: 1, activity: 'serving', ...data }),
    ])
  const status = (id: string) =>
    raw<Json>('select to_jsonb(s) as v from public.shifts s where s.id = $1', [id])
  const soon = async (employee: string, minutes = 20) =>
    raw<string>(
      `insert into public.shifts (employee_id, status, scheduled_start, scheduled_end, post)
       values ($1, 'scheduled', now() + make_interval(mins => $2), now() + interval '10 hours', 'pumps')
       returning id as v`,
      [employee, minutes],
    )

  beforeAll(async () => {
    camera = await one<string>(
      users.owner,
      `insert into public.cameras (name, place, watch_post, watch_every)
       values ('Kolonka', 'other', 'pumps', 5) returning id as v`,
    )
    key = await one<string>(users.admin, 'select public.camera_key_issue($1) as v', [camera])
  })

  it('smenaga 20 daqiqa qolganda ko‘rindi — kelgan vaqti yoziladi', async () => {
    const quiet = await hire('Ogohlantirilmagan', null)
    const noNotice = await soon(quiet)
    expect((await plan()).work).toBeNull()
    await db.query('delete from public.shifts where id = $1', [noNotice])

    const id = await hire('Kamerali', null, { camera_notice_on: '2026-01-01' })
    const row = await soon(id)
    expect((await plan()).work).toEqual({ post: 'pumps' })
    await seen({ activity: 'absent', people: 0 })
    await seen({ confidence: 40 })
    expect(await status(row)).toMatchObject({ status: 'scheduled' })
    expect(await seen({})).toMatchObject({ saved: true })
    expect(await status(row)).toMatchObject({ status: 'open', open_source: 'camera' })
  })

  it('smenada odam bor: ikkinchisi faqat ikki kishi ko‘ringanda yoziladi', async () => {
    const id = await hire('Almashuvchi', null, { camera_notice_on: '2026-01-01' })
    const row = await soon(id)
    await seen({ people: 1 })
    expect(await status(row)).toMatchObject({ status: 'scheduled' })
    await seen({ people: 2 })
    expect(await status(row)).toMatchObject({ status: 'open', open_source: 'camera' })
  })

  it('ikki kishi kutilsa yoki rejim qo‘lda bo‘lsa — yozilmaydi', async () => {
    const a = await hire('Kutilgan A', null, { camera_notice_on: '2026-01-01' })
    const b = await hire('Kutilgan B', null, { camera_notice_on: '2026-01-01' })
    const first = await soon(a)
    const second = await soon(b)
    await seen({ people: 5 })
    expect(await status(first)).toMatchObject({ status: 'scheduled' })
    await db.query('delete from public.shifts where id = $1', [second])
    await one(users.owner, "select public.work_mode_set('shift_open', 'manual') as v")
    await seen({ people: 5 })
    expect(await status(first)).toMatchObject({ status: 'scheduled' })
  })
})

describe('zapravka hujjatlari', () => {
  const PDF = Buffer.from('%PDF-1.4 sinov hujjati').toString('base64')
  const card = {
    kind: 'license',
    title: 'Gaz sotish litsenziyasi',
    number: 'AB-123',
    issued_by: 'Vazirlik',
    issued_on: '2026-01-10',
    expires_on: '2027-01-10',
  }
  const save = (actor: Actor, id: string | null, data: Json, file: Json | null = null) =>
    one<string>(actor, 'select public.document_save($1, $2::jsonb, $3::jsonb) as v', [
      id,
      JSON.stringify(data),
      file && JSON.stringify(file),
    ])
  interface Doc {
    id: string
    number: string | null
    expires_on: string
    archived_at: string | null
    files: { id: string; expires_on: string; size: number }[]
    views: { name: string }[]
  }
  const panel = (actor: Actor) =>
    one<{ can_open: boolean; documents: Doc[] }>(actor, 'select public.documents_panel() as v')
  const open = (actor: Actor, file: string) =>
    one<{ name: string; mime: string; data: string }>(
      actor,
      'select public.document_open($1) as v',
      [file],
    )
  let id = ''
  let file = ''

  it('menejer yuklaydi, lekin asl nusxani faqat ega va admin ochadi', async () => {
    id = await save(users.manager, null, card, {
      name: 'litsenziya.pdf',
      mime: 'application/pdf',
      data: PDF,
    })
    const list = await panel(users.manager)
    expect(list.can_open).toBe(false)
    file = list.documents[0]?.files[0]?.id ?? ''
    expect(JSON.stringify(list)).not.toContain(PDF)

    for (const actor of [users.manager, users.accountant, users.cashier, users.operator]) {
      await expect(open(actor, file)).rejects.toThrow(/FORBIDDEN/)
    }
    await expect(open('anon', file)).rejects.toThrow(/permission denied/)
    for (const actor of [users.owner, users.admin]) {
      expect(await open(actor, file)).toEqual({
        name: 'litsenziya.pdf',
        mime: 'application/pdf',
        data: PDF,
      })
    }
  })

  it('kim ochgani yoziladi; menejer ochganlar ro‘yxatini ko‘rmaydi', async () => {
    expect((await panel(users.owner)).documents[0]?.views).toHaveLength(2)
    expect((await panel(users.manager)).documents[0]?.views).toEqual([])
  })

  it('jadvalga to‘g‘ridan-to‘g‘ri kirib bo‘lmaydi (ega ham)', async () => {
    for (const table of ['documents', 'document_files', 'document_views', 'pay_budgets']) {
      await expect(queryAs(db, users.owner, `select * from data.${table}`)).rejects.toThrow(
        /permission denied/,
      )
    }
  })

  it('kassir ro‘yxatni ham ko‘rmaydi', async () => {
    await expect(panel(users.cashier)).rejects.toThrow(/FORBIDDEN/)
    await expect(save(users.cashier, null, card)).rejects.toThrow(/FORBIDDEN/)
  })

  it('uzaytirish: yangi nusxa qo‘shiladi, eskisi o‘z sanasi bilan qoladi', async () => {
    await save(
      users.owner,
      id,
      { ...card, issued_on: '2026-02-01', expires_on: '2028-02-01' },
      { name: 'yangi.pdf', mime: 'application/pdf', data: PDF },
    )
    const doc = (await panel(users.owner)).documents[0]
    expect(doc?.files.map((item) => item.expires_on)).toEqual(['2028-02-01', '2027-01-10'])
  })

  it('soxta fayl, xato sanalar rad etiladi', async () => {
    const html = Buffer.from('<html><script>1</script></html>').toString('base64')
    await expect(
      save(users.owner, null, card, { name: 'a.pdf', mime: 'application/pdf', data: html }),
    ).rejects.toThrow(/DOCUMENT_FILE/)
    await expect(
      save(users.owner, null, card, { name: 'a.html', mime: 'text/html', data: html }),
    ).rejects.toThrow(/DOCUMENT_FILE/)
    await expect(save(users.owner, null, { ...card, expires_on: '2025-01-01' })).rejects.toThrow(
      /DOCUMENT_DATES/,
    )
    await expect(save(users.owner, null, { ...card, issued_on: '2999-01-01' })).rejects.toThrow(
      /TIME_IN_FUTURE/,
    )
  })

  it('arxiv: menejer qila olmaydi; ega sabab bilan oladi va qaytaradi', async () => {
    const archive = (actor: Actor, reason: string | null) =>
      one(actor, 'select public.document_archive($1, $2) as v', [id, reason])
    await expect(archive(users.manager, 'Kerak emas')).rejects.toThrow(/FORBIDDEN/)
    await archive(users.owner, 'Yangisi olindi')
    expect((await panel(users.owner)).documents[0]?.archived_at).not.toBeNull()
    await expect(save(users.owner, id, card)).rejects.toThrow(/DOCUMENT_NOT_FOUND/)
    await archive(users.owner, null)
    expect((await panel(users.owner)).documents[0]?.archived_at).toBeNull()
  })

  it('boshqa shoxobchaning hujjati ochilmaydi', async () => {
    const other = await one<string>(
      users.admin,
      "insert into public.branches (name_uz) values ('Sergeli') returning id as v",
    )
    const foreign = await raw<string>(
      `with d as (
         insert into data.documents (branch_id, kind, title) values ($1, 'other', 'Begona') returning id
       )
       insert into data.document_files (branch_id, document_id, name, mime, size, content)
       select $1, d.id, 'x.pdf', 'application/pdf', 1, 'x' from d returning id as v`,
      [other],
    )
    await expect(open(users.owner, foreign)).rejects.toThrow(/DOCUMENT_NOT_FOUND/)
    expect((await panel(users.owner)).documents.map((doc) => doc.id)).toEqual([id])
  })
})
