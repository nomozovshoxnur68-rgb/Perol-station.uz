// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { openTestDb, pgClient, session } from '@/test/pgClient'
import {
  creditCancel,
  creditPay,
  creditSell,
  deleteCreditClient,
  deleteFault,
  deleteTask,
  fetchCreditHistory,
  fetchCreditPanel,
  fetchFaults,
  fetchModesPanel,
  fetchMyWork,
  fetchStationLive,
  fetchTasksPanel,
  markTask,
  moveFault,
  saveCreditClient,
  saveFault,
  saveTask,
  setWorkMode,
} from './api'

/**
 * "Mening ishim", vazifalar, nasiya, nosozliklar va avtomatika sahifalarining so'rovlari
 * haqiqiy baza sxemasiga mosligini tekshiradi. Qoidalarning o'zi — supabase/tests/ish_tartibi.test.ts.
 */

vi.mock('@/lib/api-client', async (original) => ({
  ...(await original<object>()),
  requireClient: () => pgClient,
}))

const users = { admin: '', owner: '', cashier: '' }
let pump = ''
let gas = ''
let today = ''

beforeAll(async () => {
  const { db, createUser } = await openTestDb()
  users.admin = await createUser('admin@example.com', 'Admin')
  for (const [key, role] of [
    ['owner', 'owner'],
    ['cashier', 'cashier'],
  ] as const) {
    users[key] = await createUser(`${role}@example.com`, role)
    await db.query(
      'update public.profiles set role = $2::public.app_role, is_active = true where id = $1',
      [users[key], role],
    )
  }
  const value = async (sql: string, params: unknown[] = []) =>
    String((await db.query(sql, params)).rows[0]?.v)
  today = await value('select private.tashkent_date(now())::text as v')
  gas = await value(
    `insert into public.fuel_categories (name_uz, name_ru, kind, unit, price_per_unit)
     values ('Metan', 'Метан', 'methane', 'm3', 4000) returning id as v`,
  )
  pump = await value(
    `insert into public.pumps (name, fuel_category_id, has_meter, initial_meter)
     values ('1-kolonka', $1, true, 1000) returning id as v`,
    [gas],
  )
  await value(
    `insert into public.fuel_tanks (name, fuel_category_id, shape, capacity)
     values ('A rezervuar', $1, 'horizontal', 10000) returning id as v`,
    [gas],
  )
}, 300_000)

afterAll(async () => {
  await session.db?.close()
})

describe('ish sahifalari ↔ baza', () => {
  it('mening ishim va jonli zapravka', async () => {
    session.actor = users.owner
    const work = await fetchMyWork()
    expect(work.day).toBe(today)
    expect(work.checks.faults).toMatchObject({ count: 0, done: true })
    expect(work.modes.day_close).toBe('auto')
    expect(work.setup).not.toBeNull()
    expect(work.setup?.pumps).toBe(1)

    const live = await fetchStationLive()
    expect(live.pumps).toEqual([
      expect.objectContaining({ id: pump, name: '1-kolonka', fuelId: gas, state: 'manual' }),
    ])
    expect(live.tanks).toHaveLength(1)
    expect(live.fuels[0]).toMatchObject({ id: gas, price: 4000, unit: 'm3' })

    // Kassirga sozlash ro'yxati chiqmaydi
    session.actor = users.cashier
    expect((await fetchMyWork()).setup).toBeNull()
  })

  it('vazifa: berish, belgilash, o‘chirish', async () => {
    session.actor = users.owner
    await saveTask({
      id: null,
      title: 'Hovlini supurish',
      note: null,
      role: 'cashier',
      profileId: null,
      repeat: 'day',
      weekDay: null,
      dueOn: today,
      urgent: true,
      isActive: true,
    })
    const panel = await fetchTasksPanel()
    const task = panel.tasks.find((item) => item.title === 'Hovlini supurish')
    expect(task).toMatchObject({ role: 'cashier', urgent: true, dueToday: true, doneAt: null })
    expect(panel.people.map((person) => person.role)).toContain('cashier')

    session.actor = users.cashier
    const mine = await fetchMyWork()
    expect(mine.tasks.map((item) => item.id)).toContain(task?.id)
    await markTask({ id: task?.id ?? '', done: true })
    expect((await fetchMyWork()).tasks.find((item) => item.id === task?.id)?.doneAt).not.toBeNull()

    session.actor = users.owner
    await deleteTask(task?.id ?? '')
    expect((await fetchTasksPanel()).tasks).toHaveLength(0)
  })

  it('nasiya: mijoz, berish, to‘lash, bekor qilish', async () => {
    session.actor = users.owner
    await saveCreditClient({
      id: null,
      name: 'Yoʻlchi MChJ',
      kind: 'company',
      phone: '+998901234567',
      taxId: '123456789',
      plates: '01A123BC',
      creditLimit: 1_000_000,
      dueDays: 15,
      note: null,
      isActive: true,
    })
    let panel = await fetchCreditPanel()
    const client = panel.clients[0]
    expect(client).toMatchObject({ name: 'Yoʻlchi MChJ', creditLimit: 1_000_000, dueDays: 15 })
    expect(panel.fuels[0]).toMatchObject({ id: gas, price: 4000 })

    session.actor = users.cashier
    await creditSell({
      clientId: client?.id ?? '',
      fuelId: gas,
      quantity: 50,
      amount: null,
      plate: '01A123BC',
      note: null,
      force: false,
    })
    await expect(
      creditSell({
        clientId: client?.id ?? '',
        fuelId: gas,
        quantity: 500,
        amount: null,
        plate: null,
        note: null,
        force: false,
      }),
    ).rejects.toMatchObject({ code: 'creditLimit' })
    await creditPay({
      clientId: client?.id ?? '',
      amount: 50_000,
      method: 'cash',
      kind: null,
      note: null,
    })
    panel = await fetchCreditPanel()
    expect(panel.clients[0]).toMatchObject({ taken: 200_000, paid: 50_000, balance: 150_000 })
    // Kassir kunlik jamini ko'rmaydi (faqat o'z yozuvlari) — rahbar ko'radi
    expect(panel.givenToday).toBeNull()
    session.actor = users.owner
    expect((await fetchCreditPanel()).givenToday).toBe(200_000)
    session.actor = users.cashier

    const history = await fetchCreditHistory(client?.id ?? '')
    expect(history.map((entry) => entry.type).sort()).toEqual(['payment', 'sale'])
    const sale = history.find((entry) => entry.type === 'sale')
    expect(sale).toMatchObject({
      amount: 200_000,
      quantity: 50,
      unitPrice: 4000,
      plate: '01A123BC',
    })

    session.actor = users.owner
    await creditCancel({ id: sale?.id ?? '', reason: 'Xato yozilgan' })
    expect((await fetchCreditPanel()).clients[0]?.balance).toBe(-50_000)
    // Yozuvi bor mijoz o'chmaydi — to'xtatiladi
    await expect(deleteCreditClient(client?.id ?? '')).rejects.toBeTruthy()
  })

  it('nosozlik: yozish, ishga olish, tuzatish va xarajat', async () => {
    session.actor = users.cashier
    await saveFault({
      id: null,
      title: 'Shlang yorilgan',
      note: null,
      equipment: 'pump',
      pumpId: pump,
      tankId: null,
      priority: 'stop',
    })
    let panel = await fetchFaults()
    const fault = panel.faults[0]
    expect(fault).toMatchObject({ pump: '1-kolonka', status: 'open', priority: 'stop' })
    expect(panel.pumps).toEqual([{ id: pump, name: '1-kolonka' }])
    expect((await fetchStationLive()).pumps[0]?.state).toBe('fault')

    session.actor = users.owner
    await moveFault({
      id: fault?.id ?? '',
      status: 'work',
      result: null,
      cost: null,
      method: 'cash',
    })
    await moveFault({
      id: fault?.id ?? '',
      status: 'done',
      result: 'Shlang almashtirildi',
      cost: 120_000,
      method: 'cash',
    })
    panel = await fetchFaults()
    expect(panel.faults[0]).toMatchObject({
      status: 'done',
      result: 'Shlang almashtirildi',
      cost: 120_000,
      inExpenses: true,
    })
    await deleteFault(fault?.id ?? '')
    expect((await fetchFaults()).faults).toHaveLength(0)
  })

  it('avtomatika: rejimlar va qurilmalar', async () => {
    session.actor = users.owner
    let panel = await fetchModesPanel()
    expect(panel.canEdit).toBe(true)
    expect(panel.areas.pump_sales.mode).toBe('manual')
    expect(panel.devices.pumps).toMatchObject({ total: 1, linked: 0 })
    await setWorkMode({ area: 'pump_sales', mode: 'auto' })
    panel = await fetchModesPanel()
    expect(panel.areas.pump_sales.mode).toBe('auto')
    expect(panel.areas.pump_sales.since).not.toBeNull()

    session.actor = users.cashier
    expect((await fetchModesPanel()).canEdit).toBe(false)
    await expect(setWorkMode({ area: 'terminal', mode: 'auto' })).rejects.toBeTruthy()
  })
})
