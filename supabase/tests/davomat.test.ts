import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * R bosqich: davomat, oylik paneli va tekshiruv.
 *   - xodim "Keldim / Tanaffus / Ketdim" qiladi, ishlagan soatdan tanaffus ayiriladi;
 *   - xodim kelgan vaqtini orqaga sura olmaydi; rahbar faqat sabab bilan tuzatadi;
 *   - oylik har bir smena bo'yicha hisoblanadi (rejadan ortiq soat uchun ustama bilan),
 *     batafsil oyna va oylik jadvali bir xil raqam;
 *   - tabel va tekshiruv; AI'ga ism yuborilmaydi.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

type Json = Record<string, unknown>
interface Check {
  employee_id: string
  kind: string
  severity: string
  count: number
  minutes: number | null
  amount: number | null
  shift_id: string | null
}

let db: PGlite
const users = { owner: '', manager: '', cashier: '', operator: '' }
const staff = { cashier: '', operator: '', guard: '' }
let today = ''
let month = ''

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
const save = (actor: Actor, card: Json, rate: Json | null = null) =>
  one<string>(actor, 'select public.employee_save(null, $1::jsonb, null, null, $2::jsonb) as v', [
    JSON.stringify(card),
    rate === null ? null : JSON.stringify(rate),
  ])
const shift = (id: string) =>
  raw<Json>('select to_jsonb(s) as v from public.shifts s where s.id = $1', [id])
const fix = (
  actor: Actor,
  args: {
    shift?: string | null
    opened: string
    closed: string | null
    pause?: number | null
    reason?: string
    employee?: string | null
  },
) =>
  one<string>(actor, 'select public.shift_fix($1, $2, $3, $4, $5, $6) as v', [
    args.shift ?? null,
    args.opened,
    args.closed,
    args.pause ?? null,
    args.reason ?? 'Kirishni unutgan, kamera bo‘yicha',
    args.employee ?? null,
  ])
const checks = async (actor: Actor = users.owner, at = month) =>
  (await one<{ items: Check[] }>(actor, 'select public.payroll_checks($1) as v', [at])).items
const payOf = async (employee: string, at = month) =>
  (
    await one<{ rows: Json[] }>(users.owner, 'select public.payroll_month($1) as v', [at])
  ).rows.find((row) => row.employee_id === employee) as Json
const at = (sql: string) => raw<string>(`select (${sql})::text as v`)

beforeAll(async () => {
  db = await createTestDatabase()
  await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.manager = await makeStaff('menejer@example.com', 'manager')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.operator = await makeStaff('operator@example.com', 'operator')
  today = await raw('select private.tashkent_date(now())::text as v')
  month = `${today.slice(0, 7)}-01`
  staff.cashier = await save(
    users.owner,
    { full_name: 'Aliyeva Nilufar', position_key: 'cashier', profile_id: users.cashier },
    { kind: 'hour', amount: 20_000, starts_on: '2026-01-01' },
  )
  staff.operator = await save(users.owner, {
    full_name: 'Karimov Jasur',
    position_key: 'operator',
    profile_id: users.operator,
  })
  staff.guard = await save(
    users.owner,
    { full_name: 'Tursunov Olim', position_key: 'security' },
    { kind: 'shift', amount: 150_000, overtime_rate: 15_000, starts_on: '2026-01-01' },
  )
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('Keldim / Tanaffus / Ketdim', () => {
  let id = ''

  it('xodim o‘zi keladi: kim yozgani saqlanadi', async () => {
    id = await one<string>(users.cashier, 'select public.shift_start() as v')
    expect(await shift(id)).toMatchObject({
      status: 'open',
      open_source: 'self',
      opened_by: users.cashier,
    })
  })

  it('kelgan vaqtni orqaga surib bo‘lmaydi, tanaffusga to‘g‘ridan-to‘g‘ri tegib bo‘lmaydi', async () => {
    await expect(
      queryAs(
        db,
        users.cashier,
        "update public.shifts set opened_at = now() - interval '3 hours' where id = $1",
        [id],
      ),
    ).rejects.toThrow(/SHIFT_TIMES_LOCKED/)
    await expect(
      queryAs(db, users.cashier, 'update public.shifts set break_minutes = 120 where id = $1', [
        id,
      ]),
    ).rejects.toThrow(/SHIFT_TIMES_LOCKED/)
    await expect(
      queryAs(
        db,
        users.cashier,
        `update public.shifts set status = 'closed', closed_at = now() + interval '4 hours' where id = $1`,
        [id],
      ),
    ).rejects.toThrow(/SHIFT_TIMES_LOCKED/)
  })

  it('tanaffus ishlagan soatdan ayiriladi', async () => {
    const started = await one<Json>(users.cashier, 'select public.shift_break($1, true) as v', [id])
    expect(started).toMatchObject({ on_break: true, break_minutes: 0 })
    await expect(
      one(users.cashier, 'select public.shift_break($1, true) as v', [id]),
    ).rejects.toThrow(/BREAK_ALREADY/)
    await expect(
      one(users.operator, 'select public.shift_break($1, false) as v', [id]),
    ).rejects.toThrow(/FORBIDDEN/)
    // Tanaffus 30 daqiqa oldin boshlangan, smena 4 soat oldin
    await db.query(
      `update public.shifts set opened_at = now() - interval '4 hours',
         break_started_at = now() - interval '30 minutes' where id = $1`,
      [id],
    )
    const ended = await one<Json>(users.cashier, 'select public.shift_break($1, false) as v', [id])
    expect(ended).toMatchObject({ on_break: false, break_minutes: 30 })
    // Ikkinchi tanaffusda smena yopilsa — tanaffus o'sha paytda tugaydi
    await db.query(
      "update public.shifts set break_started_at = now() - interval '10 minutes' where id = $1",
      [id],
    )
    await one(users.cashier, 'select public.shift_finish($1) as v', [id])
    const done = await shift(id)
    expect(done).toMatchObject({
      status: 'closed',
      close_source: 'self',
      closed_by: users.cashier,
      break_minutes: 40,
      break_started_at: null,
    })
    const board = await one<{ shifts: Json[] }>(
      users.owner,
      'select public.shift_board($1, $1) as v',
      [today],
    )
    const row = board.shifts.find((item) => item.id === id)
    // 4 soat − 40 daqiqa
    expect(Number(row?.hours)).toBeCloseTo(3.33, 1)
    expect(row).toMatchObject({ break_minutes: 40, open_source: 'self', close_source: 'self' })
  })
})

describe('Rahbar tuzatishi', () => {
  it('faqat rahbar va faqat sabab bilan', async () => {
    const opened = await at("now() - interval '30 hours'")
    const closed = await at("now() - interval '20 hours'")
    await expect(fix(users.cashier, { employee: staff.guard, opened, closed })).rejects.toThrow(
      /FORBIDDEN/,
    )
    await expect(
      fix(users.owner, { employee: staff.guard, opened, closed, reason: ' ' }),
    ).rejects.toThrow(/REASON_REQUIRED/)
    await expect(
      fix(users.owner, { employee: staff.guard, opened: closed, closed: opened }),
    ).rejects.toThrow(/TIMES_INVALID/)
    await expect(
      fix(users.owner, { employee: staff.guard, opened, closed, pause: 700 }),
    ).rejects.toThrow(/BREAK_INVALID/)
    const id = await fix(users.manager, { employee: staff.guard, opened, closed, pause: 60 })
    expect(await shift(id)).toMatchObject({
      status: 'closed',
      open_source: 'manager',
      close_source: 'manager',
      opened_by: users.manager,
      fixed_by: users.manager,
      fix_reason: 'Kirishni unutgan, kamera bo‘yicha',
      break_minutes: 60,
    })
    // Shu vaqtga ustma-ust yana bir yozuv bo'lmaydi
    await expect(
      fix(users.owner, {
        employee: staff.guard,
        opened,
        closed: await at("now() - interval '25 hours'"),
      }),
    ).rejects.toThrow(/SHIFT_OVERLAP/)
  })

  it('kelmagan deb turgan smenani "keldi" qiladi', async () => {
    const id = await raw<string>(
      `insert into public.shifts (employee_id, status, scheduled_start, scheduled_end, post)
       values ($1, 'scheduled', now() - interval '60 hours', now() - interval '52 hours', 'gate')
       returning id as v`,
      [staff.guard],
    )
    const absent = await checks()
    expect(absent.some((item) => item.kind === 'absent' && item.shift_id === id)).toBe(
      (await raw<string>("select private.tashkent_date(now() - interval '60 hours')::text as v")) >=
        month,
    )
    await fix(users.owner, {
      shift: id,
      opened: await at("now() - interval '60 hours'"),
      closed: await at("now() - interval '50 hours'"),
    })
    expect(await shift(id)).toMatchObject({ status: 'closed', open_source: 'manager' })
  })

  it('admin paneldan sababsiz o‘zgartirish ham belgilanadi', async () => {
    const id = await raw<string>(
      `insert into public.shifts (employee_id, status, opened_at, closed_at, post)
       values ($1, 'closed', now() - interval '80 hours', now() - interval '72 hours', 'pumps')
       returning id as v`,
      [staff.operator],
    )
    await queryAs(
      db,
      users.owner,
      "update public.shifts set opened_at = opened_at - interval '1 hour' where id = $1",
      [id],
    )
    expect(await shift(id)).toMatchObject({
      fixed_by: users.owner,
      fix_reason: null,
      open_source: 'manager',
    })
    const inMonth =
      (await raw<string>("select private.tashkent_date(now() - interval '81 hours')::text as v")) >=
      month
    expect(
      (await checks()).some((item) => item.kind === 'fixed_no_reason' && item.shift_id === id),
    ).toBe(inMonth)
  })
})

describe('Oylik', () => {
  it('smena + rejadan ortiq soat uchun ustama; batafsil oyna bilan bir xil', async () => {
    // O'tgan oy: 8 soatlik reja, 10 soat ishlagan (tanaffus 0) → 2 soat × 15 000
    await db.query(
      `insert into public.shifts (employee_id, status, scheduled_start, scheduled_end, opened_at, closed_at, post) values
        ($1, 'closed', '2026-05-03 08:00+05', '2026-05-03 16:00+05', '2026-05-03 08:00+05', '2026-05-03 18:00+05', 'gate'),
        ($1, 'closed', null, null, '2026-05-05 08:00+05', '2026-05-05 18:00+05', 'gate')`,
      [staff.guard],
    )
    const pay = await payOf(staff.guard, '2026-05-01')
    expect(pay).toMatchObject({
      shifts: 2,
      shift_pay: 300000,
      overtime_hours: 2,
      overtime_pay: 30000,
      base_full: 300000,
      total_full: 330000,
    })
    expect((pay.rate as Json).overtime_rate).toBe(15000)
    const detail = await one<{ rows: Json[]; pay: Json; rates: Json[] }>(
      users.owner,
      "select public.payroll_detail($1, '2026-05-01') as v",
      [staff.guard],
    )
    const sum = (key: string) => detail.rows.reduce((total, row) => total + Number(row[key]), 0)
    expect(sum('pay')).toBe(Number(pay.shift_pay))
    expect(sum('overtime_pay')).toBe(Number(pay.overtime_pay))
    expect(detail.rows.map((row) => Number(row.overtime))).toEqual([2, 0])
    expect(detail.rates).toHaveLength(1)
  })

  it('soatbay: tanaffus ayiriladi', async () => {
    await db.query(
      `insert into public.shifts (employee_id, status, opened_at, closed_at, break_minutes, post) values
        ($1, 'closed', '2026-05-10 08:00+05', '2026-05-10 17:00+05', 60, 'cashbox')`,
      [staff.cashier],
    )
    // 9 soat − 1 soat tanaffus = 8 × 20 000
    expect(await payOf(staff.cashier, '2026-05-01')).toMatchObject({ hours: 8, base_full: 160000 })
  })

  it('xodim faqat o‘z batafsilini ko‘radi', async () => {
    await expect(
      one(users.cashier, "select public.payroll_detail($1, '2026-05-01') as v", [staff.guard]),
    ).rejects.toThrow(/FORBIDDEN/)
    const mine = await one<{ rows: Json[] }>(
      users.cashier,
      "select public.payroll_detail($1, '2026-05-01') as v",
      [staff.cashier],
    )
    expect(mine.rows).toHaveLength(1)
  })
})

describe('Tabel', () => {
  it('oy bo‘yicha kun va soat', async () => {
    const tabel = await one<{
      days: number
      rows: { employee_id: string; cells: Json; totals: Json }[]
    }>(users.owner, "select public.attendance_month('2026-05-01') as v")
    expect(tabel.days).toBe(31)
    const guard = tabel.rows.find((row) => row.employee_id === staff.guard)
    expect(guard?.cells['3']).toMatchObject({ s: 'work', h: 10, p: 8, n: 1 })
    expect(guard?.cells['5']).toMatchObject({ s: 'work', h: 10 })
    expect(guard?.totals).toMatchObject({ days: 2, hours: 20, planned: 8 })
    const cashier = tabel.rows.find((row) => row.employee_id === staff.cashier)
    expect(cashier?.cells['10']).toMatchObject({ s: 'work', h: 8 })
  })

  it('kassir faqat o‘zini ko‘radi', async () => {
    const tabel = await one<{ all: boolean; rows: { employee_id: string }[] }>(
      users.operator,
      "select public.attendance_month('2026-05-01') as v",
    )
    // Operatorda "smenalar / hammasi" yo'q
    if (!tabel.all) expect(tabel.rows.map((row) => row.employee_id)).toEqual([staff.operator])
  })
})

describe('Tekshiruv', () => {
  it('yopilmagan, juda uzun va qisqa smena, smenasiz sotuv, stavkasiz xodim', async () => {
    await db.query(
      `insert into public.shifts (employee_id, status, opened_at, closed_at, post) values
        ($1, 'closed', '2026-05-20 06:00+05', '2026-05-20 23:30+05', 'pumps'),
        ($1, 'closed', '2026-05-21 08:00+05', '2026-05-21 08:10+05', 'pumps')`,
      [staff.operator],
    )
    await db.query(
      `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
       values ('petrol', 'AI-92', 'АИ-92', 'l', 10000)`,
    )
    await db.query(
      `insert into public.fuel_transactions (fuel_category_id, quantity, unit_price, amount, payment_method, sold_at, employee_id)
       select id, 10, 10000, 100000, 'cash', '2026-05-25 12:00+05', $1 from public.fuel_categories limit 1`,
      [staff.operator],
    )
    const may = await checks(users.owner, '2026-05-01')
    const of = (kind: string) =>
      may.filter((item) => item.kind === kind && item.employee_id === staff.operator)
    expect(of('long_shift')).toHaveLength(1)
    expect(of('short_shift')).toHaveLength(1)
    expect(of('sales_no_shift')[0]).toMatchObject({ count: 1, amount: 100000, severity: 'warn' })
    expect(of('no_rate')).toHaveLength(1)
    expect(of('unplanned')[0]?.count).toBe(2)
    expect(may.some((item) => item.employee_id === staff.guard && item.kind === 'no_rate')).toBe(
      false,
    )

    // Ochiq qolgan smena — darhol
    const open = await raw<string>(
      `insert into public.shifts (employee_id, status, opened_at, post)
       values ($1, 'open', now() - interval '15 hours', 'gate') returning id as v`,
      [staff.guard],
    )
    const now = await checks()
    expect(now.find((item) => item.shift_id === open)).toMatchObject({
      kind: 'open_long',
      severity: 'critical',
    })
    expect(now[0]?.severity).toBe('critical')
    await db.query("update public.shifts set status = 'closed', closed_at = now() where id = $1", [
      open,
    ])
  })

  it('ortiqcha to‘langan oylik', async () => {
    await one(
      users.owner,
      "select public.payroll_pay($1, '2026-05-15', 500000, 'cash', 'Avans') as v",
      [staff.guard],
    )
    const item = (await checks(users.owner, '2026-05-01')).find(
      (row) => row.kind === 'overpaid' && row.employee_id === staff.guard,
    )
    expect(Number(item?.amount)).toBe(170000)
  })

  it('kassir faqat o‘zinikini ko‘radi', async () => {
    const mine = await checks(users.cashier, '2026-05-01')
    expect(new Set(mine.map((item) => item.employee_id))).toEqual(new Set([staff.cashier]))
  })
})

describe('AI xulosasi', () => {
  it('AI’ga ism ketmaydi, javob kod orqali ismga qaytadi', async () => {
    await expect(
      one(users.cashier, "select public.payroll_ai_context('2026-05-01') as v"),
    ).rejects.toThrow(/FORBIDDEN/)
    const context = await one<{ people: { code: string }[]; checks: Json[] }>(
      users.owner,
      "select public.payroll_ai_context('2026-05-01') as v",
    )
    const text = JSON.stringify(context)
    for (const name of ['Aliyeva', 'Karimov', 'Tursunov', 'kamera bo‘yicha']) {
      expect(text).not.toContain(name)
    }
    expect(context.people.map((person) => person.code)).toEqual(['X1', 'X2', 'X3'])
    expect(context.checks.length).toBeGreaterThan(0)

    await one(users.owner, "select public.payroll_ai_save('2026-05-01', $1::jsonb, 'test') as v", [
      JSON.stringify({ status: 'warn', uz: { title: 'X1' }, ru: { title: 'X1' } }),
    ])
    const last = await one<{ people: Record<string, { full_name: string }>; model: string }>(
      users.owner,
      "select public.payroll_ai_last('2026-05-01') as v",
    )
    expect(last.model).toBe('test')
    expect(
      Object.values(last.people)
        .map((person) => person.full_name)
        .sort(),
    ).toEqual(['Aliyeva Nilufar', 'Karimov Jasur', 'Tursunov Olim'])
  })

  it('/api/ai?task=payroll: kodlar bilan yoziladi, ruxsatsiz — AI chaqirilmaydi', async () => {
    const { handleAi } = await import('../../api/ai.ts')
    const env = {
      VITE_SUPABASE_URL: 'https://project.supabase.co',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
    }
    const tokens: Record<string, string> = {
      'token-owner-xxxxxxxxxxxxxxxx': users.owner,
      'token-cashier-xxxxxxxxxxxxxx': users.cashier,
    }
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
        return new Response(value === '' || value === null ? '' : JSON.stringify(value))
      } catch (error) {
        return new Response(JSON.stringify({ message: String(error) }), { status: 400 })
      }
    }
    const seen: string[] = []
    const unused = async () => Promise.reject(new Error('not used'))
    const two = (uz: string, ru: string) => ({ uz, ru })
    const call = (token: string, body: unknown) =>
      handleAi(
        new Request('https://site.test/api/ai?task=payroll', {
          method: 'POST',
          headers: { authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        }),
        env,
        {
          fetch: fakeFetch,
          writer: {
            model: 'gpt-6.1-terra',
            explain: unused,
            summarize: unused,
            answer: unused,
            chat: unused,
            tanks: unused,
            shift: unused,
            receipt: unused,
            slip: unused,
            payroll: async (context) => {
              seen.push(JSON.stringify(context))
              return {
                status: 'warn',
                title: two('X2 ning stavkasi yoʻq', 'У X2 нет ставки'),
                summary: two('Jami 3 xodim.', 'Всего 3 сотрудника.'),
                people: [
                  { code: 'X2', status: 'critical', text: two('Stavka yoʻq', 'Нет ставки') },
                  { code: 'X7', status: 'info', text: two('Begona', 'Чужой') },
                ],
                actions: [two('Stavka kiriting', 'Укажите ставку')],
              }
            },
          },
        },
      )
    expect((await call('token-cashier-xxxxxxxxxxxxxx', { month: '2026-05-01' })).status).toBe(403)
    expect((await call('token-owner-xxxxxxxxxxxxxxxx', { month: '2026-5-1' })).status).toBe(400)
    expect(seen).toEqual([])
    const response = await call('token-owner-xxxxxxxxxxxxxxxx', { month: '2026-05-01' })
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ ok: true, status: 'warn', ai: 'gpt-6.1-terra' })
    expect(seen).toHaveLength(1)
    for (const name of ['Aliyeva', 'Karimov', 'Tursunov']) expect(seen[0]).not.toContain(name)
    const last = await one<{ model: string; content: { uz: { people: { code: string }[] } } }>(
      users.owner,
      "select public.payroll_ai_last('2026-05-01') as v",
    )
    expect(last.model).toBe('gpt-6.1-terra')
    expect(last.content.uz.people.map((person) => person.code)).toEqual(['X2'])
  })

  it('kuniga 10 tagacha', async () => {
    // Yuqoridagi ikki test 2 tasini ishlatdi
    for (let index = 2; index < 10; index += 1) {
      await one(users.owner, "select public.payroll_ai_context('2026-05-01') as v")
    }
    await expect(
      one(users.owner, "select public.payroll_ai_context('2026-05-01') as v"),
    ).rejects.toThrow(/AI_TASK_LIMIT/)
  })
})
