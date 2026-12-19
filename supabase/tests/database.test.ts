import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * Ma'lumotlar bazasi testlari: migratsiya xatosiz ishlaydimi va RLS qoidalari
 * har bir rolga faqat ruxsat berilgan narsani ko'rsatadimi.
 *
 * Bitta baza butun fayl uchun (PGlite ishga tushishi sekin), shuning uchun
 * testlar ketma-ket va bir-birining natijasini hisobga olib yozilgan.
 */

let db: PGlite
const users = {
  admin: '',
  manager: '',
  cashier: '',
  operator: '',
  accountant: '',
  inactive: '',
}
let operatorEmployeeId = ''
let otherEmployeeId = ''
let fuelCategoryId = ''
let incomeCategoryId = ''
let expenseCategoryId = ''
let salaryCategoryId = ''

async function activate(userId: string, role: string) {
  await db.query('update public.profiles set role = $2, is_active = true where id = $1', [
    userId,
    role,
  ])
}

async function categoryId(code: string): Promise<string> {
  const result = await db.query<{ id: string }>(
    'select id from public.finance_categories where code = $1',
    [code],
  )
  const id = result.rows[0]?.id
  if (!id) throw new Error(`category ${code} not found`)
  return id
}

beforeAll(async () => {
  db = await createTestDatabase()

  // Birinchi akkaunt avtomatik admin bo'ladi
  users.admin = await createAuthUser(db, 'admin@example.com', 'Bosh administrator')
  users.manager = await createAuthUser(db, 'manager@example.com')
  users.cashier = await createAuthUser(db, 'cashier@example.com')
  users.operator = await createAuthUser(db, 'operator@example.com')
  users.accountant = await createAuthUser(db, 'accountant@example.com')
  users.inactive = await createAuthUser(db, 'new.user@example.com')

  await activate(users.manager, 'manager')
  await activate(users.cashier, 'cashier')
  await activate(users.operator, 'operator')
  await activate(users.accountant, 'accountant')

  const employees = await db.query<{ id: string }>(
    `insert into public.employees (full_name, profile_id) values
       ('Operator Xodim', $1), ('Boshqa Xodim', null)
     returning id`,
    [users.operator],
  )
  operatorEmployeeId = employees.rows[0]?.id ?? ''
  otherEmployeeId = employees.rows[1]?.id ?? ''

  const fuel = await db.query<{ id: string }>(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit, tank_capacity)
     values ('propane', 'Propan', 'Пропан', 'l', 6500, 8000) returning id`,
  )
  fuelCategoryId = fuel.rows[0]?.id ?? ''

  incomeCategoryId = await categoryId('car_wash')
  expenseCategoryId = await categoryId('electricity')
  salaryCategoryId = await categoryId('salary')
}, 300_000)

afterAll(async () => {
  await db?.close()
})

describe('profillar va foydalanuvchilar', () => {
  it('birinchi akkaunt faol admin, keyingilari faol emas operator', async () => {
    const result = await db.query<{
      email: string
      full_name: string
      role: string
      is_active: boolean
    }>(
      'select email, full_name, role, is_active from public.profiles where id = any($1::uuid[]) order by created_at',
      [[users.admin, users.inactive]],
    )
    expect(result.rows).toEqual([
      {
        email: 'admin@example.com',
        full_name: 'Bosh administrator',
        role: 'admin',
        is_active: true,
      },
      { email: 'new.user@example.com', full_name: 'new.user', role: 'operator', is_active: false },
    ])
  })

  it('faol emas foydalanuvchi faqat oʻz profilini koʻradi va hech narsa yoza olmaydi', async () => {
    const profiles = await queryAs(db, users.inactive, 'select id from public.profiles')
    expect(profiles.rows).toEqual([{ id: users.inactive }])

    const employees = await queryAs(db, users.inactive, 'select id from public.employees')
    expect(employees.rows).toHaveLength(0)

    await expect(
      queryAs(db, users.inactive, "insert into public.vehicles (vehicle_type) values ('car')"),
    ).rejects.toThrow(/row-level security/)
  })

  it('tizimga kirmagan (anon) foydalanuvchi hech qaysi jadvalga kira olmaydi', async () => {
    await expect(queryAs(db, 'anon', 'select * from public.profiles')).rejects.toThrow(
      /permission denied/,
    )
    await expect(queryAs(db, 'anon', 'select * from public.vehicles')).rejects.toThrow(
      /permission denied/,
    )
    await expect(queryAs(db, 'anon', 'select * from public.station_settings')).rejects.toThrow(
      /permission denied/,
    )
  })

  it('jadval ruxsatlari: kirgan foydalanuvchi ishlay oladi, mehmon — yoʻq, TRUNCATE — hech kim', async () => {
    // Yangi Supabase loyihalari jadvallarni API'ga avtomatik ochmaydi:
    // ruxsatlarni migratsiya o'zi bermasa, ilova hech narsa o'qiy olmaydi.
    const privileges = await db.query<{ role: string; table_name: string; privs: string }>(
      `select r.role, t.table_name,
              concat_ws(',',
                case when has_table_privilege(r.role, t.oid, 'select') then 'select' end,
                case when has_table_privilege(r.role, t.oid, 'insert') then 'insert' end,
                case when has_table_privilege(r.role, t.oid, 'update') then 'update' end,
                case when has_table_privilege(r.role, t.oid, 'delete') then 'delete' end,
                case when has_table_privilege(r.role, t.oid, 'truncate') then 'truncate' end
              ) as privs
         from (values ('anon'), ('authenticated'), ('service_role')) as r(role)
         cross join (
           select c.oid, c.relname as table_name from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v')
         ) t`,
    )
    const privs = (role: string, table: string) =>
      privileges.rows.find((row) => row.role === role && row.table_name === table)?.privs

    const tables = new Set(privileges.rows.map((row) => row.table_name))
    // 16 asosiy + role_permissions, user_permissions, daily_closings (2-qism)
    // + login_events, security_settings (xavfsizlik)
    // + pumps, terminal_payments, terminal_zreports, terminal_bank_arrivals (Kassa/Terminal)
    // + customers, customer_vehicles, branches, branch_fuels (mijozlar paneli)
    // + pump_access, pump_readings (Kolonkalar)
    // + ai_alerts, ai_summaries, weather_readings, cameras, terminal_sources, terminal_transactions (AI nazorat)
    // + branch_staff, ai_questions, fuel_stock (shoxobchalar; ish jadvallari endi data sxemasida,
    //   public'da — shu nomli ko'rinishlar)
    // + stations (zapravkalar; station_settings endi tanlangan zapravkaning ko'rinishi)
    // + fuel_tanks, tank_readings, tank_refills, ai_tank_reports (rezervuarlar)
    // + employee_private, employee_photos, pay_rates, pay_items, shift_templates, work_logs,
    //   shift_reports, services, money_rules, money_drafts (jamoa va moliya)
    // + staff_tasks, credit_clients, credit_entries, faults, work_modes (ish tartibi)
    // + banks (nazorat: terminal banklari)
    expect(tables.size).toBe(62)
    for (const table of tables) {
      expect(privs('anon', table), `anon → ${table}`).toBe('')
      expect(privs('authenticated', table), `authenticated → ${table}`).not.toContain('truncate')
      expect(privs('authenticated', table), `authenticated → ${table}`).toContain('select')
      expect(privs('service_role', table), `service_role → ${table}`).toContain('select')
    }
    expect(privs('authenticated', 'vehicles')).toBe('select,insert,update,delete')
    expect(privs('authenticated', 'profiles')).toBe('select,update')
    expect(privs('authenticated', 'station_settings')).toBe('select,update')
    expect(privs('authenticated', 'audit_logs')).toBe('select')
    // Kunni faqat close_day() yopadi — to'g'ridan-to'g'ri yozib bo'lmaydi
    expect(privs('authenticated', 'daily_closings')).toBe('select,delete')
    // AI xulosalari va ogohlantirishlarini faqat baza funksiyalari yozadi
    expect(privs('authenticated', 'ai_alerts')).toBe('select')
    expect(privs('authenticated', 'ai_summaries')).toBe('select')
    // Avtomatik terminal to'lovlari faqat kalit yoki bank ko'chirmasi orqali keladi
    expect(privs('authenticated', 'terminal_transactions')).toBe('select,delete')
    // Kirishlar tarixini faqat record_login() yozadi; uni hech kim o'zgartira olmaydi
    expect(privs('authenticated', 'login_events')).toBe('select')
    expect(privs('authenticated', 'security_settings')).toBe('select,update')
    // Terminal to'lovi o'chirilmaydi: "delete" so'rovi faqat sabab bilan bekor qiladi (M bosqich)
    expect(privs('authenticated', 'terminal_payments')).toBe('select,insert,update,delete')
    expect(privs('authenticated', 'pumps')).toBe('select,insert,update,delete')
    // Mijoz faqat ismi va telefonini o'zgartiradi (ustun darajasidagi ruxsat), yangi qator — faqat trigger
    expect(privs('authenticated', 'customers')).toBe('select')
    // Mashina raqamini o'zgartirib bo'lmaydi — faqat qo'shish va o'chirish
    expect(privs('authenticated', 'customer_vehicles')).toBe('select,insert,delete')
    expect(privs('authenticated', 'branches')).toBe('select,insert,update,delete')
    expect(privs('authenticated', 'branch_fuels')).toBe('select,insert,update,delete')
    // Kolonkaga odam biriktiriladi yoki olib tashlanadi — o'zgartirilmaydi
    expect(privs('authenticated', 'pump_access')).toBe('select,insert,delete')
    expect(privs('authenticated', 'pump_readings')).toBe('select,insert,update,delete')
    // Yangi zapravkani faqat admin_create_station() qo'shadi
    expect(privs('authenticated', 'stations')).toBe('select,update,delete')
    // Xodimni shoxobchaga faqat admin_set_user_branches() biriktiradi
    expect(privs('authenticated', 'branch_staff')).toBe('select')
    // AI savol-javobini faqat ai_ask_save() yozadi; odam o'zinikini o'chira oladi
    expect(privs('authenticated', 'ai_questions')).toBe('select,delete')

    // data sxemasidagi asl jadvallar: mehmonga hech narsa, TRUNCATE — hech kimga
    const hidden = await db.query<{ table_name: string; anon: boolean; truncate: boolean }>(
      `select c.relname as table_name,
              has_table_privilege('anon', c.oid, 'select') as anon,
              has_table_privilege('authenticated', c.oid, 'truncate') as truncate
         from pg_class c where c.relnamespace = 'data'::regnamespace and c.relkind = 'r'`,
    )
    // 26 ish jadvali + finance_categories (endi har zapravkada o'ziniki)
    // + 4 ta rezervuar jadvali + 10 ta jamoa va moliya jadvali + banks (nazorat)
    // + payroll_ai_reports (davomat) + expense_receipts (kassa va xarajat)
    // + daily_sales (kunlik sotuv) + cash_counts (naqd pul)
    // + fuel_price_changes, fuel_price_marks (narx tarixi)
    // + terminal_receipts (cheklar)
    expect(hidden.rows.length).toBe(55)
    for (const row of hidden.rows) {
      expect(row, row.table_name).toMatchObject({ anon: false, truncate: false })
    }
  })

  it('foydalanuvchi oʻz ismini oʻzgartira oladi, lekin rolini emas', async () => {
    const renamed = await queryAs<{ full_name: string }>(
      db,
      users.operator,
      "update public.profiles set full_name = 'Yangi Ism' where id = $1 returning full_name",
      [users.operator],
    )
    expect(renamed.rows).toEqual([{ full_name: 'Yangi Ism' }])

    await expect(
      queryAs(db, users.operator, "update public.profiles set role = 'admin' where id = $1", [
        users.operator,
      ]),
    ).rejects.toThrow(/ONLY_ADMIN_CAN_CHANGE_ROLE/)

    // Boshqa birovning profili: RLS uni ko'rsatmaydi, shuning uchun hech narsa o'zgarmaydi
    const other = await queryAs(
      db,
      users.operator,
      "update public.profiles set full_name = 'Buzish' where id = $1 returning id",
      [users.manager],
    )
    expect(other.rows).toHaveLength(0)
  })

  it('admin boshqa foydalanuvchini yoqadi va rolini oʻzgartiradi', async () => {
    const result = await queryAs<{ role: string; is_active: boolean }>(
      db,
      users.admin,
      "update public.profiles set role = 'cashier', is_active = true where id = $1 returning role, is_active",
      [users.inactive],
      { commit: false },
    )
    expect(result.rows).toEqual([{ role: 'cashier', is_active: true }])
  })

  it('oxirgi faol administratorni tushirib yoki oʻchirib boʻlmaydi', async () => {
    await expect(
      queryAs(db, users.admin, "update public.profiles set role = 'manager' where id = $1", [
        users.admin,
      ]),
    ).rejects.toThrow(/LAST_ADMIN/)
    await expect(
      queryAs(db, users.admin, 'update public.profiles set is_active = false where id = $1', [
        users.admin,
      ]),
    ).rejects.toThrow(/LAST_ADMIN/)
  })

  it('emailni API orqali oʻzgartirib boʻlmaydi, faqat Auth orqali', async () => {
    await expect(
      queryAs(db, users.admin, "update public.profiles set email = 'x@example.com' where id = $1", [
        users.manager,
      ]),
    ).rejects.toThrow(/PROFILE_EMAIL_READONLY/)

    await db.query("update auth.users set email = 'boss@example.com' where id = $1", [
      users.manager,
    ])
    const profile = await db.query<{ email: string }>(
      'select email from public.profiles where id = $1',
      [users.manager],
    )
    expect(profile.rows[0]?.email).toBe('boss@example.com')
  })

  it('profilni qoʻlda qoʻshib yoki oʻchirib boʻlmaydi', async () => {
    await expect(
      queryAs(db, users.admin, 'delete from public.profiles where id = $1', [users.inactive]),
    ).rejects.toThrow(/permission denied/)
    await expect(
      queryAs(db, users.admin, 'insert into public.profiles (id) values (gen_random_uuid())'),
    ).rejects.toThrow(/permission denied/)
  })
})

describe('mashinalar va yoqilgʻi sotuvi', () => {
  let vehicleId = ''

  it('operator mashina qoʻshadi: raqam tozalanadi, created_by soxtalashtirilmaydi', async () => {
    const result = await queryAs<{ id: string; plate_number: string; created_by: string }>(
      db,
      users.operator,
      `insert into public.vehicles (plate_number, vehicle_type, employee_id, created_by)
       values (' 01 a 123 bc ', 'car', $1, $2) returning id, plate_number, created_by`,
      [operatorEmployeeId, users.admin],
    )
    const row = result.rows[0]
    expect(row?.plate_number).toBe('01A123BC')
    expect(row?.created_by).toBe(users.operator)
    vehicleId = row?.id ?? ''
  })

  it('operator sotuv qoʻshadi, lekin oʻzgartira olmaydi; menejer oʻzgartira oladi', async () => {
    const sale = await queryAs<{ id: string }>(
      db,
      users.operator,
      `insert into public.fuel_transactions
         (vehicle_id, fuel_category_id, quantity, unit_price, amount, payment_method)
       values ($1, $2, 40, 6500, 260000, 'card') returning id`,
      [vehicleId, fuelCategoryId],
    )
    const saleId = sale.rows[0]?.id

    const byOperator = await queryAs(
      db,
      users.operator,
      'update public.fuel_transactions set amount = 1 where id = $1 returning id',
      [saleId],
    )
    expect(byOperator.rows).toHaveLength(0)

    // Menejer endi savdo bo'limini ko'rmaydi (M bosqich) — o'zgartirish huquqi ega va adminda
    const byManager = await queryAs(
      db,
      users.manager,
      'update public.fuel_transactions set amount = 255000 where id = $1 returning amount',
      [saleId],
    )
    expect(byManager.rows).toHaveLength(0)
    const byAdmin = await queryAs<{ amount: string }>(
      db,
      users.admin,
      'update public.fuel_transactions set amount = 255000 where id = $1 returning amount',
      [saleId],
    )
    expect(byAdmin.rows).toEqual([{ amount: '255000.00' }])
  })

  it('notoʻgʻri qiymatlar qabul qilinmaydi', async () => {
    await expect(
      queryAs(
        db,
        users.operator,
        `insert into public.fuel_transactions (fuel_category_id, quantity, unit_price, amount)
         values ($1, 0, 6500, 0)`,
        [fuelCategoryId],
      ),
    ).rejects.toThrow(/check constraint/)
    await expect(
      queryAs(db, users.operator, "insert into public.vehicles (plate_number) values ('A')"),
    ).rejects.toThrow(/check constraint/)
    await expect(
      queryAs(
        db,
        users.operator,
        `insert into public.fuel_transactions (fuel_category_id, quantity, unit_price, amount)
         values ($1, 10, 6500, -5)`,
        [fuelCategoryId],
      ),
    ).rejects.toThrow(/check constraint/)
  })

  it('buxgalter mashina qoʻsha olmaydi', async () => {
    await expect(
      queryAs(db, users.accountant, "insert into public.vehicles (vehicle_type) values ('truck')"),
    ).rejects.toThrow(/row-level security/)
  })

  it('operator oʻchira olmaydi; admin sabab bilan bekor qilsa, sotuvlar ham bekor boʻladi', async () => {
    const byOperator = await queryAs(
      db,
      users.operator,
      'delete from public.vehicles where id = $1 returning id',
      [vehicleId],
    )
    expect(byOperator.rows).toHaveLength(0)

    // Yozuv o'chirilmaydi (M bosqich): sababsiz — xato, sabab bilan — bekor qilinadi
    await expect(
      queryAs(db, users.admin, 'delete from public.vehicles where id = $1', [vehicleId]),
    ).rejects.toThrow('VOID_REASON_REQUIRED')
    await queryAs(db, users.admin, "select public.void_record('vehicles', $1, 'Xato kiritilgan')", [
      vehicleId,
    ])

    const sales = await db.query('select id from public.fuel_transactions where vehicle_id = $1', [
      vehicleId,
    ])
    expect(sales.rows).toHaveLength(0)
    const kept = await db.query<{ void_reason: string }>(
      'select void_reason from data.fuel_transactions where vehicle_id = $1',
      [vehicleId],
    )
    expect(kept.rows).toEqual([{ void_reason: 'Xato kiritilgan' }])
  })
})

describe('moliya', () => {
  it('kassir faqat oʻzi kiritgan xarajatni koʻradi, buxgalter hammasini', async () => {
    await queryAs(
      db,
      users.admin,
      "insert into public.expenses (category_id, amount, description) values ($1, 5000000, 'Ish haqi') ",
      [salaryCategoryId],
    )
    await queryAs(
      db,
      users.cashier,
      "insert into public.expenses (category_id, amount, description) values ($1, 350000, 'Svet')",
      [expenseCategoryId],
    )

    const byCashier = await queryAs<{ description: string }>(
      db,
      users.cashier,
      'select description from public.expenses',
    )
    expect(byCashier.rows).toEqual([{ description: 'Svet' }])

    const byAccountant = await queryAs(db, users.accountant, 'select id from public.expenses')
    expect(byAccountant.rows).toHaveLength(2)
  })

  it('operator moliyaviy maʼlumotlarni koʻrmaydi va kirim qoʻsha olmaydi', async () => {
    const expenses = await queryAs(db, users.operator, 'select id from public.expenses')
    expect(expenses.rows).toHaveLength(0)
    await expect(
      queryAs(
        db,
        users.operator,
        'insert into public.income (category_id, amount) values ($1, 1000)',
        [incomeCategoryId],
      ),
    ).rejects.toThrow(/row-level security/)
  })

  it('kirim faqat kirim turkumiga, xarajat faqat xarajat turkumiga bogʻlanadi', async () => {
    await expect(
      queryAs(
        db,
        users.cashier,
        'insert into public.income (category_id, amount) values ($1, 1000)',
        [expenseCategoryId],
      ),
    ).rejects.toThrow(/foreign key/)

    const ok = await queryAs(
      db,
      users.cashier,
      "insert into public.income (category_id, amount, payment_method) values ($1, 50000, 'cash') returning id",
      [incomeCategoryId],
    )
    expect(ok.rows).toHaveLength(1)
  })

  it('ish haqi oyi faqat oyning 1-kuni boʻlishi mumkin', async () => {
    await expect(
      queryAs(
        db,
        users.accountant,
        "insert into public.expenses (category_id, amount, period_month) values ($1, 100, '2026-12-15')",
        [salaryCategoryId],
      ),
    ).rejects.toThrow(/check constraint/)
  })
})

describe('smenalar', () => {
  let shiftId = ''

  it('xodim oʻz smenasini ochadi, ikkinchisini ocha olmaydi', async () => {
    const opened = await queryAs<{ id: string }>(
      db,
      users.operator,
      "insert into public.shifts (employee_id, status, opened_at) values ($1, 'open', now()) returning id",
      [operatorEmployeeId],
    )
    shiftId = opened.rows[0]?.id ?? ''
    expect(shiftId).not.toBe('')

    await expect(
      queryAs(
        db,
        users.operator,
        "insert into public.shifts (employee_id, status, opened_at) values ($1, 'open', now())",
        [operatorEmployeeId],
      ),
    ).rejects.toThrow(/shifts_one_open_per_employee/)
  })

  it('xodim boshqa birovning smenasini ocha olmaydi', async () => {
    await expect(
      queryAs(
        db,
        users.operator,
        "insert into public.shifts (employee_id, status, opened_at) values ($1, 'open', now())",
        [otherEmployeeId],
      ),
    ).rejects.toThrow(/row-level security/)
  })

  it('holat va vaqt mos kelmasa qabul qilinmaydi', async () => {
    await expect(
      queryAs(db, users.operator, "update public.shifts set status = 'closed' where id = $1", [
        shiftId,
      ]),
    ).rejects.toThrow(/shifts_status_times/)
  })

  it('xodim smenasini yopadi, yopilgandan keyin oʻzgartira olmaydi', async () => {
    const closed = await queryAs<{ status: string }>(
      db,
      users.operator,
      "update public.shifts set status = 'closed', closed_at = now() where id = $1 returning status",
      [shiftId],
    )
    expect(closed.rows).toEqual([{ status: 'closed' }])

    const reopened = await queryAs(
      db,
      users.operator,
      "update public.shifts set status = 'open', closed_at = null where id = $1 returning id",
      [shiftId],
    )
    expect(reopened.rows).toHaveLength(0)
  })
})

describe('kamera hodisalari', () => {
  it('operator hodisa qoʻshadi (raqam tozalanadi), kassir kamera maʼlumotini koʻrmaydi', async () => {
    const event = await queryAs<{ detected_plate: string; status: string }>(
      db,
      users.operator,
      `insert into public.camera_events (camera_name, event_type, source, detected_plate)
       values ('Kirish kamerasi', 'vehicle_arrival', 'manual', '01-b-777-aa')
       returning detected_plate, status`,
    )
    expect(event.rows).toEqual([{ detected_plate: '01B777AA', status: 'new' }])

    const byCashier = await queryAs(db, users.cashier, 'select id from public.camera_events')
    expect(byCashier.rows).toHaveLength(0)
  })
})

describe('shoxobcha sozlamalari', () => {
  it('faqat admin oʻzgartiradi; bitta qatordan ortiq boʻlmaydi', async () => {
    const byManager = await queryAs(
      db,
      users.manager,
      "update public.station_settings set station_name = 'Buzildi' returning id",
    )
    expect(byManager.rows).toHaveLength(0)

    const byAdmin = await queryAs<{ station_name: string }>(
      db,
      users.admin,
      "update public.station_settings set station_name = 'Navoiy AGZS', tax_id = '123456789' returning station_name",
    )
    expect(byAdmin.rows).toEqual([{ station_name: 'Navoiy AGZS' }])

    await expect(
      queryAs(db, users.admin, "update public.station_settings set tax_id = '12AB'"),
    ).rejects.toThrow(/check constraint/)
    await expect(
      queryAs(
        db,
        users.admin,
        "insert into public.station_settings (station_name) values ('Ikkinchi')",
      ),
    ).rejects.toThrow(/permission denied/)
  })
})

describe('audit jurnali', () => {
  it('har bir oʻzgarish kim tomonidan qilingani bilan yoziladi', async () => {
    const logs = await db.query<{ action: string; actor_id: string; actor_role: string }>(
      `select action, actor_id, actor_role from public.audit_logs
       where table_name = 'vehicles' order by id`,
    )
    expect(logs.rows).toEqual([
      { action: 'insert', actor_id: users.operator, actor_role: 'operator' },
      { action: 'update', actor_id: users.admin, actor_role: 'admin' },
    ])
  })

  it('hech narsa oʻzgarmagan yangilash yozilmaydi', async () => {
    const before = await db.query<{ n: number }>('select count(*)::int as n from public.audit_logs')
    await queryAs(db, users.admin, 'update public.station_settings set station_name = station_name')
    const after = await db.query<{ n: number }>('select count(*)::int as n from public.audit_logs')
    expect(after.rows[0]?.n).toBe(before.rows[0]?.n)
  })

  it('jurnalni faqat admin oʻqiydi; hech kim yoza yoki oʻchira olmaydi', async () => {
    const byOperator = await queryAs(db, users.operator, 'select id from public.audit_logs')
    expect(byOperator.rows).toHaveLength(0)

    const byAdmin = await queryAs(db, users.admin, 'select id from public.audit_logs')
    expect(byAdmin.rows.length).toBeGreaterThan(0)

    await expect(
      queryAs(
        db,
        users.admin,
        "insert into public.audit_logs (action, table_name) values ('delete', 'vehicles')",
      ),
    ).rejects.toThrow(/permission denied/)
    await expect(queryAs(db, users.admin, 'delete from public.audit_logs')).rejects.toThrow(
      /permission denied/,
    )
  })

  it('TRUNCATE (jadvalni butunlay tozalash) taqiqlangan', async () => {
    await expect(queryAs(db, users.admin, 'truncate data.vehicles')).rejects.toThrow(
      /permission denied/,
    )
    // public'dagi ko'rinishni esa umuman tozalab bo'lmaydi
    await expect(queryAs(db, users.admin, 'truncate public.vehicles')).rejects.toThrow(
      /not a table/,
    )
  })
})
