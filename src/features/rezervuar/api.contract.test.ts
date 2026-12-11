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
import { openTestDb, pgClient, session } from '@/test/pgClient'
import type { TankInput } from './types'

/** Rezervuar sahifasining so'rovlari haqiqiy baza sxemasiga mosligini tekshiradi (src/test/pgClient.ts) */

vi.mock('@/lib/api-client', async (original) => ({
  ...(await original<object>()),
  requireClient: () => pgClient,
}))

let admin = ''
let cashier = ''
let fuelId = ''

beforeAll(async () => {
  const { db, createUser } = await openTestDb()
  admin = await createUser('admin@example.com', 'Admin')
  cashier = await createUser('kassir@example.com', 'Kassir')
  await db.query("update public.profiles set role = 'cashier', is_active = true where id = $1", [
    cashier,
  ])
  const fuel = await db.query(
    `insert into public.fuel_categories (kind, name_uz, name_ru, unit, price_per_unit)
     values ('petrol', 'AI-92', 'АИ-92', 'l', 10000) returning id`,
  )
  fuelId = String(fuel.rows[0]?.id)
}, 300_000)

afterAll(async () => {
  await session.db?.close()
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
    session.actor = admin
    await saveTank(null, input)
    const id = (await fetchTankOverview()).tanks[0]?.id ?? ''
    await saveTank(id, { ...input, name: 'AI-92 №1' })
    expect(await issueTankKey(id)).toMatch(/^zr_/)

    // Kassir o'lchaydi, lekin rezervuar qo'sha olmaydi
    session.actor = cashier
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

    session.actor = admin
    await deleteTankReading(reading?.id ?? '', 'Xato oʻlchov')
    expect(await fetchTankReadings(id, 'manual')).toEqual([])
    await revokeTankKey(id)
    // O'lchov tarixi bor rezervuar o'chirilmaydi (M bosqich) — faolsizlantiriladi
    await expect(deleteTank(id)).rejects.toMatchObject({ code: 'hasHistory' })
  }, 120_000)
})
