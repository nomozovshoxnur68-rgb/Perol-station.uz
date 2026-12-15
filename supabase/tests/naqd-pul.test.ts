import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, openCashierShift, queryAs } from './db.ts'

/**
 * U bosqich: Naqd pul paneli va oylik hisobi.
 *   - naqd pul kupyuralar bo'yicha kiritiladi, jami summani server hisoblaydi;
 *   - yozayotganda qoralama bo'lib saqlanadi, "Saqlash va qulflash" — qulflaydi;
 *     smena yopilganda yoki kun tugaganda qoralama o'zi qulflanadi;
 *   - kassir faqat bugun va o'z smenasida kiritadi; smenada bo'lmagan xodimga — qulf;
 *   - qulflanganini faqat Administrator sabab bilan o'zgartiradi (tarix saqlanadi);
 *   - qulflangan sanoq kunning "kassa sanog'i (yopilish)" yozuviga aylanadi;
 *   - kassir ko'r sanoq qiladi: kutilgan summani faqat rahbar ko'radi;
 *   - oylik: ishlagan kunlar, kelmagan smenalar, qolgan reja va prognoz.
 */

type Json = Record<string, unknown>
interface Page {
  day: string
  count: (Json & { status: string; total: number; hidden?: boolean }) | null
  can_enter: boolean
  can_edit: boolean
  see_all: boolean
  shift: Json & { state: string }
  expected: (Json & { expected: number; gap: number | null }) | null
  recent: Json[]
}

let db: PGlite
const users = { admin: '', owner: '', cashier: '', cashier2: '' }
let today = ''
let yesterday = ''
let cashierShift = ''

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
const page = (actor: Actor, day: string | null = null) =>
  one<Page>(actor, 'select public.naqd_pul($1::date) as v', [day])
const save = (
  actor: Actor,
  notes: Json,
  coins: Json | null = null,
  lock = false,
  day: string | null = null,
) =>
  one<Json & { status: string; total: number }>(
    actor,
    'select public.naqd_pul_save($1::jsonb, $2::jsonb, $3, $4, $5::date) as v',
    [JSON.stringify(notes), coins === null ? null : JSON.stringify(coins), null, lock, day],
  )
const edit = (actor: Actor, id: string, notes: Json, reason: string) =>
  one<Json & { total: number; history: Json[] }>(
    actor,
    'select public.naqd_pul_edit($1, $2::jsonb, $3::jsonb, $4) as v',
    [id, JSON.stringify(notes), '{}', reason],
  )
const closingOf = (day: string) =>
  raw<Json | null>(
    `select to_jsonb(c) as v from data.cash_records c
     where c.record_type = 'closing' and c.voided_at is null
       and private.tashkent_date(c.recorded_at) = $1::date
     order by c.recorded_at desc limit 1`,
    [day],
  )

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.cashier2 = await makeStaff('kassir2@example.com', 'cashier')
  today = await raw('select private.tashkent_date(now())::text as v')
  yesterday = await raw('select (private.tashkent_date(now()) - 1)::text as v')
  // Ikkinchi kassirning xodim kartasi bor, lekin bugun smenasi yo'q
  await one(users.owner, 'select public.employee_save(null, $1::jsonb, null, null, null) as v', [
    JSON.stringify({
      full_name: 'Karimov Jasur',
      position_key: 'cashier',
      profile_id: users.cashier2,
    }),
  ])
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('Smena qoidasi', () => {
  it('smenada bo‘lmagan kassirga panel qulf', async () => {
    const data = await page(users.cashier)
    expect(data.shift.state).toBe('none')
    expect(data.can_enter).toBe(false)
    expect(data.expected).toBeNull()
    await expect(save(users.cashier, { '200000': 1 })).rejects.toThrow(/NOT_ON_SHIFT/)
  })

  it('kassir o‘tgan kunni ocha olmaydi', async () => {
    await expect(page(users.cashier, yesterday)).rejects.toThrow(/ONLY_TODAY/)
  })

  it('jadvaldan to‘g‘ridan-to‘g‘ri o‘qib bo‘lmaydi', async () => {
    await expect(queryAs(db, users.owner, 'select * from data.cash_counts')).rejects.toThrow(
      /permission denied/,
    )
  })
})

describe('Kupyuralar bo‘yicha sanash', () => {
  beforeAll(async () => {
    cashierShift = await openCashierShift(db, users.owner, users.cashier, 'Aliyeva Nilufar')
  })

  it('smenadagi kassirga panel ochiq', async () => {
    const data = await page(users.cashier)
    expect(data.shift.state).toBe('open')
    expect(data.can_enter).toBe(true)
    expect(data.count).toBeNull()
  })

  it('noto‘g‘ri kupyura, manfiy yoki kasr son — xato', async () => {
    await expect(save(users.cashier, { '300000': 1 })).rejects.toThrow(/COUNT_INVALID/)
    await expect(save(users.cashier, { '200000': -1 })).rejects.toThrow(/COUNT_INVALID/)
    await expect(save(users.cashier, { '200000': 1.5 })).rejects.toThrow(/COUNT_INVALID/)
    await expect(save(users.cashier, { abc: 1 })).rejects.toThrow(/COUNT_INVALID/)
    await expect(save(users.cashier, {}, { '5000': 1 })).rejects.toThrow(/COUNT_INVALID/)
  })

  it('qoralama: jami summani server hisoblaydi, nollar tashlanadi', async () => {
    const draft = await save(users.cashier, { '200000': 2, '5000': 3, '1000': 0 }, { '500': 2 })
    expect(draft).toMatchObject({
      status: 'draft',
      total: 416_000,
      notes: { '200000': 2, '5000': 3 },
    })
    expect(draft.coins).toEqual({ '500': 2 })
    // Qoralama hali kunning yopilish yozuviga tushmaydi
    expect(await closingOf(today)).toBeUndefined()
  })

  it('qoralama qayta saqlanadi (avtomatik saqlash)', async () => {
    const draft = await save(users.cashier, { '200000': 3, '100000': 1 })
    expect(draft).toMatchObject({ status: 'draft', total: 700_000 })
    expect(await raw('select count(*)::int as v from data.cash_counts')).toBe(1)
  })

  it('kassir kutilgan summani ko‘rmaydi, rahbar ko‘radi', async () => {
    const mine = await page(users.cashier)
    expect(mine.count?.total).toBe(700_000)
    expect(mine.expected).toBeNull()
    const owner = await page(users.owner)
    expect(owner.see_all).toBe(true)
    expect(owner.expected).toMatchObject({ expected: 0, gap: 700_000 })
  })

  it('smenada bo‘lmagan boshqa kassir summani ko‘rmaydi', async () => {
    const other = await page(users.cashier2)
    expect(other.count).toMatchObject({ status: 'draft', hidden: true })
    expect(other.count?.total).toBeUndefined()
    expect(other.can_enter).toBe(false)
  })

  it('saqlash va qulflash: kunning yopilish yozuvi yaratiladi', async () => {
    const locked = await save(users.cashier, { '200000': 3, '100000': 1, '50000': 2 }, null, true)
    expect(locked).toMatchObject({ status: 'locked', total: 800_000, lock_source: 'manual' })
    expect(await closingOf(today)).toMatchObject({
      amount: 800_000,
      banknotes: { '200000': 3, '100000': 1, '50000': 2 },
      shift_id: cashierShift,
    })
    const daily = await raw<Json>(
      'select private.finance_days(private.tashkent_date(now()), private.tashkent_date(now())) -> 0 as v',
    )
    expect(Number(daily.closing)).toBe(800_000)
  })

  it('qulflangandan keyin kassir ham, rahbar ham o‘zgartira olmaydi', async () => {
    await expect(save(users.cashier, { '200000': 1 })).rejects.toThrow(/COUNT_LOCKED/)
    await expect(save(users.owner, { '200000': 1 })).rejects.toThrow(/COUNT_LOCKED/)
    expect((await page(users.cashier)).can_enter).toBe(false)
    expect((await page(users.owner)).can_edit).toBe(false)
  })

  it('faqat Administrator sabab bilan o‘zgartiradi, tarix qoladi', async () => {
    const data = await page(users.admin)
    expect(data.can_edit).toBe(true)
    const id = data.count?.id as string
    await expect(edit(users.owner, id, { '200000': 1 }, 'Qayta sanaldi')).rejects.toThrow(
      /FORBIDDEN/,
    )
    await expect(edit(users.cashier, id, { '200000': 1 }, 'Qayta sanaldi')).rejects.toThrow(
      /FORBIDDEN/,
    )
    await expect(edit(users.admin, id, { '200000': 1 }, ' ')).rejects.toThrow(/REASON_REQUIRED/)
    const changed = await edit(users.admin, id, { '200000': 4 }, 'Kassa qayta sanaldi')
    expect(changed).toMatchObject({ status: 'locked', total: 800_000, edit_count: 1 })
    const again = await edit(users.admin, id, { '200000': 3, '50000': 1 }, 'Bitta kupyura xato')
    expect(again.total).toBe(650_000)
    expect(again.history).toHaveLength(2)
    expect(again.history[1]).toMatchObject({ before: 800_000, after: 650_000 })
    // Yopilish yozuvi o'sha bitta yozuv — yangilangan
    expect(await closingOf(today)).toMatchObject({ amount: 650_000 })
    expect(
      await raw(
        "select count(*)::int as v from data.cash_records where record_type = 'closing' and voided_at is null",
      ),
    ).toBe(1)
  })

  it('o‘zgartirishlar audit jurnalida va muhr zanjirida', async () => {
    expect(
      await raw(
        "select count(*)::int as v from public.audit_logs where table_name = 'cash_counts' and action = 'update'",
      ),
    ).toBeGreaterThan(0)
    expect(
      await raw("select count(*)::int as v from private.ledger_head where tbl = 'cash_counts'"),
    ).toBe(1)
  })
})

describe('Avtomatik qulflash', () => {
  it('smena yopilganda qoralama o‘zi qulflanadi', async () => {
    // Bugungi qulflangan sanoqni olib tashlaymiz (test uchun) — yangi kun kabi
    await db.exec("select set_config('app.void_reason', 'test', false)")
    await db.exec("delete from data.cash_records where record_type = 'closing'")
    await db.exec("select set_config('app.void_reason', '', false)")
    await db.exec('delete from data.cash_counts')
    const draft = await save(users.cashier, { '10000': 5 })
    expect(draft.status).toBe('draft')
    await one(users.cashier, 'select public.shift_finish($1) as v', [cashierShift])
    const data = await page(users.owner)
    expect(data.count).toMatchObject({ status: 'locked', lock_source: 'shift_end', total: 50_000 })
    expect(await closingOf(today)).toMatchObject({ amount: 50_000 })
  })

  it('kun tugaganda unutilgan qoralama o‘zi qulflanadi (kun oxiri vaqti bilan)', async () => {
    await db.query(
      `insert into data.cash_counts (branch_id, day, notes, total, counted_by, created_by)
       values (private.main_branch(), $1::date, '{"20000": 2}', 40000, $2, $2)`,
      [yesterday, users.cashier],
    )
    const data = await page(users.owner, yesterday)
    expect(data.count).toMatchObject({ status: 'locked', lock_source: 'day_end', total: 40_000 })
    const closing = await closingOf(yesterday)
    expect(closing).toMatchObject({ amount: 40_000 })
    expect(
      await raw(
        "select to_char(c.recorded_at at time zone 'Asia/Tashkent', 'HH24:MI') as v from data.cash_records c where c.amount = 40000",
      ),
    ).toBe('23:59')
  })

  it('kunni yopish (cron) ham avval qoralamani qulflaydi', async () => {
    const day = await raw<string>('select (private.tashkent_date(now()) - 2)::text as v')
    await db.query(
      `insert into data.cash_counts (branch_id, day, notes, total, created_by)
       values (private.main_branch(), $1::date, '{"1000": 7}', 7000, $2)`,
      [day, users.cashier],
    )
    await db.query('select private.close_day_all($1::date)', [day])
    expect(await raw('select status as v from data.cash_counts where day = $1::date', [day])).toBe(
      'locked',
    )
    const closed = await raw<Json>(
      'select data as v from public.daily_closings where day = $1::date',
      [day],
    )
    expect(Number(closed.closing)).toBe(7000)
  })

  it('rahbar smenasiz o‘tgan kunga ham kiritadi; oxirgi kunlar ro‘yxatida kutilgan summa', async () => {
    const day = await raw<string>('select (private.tashkent_date(now()) - 3)::text as v')
    const saved = await save(users.owner, { '50000': 2 }, null, true, day)
    expect(saved).toMatchObject({ status: 'locked', total: 100_000 })
    const data = await page(users.owner)
    expect(data.recent.length).toBeGreaterThanOrEqual(3)
    expect(data.recent.every((row) => row.expected !== undefined)).toBe(true)
    // Kassir faqat o'zi sanaganlarini ko'radi, kutilgan summasiz
    const mine = await page(users.cashier)
    expect(mine.recent.every((row) => row.expected === null)).toBe(true)
    expect(mine.recent.some((row) => row.day === day)).toBe(false)
  })
})

describe('Oylik: kunlar, kelmagan smenalar, reja va prognoz', () => {
  it('smenabay xodim: reja puli va prognoz', async () => {
    const employee = await one<string>(
      users.owner,
      'select public.employee_save(null, $1::jsonb, null, null, $2::jsonb) as v',
      [
        JSON.stringify({ full_name: 'Tursunov Olim', position_key: 'security' }),
        JSON.stringify({ kind: 'shift', amount: 100_000, starts_on: '2026-01-01' }),
      ],
    )
    // Ishlangan smena, kelmagan smena va hali oldinda turgan smena
    await db.query(
      `insert into public.shifts (employee_id, status, scheduled_start, scheduled_end, opened_at, closed_at, post)
       values ($1, 'closed', now() - interval '9 minutes', now() - interval '5 minutes',
               now() - interval '9 minutes', now() - interval '5 minutes', 'gate'),
              ($1, 'scheduled', now() - interval '4 minutes', now() - interval '2 minutes', null, null, 'gate'),
              ($1, 'scheduled', now() + interval '10 minutes', now() + interval '70 minutes', null, null, 'gate')`,
      [employee],
    )
    const month = `${today.slice(0, 7)}-01`
    const rows = (
      await one<{ rows: Json[] }>(users.owner, 'select public.payroll_month($1) as v', [month])
    ).rows
    const row = rows.find((item) => item.employee_id === employee) as Json
    expect(row).toMatchObject({
      shifts: 1,
      days: 1,
      missed: 1,
      plan_shifts: 1,
      plan_pay: 100_000,
      total_full: 100_000,
      forecast: 200_000,
    })
    expect(Number(row.plan_hours)).toBe(1)
  })

  it('xodim faqat o‘z oyligini ko‘radi', async () => {
    const month = `${today.slice(0, 7)}-01`
    const mine = await one<{ all: boolean; rows: Json[] }>(
      users.cashier,
      'select public.payroll_month($1) as v',
      [month],
    )
    expect(mine.all).toBe(false)
    expect(mine.rows).toHaveLength(1)
    expect(mine.rows[0]?.full_name).toBe('Aliyeva Nilufar')
  })
})
