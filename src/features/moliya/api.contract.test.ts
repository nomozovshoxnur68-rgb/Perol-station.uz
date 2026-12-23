// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  addPayItem,
  addRate,
  addWorkNote,
  cancelShift,
  deleteEmployee,
  deletePayItem,
  deletePayment,
  deleteRate,
  deleteShift,
  deleteTemplate,
  deleteWorkLog,
  fetchAccounts,
  fetchCameraWatch,
  fetchEmployees,
  fetchPayChecks,
  fetchPayroll,
  fetchPhotos,
  fetchRates,
  saveBudget,
  fetchShiftBoard,
  fetchShiftReport,
  fetchTabel,
  fetchWorkLogs,
  finishShift,
  fixAttendance,
  paySalary,
  planShifts,
  saveCameraWatch,
  saveEmployee,
  saveTemplate,
  startShift,
  updateShift,
} from '@/features/jamoa/api'
import type { EmployeeInput } from '@/features/jamoa/types'
import { closeDay } from '@/features/finance/api'
import { fetchKassaDay, recordDailySale, unlockDailySale } from '@/features/panels/api'
import { getTashkentDayRange, monthStartKey, toDateKey } from '@/lib/dates'
import { voidRecord } from '@/lib/void'
import { openTestDb, pgClient, session } from '@/test/pgClient'
import {
  addCash,
  deleteCash,
  deleteMoney,
  deleteRule,
  deleteService,
  fetchDayReport,
  fetchExpenseReceipt,
  fetchMoney,
  fetchMoneyPanel,
  resolveDraft,
  saveMoney,
  saveRule,
  saveService,
  saveSourceCategory,
  sellService,
} from './api'

/**
 * Xodimlar, smenalar, kirimlar, xarajatlar va kunlik hisobot sahifalarining so'rovlari haqiqiy
 * baza sxemasiga mosligini tekshiradi (src/test/pgClient.ts). Qoidalarning o'zi —
 * supabase/tests/jamoa.test.ts va moliya.test.ts da.
 */

vi.mock('@/lib/api-client', async (original) => ({
  ...(await original<object>()),
  requireClient: () => pgClient,
}))

const PHOTO = `data:image/png;base64,${'iVBORw0KGgo'.padEnd(200, 'A')}`
const HOUR = 3_600_000
const today = toDateKey(new Date())
const month = monthStartKey(new Date())
const at = (ms: number) => new Date(Date.now() + ms).toISOString()
/** Bugun, biroz oldin (yarim tundan keyin ham kechaga o'tib ketmaydi) */
const earlier = (ms: number) => {
  const { start } = getTashkentDayRange(new Date())
  return at(-ms) > start ? at(-ms) : start
}

let admin = ''
let cashier = ''
let cameraId = ''
let sourceId = ''
const category = { income: '', expense: '' }

beforeAll(async () => {
  const { db, createUser } = await openTestDb()
  admin = await createUser('admin@example.com', 'Admin')
  cashier = await createUser('kassir@example.com', 'Kassir')
  await db.query("update public.profiles set role = 'cashier', is_active = true where id = $1", [
    cashier,
  ])
  const id = async (sql: string) => String((await db.query(sql)).rows[0]?.id)
  cameraId = await id("insert into public.cameras (name) values ('Kassa kamerasi') returning id")
  sourceId = await id(
    "insert into public.terminal_sources (name, default_kind) values ('Moyka', 'uzcard') returning id",
  )
  for (const type of ['income', 'expense'] as const) {
    category[type] = await id(
      `select id from public.finance_categories where type = '${type}' and is_active order by sort_order limit 1`,
    )
  }
}, 300_000)

afterAll(async () => {
  await session.db?.close()
})

const employee = (profileId: string | null): EmployeeInput => ({
  id: null,
  card: {
    fullName: 'Sinov Xodim',
    position: 'cashier',
    jobTitle: 'Katta kassir',
    phone: '+998901234567',
    profileId,
    hiredOn: '2024-03-01',
    leftOn: null,
    cameraNoticeOn: '2024-03-01',
    isActive: true,
    notes: 'Izoh',
  },
  personal: {
    birthDate: '1990-12-10',
    docType: 'id_card',
    docNumber: 'AD1234567',
    docIssuedOn: '2022-01-01',
    docExpiresOn: '2099-01-01',
    docIssuedBy: 'IIV',
    pinfl: '31012900123456',
    address: 'Toshkent',
    emergencyName: 'Yaqin odam',
    emergencyPhone: '+998901112233',
  },
  photo: PHOTO,
  rate: {
    startsOn: month,
    kind: 'month',
    amount: 3_000_000,
    salesPercent: 1,
    overtimeRate: 0,
    workDays: 26,
    note: null,
  },
})

describe('xodimlar va smenalar sahifalari ↔ baza', () => {
  it('karta, rasm, stavka, mukofot va oylik', async () => {
    session.actor = admin
    const input = employee(cashier)
    await saveEmployee(input)
    const [saved] = await fetchEmployees()
    expect(saved).toEqual({ id: saved?.id, ...input.card, personal: input.personal })
    const id = saved?.id ?? ''
    expect(await fetchPhotos()).toEqual({ [id]: PHOTO })
    expect((await fetchAccounts(null)).map((item) => item.id)).toContain(cashier)

    // Faqat telefon o'zgardi — hujjat, rasm va stavka joyida qoladi
    await saveEmployee({
      id,
      card: { ...input.card, phone: '+998907654321' },
      personal: null,
      photo: undefined,
      rate: null,
    })
    expect((await fetchEmployees())[0]).toMatchObject({
      phone: '+998907654321',
      personal: { docNumber: 'AD1234567' },
    })
    expect(await fetchPhotos()).toHaveProperty(id)

    await addRate(id, {
      startsOn: '2099-01-01',
      kind: 'hour',
      amount: 20_000,
      salesPercent: 0,
      overtimeRate: 5_000,
      workDays: null,
      note: 'Keyin',
    })
    const rates = await fetchRates(id)
    expect(rates.map((rate) => [rate.startsOn, rate.kind, rate.amount, rate.workDays])).toEqual([
      ['2099-01-01', 'hour', 20_000, null],
      [month, 'month', 3_000_000, 26],
    ])

    // Oylikka ajratilgan pul: saqlanadi, keyin 0 bilan olib tashlanadi
    await saveBudget({ month, amount: 12_000_000, note: 'Reja' })
    expect((await fetchPayroll(month)).budget).toMatchObject({ amount: 12_000_000, note: 'Reja' })
    await saveBudget({ month, amount: 0, note: null })
    expect((await fetchPayroll(month)).budget).toBeNull()
    await deleteRate(rates[0]?.id ?? '')

    await addPayItem({ employeeId: id, month, kind: 'bonus', amount: 200_000, note: 'Yaxshi ish' })
    await paySalary({ employeeId: id, month, amount: 100_000, method: 'cash', note: null })
    const payroll = await fetchPayroll(month)
    expect(payroll).toMatchObject({ month, today, all: true })
    expect(payroll.rows[0]).toMatchObject({
      employeeId: id,
      rate: { kind: 'month', amount: 3_000_000, salesPercent: 1 },
      baseFull: 3_000_000,
      bonus: 200_000,
      paid: 100_000,
      items: [{ kind: 'bonus', amount: 200_000, note: 'Yaxshi ish' }],
      payments: [{ amount: 100_000, method: 'cash' }],
    })

    // Oylik xarajatlar ro'yxatiga o'zi tushadi
    expect((await fetchMoney('expense', today, today))[0]).toMatchObject({
      source: 'payroll',
      amount: 100_000,
      employee: 'Sinov Xodim',
    })
    await deletePayment(payroll.rows[0]?.payments[0]?.id ?? '', 'Xato toʻlov')
    await deletePayItem(payroll.rows[0]?.items[0]?.id ?? '')
    expect((await fetchPayroll(month)).rows[0]).toMatchObject({ paid: 0, bonus: 0 })

    // Xodimning o'zi faqat o'zinikini ko'radi
    session.actor = cashier
    const mine = await fetchPayroll(month)
    expect(mine.all).toBe(false)
    expect(mine.rows).toMatchObject([{ mine: true }])
  }, 120_000)

  it('jadval, ish vaqti, ish jurnali va kamera', async () => {
    session.actor = admin
    const id = (await fetchEmployees())[0]?.id ?? ''
    await saveTemplate(null, {
      name: 'Sinov smenasi',
      startsAt: '09:00',
      endsAt: '18:00',
      colorSlot: 3,
      sortOrder: 50,
      isActive: true,
    })
    const find = async () =>
      (await fetchShiftBoard(today, today)).templates.find((item) =>
        item.name.startsWith('Sinov smenasi'),
      )
    const template = await find()
    expect(template).toMatchObject({ startsAt: '09:00', endsAt: '18:00', colorSlot: 3 })
    const { id: templateId = '', ...rest } = template ?? {}
    await saveTemplate(templateId, { ...(rest as typeof template & object), endsAt: '19:00' })
    expect(await find()).toMatchObject({ endsAt: '19:00' })

    const far = { start: at(48 * HOUR), end: at(57 * HOUR) }
    const item = { employeeId: id, templateId, post: null, ...far }
    expect(await planShifts([item, item])).toEqual({ added: 1, skipped: 1 })
    const days = [today, toDateKey(new Date(Date.now() + 72 * HOUR))] as const
    const planned = (await fetchShiftBoard(...days)).shifts[0]
    expect(planned).toMatchObject({ employeeId: id, state: 'planned', post: 'cashbox', templateId })
    await cancelShift(planned?.id ?? '')
    await deleteShift(planned?.id ?? '')
    await deleteTemplate(templateId)

    await saveCameraWatch({ id: cameraId, post: 'cashbox', every: 5 })
    expect(await fetchCameraWatch()).toEqual([
      { id: cameraId, name: 'Kassa kamerasi', post: 'cashbox', every: 5, isActive: true },
    ])

    // Kassir smenani o'zi boshlaydi va nima qilganini yozadi
    session.actor = cashier
    await startShift({ employeeId: null, post: null })
    const board = await fetchShiftBoard(today, today)
    const shiftId = board.me?.openShift ?? ''
    expect(board.me).toMatchObject({ id, position: 'cashier' })
    expect(board.shifts).toMatchObject([{ id: shiftId, mine: true, state: 'now', post: 'cashbox' }])
    await addWorkNote({ shiftId, text: 'Kassa tozalandi', activity: 'cleaning' })
    const [note] = await fetchWorkLogs({ shiftId })
    expect(note).toMatchObject({
      shiftId,
      source: 'manual',
      activity: 'cleaning',
      note: { uz: 'Kassa tozalandi', ru: 'Kassa tozalandi' },
    })
    expect(await fetchShiftReport(shiftId)).toBeNull()
    await finishShift({ id: shiftId, note: 'Tinch oʻtdi' })

    session.actor = admin
    expect((await fetchShiftBoard(today, today)).cameras).toMatchObject([
      { id: cameraId, post: 'cashbox', every: 5, connected: false },
    ])
    await updateShift(shiftId, {
      post: 'office',
      scheduledStart: null,
      scheduledEnd: null,
      notes: 'Tuzatildi',
    })
    // Kelish-ketish vaqti — faqat sabab bilan
    await fixAttendance({
      shiftId,
      employeeId: null,
      openedAt: at(-2 * HOUR),
      closedAt: at(-HOUR),
      breakMinutes: 10,
      reason: 'Kartani unutgan',
    })
    expect(
      (await fetchShiftBoard(today, today)).shifts.find((shift) => shift.id === shiftId),
    ).toMatchObject({ breakMinutes: 10, openSource: 'manager', fixReason: 'Kartani unutgan' })
    expect((await fetchTabel(month)).rows.length).toBeGreaterThan(0)
    expect((await fetchPayChecks(month)).items.some((item) => item.kind === 'fixed')).toBe(true)
    const report = { uz: { title: 'Smena', summary: 'Tinch', done: ['Tozalash'], attention: [] } }
    await session.db?.query(
      'insert into data.shift_reports (shift_id, branch_id, content) select id, branch_id, $2 from data.shifts where id = $1',
      [shiftId, JSON.stringify({ ...report, ru: report.uz })],
    )
    expect(await fetchShiftReport(shiftId)).toMatchObject(report)
    expect(await fetchWorkLogs({ start: at(-HOUR), end: at(HOUR) })).toHaveLength(1)
    await deleteWorkLog(note?.id ?? '')
    await deleteShift(shiftId)
  }, 120_000)
})

describe('kirim, xarajat va kunlik hisobot sahifalari ↔ baza', () => {
  it('yozuv, xizmat, takrorlanadigan yozuv va terminal', async () => {
    session.actor = admin
    const entry = {
      categoryId: category.expense,
      amount: 50_000,
      method: 'transfer' as const,
      at: earlier(60_000),
      description: 'Lampochka',
    }
    await saveMoney('expense', null, entry)
    const [saved] = await fetchMoney('expense', today, today)
    expect(saved).toMatchObject({ kind: 'expense', source: 'manual', amount: 50_000 })
    await saveMoney('expense', saved?.id ?? '', { ...entry, amount: 60_000, method: 'cash' })
    expect((await fetchMoney('expense', today, today))[0]).toMatchObject({
      amount: 60_000,
      method: 'cash',
      description: 'Lampochka',
    })

    const service = {
      name: 'Moyka',
      price: 40_000,
      categoryId: category.income,
      sortOrder: 10,
      isActive: true,
    }
    await saveService(null, service)
    const serviceId = (await fetchMoneyPanel()).services[0]?.id ?? ''
    await saveService(serviceId, { ...service, price: 45_000 })
    session.actor = cashier
    expect(
      await sellService({ id: serviceId, quantity: 2, method: 'cash', note: 'Oq Cobalt' }),
    ).toBe(90_000)
    session.actor = admin
    expect((await fetchMoneyPanel()).services).toEqual([
      { id: serviceId, ...service, price: 45_000, soldToday: 2 },
    ])
    expect((await fetchMoney('income', today, today))[0]).toMatchObject({
      source: 'service',
      amount: 90_000,
    })

    const rule = {
      type: 'expense' as const,
      categoryId: category.expense,
      name: 'Internet',
      amount: 300_000,
      method: 'transfer' as const,
      every: 'day' as const,
      weekDay: 3,
      monthDay: 5,
      startsOn: today,
      endsOn: null,
      auto: false,
      isActive: true,
    }
    await saveRule(null, rule)
    const ruleId = (await fetchMoneyPanel()).rules[0]?.id ?? ''
    await saveRule(ruleId, { ...rule, amount: 310_000 })
    await session.db?.query('select private.money_rules_run()')
    const panel = await fetchMoneyPanel()
    expect(panel.rules).toEqual([
      { id: ruleId, ...rule, amount: 310_000, weekDay: null, monthDay: null },
    ])
    expect(panel.drafts).toMatchObject([{ day: today, type: 'expense', name: 'Internet' }])
    await resolveDraft({
      id: panel.drafts[0]?.id ?? '',
      save: true,
      amount: 305_000,
      method: 'card',
    })
    expect(await fetchMoney('expense', today, today)).toContainEqual(
      expect.objectContaining({ source: 'rule', amount: 305_000, method: 'card' }),
    )

    await saveSourceCategory({ id: sourceId, categoryId: category.income })
    expect((await fetchMoneyPanel()).sources).toContainEqual({
      id: sourceId,
      name: 'Moyka',
      isActive: true,
      incomeCategoryId: category.income,
    })
    await deleteRule(ruleId)
    await deleteService(serviceId)
    await deleteMoney('expense', saved?.id ?? '', 'Sinov tozalash')
  }, 120_000)

  it('xarajat: kimga berildi va chek rasmi (kassir ham saqlaydi)', async () => {
    session.actor = cashier
    const entry = {
      categoryId: category.expense,
      amount: 250_000,
      method: 'card' as const,
      at: earlier(90_000),
      description: 'Filtr',
      recipient: 'Usta Botir · •••• 4417',
      receiptImage: PHOTO,
    }
    expect(await saveMoney('expense', null, entry)).toEqual({ receiptFailed: false })
    const mine = (await fetchMoney('expense', today, today)).find(
      (item) => item.description === 'Filtr',
    )
    expect(mine).toMatchObject({ recipient: 'Usta Botir · •••• 4417', hasReceipt: true })
    expect(await fetchExpenseReceipt(mine?.id ?? '')).toBe(PHOTO)
    // Rasmsiz yozuv: eski yo'l (javobda qator so'ralmaydi)
    expect(
      await saveMoney('expense', null, { ...entry, method: 'cash', receiptImage: undefined }),
    ).toEqual({ receiptFailed: false })

    session.actor = admin
    // Tahrirda rasm olib tashlanadi, "kimga" o'zgaradi
    await saveMoney('expense', mine?.id ?? '', {
      ...entry,
      recipient: 'Usta Botir',
      receiptImage: null,
    })
    const edited = (await fetchMoney('expense', today, today)).find((item) => item.id === mine?.id)
    expect(edited).toMatchObject({ recipient: 'Usta Botir', hasReceipt: false })
    expect(await fetchExpenseReceipt(mine?.id ?? '')).toBeNull()
    for (const item of await fetchMoney('expense', today, today)) {
      if (item.description === 'Filtr') await deleteMoney('expense', item.id, 'Sinov tozalash')
    }
  }, 120_000)

  it('kassa: kunlik savdo summa bilan, kim va qachon kiritgani', async () => {
    // Har yoqilg'iga kuniga bitta yozuv (T bosqich): summa — propanga, miqdor — benzinga
    const fuels = await session.db?.query(
      `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit, sort_order) values
         ('propane', 'Sinov propan', 'Тест пропан', 'l', 6500, 1),
         ('petrol', 'Sinov benzin', 'Тест бензин', 'l', 6500, 2)
       returning id`,
    )
    const [byAmount, byQuantity] = (fuels?.rows ?? []).map((row) => String(row.id))
    // Kunlik sotuv faqat smenada kiritiladi: rahbar ochgan smena
    const shift = await session.db?.query(
      `insert into public.shifts (employee_id, status, opened_at, open_source, post)
       select id, 'open', now() - interval '1 hour', 'manager', 'cashbox'
       from public.employees where profile_id = $1 limit 1
       returning id`,
      [cashier],
    )
    const shiftId = String(shift?.rows[0]?.id ?? '')
    session.actor = cashier
    const sale = { pumpId: null, meterEnd: null, day: null, unitPrice: null, note: null }
    await recordDailySale({ ...sale, fuelId: byAmount ?? '', quantity: null, amount: 1_000_000 })
    await recordDailySale({ ...sale, fuelId: byQuantity ?? '', quantity: 10, amount: null })
    // Ikkinchi marta — qulflangan
    await expect(
      recordDailySale({ ...sale, fuelId: byQuantity ?? '', quantity: 5, amount: null }),
    ).rejects.toMatchObject({ code: 'dayLocked' })
    const entries = (await fetchKassaDay(today)).entries.filter(
      (item) => item.fuelId === byAmount || item.fuelId === byQuantity,
    )
    expect(entries.map((item) => [item.quantity, item.amount]).sort()).toEqual([
      [10, 65_000],
      [153.846, 1_000_000],
    ])
    for (const item of entries) {
      expect(item.createdByName).toBe('Kassir')
      expect(Date.parse(item.createdAt ?? '')).toBeGreaterThan(Date.now() - HOUR)
    }
    await finishShift({ id: shiftId, note: null })
    // Keyingi testdagi kunlik hisobot o'zgarmasin: sinov smenasi olib tashlanadi, rahbar qulfni
    // ochib, sotuvlarni bekor qiladi, yoqilg'i o'chiriladi
    await session.db?.query('delete from data.shifts where id = $1', [shiftId])
    session.actor = admin
    for (const item of entries) {
      const daily = await session.db?.query(
        'select id from data.daily_sales where transaction_id = $1',
        [item.id],
      )
      await unlockDailySale(String(daily?.rows[0]?.id ?? ''), 'Sinov tozalash')
      await voidRecord('fuel_transactions', item.id, 'Sinov tozalash')
    }
    await session.db?.query(
      'update public.fuel_categories set is_active = false where id = any($1::uuid[])',
      [[byAmount, byQuantity]],
    )
  }, 120_000)

  it('kunlik hisobot, kassani sanash va kunni yopish', async () => {
    session.actor = cashier
    await addCash({
      type: 'opening',
      amount: 100_000,
      at: earlier(30 * 60_000),
      description: null,
      banknotes: { '50000': 2 },
    })
    session.actor = admin
    const report = await fetchDayReport(today)
    expect(report).toMatchObject({
      day: today,
      today,
      limited: false,
      canClose: true,
      closing: null,
      income: [{ id: category.income, amount: 90_000, count: 1, auto: 1 }],
      expenses: [{ id: category.expense, amount: 305_000, auto: 1 }],
      cashRecords: [{ type: 'opening', amount: 100_000, banknotes: { '50000': 2 }, by: 'Kassir' }],
    })
    expect(report.profit).toBe(90_000 - 305_000)
    expect(report.checks.map((check) => check.code)).toEqual([
      'sales',
      'opening',
      'closing',
      'cash',
    ])

    const yesterday = toDateKey(new Date(Date.now() - 24 * HOUR))
    await session.db?.query(
      `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
       values ('petrol', 'AI-92', 'АИ-92', 'l', 10000)`,
    )
    await session.db?.query(
      `insert into public.fuel_transactions (fuel_category_id, quantity, unit_price, amount, payment_method, sold_at)
       select id, 30, 10000, 300000, 'cash', $1 from public.fuel_categories where is_active`,
      [`${yesterday}T14:20:00+05:00`],
    )
    await closeDay(yesterday, 'Hammasi joyida')
    expect(await fetchDayReport(yesterday)).toMatchObject({
      hours: [{ hour: 14, amount: 300_000, count: 1 }],
      fuels: [{ name: { uz: 'AI-92', ru: 'АИ-92' }, unit: 'l', quantity: 30, amount: 300_000 }],
      closing: {
        by: 'Admin',
        auto: false,
        note: 'Hammasi joyida',
        data: { key: yesterday },
      },
    })

    // Kassir kun hisobotini umuman ko'rmaydi — faqat o'z yozuvlari (M bosqich)
    session.actor = cashier
    await expect(fetchDayReport(today)).rejects.toMatchObject({ code: 'forbidden' })

    session.actor = admin
    await deleteCash(report.cashRecords?.[0]?.id ?? '', 'Sinov tozalash')
    // Savdosi bor xodim o'chmaydi (hisob buzilmasin). Savdo bekor qilinsa ham izi qoladi,
    // shuning uchun xodim baribir o'chmaydi — ishdan bo'shatiladi (M bosqich)
    const id = (await fetchEmployees())[0]?.id ?? ''
    await expect(deleteEmployee(id)).rejects.toMatchObject({ code: 'inUse' })
    const [sale] = await fetchMoney('income', today, today)
    await deleteMoney('income', sale?.id ?? '', 'Sinov tozalash')
    expect(await fetchMoney('income', today, today)).toEqual([])
    await expect(deleteEmployee(id)).rejects.toMatchObject({ code: 'inUse' })
  }, 120_000)
})
