import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type Actor,
  createAuthUser,
  createCustomerUser,
  createTestDatabase,
  queryAs,
} from './db.ts'

/**
 * E-bosqich: mijozlar (oddiy foydalanuvchilar) va filiallar.
 *   - saytda ro'yxatdan o'tgan / Google orqali kirgan odam — mijoz, xodim emas;
 *   - mijoz hech qanday ichki ma'lumotni (sotuv, kassa, xodimlar) ko'rmaydi;
 *   - mijoz faqat o'z mashinalari bo'yicha tashriflarini ko'radi;
 *   - filial, narx, bosim, ish vaqtini faqat admin o'zgartiradi, hamma ko'radi.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

let db: PGlite
const users = { admin: '', owner: '', operator: '', customer: '', google: '', other: '' }
let methaneId = ''
let branchId = ''

async function rows<T = Record<string, unknown>>(
  actor: Actor,
  sql: string,
  params: unknown[] = [],
): Promise<T[]> {
  return (await queryAs<T>(db, actor, sql, params)).rows
}

async function one<T>(actor: Actor, sql: string, params: unknown[] = []): Promise<T> {
  const result = await queryAs<{ v: T }>(db, actor, sql, params)
  return result.rows[0]?.v as T
}

/** Shoxobchada mashina yozilishi (xodim yoki kamera kiritadi) */
async function recordVisit(plate: string, daysAgo: number, quantity: number, amount: number) {
  const vehicle = await db.query<{ id: string }>(
    `insert into public.vehicles (plate_number, recorded_at)
     values ($1, now() - make_interval(days => $2)) returning id`,
    [plate, daysAgo],
  )
  const vehicleId = vehicle.rows[0]?.id
  await db.query(
    `insert into public.fuel_transactions (vehicle_id, fuel_category_id, quantity, unit_price, amount, sold_at)
     values ($1, $2, $3, 4500, $4, now() - make_interval(days => $5))`,
    [vehicleId, methaneId, quantity, amount, daysAgo],
  )
}

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await createAuthUser(db, 'owner@example.com', 'Ega')
  users.operator = await createAuthUser(db, 'operator@example.com', 'Operator')
  await db.query("update public.profiles set role = 'owner', is_active = true where id = $1", [
    users.owner,
  ])
  await db.query("update public.profiles set role = 'operator', is_active = true where id = $1", [
    users.operator,
  ])
  users.customer = await createCustomerUser(db, 'mijoz@example.com', { full_name: 'Ali Valiyev' })
  users.google = await createCustomerUser(
    db,
    'google@example.com',
    { name: 'Google Foydalanuvchi', avatar_url: 'https://example.com/a.png' },
    'google',
  )
  users.other = await createCustomerUser(db, 'boshqa@example.com')

  const fuel = await db.query<{ id: string }>(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
     values ('methane', 'Metan', 'Метан', 'm3', 4500) returning id`,
  )
  methaneId = fuel.rows[0]?.id ?? ''
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('yangi akkaunt: xodim yoki mijoz', () => {
  it("saytda ro'yxatdan o'tgan va Google orqali kirgan odam — mijoz, profili yo'q", async () => {
    const profiles = await db.query('select id from public.profiles where id = any($1)', [
      [users.customer, users.google, users.other],
    ])
    expect(profiles.rows).toEqual([])
    const customers = await db.query<{ id: string; full_name: string; email: string }>(
      'select id, full_name, email from public.customers order by email',
    )
    expect(customers.rows.map((row) => row.email)).toEqual([
      'boshqa@example.com',
      'google@example.com',
      'mijoz@example.com',
    ])
    expect(customers.rows.find((row) => row.id === users.google)?.full_name).toBe(
      'Google Foydalanuvchi',
    )
    expect(customers.rows.find((row) => row.id === users.other)?.full_name).toBe('boshqa')
  })

  it('admin panelda yaratilgan akkaunt (zapravka_staff belgisi) — xodim', async () => {
    const result = await db.query<{ role: string; is_active: boolean }>(
      'select role, is_active from public.profiles where id = $1',
      [users.operator],
    )
    expect(result.rows[0]?.role).toBe('operator')
    const customer = await db.query('select id from public.customers where id = $1', [
      users.operator,
    ])
    expect(customer.rows).toEqual([])
  })

  it("belgi user_metadata'da bo'lsa (brauzerdan qo'yish mumkin) — baribir mijoz", async () => {
    const id = await createCustomerUser(db, 'hiyla@example.com', { zapravka_staff: 'true' })
    const profile = await db.query('select id from public.profiles where id = $1', [id])
    expect(profile.rows).toEqual([])
    await db.query('delete from auth.users where id = $1', [id])
  })

  it("email o'zgarsa, mijoz yozuvidagi nusxa ham yangilanadi", async () => {
    await db.query("update auth.users set email = 'boshqa2@example.com' where id = $1", [
      users.other,
    ])
    expect(
      await one(users.other, 'select email as v from public.customers where id = $1', [
        users.other,
      ]),
    ).toBe('boshqa2@example.com')
  })
})

describe('mijoz ichki maʼlumotlarni koʻrmaydi', () => {
  it('sotuv, mashina, kassa, xodim, profil jadvallari — bo‘sh', async () => {
    for (const table of [
      'vehicles',
      'fuel_transactions',
      'fuel_categories',
      'profiles',
      'employees',
      'income',
      'expenses',
      'audit_logs',
      'station_settings',
      'security_settings',
      'pumps',
      'terminal_payments',
    ]) {
      const result = await rows(users.customer, `select * from public.${table}`)
      expect(result, table).toEqual([])
    }
  })

  it('xodim funksiyalari rad etiladi', async () => {
    await expect(rows(users.customer, 'select public.admin_customers()')).rejects.toThrow(
      /ONLY_ADMIN/,
    )
    await expect(
      rows(users.customer, 'select public.admin_customer_to_staff($1)', [users.other]),
    ).rejects.toThrow(/ONLY_ADMIN/)
  })

  it("boshqa mijozni ko'rmaydi, o'zini ko'radi", async () => {
    const visible = await rows<{ id: string }>(users.customer, 'select id from public.customers')
    expect(visible.map((row) => row.id)).toEqual([users.customer])
  })

  it("faqat ismi va telefonini o'zgartira oladi", async () => {
    await rows(
      users.customer,
      "update public.customers set full_name = 'Ali V.', phone = '+998901234567' where id = $1",
      [users.customer],
    )
    expect(
      await one(users.customer, 'select full_name as v from public.customers where id = $1', [
        users.customer,
      ]),
    ).toBe('Ali V.')
    await expect(
      rows(users.customer, "update public.customers set email = 'x@example.com' where id = $1", [
        users.customer,
      ]),
    ).rejects.toThrow(/permission denied/)
    // Boshqa mijozni o'zgartirib bo'lmaydi (RLS: 0 qator)
    await rows(users.customer, "update public.customers set full_name = 'X' where id = $1", [
      users.other,
    ])
    const other = await db.query<{ full_name: string }>(
      'select full_name from public.customers where id = $1',
      [users.other],
    )
    expect(other.rows[0]?.full_name).toBe('boshqa')
  })

  it("mehmon (tizimga kirmagan) hech narsa ko'rmaydi", async () => {
    await expect(rows('anon', 'select * from public.branches')).rejects.toThrow(/permission denied/)
    await expect(rows('anon', 'select * from public.customers')).rejects.toThrow(
      /permission denied/,
    )
  })
})

describe('mijozning mashinalari va tashriflari', () => {
  it("raqamni qo'shadi; raqam bir xil ko'rinishga keltiriladi", async () => {
    await rows(
      users.customer,
      "insert into public.customer_vehicles (customer_id, plate_number, label) values ($1, '01 a 123 bc', ' Nexia ')",
      [users.customer],
    )
    const plates = await rows<{ plate_number: string; label: string }>(
      users.customer,
      'select plate_number, label from public.customer_vehicles',
    )
    expect(plates).toEqual([{ plate_number: '01A123BC', label: 'Nexia' }])
  })

  it("bitta raqamni boshqa mijoz qo'sha olmaydi", async () => {
    await expect(
      rows(
        users.other,
        "insert into public.customer_vehicles (customer_id, plate_number) values ($1, '01A123BC')",
        [users.other],
      ),
    ).rejects.toThrow(/customer_vehicles_plate_key/)
  })

  it("boshqa odam nomidan raqam qo'shib bo'lmaydi; xodimda mijoz yozuvi yo'q", async () => {
    await expect(
      rows(
        users.other,
        "insert into public.customer_vehicles (customer_id, plate_number) values ($1, '10B555CC')",
        [users.customer],
      ),
    ).rejects.toThrow(/row-level security/)
    await expect(
      rows(
        users.operator,
        "insert into public.customer_vehicles (customer_id, plate_number) values ($1, '10B555CC')",
        [users.operator],
      ),
    ).rejects.toThrow()
  })

  it("5 tadan ko'p mashina qo'shib bo'lmaydi", async () => {
    for (const plate of ['20A111AA', '20A222AA', '20A333AA', '20A444AA', '20A555AA']) {
      await rows(
        users.google,
        'insert into public.customer_vehicles (customer_id, plate_number) values ($1, $2)',
        [users.google, plate],
      )
    }
    await expect(
      rows(
        users.google,
        "insert into public.customer_vehicles (customer_id, plate_number) values ($1, '20A666AA')",
        [users.google],
      ),
    ).rejects.toThrow(/TOO_MANY_PLATES/)
  })

  it("tashriflar faqat o'z raqami bo'yicha sanaladi", async () => {
    await recordVisit('01A123BC', 1, 20, 90000)
    await recordVisit('01A123BC', 3, 10, 45000)
    await recordVisit('01A123BC', 70, 15, 67500)
    await recordVisit('99Z999ZZ', 1, 30, 135000) // begona mashina

    const stats = await one<Record<string, unknown>>(
      users.customer,
      'select public.customer_dashboard() as v',
    )
    expect(stats.plates).toEqual(['01A123BC'])
    expect(Number(stats.total)).toBe(3)
    expect(Number(stats.spent)).toBe(202500)
    expect(Array.isArray(stats.months) && stats.months.length).toBe(12)
    const months = stats.months as { visits: number }[]
    expect(months.reduce((sum, month) => sum + Number(month.visits), 0)).toBe(3)
    const recent = stats.recent as { plate: string; fuels: { quantity: number }[] }[]
    expect(recent).toHaveLength(3)
    expect(recent.every((visit) => visit.plate === '01A123BC')).toBe(true)
    expect(Number(recent[0]?.fuels[0]?.quantity)).toBe(20)
    const fuels = stats.fuels as { name_uz: string; quantity: number; visits: number }[]
    expect(fuels).toHaveLength(1)
    expect(fuels[0]?.name_uz).toBe('Metan')
    expect(Number(fuels[0]?.quantity)).toBe(45)
  })

  it('xodimlar bosh sahifasi funksiyasi mijozga hech qanday raqam bermaydi', async () => {
    const summary = await one<unknown>(users.customer, 'select public.dashboard_summary() as v')
    const numbers: number[] = []
    const walk = (value: unknown) => {
      if (typeof value === 'number') numbers.push(value)
      else if (value && typeof value === 'object') Object.values(value).forEach(walk)
    }
    walk(summary)
    expect(numbers.length).toBeGreaterThan(0)
    expect(numbers.every((value) => value === 0)).toBe(true)
  })

  it("mashinasi yo'q mijozda — nol, xato emas", async () => {
    const stats = await one<Record<string, unknown>>(
      users.other,
      'select public.customer_dashboard() as v',
    )
    expect(Number(stats.total)).toBe(0)
    expect(stats.recent).toEqual([])
  })

  it('xodim customer_dashboard() ni chaqira olmaydi', async () => {
    await expect(rows(users.operator, 'select public.customer_dashboard()')).rejects.toThrow(
      /NOT_CUSTOMER/,
    )
  })

  it("admin va ega mijozlar ro'yxatini ko'radi; operator — yo'q", async () => {
    const list = await one<{ email: string; visits: number; plates: unknown[] }[]>(
      users.admin,
      'select public.admin_customers() as v',
    )
    const ali = list.find((row) => row.email === 'mijoz@example.com')
    expect(Number(ali?.visits)).toBe(3)
    expect(ali?.plates).toHaveLength(1)
    expect(list).toHaveLength(3)
    // Ega faqat o'z zapravkasiga kelgan mijozni ko'radi (qolgan ikkitasi hali kelmagan)
    const byOwner = await one<{ email: string }[]>(
      users.owner,
      'select public.admin_customers() as v',
    )
    expect(byOwner.map((row) => row.email)).toEqual(['mijoz@example.com'])
    await expect(rows(users.operator, 'select public.admin_customers()')).rejects.toThrow(
      /ONLY_ADMIN/,
    )
  })

  it("admin begona raqamni o'chira oladi; ega — yo'q", async () => {
    const plate = await db.query<{ id: string }>(
      "select id from public.customer_vehicles where plate_number = '20A555AA'",
    )
    const plateId = plate.rows[0]?.id
    await rows(users.owner, 'delete from public.customer_vehicles where id = $1', [plateId])
    expect(
      (await db.query('select id from public.customer_vehicles where id = $1', [plateId])).rows,
    ).toHaveLength(1)
    await rows(users.admin, 'delete from public.customer_vehicles where id = $1', [plateId])
    expect(
      (await db.query('select id from public.customer_vehicles where id = $1', [plateId])).rows,
    ).toHaveLength(0)
  })
})

describe('filiallar: narx, bosim, ish vaqti', () => {
  it("faqat admin filial qo'shadi", async () => {
    await expect(
      rows(users.owner, "insert into public.branches (name_uz) values ('Ega filiali')"),
    ).rejects.toThrow(/row-level security/)
    await expect(
      rows(users.customer, "insert into public.branches (name_uz) values ('Mijoz filiali')"),
    ).rejects.toThrow(/row-level security/)

    // Asosiy shoxobcha bazada avtomatik yaratilgan (stansiya nomi bilan) — admin uni to'ldiradi
    branchId = await one<string>(
      users.admin,
      `update public.branches set
         name_uz = 'Markaziy', name_ru = 'Центральный', address_uz = 'Toshkent, Chilonzor',
         latitude = 41.2995, longitude = 69.2401, opens_at = '06:00', closes_at = '02:00',
         days_off = '{7}'
       where is_main
       returning id as v`,
    )
    expect(branchId).toMatch(/[0-9a-f-]{36}/)
  })

  it("noto'g'ri ma'lumot qabul qilinmaydi", async () => {
    // Faqat kenglik (uzunliksiz)
    await expect(
      rows(users.admin, "insert into public.branches (name_uz, latitude) values ('X', 41.3)"),
    ).rejects.toThrow(/branches_coordinates_pair/)
    // Haftada 8-kun yo'q
    await expect(
      rows(users.admin, "insert into public.branches (name_uz, days_off) values ('Y', '{8}')"),
    ).rejects.toThrow(/branches_days_off_valid/)
    // Ikkinchi asosiy filial
    await expect(
      rows(users.admin, "insert into public.branches (name_uz, is_main) values ('Z', true)"),
    ).rejects.toThrow(/branches_single_main_idx/)
    // Bir xil nom
    await expect(
      rows(users.admin, "insert into public.branches (name_uz) values ('  markaziy ')"),
    ).rejects.toThrow(/branches_name_uz_key/)
  })

  it("narx va bosim qo'shiladi, yangilangan vaqti server tomonidan yoziladi", async () => {
    await rows(
      users.admin,
      `insert into public.branch_fuels (branch_id, kind, name_uz, name_ru, unit, price, pressure)
       values ($1, 'methane', 'Metan', 'Метан', 'm3', 4500, 190),
              ($1, 'petrol', 'AI-92', 'АИ-92', 'l', 12500, null)`,
      [branchId],
    )
    const fuels = await rows<{
      name_uz: string
      pressure_updated_at: string | null
      price_updated_at: string
    }>(users.customer, 'select * from public.branch_fuels order by name_uz')
    expect(fuels.map((fuel) => fuel.name_uz)).toEqual(['AI-92', 'Metan'])
    expect(fuels[0]?.pressure_updated_at).toBeNull()
    expect(fuels[1]?.pressure_updated_at).not.toBeNull()

    // Vaqtni o'tmishga suramiz (trigger buni oddiy so'rovda qilishga yo'l qo'ymaydi)
    await db.exec(`
      alter table public.branch_fuels disable trigger branch_fuels_stamp;
      update public.branch_fuels
        set price_updated_at = '2020-01-01', pressure_updated_at = '2020-01-01'
        where name_uz = 'Metan';
      alter table public.branch_fuels enable trigger branch_fuels_stamp;
    `)
    await rows(users.admin, "update public.branch_fuels set pressure = 200 where name_uz = 'Metan'")
    const after = await db.query<{ price_updated_at: Date; pressure_updated_at: Date }>(
      "select price_updated_at, pressure_updated_at from public.branch_fuels where name_uz = 'Metan'",
    )
    // Faqat bosim o'zgardi: narx vaqti eskicha qoladi
    expect(after.rows[0]?.price_updated_at.getUTCFullYear()).toBe(2020)
    expect(after.rows[0]?.pressure_updated_at.getUTCFullYear()).toBeGreaterThan(2020)
  })

  it("mijoz va xodim narxni o'zgartira olmaydi", async () => {
    for (const actor of [users.customer, users.operator, users.owner]) {
      await rows(actor, "update public.branch_fuels set price = 1 where name_uz = 'Metan'")
      await rows(actor, "update public.branches set status_mode = 'closed' where id = $1", [
        branchId,
      ])
      await rows(actor, 'delete from public.branch_fuels')
    }
    const fuel = await db.query<{ price: string }>(
      "select price from public.branch_fuels where name_uz = 'Metan'",
    )
    expect(Number(fuel.rows[0]?.price)).toBe(4500)
    expect(
      await one(users.admin, 'select status_mode as v from public.branches where id = $1', [
        branchId,
      ]),
    ).toBe('auto')
    expect(await one(users.admin, 'select count(*)::int as v from public.branch_fuels')).toBe(2)
  })

  it("faol bo'lmagan filial mijozga ko'rinmaydi, adminga ko'rinadi", async () => {
    const hidden = await one<string>(
      users.admin,
      "insert into public.branches (name_uz, is_active) values ('Yopiq filial', false) returning id as v",
    )
    await rows(
      users.admin,
      "insert into public.branch_fuels (branch_id, kind, name_uz, unit, price) values ($1, 'diesel', 'Dizel', 'l', 11000)",
      [hidden],
    )
    const forCustomer = await rows<{ name_uz: string }>(
      users.customer,
      'select name_uz from public.branches',
    )
    expect(forCustomer.map((row) => row.name_uz)).toEqual(['Markaziy'])
    expect(
      await rows(users.customer, "select * from public.branch_fuels where name_uz = 'Dizel'"),
    ).toEqual([])
    expect(await one(users.admin, 'select count(*)::int as v from public.branches')).toBe(2)
  })

  it('admin o‘zgarishlari audit jurnaliga yoziladi', async () => {
    const logged = await db.query<{ n: number }>(
      "select count(*)::int as n from public.audit_logs where table_name in ('branches', 'branch_fuels')",
    )
    expect(logged.rows[0]?.n).toBeGreaterThan(0)
  })
})

describe('mijozni xodimga aylantirish', () => {
  it('admin aylantiradi: faol emas operator, mijoz yozuvi va mashinalari o‘chadi', async () => {
    await rows(users.admin, 'select public.admin_customer_to_staff($1)', [users.google])
    const profile = await db.query<{ role: string; is_active: boolean; full_name: string }>(
      'select role, is_active, full_name from public.profiles where id = $1',
      [users.google],
    )
    expect(profile.rows[0]).toEqual({
      role: 'operator',
      is_active: false,
      full_name: 'Google Foydalanuvchi',
    })
    expect(
      (await db.query('select id from public.customers where id = $1', [users.google])).rows,
    ).toEqual([])
    expect(
      (
        await db.query('select id from public.customer_vehicles where customer_id = $1', [
          users.google,
        ])
      ).rows,
    ).toEqual([])
  })

  it('ega aylantira olmaydi', async () => {
    await expect(
      rows(users.owner, 'select public.admin_customer_to_staff($1)', [users.other]),
    ).rejects.toThrow(/ONLY_ADMIN/)
  })
})
