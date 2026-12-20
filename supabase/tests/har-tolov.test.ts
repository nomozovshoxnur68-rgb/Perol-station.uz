import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * Har bir karta to'lovi, kunma-kun (20270104120000_har_tolov.sql):
 *   - karta raqami bazaga to'liq yozilmaydi;
 *   - qaytarish o'z to'lovining RRN raqami bilan ham saqlanadi;
 *   - to'lovni o'z savdo kuniga ko'chirish hamma hisobda (kunma-kun, solishtirish, banklar) bir xil;
 *   - kassaga va daromadga ta'siri yo'q.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

interface FlowDay {
  day: string
  count: number
  paid: number
  refunds: number
  refunded: number
  moved: number
  kinds: { kind: string; count: number; net: number }[]
  terminals: { no: string | null; count: number; net: number }[]
  entered: number | null
  entered_count: number
  entered_kinds: { kind: string; count: number; net: number }[]
  sale: number | null
  fuel: { name_uz: string; unit: string; price: number } | null
}
interface FlowItem {
  id: string
  kind: string
  direction: string
  amount: number
  at: string
  moved: boolean
  terminal_no: string | null
  terminal: string | null
  card: string | null
  reference: string | null
  description: string | null
}

let db: PGlite
const users = { admin: '', owner: '', cashier: '' }
let today = ''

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
const dayKey = (back: number) =>
  raw<string>('select ($1::date - $2::int)::text as v', [today, back])
const at = async (back: number, time: string) => `${await dayKey(back)}T${time}+05:00`
const load = (actor: Actor, rows: unknown[], file = 'bank.xlsx') =>
  one<{ saved: number; duplicates: number }>(
    actor,
    'select public.terminal_import($1::jsonb, $2) as v',
    [JSON.stringify(rows), file],
  )
const flow = (actor: Actor, from: string, to: string) =>
  one<FlowDay[]>(actor, 'select public.terminal_flow($1::date, $2::date) as v', [from, to])
const flowDay = (actor: Actor, day: string) =>
  one<FlowItem[]>(actor, 'select public.terminal_flow_day($1::date) as v', [day])
const move = (actor: Actor, ids: string[], day: string | null, reason = 'Daftar kuni') =>
  one<number>(actor, 'select public.terminal_flow_move($1::uuid[], $2::date, $3) as v', [
    ids,
    day,
    reason,
  ])

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  today = await raw<string>('select private.tashkent_date(now())::text as v')
}, 120_000)

afterAll(async () => {
  await db.close()
})

describe("to'lovni yozish", () => {
  it("to'liq karta raqami bazaga tushmaydi, izohdagi uzun raqam ham", async () => {
    const result = await load(users.admin, [
      {
        amount: 120000,
        kind: 'uzcard',
        time: await at(5, '10:15:20'),
        id: '100000000001',
        card: '8600000000001234',
        terminal: '30100001',
        description: 'Hisob 20208000000000000001 dan',
      },
      {
        amount: 80000,
        kind: 'humo',
        time: await at(5, '11:00:00'),
        id: '100000000002',
        card: '9860 12** **** 4411',
        terminal: 'T-1 ???',
      },
    ])
    expect(result).toMatchObject({ saved: 2, duplicates: 0 })
    const rows = await db.query<Record<string, string | null>>(
      `select card_mask, terminal_no, description from data.terminal_transactions order by occurred_at`,
    )
    expect(rows.rows).toEqual([
      { card_mask: '**** 1234', terminal_no: '30100001', description: 'Hisob *** dan' },
      { card_mask: '9860 12** **** 4411', terminal_no: null, description: null },
    ])
    expect(
      await raw<number>(
        `select count(*)::int as v from data.terminal_transactions t where t::text ~ '[0-9]{16}'`,
      ),
    ).toBe(0)
  })

  it("qaytarish o'z to'lovining RRN raqami bilan ham saqlanadi; ikkinchi yuklash — takror", async () => {
    const rows = [
      { amount: 50000, kind: 'uzcard', time: await at(5, '12:00:00'), id: '100000000003' },
      {
        amount: 50000,
        kind: 'uzcard',
        type: 'refund',
        time: await at(5, '12:03:00'),
        id: '100000000003',
      },
    ]
    expect(await load(users.admin, rows)).toMatchObject({ saved: 2, duplicates: 0 })
    expect(await load(users.admin, rows)).toMatchObject({ saved: 0, duplicates: 2 })
  })

  it('eski kalitda saqlangan qaytarish ikkinchi marta yozilmaydi', async () => {
    await db.query(
      `insert into data.terminal_transactions (branch_id, origin, kind, direction, amount, occurred_at, reference, dedup_key)
       select id, 'bank_file', 'humo', 'out', 7000, now() - interval '40 days', 'OLD-1', 'ref:humo:OLD-1'
       from public.branches where is_main`,
    )
    expect(
      await load(users.admin, [
        { amount: 7000, kind: 'humo', type: 'refund', time: await at(40, '12:00:00'), id: 'OLD-1' },
      ]),
    ).toMatchObject({ saved: 0, duplicates: 1 })
  })

  it("ro'yxatdagi terminal raqami bo'yicha bank topiladi", async () => {
    const bank = await one<string>(
      users.owner,
      "insert into public.banks (name, kinds) values ('Sinov bank', array['uzcard']) returning id as v",
    )
    await one(
      users.admin,
      `insert into public.terminal_sources (name, default_kind, bank_id, terminal_no, intake)
       values ('Kassa terminali', 'uzcard', $1, '3010-0009', 'statement') returning id as v`,
      [bank],
    )
    await load(users.admin, [
      {
        amount: 1000,
        kind: 'uzcard',
        time: await at(30, '09:00:00'),
        id: 'B-1',
        terminal: '30100009',
      },
    ])
    const rows = await db.query<{ bank_id: string; source_id: string | null }>(
      `select bank_id, source_id from data.terminal_transactions where reference = 'B-1'`,
    )
    expect(rows.rows[0]).toEqual({ bank_id: bank, source_id: null })
    const items = await flowDay(users.owner, await dayKey(30))
    expect(items[0]).toMatchObject({ terminal: 'Kassa terminali', terminal_no: '30100009' })
  })
})

describe('kunma-kun', () => {
  it('har kun alohida: soni, summasi, karta turi, terminal va kiritilgani', async () => {
    const day = await dayKey(5)
    await one(
      users.owner,
      `insert into public.terminal_payments (kind, amount, paid_at) values ('uzcard', 120000, $1::timestamptz) returning id as v`,
      [await at(5, '23:50:00')],
    )
    const [row] = await flow(users.owner, day, day)
    expect(row).toMatchObject({
      day,
      count: 3,
      paid: 250000,
      refunds: 1,
      refunded: 50000,
      moved: 0,
      entered: 120000,
      entered_count: 1,
      entered_kinds: [{ kind: 'uzcard', count: 1, net: 120000 }],
    })
    expect(row?.kinds).toEqual([
      { kind: 'uzcard', count: 2, net: 120000 },
      { kind: 'humo', count: 1, net: 80000 },
    ])
    expect(row?.terminals).toEqual([
      { no: '30100001', count: 1, net: 120000 },
      { no: null, count: 2, net: 80000 },
    ])
  })

  it("to'lovi yo'q, faqat qo'lda kiritilgan kun ham ko'rinadi", async () => {
    const day = await dayKey(12)
    await one(
      users.owner,
      `insert into public.terminal_payments (kind, amount, paid_at) values ('humo', 33000, $1::timestamptz) returning id as v`,
      [await at(12, '12:00:00')],
    )
    const [row] = await flow(users.owner, day, day)
    expect(row).toMatchObject({ day, count: 0, paid: 0, entered: 33000 })
  })

  it('taxminiy litr: shu kuni bitta tur sotilgan boʻlsa — kunning oʻrtacha narxi', async () => {
    const day = await dayKey(5)
    const fuels = await db.query<{ id: string }>(
      `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit, sort_order)
       values ('propane', 'Propan A', 'Пропан A', 'l', 5200, 901), ('methane', 'Metan B', 'Метан B', 'm3', 4000, 902)
       returning id`,
    )
    const sell = (fuel: string | undefined, quantity: number, price: number) =>
      db.query(
        `insert into data.fuel_transactions (branch_id, fuel_category_id, quantity, unit_price, amount, sold_at)
         select branch_id, id, $2::numeric, $3::numeric, $2::numeric * $3::numeric, private.tashkent_day_start($4::date) + interval '12 hours'
         from data.fuel_categories where id = $1`,
        [fuel, quantity, price, day],
      )
    await sell(fuels.rows[0]?.id, 100, 5000)
    const single = (await flow(users.owner, day, day))[0]
    expect(single?.fuel?.price).toBe(5000)
    expect(single?.sale).toBe(500000)
    // Ikki xil yoqilg'i sotilgan kun — qaysi biriga to'langani noma'lum
    await sell(fuels.rows[1]?.id, 10, 9000)
    expect((await flow(users.owner, day, day))[0]?.fuel).toBeNull()
  })

  it("faqat hammasini ko'radiganlar ochadi; davr cheklangan", async () => {
    const day = await dayKey(5)
    await expect(flow(users.cashier, day, day)).rejects.toThrow(/FORBIDDEN/)
    await expect(flowDay(users.cashier, day)).rejects.toThrow(/FORBIDDEN/)
    await expect(flow('anon', day, day)).rejects.toThrow(/permission denied/)
    await expect(flow(users.owner, await dayKey(200), day)).rejects.toThrow(/RANGE_TOO_LONG/)
  })
})

describe("savdo kuniga ko'chirish", () => {
  it("tungi to'lovlar kechagi savdoga o'tadi, bankdagi vaqti o'zgarmaydi", async () => {
    await load(users.admin, [
      { amount: 300000, kind: 'humo', time: await at(8, '09:10:00'), id: 'L-1', terminal: 'H1' },
      { amount: 200000, kind: 'humo', time: await at(8, '09:40:00'), id: 'L-2', terminal: 'H1' },
      { amount: 70000, kind: 'humo', time: await at(8, '18:00:00'), id: 'L-3', terminal: 'H1' },
    ])
    const from = await dayKey(8)
    const to = await dayKey(9)
    const ids = (await flowDay(users.owner, from))
      .filter((item) => item.reference !== 'L-3')
      .map((item) => item.id)
    expect(await move(users.owner, ids, to)).toBe(2)
    const days = await flow(users.owner, to, from)
    expect(days.map((row) => [row.day, row.count, row.paid, row.moved])).toEqual([
      [from, 1, 70000, 0],
      [to, 2, 500000, 2],
    ])
    const moved = await flowDay(users.owner, to)
    expect(moved.map((item) => item.moved)).toEqual([true, true])
    expect(new Date(moved[0]?.at ?? '').toISOString()).toBe(
      new Date(await at(8, '09:10:00')).toISOString(),
    )
    // Solishtirish ham, banklar hisobi ham shu kun bo'yicha
    const check = await one<{ day: string; kind: string; auto_in: number }[]>(
      users.owner,
      'select public.terminal_reconcile($1::date, $1::date) as v',
      [to],
    )
    expect(check).toMatchObject([{ day: to, kind: 'humo', auto_in: 500000 }])
    const banks = await one<{ lines: { day: string; auto_net: number }[] }>(
      users.owner,
      'select public.terminal_banks($1::date, $1::date) as v',
      [to],
    )
    expect(banks.lines).toMatchObject([{ day: to, auto_net: 500000 }])
    const all = await raw<{ day: string; auto_in: number }[]>(
      `select private.terminal_reconcile_all($1::date, $1::date) as v`,
      [to],
    )
    expect(all).toMatchObject([{ day: to, auto_in: 500000 }])
  })

  it('jurnalda sababi bilan qoladi va muhr buzilmaydi', async () => {
    const log = await raw<Record<string, unknown>>(
      `select new_data as v from public.audit_logs
       where table_name = 'terminal_transactions' and action = 'update' order by id desc limit 1`,
    )
    expect(log).toMatchObject({ count: 2, amount: 500000, edit_reason: 'Daftar kuni' })
    expect(
      await raw<number>(
        `select count(*)::int as v from data.terminal_transactions x
         join private.ledger_head h on h.tbl = 'terminal_transactions' and h.row_id = x.id::text
         where h.row_hash <> private.row_seal(to_jsonb(x))`,
      ),
    ).toBe(0)
  })

  it('bankdagi kuniga qaytarish', async () => {
    const to = await dayKey(9)
    const ids = (await flowDay(users.owner, to)).map((item) => item.id)
    expect(await move(users.owner, ids, null, 'Xato edi')).toBe(2)
    expect(await flow(users.owner, to, to)).toEqual([])
    // O'z kuniga ko'chirish — o'zgarish yo'q
    expect(await move(users.owner, ids, await dayKey(8))).toBe(0)
  })

  it('faqat tuzatish huquqi borlar, sabab bilan, kelajakka va uzoqqa emas, boshqa shoxobchaniki emas', async () => {
    const ids = (await flowDay(users.owner, await dayKey(8))).map((item) => item.id)
    const day = await dayKey(9)
    await expect(move(users.cashier, ids, day)).rejects.toThrow(/FORBIDDEN/)
    await expect(move(users.owner, ids, day, ' ')).rejects.toThrow(/REASON_REQUIRED/)
    await expect(move(users.owner, ids, await dayKey(-1))).rejects.toThrow(/FUTURE_DAY/)
    await expect(move(users.owner, ids, await dayKey(60))).rejects.toThrow(/DATE_INVALID/)
    await expect(move(users.owner, [], day)).rejects.toThrow(/NOT_FOUND/)
    const branch = await raw<string>(
      `insert into public.branches (name_uz, name_ru) values ('Ikkinchi', 'Второй') returning id as v`,
    )
    const foreign = await raw<string>(
      `insert into data.terminal_transactions (branch_id, origin, kind, direction, amount, occurred_at, dedup_key)
       values ($1, 'bank_file', 'humo', 'in', 5000, now() - interval '8 days', 'x:1') returning id as v`,
      [branch],
    )
    await expect(move(users.owner, [...ids, foreign], day)).rejects.toThrow(/NOT_FOUND/)
  })
})

it("kassa va daromadga hech narsa qo'shilmaydi", async () => {
  expect(
    await raw<number>(
      `select count(*)::int as v from data.terminal_payments where transaction_id is not null`,
    ),
  ).toBe(0)
  expect(await raw<number>(`select count(*)::int as v from data.income`)).toBe(0)
})
