import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, openCashierShift, queryAs } from './db.ts'

/**
 * B-bosqich: Kassa, Terminal va Rahbar panellari.
 *   - panellarga faqat kassir, ega va admin kiradi (Rahbar — faqat ega va admin);
 *   - kunlik sotuv: kassir (smenada) jami miqdorni yoki kolonka hisoblagichini kiritadi,
 *     summani server hisoblaydi; yozuv qulflanadi — kolonka/yoqilg'iga kuniga bitta (T bosqich);
 *   - ega/admin qulfni sabab bilan ochadi, kassir qayta kiritadi (audit jurnalida qoladi);
 *     kunlik usulgacha kiritilgan yozuvni ega avvalgidek sabab bilan o'chiradi;
 *   - terminal to'lovlari sana-vaqti bilan, Z-hisobot, bank tushumi va komissiya;
 *   - yoqilg'i partiyalari (FIFO): qoldiq, tugagan vaqti, tushum va foyda.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

let db: PGlite
const users = { admin: '', owner: '', cashier: '', manager: '', operator: '', accountant: '' }
let propaneId = ''
let petrolId = ''
let pumpId = ''

async function one<T>(actor: Actor, sql: string, params: unknown[] = []): Promise<T> {
  const result = await queryAs<{ v: T }>(db, actor, sql, params)
  return result.rows[0]?.v as T
}

/** Superfoydalanuvchi nomidan (RLS'siz) — tekshiruv uchun */
async function raw<T>(sql: string, params: unknown[] = []): Promise<T> {
  const result = await db.query<{ v: T }>(sql, params)
  return result.rows[0]?.v as T
}

async function recordSale(
  actor: Actor,
  input: {
    fuel?: string
    quantity?: number | null
    pump?: string | null
    meterEnd?: number | null
    day?: string | null
    price?: number | null
    note?: string | null
  },
): Promise<string> {
  return one<string>(
    actor,
    'select public.record_daily_sale($1, $2, $3, $4, $5::date, $6, $7) as v',
    [
      input.fuel ?? propaneId,
      input.quantity ?? null,
      input.pump ?? null,
      input.meterEnd ?? null,
      input.day ?? null,
      input.price ?? null,
      input.note ?? null,
    ],
  )
}

async function today(): Promise<string> {
  const result = await db.query<{ d: string }>(
    "select to_char(private.tashkent_date(now()), 'YYYY-MM-DD') as d",
  )
  return result.rows[0]?.d ?? ''
}

async function daysAgo(n: number): Promise<string> {
  const result = await db.query<{ d: string }>(
    "select to_char(private.tashkent_date(now()) - $1::int, 'YYYY-MM-DD') as d",
    [n],
  )
  return result.rows[0]?.d ?? ''
}

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await createAuthUser(db, 'owner@example.com', 'Ega')
  users.cashier = await createAuthUser(db, 'cashier@example.com', 'Kassir')
  users.manager = await createAuthUser(db, 'manager@example.com', 'Menejer')
  users.operator = await createAuthUser(db, 'operator@example.com', 'Operator')
  users.accountant = await createAuthUser(db, 'accountant@example.com', 'Buxgalter')
  for (const role of ['owner', 'cashier', 'manager', 'operator', 'accountant'] as const) {
    await db.query('update public.profiles set role = $1, is_active = true where id = $2', [
      role,
      users[role],
    ])
  }
  const fuels = await db.query<{ id: string; kind: string }>(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit, sort_order) values
       ('propane', 'Propan', 'Пропан', 'l', 6500, 1),
       ('petrol', 'AI-92', 'АИ-92', 'l', 12000, 2)
     returning id, kind::text`,
  )
  propaneId = fuels.rows.find((row) => row.kind === 'propane')?.id ?? ''
  petrolId = fuels.rows.find((row) => row.kind === 'petrol')?.id ?? ''
  // Kunlik sotuv faqat smenada kiritiladi
  await openCashierShift(db, users.owner, users.cashier)
}, 300_000)

afterAll(async () => {
  await db?.close()
})

describe('panellarga kirish', () => {
  async function perms(userId: string, aal: 'aal1' | 'aal2' = 'aal2') {
    const result = await queryAs<{ data: Record<string, Record<string, boolean>> }>(
      db,
      userId,
      'select public.my_permissions() as data',
      [],
      { aal },
    )
    return result.rows[0]?.data ?? {}
  }

  it('kassir: Kassa va Terminalda kiritadi, lekin oʻzgartira olmaydi; Rahbar yopiq', async () => {
    const cashier = await perms(users.cashier)
    // all: false — faqat o'zi kiritganini ko'radi (M bosqich)
    const no = { edit: false, delete: false, admin: false, all: false }
    expect(cashier.kassa).toEqual({ view: true, create: true, ...no })
    expect(cashier.terminal).toEqual({ view: true, create: true, ...no })
    expect(cashier.rahbar).toEqual({ view: false, create: false, ...no })
  })

  it('ega: hammasini koʻradi va tuzatadi; admin (2FA bilan) — hammasi', async () => {
    const owner = await perms(users.owner)
    const all = { view: true, create: true, edit: true, delete: true, admin: false, all: true }
    expect(owner.kassa).toEqual(all)
    expect(owner.terminal).toEqual(all)
    expect(owner.rahbar?.view).toBe(true)
    const admin = await perms(users.admin)
    expect(admin.kassa?.delete && admin.terminal?.delete && admin.rahbar?.view).toBe(true)
  })

  it('menejer, operator va 2FAʼsiz admin — panellar yopiq; buxgalter Terminalni faqat koʻradi', async () => {
    for (const id of [users.manager, users.operator]) {
      const p = await perms(id)
      expect([p.kassa?.view, p.terminal?.view, p.rahbar?.view]).toEqual([false, false, false])
    }
    const accountant = await perms(users.accountant)
    expect([accountant.kassa?.view, accountant.terminal?.view, accountant.rahbar?.view]).toEqual([
      false,
      true,
      false,
    ])
    expect(accountant.terminal?.create).toBe(false)
    const admin = await perms(users.admin, 'aal1')
    expect(admin.kassa?.view).toBe(false)
  })

  it('boshqa rolga panel ruxsatini berib boʻlmaydi (admin ham)', async () => {
    await expect(
      queryAs(
        db,
        users.admin,
        "update public.role_permissions set can_view = true where role = 'manager' and module = 'kassa'",
      ),
    ).rejects.toThrow(/role_permissions_panel_roles/)
    await expect(
      queryAs(
        db,
        users.admin,
        "update public.role_permissions set can_view = true where role = 'cashier' and module = 'rahbar'",
      ),
    ).rejects.toThrow(/role_permissions_panel_roles/)
  })

  it('alohida istisno berilsa ham menejer Kassa/Terminalga kira olmaydi', async () => {
    await queryAs(
      db,
      users.admin,
      `insert into public.user_permissions (user_id, module, can_view, can_create)
       values ($1, 'kassa', true, true), ($1, 'terminal', true, true)`,
      [users.manager],
    )
    const p = await perms(users.manager)
    expect([p.kassa?.view, p.terminal?.view]).toEqual([false, false])
    await expect(recordSale(users.manager, { quantity: 10 })).rejects.toThrow(/FORBIDDEN/)
    await queryAs(db, users.admin, 'delete from public.user_permissions where user_id = $1', [
      users.manager,
    ])
  })

  it('istisno bilan kassirdan Kassa ruxsatini olib qoʻyish mumkin', async () => {
    await queryAs(
      db,
      users.admin,
      "insert into public.user_permissions (user_id, module, can_create) values ($1, 'kassa', false)",
      [users.cashier],
    )
    await expect(recordSale(users.cashier, { quantity: 10 })).rejects.toThrow(/FORBIDDEN/)
    await queryAs(db, users.admin, 'delete from public.user_permissions where user_id = $1', [
      users.cashier,
    ])
  })
})

describe('kunlik sotuv: miqdor bilan', () => {
  let saleId = ''

  it('kassir miqdorni kiritadi — summani server hisoblaydi', async () => {
    saleId = await recordSale(users.cashier, { quantity: 120.5, note: '  kunduzgi  ' })
    const row = await db.query<Record<string, string>>(
      `select quantity, unit_price, amount, payment_method::text, created_by, notes, edit_reason
       from public.fuel_transactions where id = $1`,
      [saleId],
    )
    expect(row.rows[0]).toEqual({
      quantity: '120.500',
      unit_price: '6500.00',
      amount: '783250.00',
      payment_method: 'mixed',
      created_by: users.cashier,
      notes: 'kunduzgi',
      edit_reason: null,
    })
  })

  it('kassir narxni oʻzi bera olmaydi, oʻtgan kunga va kelajakka kirita olmaydi', async () => {
    await expect(recordSale(users.cashier, { quantity: 5, price: 1 })).rejects.toThrow(/FORBIDDEN/)
    await expect(recordSale(users.cashier, { quantity: 5, day: await daysAgo(1) })).rejects.toThrow(
      /ONLY_TODAY/,
    )
    await expect(recordSale(users.owner, { quantity: 5, day: await daysAgo(-1) })).rejects.toThrow(
      /FUTURE_DAY/,
    )
    // Bir kunda bir yoqilg'iga bitta yozuv: saqlangani qulflangan
    await expect(recordSale(users.cashier, { quantity: 5 })).rejects.toThrow(/DAY_LOCKED/)
    await expect(recordSale(users.cashier, { fuel: petrolId })).rejects.toThrow(/QUANTITY_REQUIRED/)
  })

  it('narxi yoʻq yoqilgʻi uchun sotuv kiritilmaydi', async () => {
    await db.query('update public.fuel_categories set price_per_unit = 0 where id = $1', [petrolId])
    await expect(recordSale(users.cashier, { fuel: petrolId, quantity: 5 })).rejects.toThrow(
      /NO_PRICE/,
    )
    await db.query('update public.fuel_categories set price_per_unit = 12000 where id = $1', [
      petrolId,
    ])
  })

  it('kassir kunlik sotuvni toʻgʻridan-toʻgʻri yoza, oʻzgartira va oʻchira olmaydi', async () => {
    await expect(
      queryAs(
        db,
        users.cashier,
        `insert into public.fuel_transactions (fuel_category_id, quantity, unit_price, amount, payment_method)
         values ($1, 1, 6500, 6500, 'mixed')`,
        [propaneId],
      ),
    ).rejects.toThrow(/row-level security/)
    const updated = await queryAs(
      db,
      users.cashier,
      'update public.fuel_transactions set amount = 1 where id = $1 returning id',
      [saleId],
    )
    expect(updated.rows).toHaveLength(0)
    const deleted = await queryAs(
      db,
      users.cashier,
      'delete from public.fuel_transactions where id = $1 returning id',
      [saleId],
    )
    expect(deleted.rows).toHaveLength(0)
    await expect(
      queryAs(db, users.cashier, "select public.correct_daily_sale($1, 'xato', 1)", [saleId]),
    ).rejects.toThrow(/FORBIDDEN/)
    await expect(
      queryAs(db, users.cashier, "select public.delete_daily_sale($1, 'xato')", [saleId]),
    ).rejects.toThrow(/FORBIDDEN/)
  })

  it('menejer ham (mashina sotuvlarini tuzata oladi) kunlik sotuvga tega olmaydi', async () => {
    const updated = await queryAs(
      db,
      users.manager,
      'update public.fuel_transactions set amount = 1 where id = $1 returning id',
      [saleId],
    )
    expect(updated.rows).toHaveLength(0)
  })

  it('ega sababsiz ocha olmaydi; sabab bilan ochadi, kassir qayta kiritadi — jurnalda qoladi', async () => {
    // Kunlik yozuvdagi sotuvni to'g'ridan-to'g'ri tuzatib bo'lmaydi — faqat qulfni ochib
    await expect(
      queryAs(db, users.owner, "select public.correct_daily_sale($1, 'tuzatish', 100)", [saleId]),
    ).rejects.toThrow(/USE_UNLOCK/)
    const dailyId = await raw<string>(
      'select id as v from data.daily_sales where transaction_id = $1',
      [saleId],
    )
    await expect(
      queryAs(db, users.owner, "select public.daily_sale_unlock($1, ' ')", [dailyId]),
    ).rejects.toThrow(/REASON_REQUIRED/)
    await queryAs(
      db,
      users.owner,
      "select public.daily_sale_unlock($1, 'Kassir 20 litr ortiq yozgan')",
      [dailyId],
    )
    // Qayta kiritilganda o'sha sotuv yozuvi yangilanadi (yangisi qo'shilmaydi)
    expect(await recordSale(users.cashier, { quantity: 100.5 })).toBe(saleId)
    const row = await db.query<Record<string, string>>(
      'select quantity, amount, edit_reason, created_by from public.fuel_transactions where id = $1',
      [saleId],
    )
    expect(row.rows[0]).toEqual({
      quantity: '100.500',
      amount: '653250.00',
      edit_reason: 'Kassir 20 litr ortiq yozgan',
      created_by: users.cashier,
    })
    const audit = await db.query<{ actor_id: string; reason: string; old_amount: string }>(
      `select actor_id, new_data ->> 'edit_reason' as reason, old_data ->> 'amount' as old_amount
       from public.audit_logs
       where table_name = 'fuel_transactions' and record_id = $1 and action = 'update'`,
      [saleId],
    )
    expect(audit.rows).toEqual([
      { actor_id: users.cashier, reason: 'Kassir 20 litr ortiq yozgan', old_amount: '783250.00' },
    ])
    const unlocked = await db.query<{ actor_id: string }>(
      `select actor_id from public.audit_logs
       where table_name = 'daily_sales' and record_id = $1 and action = 'update'
         and new_data ->> 'unlock_reason' = 'Kassir 20 litr ortiq yozgan'`,
      [dailyId],
    )
    expect(unlocked.rows[0]?.actor_id).toBe(users.owner)
  })

  it('ega oʻtgan kun uchun va boshqa narx bilan kirita oladi (23:59 ga yoziladi)', async () => {
    const day = await daysAgo(2)
    const id = await recordSale(users.owner, { fuel: petrolId, quantity: 10, day, price: 11500 })
    const row = await db.query<{ day: string; hm: string; amount: string }>(
      `select to_char(private.tashkent_date(sold_at), 'YYYY-MM-DD') as day,
              to_char(sold_at at time zone 'Asia/Tashkent', 'HH24:MI') as hm, amount
       from public.fuel_transactions where id = $1`,
      [id],
    )
    expect(row.rows[0]).toEqual({ day, hm: '23:59', amount: '115000.00' })
  })

  it('ega sabab bilan bekor qiladi: yozuv sababi bilan joyida qoladi, hisobga kirmaydi', async () => {
    // Kunlik yozuvdagi sotuvni o'chirib bo'lmaydi
    await expect(
      queryAs(db, users.owner, "select public.delete_daily_sale($1, 'xato yozuv')", [saleId]),
    ).rejects.toThrow(/USE_UNLOCK/)
    // Kunlik usulgacha (mashina bo'yicha) kiritilgan eski yozuv — avvalgidek o'chiriladi
    const id = await raw<string>(
      `insert into public.fuel_transactions (fuel_category_id, quantity, unit_price, amount, payment_method, sold_at)
       values ($1, 3, 6500, 19500, 'mixed', now() - interval '3 days') returning id as v`,
      [propaneId],
    )
    await expect(
      queryAs(db, users.owner, "select public.delete_daily_sale($1, '')", [id]),
    ).rejects.toThrow(/REASON_REQUIRED/)
    await queryAs(db, users.owner, "select public.delete_daily_sale($1, 'Ikki marta kiritilgan')", [
      id,
    ])
    const left = await db.query('select id from public.fuel_transactions where id = $1', [id])
    expect(left.rows).toHaveLength(0)
    const kept = await db.query<{ reason: string }>(
      'select void_reason as reason from data.fuel_transactions where id = $1 and voided_at is not null',
      [id],
    )
    expect(kept.rows).toEqual([{ reason: 'Ikki marta kiritilgan' }])
  })

  it('mashina boʻyicha sotuvda "mixed" turini ishlatib boʻlmaydi', async () => {
    await expect(
      queryAs(
        db,
        users.cashier,
        "select public.save_vehicle_sale(null, now(), null, 'car', $1, 5, 32500, 'mixed', null)",
        [propaneId],
      ),
    ).rejects.toThrow(/row-level security/)
  })
})

describe('kunlik sotuv: kolonka hisoblagichi bilan', () => {
  it('kolonkani faqat ega/admin qoʻshadi', async () => {
    await expect(
      queryAs(
        db,
        users.cashier,
        "insert into public.pumps (name, fuel_category_id, initial_meter) values ('1-kolonka', $1, 1000)",
        [propaneId],
      ),
    ).rejects.toThrow(/row-level security/)
    pumpId = await one<string>(
      users.owner,
      "insert into public.pumps (name, fuel_category_id, initial_meter) values ('1-kolonka', $1, 1000) returning id as v",
      [propaneId],
    )
    expect(pumpId).toBeTruthy()
  })

  it('kassir oxirgi koʻrsatkichni kiritadi — miqdor = farq (keyingi kun oldingisidan boshlanadi)', async () => {
    const first = await recordSale(users.owner, {
      pump: pumpId,
      meterEnd: 1100,
      day: await daysAgo(1),
    })
    const second = await recordSale(users.cashier, { pump: pumpId, meterEnd: 1150.25 })
    const rows = await db.query<Record<string, string>>(
      `select meter_start, meter_end, quantity, amount from public.fuel_transactions
       where id = any($1::uuid[]) order by meter_start`,
      [[first, second]],
    )
    expect(rows.rows).toEqual([
      { meter_start: '1000.000', meter_end: '1100.000', quantity: '100.000', amount: '650000.00' },
      { meter_start: '1100.000', meter_end: '1150.250', quantity: '50.250', amount: '326625.00' },
    ])
  })

  it('koʻrsatkich oshmasa, boʻsh boʻlsa yoki kolonka boshqa yoqilgʻiniki boʻlsa — xato', async () => {
    // Bugungi yozuv qulflangan — ikkinchi marta kiritilmaydi
    await expect(recordSale(users.cashier, { pump: pumpId, meterEnd: 1170 })).rejects.toThrow(
      /DAY_LOCKED/,
    )
    const todayRow = await raw<string>(
      'select id as v from data.daily_sales where pump_id = $1 and day = private.tashkent_date(now())',
      [pumpId],
    )
    await queryAs(db, users.owner, "select public.daily_sale_unlock($1, 'qayta sanash')", [
      todayRow,
    ])
    // Oldingi ko'rsatkich (kechagi 1100) dan kichik — rad etiladi
    await expect(recordSale(users.cashier, { pump: pumpId, meterEnd: 1099 })).rejects.toThrow(
      /METER_NOT_INCREASED/,
    )
    await expect(recordSale(users.cashier, { pump: pumpId })).rejects.toThrow(/METER_REQUIRED/)
    await expect(
      recordSale(users.cashier, { fuel: petrolId, pump: pumpId, meterEnd: 1200 }),
    ).rejects.toThrow(/PUMP_FUEL_MISMATCH/)
    // O'tgan kunga ko'rsatkich: undan keyingi yozuvning boshlang'ichidan oshib ketadi
    await expect(
      recordSale(users.owner, { pump: pumpId, meterEnd: 1300, day: await daysAgo(2) }),
    ).rejects.toThrow(/METER_OVERLAP_NEXT/)
  })

  it('ega eski koʻrsatkichni keyingisi bilan ustma-ust tushirmasdan tuzatadi', async () => {
    const rows = await db.query<{ id: string }>(
      'select id from public.fuel_transactions where pump_id = $1 order by meter_start',
      [pumpId],
    )
    const [older, latest] = rows.rows.map((row) => row.id)
    // Kunlik yozuvdagi sotuv — faqat qulfni ochib
    await expect(
      queryAs(db, users.owner, "select public.correct_daily_sale($1, 'tuzatish', null, 1160)", [
        latest,
      ]),
    ).rejects.toThrow(/USE_UNLOCK/)
    // Kechagi yozuvni ochish mumkin, lekin tuzatish bugungi boshlang'ichdan (1100) oshmaydi
    const olderDaily = await raw<string>(
      'select id as v from data.daily_sales where transaction_id = $1',
      [older],
    )
    await queryAs(db, users.owner, "select public.daily_sale_unlock($1, 'tuzatish')", [olderDaily])
    await expect(
      recordSale(users.owner, { pump: pumpId, meterEnd: 1120, day: await daysAgo(1) }),
    ).rejects.toThrow(/METER_OVERLAP_NEXT/)
    await queryAs(db, users.owner, 'select public.daily_sale_lock($1)', [olderDaily])
    // Bugungisi (oldingi testda ochilgan) — kassir qayta kiritadi
    await recordSale(users.cashier, { pump: pumpId, meterEnd: 1160 })
    const row = await db.query<{ quantity: string }>(
      'select quantity from public.fuel_transactions where id = $1',
      [latest],
    )
    expect(row.rows[0]?.quantity).toBe('60.000')
  })
})

describe('terminal', () => {
  let paymentId = ''

  it('kassir toʻlovni kiritadi: vaqtni server qoʻyadi, eski kunga yozib boʻlmaydi', async () => {
    const add = (paidAt: string) =>
      one<string>(
        users.cashier,
        `insert into public.terminal_payments (kind, amount, paid_at, receipt_no)
         values ('uzcard', 300000, ${paidAt}, 'R-1') returning id as v`,
      )
    await expect(add("now() - interval '3 days'")).rejects.toThrow(/ONLY_YESTERDAY/)
    paymentId = await add('null')
    const row = await db.query<{ fresh: boolean; created_by: string }>(
      `select paid_at > now() - interval '1 minute' as fresh, created_by
       from public.terminal_payments where id = $1`,
      [paymentId],
    )
    expect(row.rows[0]).toEqual({ fresh: true, created_by: users.cashier })
    await queryAs(
      db,
      users.cashier,
      "insert into public.terminal_payments (kind, amount) values ('click', 100000), ('humo', 50000)",
    )
    await queryAs(
      db,
      users.cashier,
      "insert into public.terminal_payments (kind, amount, is_refund) values ('click', 20000, true)",
    )
  })

  it('kassir toʻlovni oʻzgartira va oʻchira olmaydi', async () => {
    const updated = await queryAs(
      db,
      users.cashier,
      "update public.terminal_payments set amount = 1, edit_reason = 'xato' where id = $1 returning id",
      [paymentId],
    )
    expect(updated.rows).toHaveLength(0)
    // O'chirish huquqi yo'q — so'rov hech narsaga tegmaydi
    const removed = await queryAs(
      db,
      users.cashier,
      'delete from public.terminal_payments where id = $1 returning id',
      [paymentId],
    )
    expect(removed.rows).toHaveLength(0)
    await expect(
      queryAs(db, users.cashier, "select public.delete_terminal_payment($1, 'xato')", [paymentId]),
    ).rejects.toThrow(/FORBIDDEN/)
  })

  it('ega sabab bilan tuzatadi: har safar yangi sabab kerak', async () => {
    await expect(
      queryAs(
        db,
        users.owner,
        'update public.terminal_payments set amount = 310000 where id = $1',
        [paymentId],
      ),
    ).rejects.toThrow(/EDIT_REASON_REQUIRED/)
    await queryAs(
      db,
      users.owner,
      "update public.terminal_payments set amount = 310000, edit_reason = 'Chek boʻyicha' where id = $1",
      [paymentId],
    )
    await expect(
      queryAs(
        db,
        users.owner,
        'update public.terminal_payments set amount = 300000 where id = $1',
        [paymentId],
      ),
    ).rejects.toThrow(/EDIT_REASON_REQUIRED/)
    await queryAs(
      db,
      users.owner,
      "update public.terminal_payments set amount = 300000, edit_reason = 'Qaytadan tekshirildi' where id = $1",
      [paymentId],
    )
  })

  it('ega bekor qiladi — faqat sabab bilan, yozuv joyida qoladi', async () => {
    const id = await one<string>(
      users.cashier,
      "insert into public.terminal_payments (kind, amount) values ('payme', 5000) returning id as v",
    )
    await expect(
      queryAs(db, users.owner, 'delete from public.terminal_payments where id = $1', [id]),
    ).rejects.toThrow(/VOID_REASON_REQUIRED/)
    await queryAs(db, users.owner, "select public.delete_terminal_payment($1, 'Test toʻlov')", [id])
    const kept = await db.query<{ reason: string }>(
      'select void_reason as reason from data.terminal_payments where id = $1 and voided_at is not null',
      [id],
    )
    expect(kept.rows).toEqual([{ reason: 'Test toʻlov' }])
  })

  it('menejer va operator terminal toʻlovlarini koʻrmaydi; buxgalter koʻradi; hech biri kirita olmaydi', async () => {
    for (const id of [users.manager, users.operator]) {
      const seen = await queryAs(db, id, 'select id from public.terminal_payments')
      expect(seen.rows).toHaveLength(0)
    }
    const all = await db.query('select id from public.terminal_payments')
    const byAccountant = await queryAs(
      db,
      users.accountant,
      'select id from public.terminal_payments',
    )
    expect(byAccountant.rows).toHaveLength(all.rows.length)
    for (const id of [users.manager, users.accountant, users.operator]) {
      await expect(
        queryAs(db, id, "insert into public.terminal_payments (kind, amount) values ('humo', 1)"),
      ).rejects.toThrow(/row-level security/)
    }
  })

  it('Z-hisobot: kassir bugun uchun kiritadi, eski kunga — yoʻq; farq hisoblanadi', async () => {
    const day = await today()
    await queryAs(
      db,
      users.cashier,
      "insert into public.terminal_zreports (day, kind, z_total, z_count) values ($1, 'uzcard', 290000, 1)",
      [day],
    )
    await expect(
      queryAs(
        db,
        users.cashier,
        "insert into public.terminal_zreports (day, kind, z_total) values ($1, 'humo', 1)",
        [await daysAgo(5)],
      ),
    ).rejects.toThrow(/ONLY_TODAY/)
    const days = await one<Record<string, unknown>[]>(
      users.cashier,
      'select public.terminal_days($1::date, $1::date) as v',
      [day],
    )
    expect(days.find((row) => row.kind === 'uzcard')).toMatchObject({
      count: 1,
      paid: 300000,
      net: 300000,
      z_total: 290000,
      z_diff: -10000,
      arrived: null,
      commission: null,
    })
    expect(days.find((row) => row.kind === 'click')).toMatchObject({
      paid: 100000,
      refunded: 20000,
      net: 80000,
    })
  })

  it('bank tushumi: faqat ega kiritadi, komissiya hisoblanadi', async () => {
    const day = await today()
    await expect(
      queryAs(
        db,
        users.cashier,
        "insert into public.terminal_bank_arrivals (kind, sales_day, arrived_on, amount) values ('uzcard', $1, $1, 1)",
        [day],
      ),
    ).rejects.toThrow(/row-level security/)
    await queryAs(
      db,
      users.owner,
      "insert into public.terminal_bank_arrivals (kind, sales_day, arrived_on, amount) values ('uzcard', $1, $1, 297000)",
      [day],
    )
    const days = await one<Record<string, unknown>[]>(
      users.owner,
      'select public.terminal_days($1::date, $1::date) as v',
      [day],
    )
    expect(days.find((row) => row.kind === 'uzcard')).toMatchObject({
      arrived: 297000,
      commission: 3000,
    })
  })
})

describe('kun hisobi: naqd va terminal ulushi', () => {
  it('kassa_day: bugungi sotuv, terminal va kassada boʻlishi kerak boʻlgan naqd', async () => {
    const data = await one<{
      sales_total: number
      terminal_net: number
      cash_expected: number
      fuels: { id: string; quantity: number; amount: number; entries: number }[]
      pumps: { id: string; last_meter: number }[]
      entries: { created_by_name: string | null; edit_reason: string | null }[]
    }>(users.cashier, 'select public.kassa_day() as v')
    // Propan bugun: 100.5 l (653 250) + kolonka 60 l (390 000) = 1 043 250 (100 l — kecha)
    expect(data.sales_total).toBe(1_043_250)
    // Terminal: 300 000 + 100 000 + 50 000 − 20 000 = 430 000
    expect(data.terminal_net).toBe(430_000)
    // Ko'r sanoq: kassir kutilgan naqdni ko'rmaydi, ega ko'radi (M bosqich)
    expect(data.cash_expected).toBeNull()
    const owner = await one<{ cash_expected: number }>(
      users.owner,
      'select public.kassa_day() as v',
    )
    expect(owner.cash_expected).toBe(613_250)
    expect(data.fuels.find((fuel) => fuel.id === propaneId)).toMatchObject({
      quantity: 160.5,
      amount: 1_043_250,
      entries: 2,
    })
    expect(data.pumps).toEqual([expect.objectContaining({ id: pumpId, last_meter: 1160 })])
    expect(data.entries.map((entry) => entry.created_by_name)).toContain('Kassir')
  })

  it('daily_finance: kunlik sotuv naqd va kartaga ajraladi (buxgalter uchun ham)', async () => {
    const day = await today()
    for (const id of [users.owner, users.accountant]) {
      const data = await one<{ days: Record<string, unknown>[] }>(
        id,
        'select public.daily_finance($1::date, $1::date) as v',
        [day],
      )
      expect(data.days[0]).toMatchObject({
        fuel_total: 1_043_250,
        fuel_mixed: 1_043_250,
        terminal_in: 450_000,
        terminal_refund: 20_000,
        fuel_cash: 613_250,
        fuel_card: 430_000,
        fuels: [{ fuel_category_id: propaneId, quantity: 160.5, amount: 1_043_250 }],
      })
    }
  })

  it('bosh sahifa: bugungi naqd va karta', async () => {
    const data = await one<{ cash: { cash: number; card: number } }>(
      users.owner,
      'select public.dashboard_summary() as v',
    )
    expect(data.cash).toMatchObject({ cash: 613_250, card: 430_000 })
  })

  it('kunni yopish (server) terminal ulushini ham saqlaydi', async () => {
    const day = await today()
    const data = await one<Record<string, unknown>>(
      'service',
      'select private.close_day($1::date, null) as v',
      [day],
    )
    expect(data).toMatchObject({ fuel_cash: 613_250, fuel_card: 430_000 })
  })
})

describe('yoqilgʻi partiyalari (FIFO)', () => {
  let dieselId = ''

  it('partiyalar navbat bilan sotiladi: qoldiq, tugagan vaqt, tushum va foyda', async () => {
    dieselId = await one<string>(
      'service',
      `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
       values ('diesel', 'Dizel', 'Дизель', 'l', 11000) returning id as v`,
    )
    await queryAs(
      db,
      users.owner,
      `insert into public.fuel_deliveries (fuel_category_id, quantity, unit_cost, total_cost, sale_price, delivered_at) values
         ($1, 100, 9000, 900000, 11000, now() - interval '10 days'),
         ($1, 100, null, 1000000, 11500, now() - interval '5 days')`,
      [dieselId],
    )
    // 150 litr: dastlabki 100 — 1-partiyadan, qolgan 50 — 2-partiyadan
    await recordSale(users.owner, { fuel: dieselId, quantity: 60, day: await daysAgo(7) })
    await recordSale(users.owner, { fuel: dieselId, quantity: 90, day: await daysAgo(3) })

    const result = await queryAs<Record<string, string | null>>(
      db,
      users.owner,
      `select quantity, unit_cost, total_cost, sold_quantity, remaining, revenue, cost_of_sold, profit,
              finished_at is not null as finished
       from public.fuel_batches($1) order by delivered_at`,
      [dieselId],
    )
    expect(result.rows).toEqual([
      {
        quantity: '100.000',
        unit_cost: '9000.00',
        total_cost: '900000.00',
        sold_quantity: '100.000',
        remaining: '0.000',
        revenue: '1100000.00',
        cost_of_sold: '900000.00',
        profit: '200000.00',
        finished: true,
      },
      {
        quantity: '100.000',
        unit_cost: '10000.00',
        total_cost: '1000000.00',
        sold_quantity: '50.000',
        remaining: '50.000',
        revenue: '550000.00',
        cost_of_sold: '500000.00',
        profit: '50000.00',
        finished: false,
      },
    ])
  })

  it('1-partiya 2-sotuv kunida tugagan', async () => {
    const result = await queryAs<{ day: string }>(
      db,
      users.owner,
      `select to_char(private.tashkent_date(finished_at), 'YYYY-MM-DD') as day
       from public.fuel_batches($1) where finished_at is not null`,
      [dieselId],
    )
    expect(result.rows).toEqual([{ day: await daysAgo(3) }])
  })
})

describe('API ruxsatlari', () => {
  it('anon hech narsaga tega olmaydi', async () => {
    for (const sql of [
      'select id from public.terminal_payments',
      'select id from public.pumps',
      'select public.kassa_day()',
      'select public.record_daily_sale(gen_random_uuid(), 1)',
      'select public.terminal_days(current_date, current_date)',
      'select * from public.fuel_batches()',
    ]) {
      await expect(queryAs(db, 'anon', sql)).rejects.toThrow(/permission denied/)
    }
  })
})
