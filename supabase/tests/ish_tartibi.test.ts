import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * L-bosqich: ish tartibi, vazifalar, nasiya, nosozliklar, avtomatik rejimlar, jonli zapravka.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

type Json = Record<string, unknown>
interface Work {
  employee: Json | null
  shift: Json | null
  checks: Record<string, Json & { done?: boolean; count?: number }>
  tasks: (Json & { id: string; title: string; done_at: string | null })[]
  modes: Record<string, string>
  setup: Json | null
}
interface Client extends Json {
  id: string
  name: string
  balance: number
  overdue: number
  credit_limit: number | null
}

let db: PGlite
const users = { admin: '', owner: '', manager: '', cashier: '', operator: '', accountant: '' }
let today = ''
let gas = ''
let pump = ''
let tank = ''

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
const work = (actor: Actor) => one<Work>(actor, 'select public.my_work() as v')
const client = async (name: string) =>
  (await one<{ clients: Client[] }>(users.owner, 'select public.credit_panel() as v')).clients.find(
    (item) => item.name === name,
  ) as Client
const day = async () =>
  (await one<{ days: Json[] }>(users.owner, 'select public.daily_finance($1, $1) as v', [today]))
    .days

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.manager = await makeStaff('boshqaruvchi@example.com', 'manager')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  users.operator = await makeStaff('operator@example.com', 'operator')
  users.accountant = await makeStaff('buxgalter@example.com', 'accountant')
  today = await raw('select private.tashkent_date(now())::text as v')
  gas = await raw(
    `insert into public.fuel_categories (name_uz, name_ru, kind, unit, price_per_unit)
     values ('Metan', 'Метан', 'methane', 'm3', 4000) returning id as v`,
  )
  pump = await raw(
    `insert into public.pumps (name, fuel_category_id, has_meter, initial_meter)
     values ('1-kolonka', $1, true, 1000) returning id as v`,
    [gas],
  )
  tank = await raw(
    `insert into public.fuel_tanks (name, fuel_category_id, shape, capacity)
     values ('A rezervuar', $1, 'horizontal', 10000) returning id as v`,
    [gas],
  )
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('mening ishim (my_work)', () => {
  it('har rol faqat o‘z bo‘limlarining tekshiruvini oladi', async () => {
    const cashier = await work(users.cashier)
    expect(cashier.checks.opening).toEqual({ done: false })
    expect(cashier.checks.sales).toMatchObject({ done: false, count: 0 })
    expect(cashier.checks.drafts).toBeUndefined()
    expect(cashier.checks.alerts).toBeUndefined()
    expect(cashier.setup).toBeNull()

    const operator = await work(users.operator)
    expect(Object.keys(operator.checks).sort()).toEqual(
      ['faults', 'pumps', 'refills', 'sales', 'tanks', 'team'].sort(),
    )
    const owner = await work(users.owner)
    expect(owner.checks).toHaveProperty('alerts')
    expect(owner.checks).toHaveProperty('day_closed')
    expect(owner.setup).toMatchObject({ fuels: 1, no_price: 0, pumps: 1, tanks: 1, sales: 0 })
  })

  it('xodim o‘z smenasini bosh sahifadan ko‘radi', async () => {
    expect((await work(users.operator)).employee).toBeNull()
    await db.query(
      `insert into public.employees (full_name, position_key, profile_id) values ('Operator Aka', 'operator', $1)`,
      [users.operator],
    )
    const shift = await one<string>(users.operator, 'select public.shift_start() as v')
    const mine = await work(users.operator)
    expect(mine.employee).toMatchObject({ name: 'Operator Aka' })
    expect(mine.shift).toMatchObject({ id: shift, status: 'open', post: 'pumps' })
    await rows(users.operator, 'select public.shift_finish($1)', [shift])
    expect((await work(users.operator)).shift).toBeNull()
  })

  it('faol bo‘lmagan odamga javob yo‘q', async () => {
    const stranger = await createAuthUser(db, 'begona@example.com', 'Begona')
    await expect(work(stranger)).rejects.toThrow('FORBIDDEN')
    await expect(rows(stranger, 'select public.station_live()')).rejects.toThrow('FORBIDDEN')
  })
})

describe('vazifalar', () => {
  it('rahbar beradi, faqat egasi ko‘radi va belgilaydi', async () => {
    const id = await one<string>(
      users.manager,
      `insert into public.staff_tasks (title, role, repeat) values ('Hovlini supurish', 'operator', 'day') returning id as v`,
    )
    expect((await work(users.operator)).tasks.map((task) => task.title)).toEqual([
      'Hovlini supurish',
    ])
    expect((await work(users.cashier)).tasks).toEqual([])
    await expect(rows(users.cashier, 'select public.task_mark($1)', [id])).rejects.toThrow(
      'FORBIDDEN',
    )
    await rows(users.operator, 'select public.task_mark($1)', [id])
    expect((await work(users.operator)).tasks[0]?.done_at).not.toBeNull()
    await rows(users.operator, 'select public.task_mark($1, false)', [id])
    expect((await work(users.operator)).tasks[0]?.done_at).toBeNull()
    // Kassir vazifa bera olmaydi
    await expect(
      rows(users.cashier, `insert into public.staff_tasks (title) values ('Men uchun dam olish')`),
    ).rejects.toThrow()
  })

  it('bir martalik vazifa bajarilguncha turadi, keyingi kuni yo‘qoladi', async () => {
    const id = await one<string>(
      users.owner,
      `insert into public.staff_tasks (title, profile_id, due_on) values ('Chekni topshirish', $1, $2::date - 3) returning id as v`,
      [users.cashier, today],
    )
    expect((await work(users.cashier)).tasks).toHaveLength(1)
    await rows(users.cashier, 'select public.task_mark($1)', [id])
    expect((await work(users.cashier)).tasks).toHaveLength(1)
    await db.query(
      `update public.staff_task_marks set done_at = done_at - interval '1 day' where task_id = $1`,
      [id],
    )
    expect((await work(users.cashier)).tasks).toHaveLength(0)
    const panel = await one<{ tasks: Json[]; people: Json[] }>(
      users.owner,
      'select public.tasks_panel() as v',
    )
    expect(panel.tasks).toHaveLength(2)
    expect(panel.people).toHaveLength(5)
    await expect(rows(users.cashier, 'select public.tasks_panel()')).rejects.toThrow('FORBIDDEN')
  })

  it('haftalik vazifa faqat o‘z kunida chiqadi', async () => {
    const weekDay = await raw<number>('select extract(isodow from $1::date)::int as v', [today])
    const other = (weekDay % 7) + 1
    await db.query(
      `insert into public.staff_tasks (title, role, repeat, week_day) values
        ('Bugungi haftalik', 'accountant', 'week', $1), ('Boshqa kungi', 'accountant', 'week', $2)`,
      [weekDay, other],
    )
    expect((await work(users.accountant)).tasks.map((task) => task.title)).toEqual([
      'Bugungi haftalik',
    ])
  })
})

describe('nasiya', () => {
  it('limitni rahbar qo‘yadi; kassir qo‘shgan mijozga darrov nasiya berilmaydi', async () => {
    await rows(
      users.cashier,
      `insert into public.credit_clients (name, credit_limit) values ('Ali Valiyev', 99000000)`,
    )
    const added = await client('Ali Valiyev')
    expect(added.credit_limit).toBe(0)
    await expect(
      rows(users.cashier, 'select public.credit_sell($1, 50000)', [added.id]),
    ).rejects.toThrow('CREDIT_LIMIT')
    // Nasiya — pul bo'limi: limitni ega qo'yadi (menejerda endi yo'q, M bosqich)
    await rows(
      users.owner,
      'update public.credit_clients set credit_limit = 500000 where id = $1',
      [added.id],
    )
    await rows(users.cashier, 'update public.credit_clients set credit_limit = 9000000')
    expect((await client('Ali Valiyev')).credit_limit).toBe(500000)
  })

  it('narx bazadan olinadi, limitdan oshmaydi, qarz to‘g‘ri hisoblanadi', async () => {
    const { id } = await client('Ali Valiyev')
    await rows(users.cashier, 'select public.credit_sell($1, null, $2, 100)', [id, gas])
    expect((await client('Ali Valiyev')).balance).toBe(400000)
    await expect(
      rows(users.cashier, 'select public.credit_sell($1, 200000)', [id]),
    ).rejects.toThrow('CREDIT_LIMIT')
    // Kassir "majburan" ham yoza olmaydi, rahbar yoza oladi
    await expect(
      rows(users.cashier, 'select public.credit_sell($1, 200000, p_force => true)', [id]),
    ).rejects.toThrow('CREDIT_LIMIT')
    await rows(users.owner, 'select public.credit_sell($1, 200000, p_force => true)', [id])
    await rows(users.cashier, 'select public.credit_pay($1, 100000)', [id])
    expect((await client('Ali Valiyev')).balance).toBe(500000)
    // Operatorga nasiya umuman ko'rinmaydi
    await expect(rows(users.operator, 'select public.credit_panel()')).rejects.toThrow('FORBIDDEN')
    expect(await rows(users.operator, 'select * from public.credit_entries')).toEqual([])
  })

  it('yozuvni to‘g‘ridan-to‘g‘ri qo‘shib yoki o‘zgartirib bo‘lmaydi', async () => {
    const { id } = await client('Ali Valiyev')
    await expect(
      rows(
        users.owner,
        `insert into public.credit_entries (client_id, type, amount, method) values ($1, 'payment', 1, 'cash')`,
        [id],
      ),
    ).rejects.toThrow(/permission denied/)
  })

  it('kassadagi naqd: nasiya ayiriladi, qaytgani qo‘shiladi', async () => {
    const { id } = await client('Ali Valiyev')
    await db.query(
      `insert into public.cash_records (record_type, amount, recorded_at) values ('opening', 100000, now())`,
    )
    // Kunlik sotuv faqat smenada (T bosqich): rahbar ochgan smena, yozilgach yopiladi
    const employee = await raw<string>(
      `insert into public.employees (full_name, position_key, profile_id)
       values ('Kassir Opa', 'cashier', $1) returning id as v`,
      [users.cashier],
    )
    const shift = await raw<string>(
      `insert into public.shifts (employee_id, status, opened_at, open_source, post)
       values ($1, 'open', now() - interval '1 hour', 'manager', 'cashbox') returning id as v`,
      [employee],
    )
    await rows(users.cashier, 'select public.record_daily_sale($1, null, $2, 1500)', [gas, pump])
    await rows(users.cashier, 'select public.shift_finish($1)', [shift])
    const [before] = await day()
    // Savdo 2 000 000, nasiya 600 000, naqd qaytgani 100 000
    expect(before).toMatchObject({
      fuel_total: 2_000_000,
      fuel_cash: 1_400_000,
      fuel_credit: 600_000,
      credit_cash: 100_000,
    })
    const kassa = await one<Json>(users.cashier, 'select public.kassa_day() as v')
    // Ko'r sanoq: kassir kutilgan naqdni ko'rmaydi, ega ko'radi (M bosqich)
    expect(kassa).toMatchObject({ cash_expected: null, credit: { given: 600_000 } })
    const ownerKassa = await one<Json>(users.owner, 'select public.kassa_day() as v')
    // Q bosqich: kassadagi kutilgan naqd = kunlik hisobotdagi naqd oqimi (naqd qaytgan qarz ham kiradi)
    expect(ownerKassa).toMatchObject({
      cash_expected: 1_500_000,
      terminal_fuel: 0,
      credit: { given: 600_000, back_cash: 100_000 },
    })
    const report = await one<{ cash: Json }>(users.owner, 'select public.day_report() as v')
    expect(report.cash).toMatchObject({ flow: 1_500_000, expected: 1_600_000 })

    // Terminal orqali qaytarilsa: terminalga yoziladi, lekin bugungi savdo naqdi kamaymaydi
    await rows(users.cashier, `select public.credit_pay($1, 50000, 'terminal', 'humo')`, [id])
    const [after] = await day()
    expect(after).toMatchObject({
      fuel_cash: 1_400_000,
      fuel_card: 0,
      credit_card: 50_000,
      terminal_in: 50_000,
    })
    const summary = await one<{ cash: Json }>(users.owner, 'select public.dashboard_summary() as v')
    expect(summary.cash).toMatchObject({ cash: 1_500_000, card: 50_000 })
  })

  it('bekor qilish: sabab shart, terminal to‘lovi ham o‘chadi', async () => {
    const entry = await raw<string>(
      `select id as v from public.credit_entries where method = 'terminal'`,
    )
    await expect(
      rows(users.cashier, `select public.credit_cancel($1, 'adashdim')`, [entry]),
    ).rejects.toThrow('FORBIDDEN')
    await expect(rows(users.owner, `select public.credit_cancel($1, '')`, [entry])).rejects.toThrow(
      'REASON_REQUIRED',
    )
    await rows(users.owner, `select public.credit_cancel($1, 'ikki marta yozilgan')`, [entry])
    expect(await raw('select count(*)::int as v from public.terminal_payments')).toBe(0)
    expect((await day())[0]).toMatchObject({ credit_card: 0, terminal_in: 0 })
  })

  it('muddati o‘tgan qarz: to‘lov eng eskisini yopadi', async () => {
    const id = await raw<string>(
      `insert into public.credit_clients (name, kind, tax_id) values ('Yoʻlchi MChJ', 'company', '123456789') returning id as v`,
    )
    await db.query(
      `insert into public.credit_entries (client_id, type, amount, due_on, happened_at) values
        ($1, 'sale', 300000, $2::date - 40, now() - interval '70 days'),
        ($1, 'sale', 200000, $2::date - 10, now() - interval '40 days'),
        ($1, 'sale', 100000, $2::date + 20, now() - interval '10 days')`,
      [id, today],
    )
    expect(await client('Yoʻlchi MChJ')).toMatchObject({ balance: 600000, overdue: 500000 })
    await rows(users.accountant, `select public.credit_pay($1, 350000, 'transfer')`, [id])
    expect(await client('Yoʻlchi MChJ')).toMatchObject({ balance: 250000, overdue: 150000 })
    await db.query('select private.ai_run_checks()')
    const alert = await raw<Json>(
      `select params || jsonb_build_object('severity', severity) as v from public.ai_alerts where key = 'credit_overdue'`,
    )
    expect(alert).toEqual({ count: 1, amount: 150000, days: 10, severity: 'warn' })
    // Ortiqcha to'lov — oldindan to'lov
    await rows(users.accountant, `select public.credit_pay($1, 300000, 'transfer')`, [id])
    expect(await client('Yoʻlchi MChJ')).toMatchObject({ balance: -50000, overdue: 0 })
  })
})

describe('nosozliklar', () => {
  let fault = ''

  it('operator xabar beradi, kolonka 3D zapravkada "nosoz" bo‘ladi', async () => {
    fault = await one<string>(
      users.operator,
      `insert into public.faults (title, pump_id, priority) values ('Shlang yorilgan', $1, 'stop') returning id as v`,
      [pump],
    )
    const live = await one<{ pumps: Json[]; tanks: Json[] }>(
      users.operator,
      'select public.station_live() as v',
    )
    expect(live.pumps[0]).toMatchObject({ name: '1-kolonka', state: 'fault' })
    expect(live.tanks[0]).toMatchObject({ name: 'A rezervuar', percent: null })
    expect((await work(users.cashier)).checks.faults).toMatchObject({ count: 1, stop: 1 })
    // Holatni jadvaldan o'zgartirib bo'lmaydi
    await expect(
      rows(users.operator, `update public.faults set status = 'done' where id = $1`, [fault]),
    ).rejects.toThrow(/permission denied/)
    await rows(
      users.operator,
      `update public.faults set note = 'Yangi shlang kerak' where id = $1`,
      [fault],
    )
  })

  it('tuzatilganda xarajat bir marta "Taʼmirlash"ga yoziladi', async () => {
    await expect(
      rows(users.cashier, `select public.fault_move($1, 'done')`, [fault]),
    ).rejects.toThrow('FORBIDDEN')
    await rows(users.manager, `select public.fault_move($1, 'work')`, [fault])
    await rows(users.manager, `select public.fault_move($1, 'done', 'Almashtirildi', 350000)`, [
      fault,
    ])
    await rows(users.manager, `select public.fault_move($1, 'done', 'Almashtirildi', 350000)`, [
      fault,
    ])
    const expenses = await rows(
      users.owner,
      `select e.amount::int as amount, c.code from public.expenses e join public.finance_categories c on c.id = e.category_id`,
    )
    expect(expenses).toEqual([{ amount: 350000, code: 'maintenance' }])
    const panel = await one<{ faults: Json[] }>(users.manager, 'select public.faults_panel() as v')
    expect(panel.faults[0]).toMatchObject({
      status: 'done',
      result: 'Almashtirildi',
      in_expenses: true,
    })
    const live = await one<{ pumps: Json[] }>(users.operator, 'select public.station_live() as v')
    expect(live.pumps[0]).toMatchObject({ state: 'manual' })
  })
})

describe('avtomatik va qo‘lda rejimlar', () => {
  const setMode = (actor: Actor, area: string, mode: string) =>
    rows(actor, 'select public.work_mode_set($1, $2)', [area, mode])
  const deviceSales = () =>
    db
      .query<Json>(
        `select quantity::float as quantity, amount::float as amount, meter_start::float as meter_start,
          meter_end::float as meter_end from public.fuel_transactions where source = 'device' order by sold_at`,
      )
      .then((result) => result.rows)

  it('rejimni faqat ega va admin o‘zgartiradi', async () => {
    await expect(setMode(users.manager, 'pump_sales', 'auto')).rejects.toThrow('FORBIDDEN')
    await expect(setMode(users.owner, 'boshqa', 'auto')).rejects.toThrow()
    expect((await work(users.cashier)).modes).toEqual({
      pump_sales: 'manual',
      terminal: 'manual',
      shift_close: 'manual',
      day_close: 'auto',
    })
  })

  it('kolonka savdosi qurilmadan yoziladi, ikki marta hisoblanmaydi', async () => {
    const key = await one<string>(users.admin, 'select public.pump_key_issue($1) as v', [pump])
    const send = (meter: number) =>
      rows('anon', 'select public.pump_ingest($1, $2)', [key, JSON.stringify([{ meter }])])
    await send(1600)
    await db.query('select private.ai_run_checks()')
    expect(await deviceSales()).toEqual([])

    await setMode(users.owner, 'pump_sales', 'auto')
    await send(1620)
    // Kassir hozirgina yozgan — bir soat o'tmaguncha kutadi
    await db.query(`update public.fuel_transactions set sold_at = sold_at - interval '2 hours'`)
    await db.query('select private.ai_run_checks()')
    await db.query('select private.ai_run_checks()')
    // Kassir 1500 da qoldirgan edi: 1500 → 1620
    expect(await deviceSales()).toEqual([
      { quantity: 120, amount: 480000, meter_start: 1500, meter_end: 1620 },
    ])
    const kassa = await one<{ entries: Json[] }>(users.cashier, 'select public.kassa_day() as v')
    expect(kassa.entries.map((entry) => entry.source)).toContain('device')
  })

  it('terminal: qurilma yuborgan to‘lov o‘zi yoziladi, eski to‘lov yozilmaydi', async () => {
    await setMode(users.owner, 'terminal', 'auto')
    await db.query(
      `insert into public.terminal_transactions (origin, kind, direction, amount, occurred_at, dedup_key) values
        ('device', 'uzcard', 'in', 70000, now() + interval '1 second', 'a1'),
        ('device', 'uzcard', 'in', 60000, now() - interval '1 day', 'a2'),
        ('bank_file', 'uzcard', 'in', 50000, now() + interval '1 second', 'a3'),
        ('device', 'uzcard', 'out', 20000, now() + interval '2 seconds', 'a4')`,
    )
    expect(
      await rows(
        users.cashier,
        'select amount::int as amount, is_refund from public.terminal_payments order by paid_at',
      ),
    ).toEqual([
      { amount: 70000, is_refund: false },
      { amount: 20000, is_refund: true },
    ])
    await setMode(users.owner, 'terminal', 'manual')
  })

  it('vaqti o‘tgan smena rejadagi vaqt bilan yopiladi', async () => {
    await db.query(
      `insert into public.shifts (employee_id, status, opened_at, scheduled_start, scheduled_end)
       select id, 'open', now() - interval '10 hours', now() - interval '10 hours', now() - interval '1 hour'
       from public.employees limit 1`,
    )
    await db.query('select private.ai_run_checks()')
    expect(await raw(`select count(*)::int as v from public.shifts where status = 'open'`)).toBe(1)
    await setMode(users.admin, 'shift_close', 'auto')
    await db.query('select private.ai_run_checks()')
    expect(
      await raw(
        `select bool_and(status = 'closed' and closed_at = scheduled_end) as v from public.shifts where scheduled_end is not null`,
      ),
    ).toBe(true)
  })

  it('kunni yopish va yoqilg‘i qabuli rejimi', async () => {
    expect(await raw('select private.close_day_all($1::date - 1) as v', [today])).toBe(1)
    await setMode(users.owner, 'day_close', 'manual')
    expect(await raw('select private.close_day_all($1::date - 1) as v', [today])).toBe(0)
    await setMode(users.owner, 'refills', 'auto')
    expect(
      await raw('select auto_delivery as v from public.fuel_tanks where id = $1', [tank]),
    ).toBe(true)
    const panel = await one<{ can_edit: boolean; areas: Record<string, Json>; devices: Json }>(
      users.manager,
      'select public.work_modes_panel() as v',
    )
    expect(panel.can_edit).toBe(false)
    expect(panel.areas.refills).toEqual({ mode: 'auto', total: 1, auto: 1 })
    expect(panel.areas.pump_sales).toMatchObject({ mode: 'auto', last_count: 1 })
    expect(panel.devices).toMatchObject({ pumps: { total: 1, linked: 1, live: 1 } })
  })
})

describe('boshqa zapravka', () => {
  it('nasiya, vazifa va nosozliklar aralashmaydi', async () => {
    const branch = await raw<string>(
      `insert into public.branches (name_uz, station_id) select 'Ikkinchi shoxobcha', station_id from public.branches limit 1 returning id as v`,
    )
    await rows(users.admin, 'select public.select_branch($1)', [branch])
    const panel = await one<{ clients: Json[] }>(users.admin, 'select public.credit_panel() as v')
    expect(panel.clients).toEqual([])
    expect(
      (await one<{ faults: Json[] }>(users.admin, 'select public.faults_panel() as v')).faults,
    ).toEqual([])
    expect(
      (await one<{ tasks: Json[] }>(users.admin, 'select public.tasks_panel() as v')).tasks,
    ).toEqual([])
    expect((await work(users.admin)).modes.pump_sales).toBe('manual')
    const foreign = await raw<string>('select id as v from data.credit_clients limit 1')
    await expect(
      rows(users.admin, 'select public.credit_sell($1, 1000)', [foreign]),
    ).rejects.toThrow('NOT_FOUND')
  })
})
