// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { addDays, toDateKey } from '@/lib/dates'
import { openTestDb, pgClient, session } from '@/test/pgClient'
import { importStatement } from './api'
import type { StatementItem } from './bankStatement'
import { dayNet, fetchFlow, fetchFlowDay, moveFlow } from './flow'

/**
 * Kunma-kun so'rovlari haqiqiy baza sxemasiga mosligini tekshiradi: yuklash → kun → to'lov →
 * ko'chirish. Qoidalarning o'zi — supabase/tests/har-tolov.test.ts.
 */

vi.mock('@/lib/api-client', async (original) => ({
  ...(await original<object>()),
  requireClient: () => pgClient,
}))

const day = toDateKey(addDays(new Date(), -5))
const before = toDateKey(addDays(new Date(), -6))

beforeAll(async () => {
  const { db, createUser } = await openTestDb()
  await createUser('admin@example.com', 'Admin')
  const owner = await createUser('ega@example.com', 'Ega')
  await db.query(
    "update public.profiles set role = 'owner'::public.app_role, is_active = true where id = $1",
    [owner],
  )
  session.actor = owner
}, 120_000)

afterAll(async () => {
  await session.db?.close()
})

describe('kunma-kun', () => {
  it("yuklangan to'lovlar kunda ko'rinadi, ikkinchi marta yuklansa ko'paymaydi", async () => {
    const items: StatementItem[] = [
      {
        time: `${day}T09:15:00+05:00`,
        amount: 120_000,
        type: 'payment',
        kind: 'humo',
        id: '100200300400',
        terminal: 'T1',
        card: '**** 1234',
      },
      {
        time: `${day}T18:40:30+05:00`,
        amount: 80_000,
        type: 'payment',
        kind: 'visa',
        id: '100200300401',
        terminal: 'T1',
        card: '**** 7777',
      },
    ]
    expect(await importStatement(items, 'test.xlsx')).toMatchObject({ saved: 2, duplicates: 0 })
    expect(await importStatement(items, 'test.xlsx')).toMatchObject({ saved: 0, duplicates: 2 })

    const days = await fetchFlow(before, day)
    expect(days).toHaveLength(1)
    expect(dayNet(days[0]!)).toBe(200_000)
    expect(days[0]).toMatchObject({ day, count: 2, moved: 0, entered: null })
    expect(days[0]!.terminals).toEqual([{ no: 'T1', count: 2, net: 200_000 }])

    const payments = await fetchFlowDay(day)
    expect(payments.map((item) => [item.kind, item.card, item.terminalNo, item.reference])).toEqual(
      [
        ['humo', '**** 1234', 'T1', '100200300400'],
        ['visa', '**** 7777', 'T1', '100200300401'],
      ],
    )
  })

  it("to'lov o'z kuniga ko'chiriladi va qaytariladi, bankdagi vaqti saqlanadi", async () => {
    const [first] = await fetchFlowDay(day)
    const at = first!.at
    expect(await moveFlow({ ids: [first!.id], day: before, reason: 'Terminal internetsiz' })).toBe(
      1,
    )
    const [moved] = await fetchFlowDay(before)
    expect(moved).toMatchObject({ id: first!.id, moved: true, at })
    expect(await fetchFlowDay(day)).toHaveLength(1)
    expect((await fetchFlow(before, day)).map((item) => [item.day, dayNet(item)])).toEqual([
      [day, 80_000],
      [before, 120_000],
    ])
    await moveFlow({ ids: [first!.id], day: null, reason: 'Xato koʻchirilgan' })
    expect(await fetchFlowDay(day)).toHaveLength(2)
  })
})
