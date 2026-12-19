// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { openTestDb, pgClient, session } from '@/test/pgClient'
import {
  fetchBranches,
  fetchFuelSources,
  importBranchFuels,
  quickUpdateFuel,
  saveBranchFuel,
} from './api'
import type { BranchFuel } from './types'

/**
 * Mijozlar sahifasi va admin "Shoxobchalar" bo'limining narx so'rovlari haqiqiy baza sxemasiga
 * mosligini tekshiradi. Qoidalarning o'zi — supabase/tests/mijoz-narxi.test.ts.
 */

/** Bazada hali yo'q deb ko'rsatiladigan ustunlar (yangilanmagan baza taqlidi) */
const missing = new Set<string>()

/** PostgREST kabi: ichki jadval "branch_fuels(...)" va hisoblanadigan maydon station_title */
function selectBranches(columns: string) {
  const absent = [...missing].find((name) => columns.includes(name))
  if (absent) {
    return Promise.resolve({ data: null, error: { message: `${absent} yo'q`, code: '42703' } })
  }
  const sql = columns
    .replace(
      /branch_fuels\(([^)]*)\)/,
      (_, list: string) =>
        `(select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (select ${list} from public.branch_fuels f where f.branch_id = branches.id) x) as branch_fuels`,
    )
    .replace('station_title', 'public.station_title(branches) as station_title')
  return pgClient.from('branches').select(sql)
}

vi.mock('@/lib/api-client', async (original) => ({
  ...(await original<object>()),
  requireClient: () => ({
    ...pgClient,
    from: (table: string) =>
      table === 'branches' ? { select: selectBranches } : pgClient.from(table),
  }),
}))

const users = { admin: '', owner: '' }
let branchId = ''
let methane = ''
let petrol = ''

async function fuels(): Promise<Record<string, BranchFuel>> {
  const list = (await fetchBranches()).find((branch) => branch.id === branchId)?.fuels ?? []
  return Object.fromEntries(list.map((fuel) => [fuel.name.uz, fuel]))
}

beforeAll(async () => {
  const { db, createUser } = await openTestDb()
  users.admin = await createUser('admin@example.com', 'Admin')
  users.owner = await createUser('ega@example.com', 'Ega')
  await db.query(
    "update public.profiles set role = 'owner', is_active = true, station_id = (select id from public.stations) where id = $1",
    [users.owner],
  )
  branchId = String((await db.query('select id from public.branches')).rows[0]?.id)
  const add = async (kind: string, name: string, unit: string, price: number) =>
    String(
      (
        await db.query(
          `insert into data.fuel_categories (branch_id, kind, name_uz, name_ru, unit, price_per_unit)
           values ($1, $2::public.fuel_kind, $3, $3, $4::public.fuel_unit, $5) returning id`,
          [branchId, kind, name, unit, price],
        )
      ).rows[0]?.id,
    )
  methane = await add('methane', 'Metan', 'm3', 5500)
  petrol = await add('petrol', 'AI-95', 'l', 19_500)
  session.actor = users.admin
}, 300_000)

afterAll(async () => {
  await session.db?.close()
})

const input = {
  kind: 'petrol' as const,
  nameUz: 'Yangi nom',
  nameRu: '',
  unit: 'l' as const,
  price: 1,
  pressure: null,
  isAvailable: true,
  sortOrder: 0,
}

describe('mijozlar narxi', () => {
  it('bogʻlangan qatorning narxi yoqilgʻi turidan olinadi', async () => {
    await saveBranchFuel(null, { ...input, branchId, sourceId: methane, nameUz: 'Metan' })
    expect((await fuels()).Metan).toMatchObject({
      sourceId: methane,
      kind: 'methane',
      unit: 'm3',
      price: 5500,
    })
    expect(await fetchFuelSources(branchId)).toEqual([
      {
        id: petrol,
        name: { uz: 'AI-95', ru: 'AI-95' },
        kind: 'petrol',
        unit: 'l',
        price: 19_500,
        isActive: true,
        rowId: null,
      },
      expect.objectContaining({ id: methane, rowId: (await fuels()).Metan?.id }),
    ])
  })

  it('tez yangilash: bogʻlanganda faqat bosim va borligi, qoʻlda — narx ham', async () => {
    const metan = (await fuels()).Metan
    await quickUpdateFuel(metan?.id ?? '', { price: null, pressure: 200, isAvailable: false })
    expect((await fuels()).Metan).toMatchObject({ price: 5500, pressure: 200, isAvailable: false })

    await saveBranchFuel(null, { ...input, branchId, sourceId: null, nameUz: 'AI-92' })
    const own = (await fuels())['AI-92']
    expect(own).toMatchObject({ sourceId: null, price: 1 })
    await quickUpdateFuel(own?.id ?? '', { price: 12_500, pressure: null, isAvailable: true })
    expect((await fuels())['AI-92']?.price).toBe(12_500)
  })

  it('bitta yoqilgʻi turi ikki marta qoʻshilmaydi', async () => {
    await expect(
      saveBranchFuel(null, { ...input, branchId, sourceId: methane, nameUz: 'Metan 2' }),
    ).rejects.toMatchObject({ code: 'duplicate' })
  })

  it('"Yoqilgʻi turlaridan olish" yoʻgʻini qoʻshadi', async () => {
    expect(await importBranchFuels(branchId)).toBe(1)
    expect((await fuels())['AI-95']).toMatchObject({ sourceId: petrol, price: 19_500 })
  })

  it('egada huquq yoʻq — aniq xabar', async () => {
    session.actor = users.owner
    await expect(fetchFuelSources(branchId)).rejects.toMatchObject({ code: 'branchForbidden' })
    session.actor = users.admin
  })

  it('baza hali yangilanmagan boʻlsa ham narxlar roʻyxati ochiladi', async () => {
    missing.add('fuel_category_id')
    const branch = (await fetchBranches())[0]
    expect(branch?.stationName).toBeTruthy()
    expect(branch?.fuels.length).toBe(3)
    expect(branch?.fuels.every((fuel) => fuel.sourceId === null)).toBe(true)
    missing.add('station_id')
    expect((await fetchBranches())[0]?.stationId).toBeNull()
    missing.clear()
  })
})
