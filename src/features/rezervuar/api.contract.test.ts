// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  addTankReading,
  deleteTank,
  deleteTankReading,
  fetchTankHistory,
  fetchTankOverview,
  fetchTankReadings,
  issueTankKey,
  revokeTankKey,
  runTankChecks,
  saveTank,
} from './api'
import type { TankInput } from './types'

/**
 * Rezervuar sahifasining so'rovlari haqiqiy baza sxemasiga mosligini tekshiradi:
 * ustun nomlari, funksiya parametrlari va javob maydonlari. Baza — xotiradagi PGlite
 * (supabase/tests/db.ts), Supabase mijozi o'rnida — so'rovni SQL'ga o'giradigan kichik taqlid.
 */

type Row = Record<string, unknown>
type Run = (sql: string, params: unknown[]) => Promise<Row[]>
interface Result {
  data: unknown
  error: { message: string; code?: string } | null
}
interface TestDb {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: Row[] }>
  close: () => Promise<void>
}
interface DbHelpers {
  createTestDatabase: () => Promise<TestDb>
  createAuthUser: (db: TestDb, email: string, name: string) => Promise<string>
  queryAs: (db: TestDb, actor: string, sql: string, params: unknown[]) => Promise<{ rows: Row[] }>
}

const server = vi.hoisted(() => ({ run: null as unknown }))

const param = (value: unknown) =>
  value !== null && typeof value === 'object' ? JSON.stringify(value) : value

async function execute(sql: string, params: unknown[], pick?: (rows: Row[]) => unknown) {
  try {
    const rows = await (server.run as Run)(sql, params)
    // Tarmoqdan o'tgandek: sanalar — matn
    const data: unknown = JSON.parse(JSON.stringify(pick ? pick(rows) : rows))
    return { data, error: null } satisfies Result
  } catch (error) {
    const { message, code } = error as { message: string; code?: string }
    return { data: null, error: { message, code } } satisfies Result
  }
}

/** PostgREST so'rovining biz ishlatadigan qismi */
class TableQuery implements PromiseLike<Result> {
  private action: 'select' | 'insert' | 'update' | 'delete' = 'select'
  private columns = '*'
  private values: Row = {}
  private readonly filters: [string, unknown][] = []
  private readonly table: string

  constructor(table: string) {
    this.table = table
  }
  select(columns: string) {
    // "creator:profiles!...(full_name)" kabi bog'langan jadvallarni PostgREST qo'shadi
    this.columns = columns.replace(/,\s*\w+:\w+!\w+\([^)]*\)/g, '')
    return this
  }
  insert(values: Row) {
    this.action = 'insert'
    this.values = values
    return this
  }
  update(values: Row) {
    this.action = 'update'
    this.values = values
    return this
  }
  delete() {
    this.action = 'delete'
    return this
  }
  eq(column: string, value: unknown) {
    this.filters.push([column, value])
    return this
  }
  order() {
    return this
  }
  limit() {
    return this
  }
  then<A = Result, B = never>(
    done?: ((value: Result) => A | PromiseLike<A>) | null,
    failed?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    const params: unknown[] = []
    const bind = (value: unknown) => `$${params.push(param(value))}`
    const target = `public.${this.table}`
    const names = Object.keys(this.values)
    const where = () =>
      this.filters.length > 0
        ? ` where ${this.filters.map(([column, value]) => `${column} = ${bind(value)}`).join(' and ')}`
        : ''
    let sql: string
    switch (this.action) {
      case 'insert':
        sql = `insert into ${target} (${names.join(', ')}) values (${names.map((name) => bind(this.values[name])).join(', ')})`
        break
      case 'update':
        sql = `update ${target} set ${names.map((name) => `${name} = ${bind(this.values[name])}`).join(', ')}`
        sql += `${where()} returning ${this.columns}`
        break
      case 'delete':
        sql = `delete from ${target}${where()} returning ${this.columns}`
        break
      case 'select':
        sql = `select ${this.columns} from ${target}${where()}`
        break
    }
    return execute(sql, params).then(done, failed)
  }
}

vi.mock('@/lib/api-client', async (original) => ({
  ...(await original<object>()),
  requireClient: () => ({
    from: (table: string) => new TableQuery(table),
    rpc: (name: string, args: Row = {}) => {
      const names = Object.keys(args)
      const list = names.map((key, index) => `${key} => $${index + 1}`).join(', ')
      return execute(
        `select * from public.${name}(${list})`,
        names.map((key) => param(args[key])),
        // Bitta qiymat qaytarsa — ustun nomi funksiyaniki; jadval qaytarsa — qatorlar ro'yxati
        (rows) => (rows[0] && name in rows[0] ? rows[0][name] : rows),
      )
    },
  }),
}))

let db: TestDb
let actor = ''
let admin = ''
let cashier = ''
let fuelId = ''

beforeAll(async () => {
  // Baza yordamchilari boshqa tsconfig'da — shuning uchun manzil orqali yuklanadi
  const file = new URL('../../../supabase/tests/db.ts', import.meta.url).href
  const helpers = (await import(/* @vite-ignore */ file)) as DbHelpers
  db = await helpers.createTestDatabase()
  admin = await helpers.createAuthUser(db, 'admin@example.com', 'Admin')
  cashier = await helpers.createAuthUser(db, 'kassir@example.com', 'Kassir')
  await db.query("update public.profiles set role = 'cashier', is_active = true where id = $1", [
    cashier,
  ])
  const fuel = await db.query(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
     values ('petrol', 'AI-92', 'АИ-92', 'l', 10000) returning id`,
  )
  fuelId = String(fuel.rows[0]?.id)
  const run: Run = async (sql, params) => (await helpers.queryAs(db, actor, sql, params)).rows
  server.run = run
}, 300_000)

afterAll(async () => {
  await db.close()
})

describe('rezervuar sahifasi ↔ baza', () => {
  it('sozlash, oʻlchov, tarix, tekshiruv va oʻchirish', async () => {
    const input: TankInput = {
      name: 'AI-92',
      fuelId,
      shape: 'horizontal',
      placement: 'under',
      capacity: 20_000,
      heightMm: 2_000,
      lengthMm: 6_400,
      widthMm: null,
      cylinders: null,
      minPercent: 15,
      maxPercent: 95,
      pressureMin: null,
      pressureMax: null,
      autoDelivery: false,
      inspectionDue: '2099-03-01',
      note: 'Izoh',
      isActive: true,
    }
    actor = admin
    await saveTank(null, input)
    const id = (await fetchTankOverview()).tanks[0]?.id ?? ''
    await saveTank(id, { ...input, name: 'AI-92 №1' })
    expect(await issueTankKey(id)).toMatch(/^zr_/)

    // Kassir o'lchaydi, lekin rezervuar qo'sha olmaydi
    actor = cashier
    await addTankReading({
      tankId: id,
      recordedAt: new Date(Date.now() - 60_000).toISOString(),
      levelMm: 1_000,
      volume: null,
      pressure: null,
      temperature: 12,
      waterMm: 30,
      note: null,
    })
    await expect(saveTank(null, { ...input, name: 'Boshqa' })).rejects.toMatchObject({
      code: 'forbidden',
    })

    const overview = await fetchTankOverview()
    expect(overview.fuels[0]).toMatchObject({ id: fuelId, name: { ru: 'АИ-92' }, unit: 'l' })
    expect(overview.tanks[0]).toMatchObject({
      name: 'AI-92 №1',
      placement: 'under',
      inspectionDue: '2099-03-01',
      state: { volume: 10_000, percent: 50, temperature: 12, water: 30, hasDevice: true },
    })
    expect(overview.tanks[0]?.checks.length).toBeGreaterThan(5)

    const [reading] = await fetchTankReadings(id, 'manual')
    expect(reading).toMatchObject({ volume: 10_000, levelMm: 1_000, waterMm: 30 })
    const history = await fetchTankHistory(id, {
      start: new Date(Date.now() - 86_400_000).toISOString(),
      end: new Date().toISOString(),
    })
    expect(history.at(-1)).toMatchObject({ volume: 10_000, temperature: 12 })

    await runTankChecks()
    const alert = (await fetchTankOverview()).alerts.find((item) => item.kind === 'tank_water')
    expect(alert).toMatchObject({ entityId: id, params: { tank: 'AI-92 №1', water: 30 } })

    actor = admin
    await deleteTankReading(reading?.id ?? '')
    await revokeTankKey(id)
    await deleteTank(id)
    expect((await fetchTankOverview()).tanks).toEqual([])
  }, 120_000)
})
