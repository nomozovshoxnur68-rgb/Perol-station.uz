import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * X bosqich: terminal cheklari va eski sana.
 *   - to'lov o'z vaqti bilan yoziladi: ega — istalgan o'tgan kun, kassir — bugun yoki kecha;
 *   - chek rasmi va undan o'qilgan raqamlar saqlanadi (karta raqamidan faqat oxirgi 4 tasi);
 *   - bir chek ikki marta kiritilmaydi, rasmi yo'q to'lovga esa rasm biriktiriladi;
 *   - chekni faqat to'lovni ko'ra oladigan odam ochadi.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

interface Added {
  status: 'saved' | 'attached' | 'duplicate'
  id: string
  exact: boolean
  paid_at: string
}
interface Receipt {
  payment_id: string
  has_image: boolean
  rrn: string | null
  auth_code: string | null
  terminal_no: string | null
  merchant: string | null
  card_last4: string | null
  source: string
  confidence: number | null
}

const IMAGE = `data:image/jpeg;base64,${'A'.repeat(200)}==`
const IMAGE_2 = `data:image/jpeg;base64,${'B'.repeat(200)}==`

let db: PGlite
const users = { admin: '', owner: '', cashier: '', cashier2: '', operator: '' }
let bankId = ''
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
/** Toshkent vaqti bilan: bugundan `days` kun oldin, soat `time` */
const moment = (days: number, time: string) =>
  raw<string>(
    "select to_char(($1::date - $2::int + $3::time) at time zone 'Asia/Tashkent' at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"') as v",
    [today, days, time],
  )
const insert = (actor: Actor, paidAt: string | null, amount = 100_000) =>
  one<string>(
    actor,
    `insert into public.terminal_payments (kind, amount, paid_at) values ('uzcard', $1, $2::timestamptz)
     returning id as v`,
    [amount, paidAt],
  )
const add = (
  actor: Actor,
  payment: Record<string, unknown>,
  receipt: Record<string, unknown> = {},
  image: string | null = IMAGE,
  force = false,
) =>
  one<Added>(actor, 'select public.terminal_receipt_add($1::jsonb, $2::jsonb, $3, $4) as v', [
    JSON.stringify({ kind: 'uzcard', ...payment }),
    JSON.stringify({ source: 'ai', ...receipt }),
    image,
    force,
  ])
const receipts = (actor: Actor, days = 0) =>
  one<Receipt[]>(
    actor,
    'select public.terminal_receipts($1::date - $2::int, $1::date - $2::int) as v',
    [today, days],
  )
const image = (actor: Actor, id: string) =>
  one<string | null>(actor, 'select public.terminal_receipt_image($1) as v', [id])
const payments = () => raw<number>('select count(*)::int as v from data.terminal_payments')

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.cashier2 = await makeStaff('kassir2@example.com', 'cashier')
  users.operator = await makeStaff('operator@example.com', 'operator')
  today = await raw<string>('select private.tashkent_date(now())::text as v')
  bankId = await one<string>(
    users.owner,
    "insert into public.banks (name, kinds) values ('Kapitalbank', array['uzcard','humo']) returning id as v",
  )
}, 120_000)

afterAll(async () => {
  await db.close()
})

describe('toʻlov vaqti', () => {
  it('ega istalgan oʻtgan kunga yozadi, kiritilgan vaqti alohida saqlanadi', async () => {
    const at = await moment(40, '15:30')
    const id = await insert(users.owner, at)
    const row = await db.query<{ same: boolean; late: boolean }>(
      `select paid_at = $2::timestamptz as same, created_at > now() - interval '1 minute' as late
       from data.terminal_payments where id = $1`,
      [id, at],
    )
    expect(row.rows[0]).toEqual({ same: true, late: true })
  })

  it('kassir bugun va kechaga yozadi, undan eskisiga — yoʻq', async () => {
    const yesterday = await moment(1, '09:15')
    const id = await insert(users.cashier, yesterday)
    expect(
      await raw('select paid_at = $2::timestamptz as v from data.terminal_payments where id = $1', [
        id,
        yesterday,
      ]),
    ).toBe(true)
    await expect(insert(users.cashier, await moment(2, '23:59'))).rejects.toThrow(/ONLY_YESTERDAY/)
  })

  it('kelajakdagi vaqt hech kimga mumkin emas', async () => {
    const tomorrow = await moment(-1, '12:00')
    await expect(insert(users.cashier, tomorrow)).rejects.toThrow(/TIME_IN_FUTURE/)
    await expect(insert(users.owner, tomorrow)).rejects.toThrow(/TIME_IN_FUTURE/)
  })

  it('vaqt berilmasa — server vaqti', async () => {
    const id = await insert(users.cashier, null)
    expect(
      await raw(
        "select paid_at > now() - interval '1 minute' as v from data.terminal_payments where id = $1",
        [id],
      ),
    ).toBe(true)
  })
})

describe('chekdan toʻlov', () => {
  let first = ''

  it('toʻlov va chek birga yoziladi; karta raqamidan faqat oxirgi 4 tasi qoladi', async () => {
    const at = await moment(1, '14:22')
    const result = await add(
      users.cashier,
      { amount: 250_000, paid_at: at, receipt_no: ' 00123 ', bank_id: bankId },
      {
        rrn: '2612 1809 4455',
        auth_code: 'A12 ',
        terminal_no: 'T-0001',
        merchant: '  ZAPRAVKA   TEST ',
        card_last4: '8600 **** **** 4321',
        confidence: 93,
      },
    )
    expect(result).toMatchObject({ status: 'saved', exact: false })
    first = result.id
    const row = await db.query(
      `select kind, amount::float8 as amount, receipt_no, bank_id, created_by, paid_at = $2::timestamptz as same
       from data.terminal_payments where id = $1`,
      [first, at],
    )
    expect(row.rows[0]).toEqual({
      kind: 'uzcard',
      amount: 250_000,
      receipt_no: '00123',
      bank_id: bankId,
      created_by: users.cashier,
      same: true,
    })
    const list = await receipts(users.cashier, 1)
    expect(list).toEqual([
      {
        payment_id: first,
        has_image: true,
        rrn: '261218094455',
        auth_code: 'A12',
        terminal_no: 'T-0001',
        merchant: 'ZAPRAVKA TEST',
        card_last4: '4321',
        source: 'ai',
        confidence: 93,
      },
    ])
    expect(await image(users.cashier, first)).toBe(IMAGE)
  })

  it('bir chek ikki marta kiritilmaydi (RRN boʻyicha), hatto boshqa kassir yuborsa ham', async () => {
    const before = await payments()
    const at = await moment(1, '14:22')
    for (const actor of [users.cashier, users.cashier2]) {
      const again = await add(
        actor,
        { amount: 250_000, paid_at: at },
        { rrn: '261218094455' },
        IMAGE_2,
        true,
      )
      expect(again).toMatchObject({ status: 'duplicate', id: first, exact: true })
    }
    expect(await payments()).toBe(before)
    expect(await image(users.owner, first)).toBe(IMAGE)
  })

  it('RRN boʻlmasa: chek raqami, summa, tur va kun bir xil — takror', async () => {
    const at = await moment(1, '18:00')
    const again = await add(users.cashier, {
      amount: 250_000,
      paid_at: at,
      receipt_no: '00123',
    })
    expect(again).toMatchObject({ status: 'duplicate', id: first, exact: true })
    // Boshqa kundagi xuddi shu raqam — boshqa chek
    const other = await add(users.cashier, { amount: 250_000, receipt_no: '00123' })
    expect(other.status).toBe('saved')
  })

  it('faqat oʻxshash (bir daqiqada shu summa) — soʻraydi, tasdiqlansa yoziladi', async () => {
    const at = await moment(1, '20:05')
    const a = await add(users.cashier, { amount: 70_000, paid_at: at })
    expect(a.status).toBe('saved')
    const b = await add(users.cashier, { amount: 70_000, paid_at: at })
    expect(b).toMatchObject({ status: 'duplicate', exact: false, id: a.id })
    const c = await add(users.cashier, { amount: 70_000, paid_at: at }, {}, IMAGE, true)
    expect(c.status).toBe('saved')
    // Ikkalasida RRN bor va har xil — umuman boshqa chek, savol ham chiqmaydi
    const d = await add(users.cashier, { amount: 71_000, paid_at: at }, { rrn: '111122223333' })
    const e = await add(users.cashier, { amount: 71_000, paid_at: at }, { rrn: '444455556666' })
    expect([d.status, e.status]).toEqual(['saved', 'saved'])
  })

  it('qaytarish cheki — toʻlovning takrori emas', async () => {
    const at = await moment(1, '14:30')
    const refund = await add(
      users.cashier,
      { amount: 250_000, paid_at: at, is_refund: true },
      { rrn: '261218094455' },
    )
    expect(refund.status).toBe('saved')
  })

  it('terminal oʻzi yozgan toʻlovga rasm biriktiriladi, summa ikki marta yozilmaydi', async () => {
    const at = await moment(0, '00:00')
    const transaction = await raw<string>(
      `insert into data.terminal_transactions
         (branch_id, origin, kind, direction, amount, occurred_at, reference, card_mask, dedup_key)
       values ((select id from public.branches), 'device', 'humo', 'in', 90000, $1, '777788889999', '9860 **** **** 1111', 'k1')
       returning id as v`,
      [at],
    )
    const paymentId = await raw<string>(
      `insert into data.terminal_payments (branch_id, kind, amount, paid_at, receipt_no, transaction_id)
       values ((select id from public.branches), 'humo', 90000, $1, '777788889999', $2) returning id as v`,
      [at, transaction],
    )
    // Rasmsiz ham chek: RRN va karta qurilmadan
    const device = (await receipts(users.cashier)).find((row) => row.payment_id === paymentId)
    expect(device).toMatchObject({
      has_image: false,
      source: 'device',
      rrn: '777788889999',
      card_last4: '1111',
    })
    const before = await payments()
    const result = await add(
      users.cashier,
      { kind: 'humo', amount: 90_000, paid_at: at },
      { rrn: '777788889999', confidence: 88 },
    )
    expect(result).toMatchObject({ status: 'attached', id: paymentId, exact: true })
    expect(await payments()).toBe(before)
    expect(await image(users.cashier, paymentId)).toBe(IMAGE)
  })

  it('notoʻgʻri summa, tur, rasm va bankka mos kelmagan karta — qabul qilinmaydi', async () => {
    const before = await payments()
    await expect(add(users.cashier, { amount: 0 })).rejects.toThrow(/RECEIPT_INVALID/)
    await expect(add(users.cashier, { amount: 5000, kind: 'bitcoin' })).rejects.toThrow(
      /RECEIPT_INVALID/,
    )
    await expect(
      add(users.cashier, { amount: 5000 }, {}, 'data:text/html;base64,AAAA'),
    ).rejects.toThrow(/IMAGE_INVALID/)
    await expect(
      add(users.cashier, { amount: 5000, kind: 'visa', bank_id: bankId }),
    ).rejects.toThrow(/BANK_KIND/)
    await expect(
      add(users.cashier, { amount: 5000, paid_at: await moment(3, '10:00') }),
    ).rejects.toThrow(/ONLY_YESTERDAY/)
    // Hammasi bitta amal: chek yozilmasa, to'lov ham yozilmaydi
    expect(await payments()).toBe(before)
  })
})

describe('chekni biriktirish va koʻrish', () => {
  let manual = ''

  it('qoʻlda yozilgan toʻlovga rasm: yozgan odam biriktiradi, almashtira olmaydi', async () => {
    manual = await insert(users.cashier, null, 33_000)
    const save = (actor: Actor, picture: string) =>
      one(actor, "select public.terminal_receipt_save($1, '{}'::jsonb, $2) as v", [manual, picture])
    await expect(save(users.cashier2, IMAGE)).rejects.toThrow(/FORBIDDEN/)
    await save(users.cashier, IMAGE)
    await expect(save(users.cashier, IMAGE_2)).rejects.toThrow(/FORBIDDEN/)
    expect(await image(users.cashier, manual)).toBe(IMAGE)
    await save(users.owner, IMAGE_2)
    expect(await image(users.owner, manual)).toBe(IMAGE_2)
  })

  it('boshqa kassir begona chekni koʻrmaydi, operator va mehmon — umuman', async () => {
    expect(await image(users.cashier2, manual)).toBeNull()
    expect((await receipts(users.cashier2)).map((row) => row.payment_id)).not.toContain(manual)
    expect((await receipts(users.owner)).map((row) => row.payment_id)).toContain(manual)
    await expect(image(users.operator, manual)).rejects.toThrow(/FORBIDDEN/)
    await expect(receipts(users.operator)).rejects.toThrow(/FORBIDDEN/)
    await expect(image('anon', manual)).rejects.toThrow(/permission denied/)
    await expect(
      queryAs(db, users.owner, 'select image from data.terminal_receipts'),
    ).rejects.toThrow(/permission denied/)
  })

  it('toʻlov bekor qilinsa, cheki ham roʻyxatdan chiqadi (bazada qoladi)', async () => {
    await queryAs(db, users.owner, "select public.delete_terminal_payment($1, 'Xato kiritilgan')", [
      manual,
    ])
    expect(await image(users.owner, manual)).toBeNull()
    expect(
      await raw('select count(*)::int as v from data.terminal_receipts where payment_id = $1', [
        manual,
      ]),
    ).toBe(1)
  })

  it('sarlavha, AI maʼlumoti va kunlik limit', async () => {
    expect(await one(users.cashier, 'select public.terminal_receipt_header() as v')).toMatchObject({
      station: expect.any(String),
      branch_uz: expect.any(String),
    })
    const context = await one<{
      today: string
      kinds: string[]
      banks: { name: string }[]
      terminals: Record<string, string>
    }>(users.cashier, 'select public.terminal_receipt_ai_context() as v')
    // Terminal qaysi bankniki ekani oldingi chekdan o'rganiladi
    expect(context.terminals).toEqual({ 'T-0001': bankId })
    expect(context.today).toBe(today)
    expect(context.kinds).toContain('humo')
    expect(context.banks).toEqual([expect.objectContaining({ id: bankId, name: 'Kapitalbank' })])
    await expect(
      one(users.operator, 'select public.terminal_receipt_ai_context() as v'),
    ).rejects.toThrow(/FORBIDDEN/)
    await db.query("update private.ai_usage set used = 300 where task = 'terminal_receipt'")
    await expect(
      one(users.cashier, 'select public.terminal_receipt_ai_context() as v'),
    ).rejects.toThrow(/AI_TASK_LIMIT/)
  })

  it('juda uzun davr soʻralmaydi', async () => {
    await expect(
      one(users.owner, 'select public.terminal_receipts($1::date - 200, $1::date) as v', [today]),
    ).rejects.toThrow(/RANGE_TOO_LONG/)
  })
})
