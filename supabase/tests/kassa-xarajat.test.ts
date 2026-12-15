import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, openCashierShift, queryAs } from './db.ts'

/**
 * S bosqich: kassir paneli va xarajatlar.
 *   - kunlik savdo summa bilan ham kiritiladi: miqdorni baza o'zi hisoblaydi, summa aynan qoladi;
 *   - kassa yozuvida kiritilgan vaqt bor;
 *   - xarajatda pul kimga berilgani; chek / o'tkazma rasmi alohida saqlanadi va uni faqat
 *     xarajatni ko'ra oladigan odam ko'radi.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

let db: PGlite
const users = { owner: '', cashier: '', cashier2: '' }
let propaneId = ''
/** Kolonkasiz yoqilg'ilar: miqdor yoki summa bilan (har biriga kuniga bitta yozuv) */
const plain = { petrol: '', diesel: '', methane: '' }
let pumpId = ''
let categoryId = ''

// 1×1 JPEG (eng kichik haqiqiy rasm o'rniga — format tekshiruvi uchun yetarli)
const IMAGE = `data:image/jpeg;base64,${'A'.repeat(200)}==`

async function one<T>(actor: Actor, sql: string, params: unknown[] = []): Promise<T> {
  return (await queryAs<{ v: T }>(db, actor, sql, params)).rows[0]?.v as T
}

async function makeStaff(email: string, role: string): Promise<string> {
  const id = await createAuthUser(db, email, email.split('@')[0])
  await db.query(
    'update public.profiles set role = $2::public.app_role, is_active = true where id = $1',
    [id, role],
  )
  return id
}

const sale = (
  actor: Actor,
  args: { fuel?: string; quantity?: number; amount?: number; pump?: string },
) =>
  one<string>(
    actor,
    `select public.record_daily_sale(p_fuel_category_id => $1, p_quantity => $2, p_pump_id => $3,
       p_meter_end => null, p_amount => $4) as v`,
    [args.fuel ?? propaneId, args.quantity ?? null, args.pump ?? null, args.amount ?? null],
  )

async function addExpense(actor: Actor, recipient: string | null): Promise<string> {
  return one<string>(
    actor,
    `insert into public.expenses (category_id, amount, payment_method, spent_at, description, recipient)
     values ($1, 250000, 'card', now(), 'Ta''mirlash', $2) returning id as v`,
    [categoryId, recipient],
  )
}

beforeAll(async () => {
  db = await createTestDatabase()
  await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.cashier2 = await makeStaff('kassir2@example.com', 'cashier')
  const fuel = await db.query<{ id: string }>(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit, sort_order)
     values ('propane', 'Propan', 'Пропан', 'l', 6500, 1) returning id`,
  )
  propaneId = fuel.rows[0]?.id ?? ''
  const pump = await db.query<{ id: string }>(
    `insert into public.pumps (name, fuel_category_id, has_meter, initial_meter)
     values ('1-kolonka', $1, true, 1000) returning id`,
    [propaneId],
  )
  pumpId = pump.rows[0]?.id ?? ''
  const others = await db.query<{ id: string; kind: keyof typeof plain }>(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit, sort_order) values
       ('petrol', 'AI-92', 'АИ-92', 'l', 6500, 2),
       ('diesel', 'Dizel', 'Дизель', 'l', 6500, 3),
       ('methane', 'Metan', 'Метан', 'm3', 6500, 4)
     returning id, kind::text`,
  )
  for (const row of others.rows) plain[row.kind] = row.id
  // Kunlik sotuv faqat smenada kiritiladi
  await openCashierShift(db, users.owner, users.cashier, 'kassir')
  categoryId =
    (
      await db.query<{ id: string }>(
        "select id from public.finance_categories where type = 'expense' and is_active limit 1",
      )
    ).rows[0]?.id ?? ''
}, 300_000)

afterAll(async () => {
  await db?.close()
})

describe('Kunlik savdo: miqdor yoki summa', () => {
  it('summa bilan: miqdorni baza hisoblaydi, summa aynan saqlanadi', async () => {
    const id = await sale(users.cashier, { fuel: plain.petrol, amount: 1_000_000 })
    const row = (
      await db.query<{ quantity: string; amount: string; unit_price: string }>(
        'select quantity, amount, unit_price from public.fuel_transactions where id = $1',
        [id],
      )
    ).rows[0]
    // 1 000 000 ÷ 6 500 = 153.846… → 153.846 l
    expect(Number(row?.quantity)).toBe(153.846)
    expect(Number(row?.amount)).toBe(1_000_000)
    expect(Number(row?.unit_price)).toBe(6500)
  })

  it('miqdor bilan — oldingidek (summa = miqdor × narx)', async () => {
    const id = await sale(users.cashier, { fuel: plain.diesel, quantity: 10 })
    const amount = await one<string>(
      users.owner,
      'select amount::text as v from public.fuel_transactions where id = $1',
      [id],
    )
    expect(Number(amount)).toBe(65_000)
    // Eski (7 ta parametrli) chaqiruv ham ishlaydi (ega — kechagi kunga)
    await expect(
      queryAs(
        db,
        users.owner,
        'select public.record_daily_sale($1, 2, null, null, private.tashkent_date(now()) - 1, null, null)',
        [plain.diesel],
      ),
    ).resolves.toBeDefined()
    // Bugungi yozuv qulflangan — ikkinchisi kiritilmaydi
    await expect(sale(users.cashier, { fuel: plain.diesel, quantity: 1 })).rejects.toThrow(
      /DAY_LOCKED/,
    )
  })

  it('miqdor va summa birga, manfiy summa, hisoblagichli kolonkaga summa — rad etiladi', async () => {
    const fuel = plain.methane
    await expect(sale(users.cashier, { fuel, quantity: 5, amount: 32_500 })).rejects.toThrow(
      /QUANTITY_OR_AMOUNT/,
    )
    await expect(sale(users.cashier, { fuel, amount: -100 })).rejects.toThrow(/AMOUNT_REQUIRED/)
    // 0 so'm — bugun sotuv bo'lmadi: kun 0 bilan yopiladi (sotuv yozuvi yaratilmaydi)
    await expect(sale(users.cashier, { fuel, amount: 0 })).resolves.toBeNull()
    await expect(sale(users.cashier, { fuel, amount: 5_000 })).rejects.toThrow(/DAY_LOCKED/)
    // Hisoblagichli kolonka — faqat ko'rsatkich bilan; kolonkali yoqilg'i — faqat kolonka orqali
    await expect(sale(users.cashier, { amount: 50_000, pump: pumpId })).rejects.toThrow(
      /METER_REQUIRED/,
    )
    await expect(sale(users.cashier, { quantity: 5 })).rejects.toThrow(/PUMP_REQUIRED/)
  })

  it('kassa yozuvida kim va qachon kiritgani bor', async () => {
    const day = await one<{ entries: Record<string, unknown>[] }>(
      users.cashier,
      'select public.kassa_day(null) as v',
    )
    const entry = day.entries.find((item) => Number(item.amount) === 1_000_000)
    expect(entry).toMatchObject({ created_by_name: 'kassir' })
    expect(typeof entry?.created_at).toBe('string')
    expect(Date.parse(String(entry?.created_at))).not.toBeNaN()
  })
})

describe('Xarajat: kimga va chek rasmi', () => {
  let mine = ''

  it('pul kimga berilgani saqlanadi; juda uzun nom — rad etiladi', async () => {
    mine = await addExpense(users.cashier, 'Usta Botir · 8600 •••• 1234')
    expect(
      await one<string>(users.cashier, 'select recipient as v from public.expenses where id = $1', [
        mine,
      ]),
    ).toBe('Usta Botir · 8600 •••• 1234')
    await expect(addExpense(users.cashier, 'x'.repeat(121))).rejects.toThrow(
      /expenses_recipient_check/,
    )
    // Kimga yozilmasa ham bo'ladi (naqd, mayda xarajat)
    await expect(addExpense(users.cashier, null)).resolves.toBeTruthy()
  })

  it('bekor qilingan xarajat ko‘rinishda yo‘q (ko‘rinish qayta yaratilganda ham)', async () => {
    const extra = await addExpense(users.cashier, null)
    await queryAs(db, users.owner, 'select public.void_record($1, $2, $3)', [
      'expenses',
      extra,
      'Ikki marta yozilgan',
    ])
    expect(
      await one<number>(
        users.owner,
        'select count(*)::int as v from public.expenses where id = $1',
        [extra],
      ),
    ).toBe(0)
  })

  it('xarajatni yozgan kassir rasmini saqlaydi va ko‘radi', async () => {
    await queryAs(db, users.cashier, 'select public.expense_receipt_save($1, $2)', [mine, IMAGE])
    expect(await one(users.cashier, 'select public.expense_receipt($1) as v', [mine])).toBe(IMAGE)
    expect(
      await one(users.cashier, 'select public.expense_receipt_ids($1::uuid[]) as v', [[mine]]),
    ).toEqual([mine])
  })

  it('boshqa kassir ko‘rmaydi va almashtira olmaydi; ega ko‘radi', async () => {
    expect(await one(users.cashier2, 'select public.expense_receipt($1) as v', [mine])).toBeNull()
    expect(
      await one(users.cashier2, 'select public.expense_receipt_ids($1::uuid[]) as v', [[mine]]),
    ).toEqual([])
    await expect(
      queryAs(db, users.cashier2, 'select public.expense_receipt_save($1, $2)', [mine, IMAGE]),
    ).rejects.toThrow(/FORBIDDEN/)
    expect(await one(users.owner, 'select public.expense_receipt($1) as v', [mine])).toBe(IMAGE)
  })

  it('rasm jadvaliga to‘g‘ridan-to‘g‘ri kirib bo‘lmaydi; tizimga kirmagan — hech narsa', async () => {
    await expect(queryAs(db, users.owner, 'select * from data.expense_receipts')).rejects.toThrow(
      /permission denied/,
    )
    await expect(queryAs(db, 'anon', 'select public.expense_receipt($1)', [mine])).rejects.toThrow(
      /permission denied/,
    )
  })

  it('yaroqsiz rasm rad etiladi; bo‘sh qiymat rasmni o‘chiradi', async () => {
    await expect(
      queryAs(db, users.cashier, 'select public.expense_receipt_save($1, $2)', [
        mine,
        'data:text/html;base64,AAAA',
      ]),
    ).rejects.toThrow(/IMAGE_INVALID/)
    await expect(
      queryAs(db, users.cashier, 'select public.expense_receipt_save($1, $2)', [
        mine,
        `data:image/jpeg;base64,${'A'.repeat(400_000)}`,
      ]),
    ).rejects.toThrow(/IMAGE_INVALID/)
    await queryAs(db, users.cashier, "select public.expense_receipt_save($1, '')", [mine])
    expect(await one(users.cashier, 'select public.expense_receipt($1) as v', [mine])).toBeNull()
  })
})
