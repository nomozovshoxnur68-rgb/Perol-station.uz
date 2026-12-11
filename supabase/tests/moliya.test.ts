import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * K-bosqich: avtomatik kirim va xarajat, kunlik hisobot.
 *   - xizmat tugmasi narxni bazadan oladi;
 *   - takrorlanadigan yozuvlar o'z kunida bir marta yoziladi yoki tasdiq kutadi;
 *   - avtomoyka terminalidagi pul o'zi kirim bo'ladi va yoqilg'i savdosi bilan aralashmaydi;
 *   - "qayerdan kelgani"ni odam soxtalashtira olmaydi;
 *   - kunlik hisobot: tekshiruvlar, kassir ko'radigan qism, kunni izoh bilan yopish.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

type Json = Record<string, unknown>
interface Check {
  code: string
  status: string
  params: Json
}
interface Report extends Json {
  limited: boolean
  can_close: boolean
  data: Json
  cash: { expected: number | null; gap: number | null; flow: number }
  profit: Json | null
  income: Json[]
  expenses: Json[] | null
  checks: Check[]
  closing: Json | null
}

let db: PGlite
const users = { admin: '', owner: '', cashier: '', operator: '' }
const category: Record<string, string> = {}
let today = ''
let yesterday = ''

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
const report = (actor: Actor, day = yesterday) =>
  one<Report>(actor, 'select public.day_report($1) as v', [day])
const panel = (actor: Actor) =>
  one<{ services: Json[]; rules: Json[]; drafts: Json[]; sources: Json[] }>(
    actor,
    'select public.money_panel() as v',
  )
const statusOf = (value: Report, code: string) =>
  value.checks.find((check) => check.code === code)?.status

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.operator = await makeStaff('operator@example.com', 'operator')
  today = await raw('select private.tashkent_date(now())::text as v')
  yesterday = await raw('select (private.tashkent_date(now()) - 1)::text as v')
  for (const row of (
    await db.query<{ id: string; code: string }>('select id, code from public.finance_categories')
  ).rows) {
    category[row.code] = row.id
  }
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('Xizmat tugmalari', () => {
  let service = ''

  it('narxni rahbar belgilaydi, kassir bitta bosishda sotadi', async () => {
    service = await one<string>(
      users.owner,
      "insert into public.services (category_id, name, price) values ($1, 'Kuzov yuvish', 40000) returning id as v",
      [category.car_wash],
    )
    await expect(
      rows(users.cashier, 'update public.services set price = 1 returning id'),
    ).resolves.toHaveLength(0)
    const sold = await one<Json>(users.cashier, "select public.service_sell($1, 2, 'card') as v", [
      service,
    ])
    expect(sold.amount).toBe(80000)
    expect(await raw('select to_jsonb(i) as v from public.income i')).toMatchObject({
      source: 'service',
      quantity: 2,
      payment_method: 'card',
      description: 'Kuzov yuvish × 2',
      created_by: users.cashier,
    })
    expect((await panel(users.cashier)).services[0]).toMatchObject({ sold_today: 2, price: 40000 })
  })

  it("noto'g'ri miqdor, o'chirilgan xizmat va begona rol rad etiladi", async () => {
    for (const quantity of [0, -1, 1001]) {
      await expect(
        one(users.cashier, 'select public.service_sell($1, $2) as v', [service, quantity]),
      ).rejects.toThrow(/SERVICE_INVALID/)
    }
    await expect(
      one(users.cashier, "select public.service_sell($1, 1, 'mixed') as v", [service]),
    ).rejects.toThrow(/SERVICE_INVALID/)
    await expect(
      one(users.operator, 'select public.service_sell($1) as v', [service]),
    ).rejects.toThrow(/FORBIDDEN/)
    await rows(users.owner, 'update public.services set is_active = false')
    await expect(
      one(users.cashier, 'select public.service_sell($1) as v', [service]),
    ).rejects.toThrow(/SERVICE_NOT_FOUND/)
    // Xarajat turkumiga xizmat biriktirib bo'lmaydi
    await expect(
      rows(
        users.owner,
        "insert into public.services (category_id, name, price) values ($1, 'Xato', 1)",
        [category.rent],
      ),
    ).rejects.toThrow(/foreign key/)
  })

  it("odam yozgan kirim doim 'manual' bo'lib qoladi", async () => {
    const id = await one<string>(
      users.cashier,
      "insert into public.income (category_id, amount, source, service_id, quantity) values ($1, 5000, 'terminal', $2, 9) returning id as v",
      [category.shop, service],
    )
    expect(
      await raw('select to_jsonb(i) as v from public.income i where id = $1', [id]),
    ).toMatchObject({ source: 'manual', service_id: null, quantity: null })
    await purge('delete from public.income')
  })
})

describe('Takrorlanadigan yozuvlar', () => {
  const rule = (values: string) =>
    one<string>(
      users.owner,
      `insert into public.money_rules (type, category_id, name, amount, every, week_day, month_day, starts_on, ends_on, auto)
       values ${values} returning id as v`,
    )

  it('avtomatik qoida har bir kun uchun bir marta yozadi', async () => {
    const id = await rule(
      `('expense', '${category.utilities}', 'Internet', 10000, 'day', null, null, '${yesterday}', null, true)`,
    )
    await panel(users.cashier)
    await panel(users.cashier)
    await db.query('select private.ai_run_checks()')
    const list = (
      await db.query<{ rule_day: string; amount: string }>(
        'select rule_day::text, amount, source from public.expenses where rule_id = $1 order by rule_day',
        [id],
      )
    ).rows
    expect(list.map((item) => item.rule_day)).toEqual([yesterday, today])
    expect(list[0]).toMatchObject({ source: 'rule' })

    // To'xtatib, qayta yoqilganda to'xtab turgan kunlar yozilmaydi
    await db.query(
      'update data.money_rules set last_day = last_day - 10, is_active = false where id = $1',
      [id],
    )
    await purge('delete from public.expenses where rule_id = $1', [id])
    await rows(users.owner, 'update public.money_rules set is_active = true where id = $1', [id])
    await panel(users.owner)
    // Bekor qilingan kunlar (kecha va bugun) qayta yozilmaydi — yozuv joyida, bekor belgisi bilan
    expect(
      await raw('select count(*)::int as v from public.expenses where rule_id = $1', [id]),
    ).toBe(0)
    expect(
      await raw(
        'select count(*)::int as v from data.expenses where rule_id = $1 and voided_at is not null',
        [id],
      ),
    ).toBe(2)
    await purge('delete from public.expenses')
    await rows(users.owner, 'delete from public.money_rules where id = $1 returning id', [id])
  })

  it('oyning 31-kuni qisqa oyda oxirgi kunga tushadi', async () => {
    const due = (day: string, monthDay: number) =>
      raw<boolean>("select private.rule_is_due('month', null, $1::smallint, $2::date) as v", [
        monthDay,
        day,
      ])
    expect(await due('2026-02-28', 31)).toBe(true)
    expect(await due('2026-02-27', 31)).toBe(false)
    expect(await due('2026-03-28', 31)).toBe(false)
    expect(await due('2026-03-31', 31)).toBe(true)
    expect(await due('2026-03-05', 5)).toBe(true)
    // 2026-12-07 — dushanba
    expect(
      await raw("select private.rule_is_due('week', 1::smallint, null, '2026-12-07') as v"),
    ).toBe(true)
  })

  it("tasdiq kutadigani summasi tekshirilib yoziladi, kassirga ko'rinmaydi", async () => {
    await rule(
      `('expense', '${category.electricity}', 'Elektr', 900000, 'day', null, null, '${yesterday}', '${yesterday}', false)`,
    )
    expect((await panel(users.cashier)).drafts).toHaveLength(0)
    expect((await panel(users.cashier)).rules).toHaveLength(0)
    const drafts = (await panel(users.owner)).drafts
    expect(drafts).toHaveLength(1)
    expect(drafts[0]).toMatchObject({ name: 'Elektr', amount: 900000, day: yesterday })
    expect(statusOf(await report(users.owner), 'drafts')).toBe('warn')

    const resolve = (actor: Actor) =>
      one(actor, "select public.money_draft_resolve($1, true, 870500, 'transfer') as v", [
        drafts[0]?.id,
      ])
    await expect(resolve(users.cashier)).rejects.toThrow(/FORBIDDEN/)
    await resolve(users.owner)
    await expect(resolve(users.owner)).rejects.toThrow(/DRAFT_DONE/)
    const saved = await raw<Json>('select to_jsonb(e) as v from public.expenses e')
    expect(saved).toMatchObject({
      amount: 870500,
      payment_method: 'transfer',
      source: 'rule',
      rule_day: yesterday,
    })
    expect((await panel(users.owner)).drafts).toHaveLength(0)
    await purge('delete from public.expenses')
  })
})

describe('Terminaldan avtomatik kirim', () => {
  it("moyka terminalidagi pul o'zi kirim bo'ladi, yoqilg'i solishtiruviga kirmaydi", async () => {
    const source = async (name: string) => {
      const id = await one<string>(
        users.admin,
        'insert into public.terminal_sources (name) values ($1) returning id as v',
        [name],
      )
      return {
        id,
        key: await one<string>(users.admin, 'select public.terminal_key_issue($1) as v', [id]),
      }
    }
    const wash = await source('Moyka terminali')
    const pumps = await source('Kassa terminali')
    await expect(
      rows(
        users.admin,
        'update public.terminal_sources set income_category_id = $1 where id = $2',
        [category.rent, wash.id],
      ),
    ).rejects.toThrow(/CATEGORY_NOT_FOUND/)
    await rows(
      users.admin,
      'update public.terminal_sources set income_category_id = $1 where id = $2',
      [category.car_wash, wash.id],
    )
    const send = (key: string, list: Json[]) =>
      rows('anon', 'select public.terminal_ingest($1, $2::jsonb)', [key, JSON.stringify(list)])
    const list = [
      { id: 'a1', amount: 50000, kind: 'humo' },
      { id: 'a2', amount: 20000, kind: 'humo', direction: 'out' },
    ]
    await send(wash.key, list)
    await send(wash.key, list)
    await send(pumps.key, [{ id: 'b1', amount: 300000, kind: 'humo' }])

    const income = (await db.query<Json>('select * from public.income')).rows
    expect(income).toHaveLength(1)
    expect(income[0]).toMatchObject({ source: 'terminal', payment_method: 'card' })
    expect(Number(income[0]?.amount)).toBe(50000)
    // Qaytarilgan pul — xarajat
    expect(await raw('select sum(amount)::int as v from public.expenses')).toBe(20000)

    const reconcile = JSON.stringify(
      await one(users.owner, 'select public.terminal_reconcile($1, $1) as v', [today]),
    )
    expect(reconcile).toContain('300000')
    expect(reconcile).not.toContain('50000')
    await purge('delete from public.expenses')
    await purge('delete from public.income')
  })
})

describe('Kunlik hisobot', () => {
  const at = (hour: number) =>
    raw<string>(
      'select (private.tashkent_day_start($1::date) + make_interval(hours => $2))::text as v',
      [yesterday, hour],
    )

  beforeAll(async () => {
    await db.query(
      `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
       values ('petrol', 'AI-92', 'АИ-92', 'l', 10000)`,
    )
    await db.query(
      `insert into public.fuel_transactions (fuel_category_id, quantity, unit_price, amount, payment_method, sold_at)
       select id, 100, 10000, 1000000, 'cash', $1::timestamptz from public.fuel_categories limit 1`,
      [await at(10)],
    )
    await db.query(
      `insert into public.expenses (category_id, amount, payment_method, spent_at) values
        ($1, 200000, 'cash', $3), ($2, 5000000, 'transfer', $3)`,
      [category.maintenance, category.rent, await at(12)],
    )
    await db.query(
      "insert into public.cash_records (record_type, amount, recorded_at) values ('opening', 100000, $1)",
      [await at(8)],
    )
  })

  it("rahbar to'liq hisobotni ko'radi, kassirga kun hisoboti yopiq", async () => {
    const full = await report(users.owner)
    expect(full.limited).toBe(false)
    expect(Number(full.data.expense_total)).toBe(5_200_000)
    expect(full.expenses).toHaveLength(2)
    expect(full.profit).not.toBeNull()
    expect(full.can_close).toBe(true)

    expect(Number(full.cash.expected)).toBe(900_000)

    // Butun kun hisobi (kutilgan naqd ham) — faqat "hammasini ko'radi"ganlarga (M bosqich):
    // kassir kassani ko'r sanaydi
    await expect(report(users.cashier)).rejects.toThrow(/FORBIDDEN/)
    await expect(report(users.operator)).rejects.toThrow(/FORBIDDEN/)
    await expect(
      one(users.owner, 'select public.day_report($1::date + 2) as v', [today]),
    ).rejects.toThrow(/TIME_IN_FUTURE/)
  })

  it("kassa sanalmagan bo'lsa ogohlantiradi, farq bo'lsa ko'rsatadi", async () => {
    const before = await report(users.owner)
    expect(statusOf(before, 'sales')).toBe('ok')
    expect(statusOf(before, 'opening')).toBe('ok')
    expect(statusOf(before, 'closing')).toBe('warn')
    expect(statusOf(before, 'cash')).toBe('unknown')

    await db.query(
      `insert into public.cash_records (record_type, amount, recorded_at, banknotes)
       values ('closing', 750000, $1, '{"100000": 7, "50000": 1}')`,
      [await at(23)],
    )
    const after = await report(users.owner)
    expect(statusOf(after, 'closing')).toBe('ok')
    expect(statusOf(after, 'cash')).toBe('critical')
    expect(Number(after.cash.gap)).toBe(-150_000)

    await db.query('select private.ai_run_checks()')
    expect(
      await raw(
        "select severity as v from public.ai_alerts where kind = 'cash_gap' and resolved_at is null",
      ),
    ).toBe('critical')
    await db.query("update public.cash_records set amount = 900000 where record_type = 'closing'")
    expect(statusOf(await report(users.owner), 'cash')).toBe('ok')
    await db.query('select private.ai_run_checks()')
    expect(
      await raw(
        "select count(*)::int as v from public.ai_alerts where kind = 'cash_gap' and resolved_at is null",
      ),
    ).toBe(0)
  })

  it("yoqilg'i xaridi foydadan ikki marta ayirilmaydi", async () => {
    const before = JSON.stringify((await report(users.owner)).profit)
    await db.query(
      "insert into public.expenses (category_id, amount, payment_method, spent_at) values ($1, 7000000, 'transfer', $2)",
      [category.fuel_purchase, await at(9)],
    )
    expect(JSON.stringify((await report(users.owner)).profit)).toBe(before)
  })

  it('kun izoh bilan yopiladi; avtomatik yopilish izohni saqlaydi', async () => {
    await expect(
      one(users.cashier, "select public.close_day($1::date, 'x') as v", [yesterday]),
    ).rejects.toThrow(/NOT_ALLOWED/)
    await one(users.owner, "select public.close_day($1::date, '  Hammasi joyida ') as v", [
      yesterday,
    ])
    expect((await report(users.owner)).closing).toMatchObject({
      note: 'Hammasi joyida',
      auto: false,
    })
    await one(users.owner, 'select public.close_day($1::date) as v', [yesterday])
    expect((await report(users.owner)).closing).toMatchObject({ note: 'Hammasi joyida' })
    // Kassir yopilgan kunning raqamlarini umuman olmaydi
    await expect(report(users.cashier)).rejects.toThrow(/FORBIDDEN/)
  })
})

describe('AI limiti', () => {
  it('chek oʻqish kuniga 60 martadan oshmaydi va ruxsat talab qiladi', async () => {
    const ask = (actor: Actor, type = 'expense') =>
      one<{ categories: { id: string }[] }>(actor, 'select public.receipt_ai_context($1) as v', [
        type,
      ])
    await expect(ask(users.operator)).rejects.toThrow(/FORBIDDEN/)
    await expect(ask(users.cashier, 'boshqa')).rejects.toThrow(/RECEIPT_INVALID/)
    expect((await ask(users.cashier)).categories.map((item) => item.id)).toContain(category.rent)
    await db.query("update private.ai_usage set used = 60 where task = 'receipt'")
    await expect(ask(users.cashier)).rejects.toThrow(/AI_TASK_LIMIT/)
  })
})
