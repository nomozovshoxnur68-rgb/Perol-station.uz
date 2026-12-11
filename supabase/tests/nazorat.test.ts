import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * M-bosqich: nazorat — har kim o'z yozuvini ko'radi, yozuv o'chirilmaydi (bekor qilinadi),
 * muhr (o'zgarishlar zanjiri), banklar va karta turlari, AI tekshiruvlari.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

type Json = Record<string, unknown>
interface Seal {
  ok: boolean
  chain_ok: boolean
  entries: number
  changed: { count: number; items: { tbl: string; id: string }[] }
  missing: { count: number }
  gone: { count: number }
  direct: { count: number; items: { tbl: string; id: string; op: string }[] }
}
interface Line {
  day: string
  bank_id: string | null
  kind: string
  pay_count: number
  paid: number
  refunded: number
  net: number
  z_total: number | null
  arrived: number | null
  rate: number
  commission: number
  expected: number
}

let db: PGlite
const users = {
  admin: '',
  owner: '',
  manager: '',
  cashier: '',
  cashier2: '',
  operator: '',
  accountant: '',
}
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
const pay = (actor: Actor, kind: string, amount: number, extra = '') =>
  one<string>(
    actor,
    `insert into public.terminal_payments (kind, amount${extra ? ', bank_id' : ''})
     values ($1, $2${extra ? ', $3' : ''}) returning id as v`,
    extra ? [kind, amount, extra] : [kind, amount],
  )
const seal = () => one<Seal>(users.owner, 'select public.seal_check() as v')

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.manager = await makeStaff('menejer@example.com', 'manager')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.cashier2 = await makeStaff('kassir2@example.com', 'cashier')
  users.operator = await makeStaff('operator@example.com', 'operator')
  users.accountant = await makeStaff('buxgalter@example.com', 'accountant')
  today = await raw('select private.tashkent_date(now())::text as v')
  yesterday = await raw('select (private.tashkent_date(now()) - 1)::text as v')
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('har rolga o‘z bo‘limi', () => {
  it('yangi boshlang‘ich ruxsatlar: kassir pul hisobotini, menejer kassani ko‘rmaydi', async () => {
    const perms = async (id: string) =>
      one<Record<string, Record<string, boolean>>>(id, 'select public.my_permissions() as v')
    const cashier = await perms(users.cashier)
    expect(cashier.finance).toMatchObject({ view: true, create: true, all: false })
    expect(cashier.fuel).toMatchObject({ view: true, all: false })
    expect(cashier.kassa).toMatchObject({ view: true, create: true, all: false })
    expect(cashier.terminal).toMatchObject({ view: true, create: true, all: false })

    const manager = await perms(users.manager)
    expect(manager.cash?.view).toBe(false)
    expect(manager.finance?.view).toBe(false)
    expect(manager.fuel).toMatchObject({ view: true, all: true })

    const accountant = await perms(users.accountant)
    expect(accountant.finance).toMatchObject({ view: true, all: true })
    expect(accountant.terminal).toMatchObject({ view: true, create: false, all: true })

    const owner = await perms(users.owner)
    expect(owner.terminal?.all).toBe(true)
    expect(owner.kassa?.all).toBe(true)
    const operator = await perms(users.operator)
    expect(operator.cameras?.view).toBe(true)
    expect(operator.kolonka?.view).toBe(true)
  })

  it('admin qo‘lda o‘zgartirgan qatorga migratsiya tegmaydi, foydalanuvchiga alohida "hammasi" berish mumkin', async () => {
    await db.query(
      `insert into public.user_permissions (user_id, module, can_all) values ($1, 'terminal', true)`,
      [users.cashier2],
    )
    const perms = await one<Record<string, Record<string, boolean>>>(
      users.cashier2,
      'select public.my_permissions() as v',
    )
    expect(perms.terminal).toMatchObject({ view: true, all: true })
    await db.query(`delete from public.user_permissions where user_id = $1`, [users.cashier2])
  })

  it('kassir faqat o‘zi kiritgan to‘lovni ko‘radi, ega va buxgalter — hammasini', async () => {
    const mine = await pay(users.cashier, 'uzcard', 100_000)
    const other = await pay(users.cashier2, 'humo', 50_000)
    const seen = async (id: string) =>
      (await rows<{ id: string }>(id, 'select id from public.terminal_payments')).map((r) => r.id)
    expect(await seen(users.cashier)).toEqual([mine])
    expect(await seen(users.cashier2)).toEqual([other])
    expect((await seen(users.owner)).sort()).toEqual([mine, other].sort())
    expect((await seen(users.accountant)).sort()).toEqual([mine, other].sort())
    // Boshqasining yozuvini o'zgartira olmaydi (ko'rmaydi)
    const changed = await rows(
      users.cashier,
      "update public.terminal_payments set amount = 1, edit_reason = 'xato' where id = $1 returning id",
      [other],
    )
    expect(changed).toHaveLength(0)
  })

  it('kassada ko‘r sanoq: kassir kutilgan naqdni ko‘rmaydi, ega ko‘radi', async () => {
    const cashier = await one<{ cash_expected: number | null }>(
      users.cashier,
      'select public.kassa_day() as v',
    )
    expect(cashier.cash_expected).toBeNull()
    const owner = await one<{ cash_expected: number | null }>(
      users.owner,
      'select public.kassa_day() as v',
    )
    expect(typeof owner.cash_expected).toBe('number')
  })

  it('butun shoxobcha summasi faqat "hammasini ko‘radi"ganlarga', async () => {
    await expect(
      rows(users.cashier, 'select public.terminal_reconcile($1, $1)', [today]),
    ).rejects.toThrow('FORBIDDEN')
    await rows(users.owner, 'select public.terminal_reconcile($1, $1)', [today])
    const credit = await one<{ given_today: number | null }>(
      users.cashier,
      'select public.credit_panel() as v',
    )
    expect(credit.given_today).toBeNull()
    const ownerCredit = await one<{ given_today: number | null }>(
      users.owner,
      'select public.credit_panel() as v',
    )
    expect(ownerCredit.given_today).toBe(0)
  })
})

describe('yozuv o‘chirilmaydi — bekor qilinadi', () => {
  it('sababsiz o‘chirish — xato; sabab bilan — yozuv joyida qoladi, hisobga kirmaydi', async () => {
    const id = await pay(users.cashier, 'click', 30_000)
    await expect(
      queryAs(db, users.owner, 'delete from public.terminal_payments where id = $1', [id]),
    ).rejects.toThrow('VOID_REASON_REQUIRED')
    await expect(
      rows(users.owner, "select public.void_record('terminal_payments', $1, 'x')", [id]),
    ).rejects.toThrow('REASON_REQUIRED')
    await rows(
      users.owner,
      "select public.void_record('terminal_payments', $1, 'Ikki marta urilgan')",
      [id],
    )
    expect(
      await rows(users.owner, 'select id from public.terminal_payments where id = $1', [id]),
    ).toEqual([])
    const kept = (
      await db.query<Json>(
        'select voided_by, void_reason, amount from data.terminal_payments where id = $1',
        [id],
      )
    ).rows[0]
    expect(kept).toMatchObject({ voided_by: users.owner, void_reason: 'Ikki marta urilgan' })
    expect(Number(kept?.amount)).toBe(30_000)
    // Bekor qilinganlar ro'yxati
    const list = await one<Json[]>(users.owner, 'select public.voided_records($1, $1) as v', [
      today,
    ])
    expect(list).toEqual([
      expect.objectContaining({
        table: 'terminal_payments',
        id,
        reason: 'Ikki marta urilgan',
        created_by: 'kassir',
      }),
    ])
    await expect(
      rows(users.cashier, 'select public.voided_records($1, $1)', [today]),
    ).rejects.toThrow('FORBIDDEN')
  })

  it('o‘chirish huquqi yo‘q odam bekor qila olmaydi, boshqa jadvalni ham', async () => {
    const id = await pay(users.cashier, 'uzcard', 10_000)
    await expect(
      rows(users.cashier, "select public.void_record('terminal_payments', $1, 'Bekor qilaman')", [
        id,
      ]),
    ).rejects.toThrow('NOT_FOUND')
    await expect(
      rows(users.owner, "select public.void_record('profiles', $1, 'Bekor qilaman')", [
        users.cashier,
      ]),
    ).rejects.toThrow('NOT_FOUND')
  })

  it('bekor qilish belgisini qo‘lda yozib bo‘lmaydi', async () => {
    const id = await pay(users.cashier, 'uzcard', 15_000)
    await expect(
      rows(
        users.owner,
        "update public.terminal_payments set void_reason = 'yashirin', edit_reason = 'sabab' where id = $1",
        [id],
      ),
    ).rejects.toThrow('FORBIDDEN')
  })

  it('eski "o‘chirish" funksiyasi endi bekor qiladi', async () => {
    const id = await pay(users.cashier, 'humo', 20_000)
    await rows(users.owner, "select public.delete_terminal_payment($1, 'Chek bekor qilindi')", [id])
    const row = (
      await db.query<Json>('select void_reason from data.terminal_payments where id = $1', [id])
    ).rows[0]
    expect(row).toMatchObject({ void_reason: 'Chek bekor qilindi' })
  })

  it('nasiya yozuvini o‘chirib bo‘lmaydi', async () => {
    const client = await one<string>(
      users.owner,
      "insert into public.credit_clients (name) values ('Ali aka') returning id as v",
    )
    const entry = await raw<string>(
      `insert into public.credit_entries (client_id, type, amount, method)
       values ($1, 'payment', 1000, 'cash') returning id as v`,
      [client],
    )
    await expect(
      db.query('delete from data.credit_entries where id = $1', [entry]),
    ).rejects.toThrow('VOID_REASON_REQUIRED')
  })
})

describe('muhr', () => {
  it('saytdan kiritilganlar zanjirda, tekshiruv toza', async () => {
    const result = await seal()
    expect(result.ok).toBe(true)
    expect(result.chain_ok).toBe(true)
    expect(result.entries).toBeGreaterThan(0)
    const via = await raw<string[]>(
      "select array_agg(distinct via order by via) as v from private.ledger where tbl = 'terminal_payments'",
    )
    expect(via).toEqual(['app'])
  })

  it('bazada to‘g‘ridan-to‘g‘ri o‘zgartirish ko‘rinadi', async () => {
    const id = await pay(users.cashier, 'uzcard', 40_000)
    await db.query("select set_config('app.via', '', false)")
    await db.query('update data.terminal_payments set amount = 4_000 where id = $1', [id])
    const result = await seal()
    expect(result.ok).toBe(true)
    expect(result.direct.count).toBeGreaterThan(0)
    expect(result.direct.items[0]).toMatchObject({ tbl: 'terminal_payments', id, op: 'update' })
    // Sayt foydalanuvchisi bu tekshiruvni chaqira olmaydi, avtomatik ish (cron) — chaqiradi
    await expect(rows(users.owner, 'select * from private.ai_control_checks()')).rejects.toThrow()
    const alerts = (
      await db.query<{ kind: string }>('select kind from private.ai_control_checks()')
    ).rows
    expect(alerts.map((a) => a.kind)).toContain('seal_direct')
    await db.query("select set_config('app.via', 'system', false)")
  })

  it('triggerni o‘chirib o‘zgartirilsa yoki zanjir buzilsa — muhr buziladi', async () => {
    const id = await pay(users.cashier, 'humo', 70_000)
    await db.exec('alter table data.terminal_payments disable trigger user')
    await db.query('update data.terminal_payments set amount = 7_000 where id = $1', [id])
    await db.exec('alter table data.terminal_payments enable trigger user')
    let result = await seal()
    expect(result.ok).toBe(false)
    expect(result.changed.items).toEqual([{ tbl: 'terminal_payments', id }])
    // Qaytarib qo'yilsa — muhr yana mos
    await db.exec('alter table data.terminal_payments disable trigger user')
    await db.query('update data.terminal_payments set amount = 70_000 where id = $1', [id])
    await db.exec('alter table data.terminal_payments enable trigger user')
    result = await seal()
    expect(result.changed.count).toBe(0)

    const last = await raw<number>('select max(id)::int as v from private.ledger')
    const saved = await raw<string>('select hash as v from private.ledger where id = $1', [last])
    await db.query("update private.ledger set hash = repeat('f', 64) where id = $1", [last])
    result = await seal()
    expect(result.chain_ok).toBe(false)
    await db.query('update private.ledger set hash = $2 where id = $1', [last, saved])
    expect((await seal()).chain_ok).toBe(true)
  })

  it('muhrni faqat ega va admin tekshiradi', async () => {
    await expect(rows(users.cashier, 'select public.seal_check()')).rejects.toThrow('FORBIDDEN')
    await expect(rows(users.accountant, 'select public.seal_check()')).rejects.toThrow('FORBIDDEN')
    await rows(users.admin, 'select public.seal_check()')
  })
})

describe('banklar va karta turlari', () => {
  let kapital = ''
  let ipoteka = ''

  it('bankni ega qo‘shadi, kassir qo‘sha olmaydi', async () => {
    kapital = await one<string>(
      users.owner,
      `insert into public.banks (name, short_name, color, kinds, rates, arrival_days)
       values ('Kapitalbank', 'KAP', 'red', array['uzcard', 'humo', 'visa'], '{"uzcard": 0.5, "visa": 2}', 1)
       returning id as v`,
    )
    ipoteka = await one<string>(
      users.owner,
      `insert into public.banks (name, kinds) values ('Ipoteka', array['uzcard']) returning id as v`,
    )
    await expect(
      rows(users.cashier, "insert into public.banks (name) values ('Soxta bank')"),
    ).rejects.toThrow()
    await expect(
      rows(users.owner, `insert into public.banks (name, rates) values ('Xato', '{"uzcard": 50}')`),
    ).rejects.toThrow()
    const list = await one<{ banks: { name: string }[] }>(
      users.cashier,
      'select public.terminal_banks($1, $1) as v',
      [today],
    )
    expect(list.banks.map((bank) => bank.name)).toEqual(['Ipoteka', 'Kapitalbank'])
  })

  it('bank qabul qilmaydigan karta turi — xato; yangi turlar (Visa) — ishlaydi', async () => {
    await expect(pay(users.cashier, 'humo', 1000, ipoteka)).rejects.toThrow('BANK_KIND')
    await pay(users.cashier, 'visa', 200_000, kapital)
    await expect(pay(users.cashier, 'bitcoin', 1000)).rejects.toThrow()
  })

  it('kun, bank va karta turi bo‘yicha hisob: komissiya va bankdan kutilgan pul', async () => {
    await pay(users.cashier, 'uzcard', 300_000, kapital)
    await pay(users.cashier, 'uzcard', 100_000, ipoteka)
    const data = await one<{ lines: Line[] }>(
      users.owner,
      'select public.terminal_banks($1, $1) as v',
      [today],
    )
    const kapUzcard = data.lines.find((l) => l.bank_id === kapital && l.kind === 'uzcard')
    expect(kapUzcard).toMatchObject({ pay_count: 1, paid: 300_000, net: 300_000, rate: 0.5 })
    expect(kapUzcard?.commission).toBe(1500)
    expect(kapUzcard?.expected).toBe(298_500)
    const kapVisa = data.lines.find((l) => l.bank_id === kapital && l.kind === 'visa')
    expect(kapVisa).toMatchObject({ paid: 200_000, commission: 4000, expected: 196_000 })
    // Kassir — faqat o'zinikini (bu yerda hammasi uniki), menejer ko'rmaydi
    await expect(
      rows(users.manager, 'select public.terminal_banks($1, $1)', [today]),
    ).rejects.toThrow('FORBIDDEN')
  })

  it('Z-hisobot: bir kun, bir karta turi — har bank uchun alohida', async () => {
    await one<string>(
      users.cashier,
      `insert into public.terminal_zreports (day, kind, z_total, z_count, bank_id)
       values ($1, 'uzcard', 300000, 1, $2) returning id as v`,
      [today, kapital],
    )
    await one<string>(
      users.cashier,
      `insert into public.terminal_zreports (day, kind, z_total, z_count, bank_id)
       values ($1, 'uzcard', 100000, 1, $2) returning id as v`,
      [today, ipoteka],
    )
    await expect(
      rows(
        users.cashier,
        `insert into public.terminal_zreports (day, kind, z_total, bank_id) values ($1, 'uzcard', 1, $2)`,
        [today, kapital],
      ),
    ).rejects.toThrow()
  })
})

describe('AI nazorati', () => {
  it('kecha: Z-hisobot farqi, bank kam o‘tkazgani, takroriy chek', async () => {
    const bank = await raw<string>("select id as v from data.banks where name = 'Kapitalbank'")
    const at = `${yesterday} 12:00:00+05`
    // Kechagi to'lovlar (ega kiritgan — vaqtni o'zi qo'ya oladi)
    for (const receipt of ['A-1', 'A-1']) {
      await rows(
        users.owner,
        `insert into public.terminal_payments (kind, amount, bank_id, paid_at, receipt_no)
         values ('uzcard', 500000, $1, $2, $3)`,
        [bank, at, receipt],
      )
    }
    await rows(
      users.owner,
      `insert into public.terminal_zreports (day, kind, z_total, z_count, bank_id) values ($1, 'uzcard', 900000, 2, $2)`,
      [yesterday, bank],
    )
    await rows(
      users.owner,
      `insert into public.terminal_bank_arrivals (kind, sales_day, arrived_on, amount, bank_id)
       values ('uzcard', $1, $2, 900000, $3)`,
      [yesterday, today, bank],
    )
    const found = (
      await db.query<{ kind: string; params: Json }>(
        `select r.kind, r.params from private.ai_control_checks() r`,
      )
    ).rows
    const kinds = found.map((item) => item.kind)
    expect(kinds).toContain('bank_z_gap')
    expect(kinds).toContain('bank_short')
    expect(kinds).toContain('terminal_duplicate')
    expect(found.find((item) => item.kind === 'bank_z_gap')?.params).toMatchObject({
      bank: 'Kapitalbank',
      kind: 'uzcard',
      z: 900000,
      manual: 1000000,
      diff: -100000,
    })
  })

  it('cron tekshiruvi yangi ogohlantirishlarni saqlaydi', async () => {
    const result = await raw<Json>('select private.ai_run_checks() as v')
    expect(result).toBeTruthy()
    const kinds = await raw<string[]>(
      'select array_agg(distinct kind order by kind) as v from data.ai_alerts where resolved_at is null',
    )
    expect(kinds).toEqual(
      expect.arrayContaining(['bank_z_gap', 'bank_short', 'terminal_duplicate']),
    )
  })
})
