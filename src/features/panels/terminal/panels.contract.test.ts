// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { fetchCalcAudit } from '@/features/hisob/api'
import { fetchDayReport } from '@/features/moliya/api'
import { addDays, toDateKey } from '@/lib/dates'
import { openTestDb, pgClient, session } from '@/test/pgClient'
import { addTerminalPayment, fetchKunlikSotuv, fetchRahbarDays } from '../api'
import { importStatement } from './api'
import { fetchFlow } from './flow'

/**
 * Terminalga kiritilgan summa hamma panelda bir xil chiqishi kerak: Terminal, Kunlik sotuv,
 * Rahbar paneli, Kunlik hisobot va Hisob markazi. Har biri o'z funksiyasidan o'qiydi —
 * bu test ular bitta kun uchun bir xil raqam berishini tekshiradi.
 */

vi.mock('@/lib/api-client', async (original) => ({
  ...(await original<object>()),
  requireClient: () => pgClient,
}))

const day = toDateKey(addDays(new Date(), -4))
const next = toDateKey(addDays(new Date(), -3))

beforeAll(async () => {
  const { db, createUser } = await openTestDb()
  await createUser('admin@example.com', 'Admin')
  const owner = await createUser('ega@example.com', 'Ega')
  await db.query(
    "update public.profiles set role = 'owner'::public.app_role, is_active = true where id = $1",
    [owner],
  )
  session.actor = owner

  const pay = (kind: 'uzcard' | 'humo' | 'visa', amount: number, time: string, isRefund = false) =>
    addTerminalPayment({ kind, amount, isRefund, receiptNo: null, note: null, paidAt: time })
  await pay('uzcard', 1_500_000, `${day}T10:00:00+05:00`)
  await pay('humo', 2_400_000, `${day}T12:00:00+05:00`)
  await pay('visa', 300_000, `${day}T14:00:00+05:00`)
  await pay('humo', 100_000, `${day}T15:00:00+05:00`, true)
  // Kun chegarasi: 23:59 — shu kun, 00:01 — keyingi kun (Toshkent vaqti)
  await pay('uzcard', 50_000, `${day}T23:59:00+05:00`)
  await pay('uzcard', 70_000, `${next}T00:01:00+05:00`)
}, 120_000)

afterAll(async () => {
  await session.db?.close()
})

/** Bir kunning terminal summasi — har bir panel o'z yo'li bilan */
async function everywhere(date: string) {
  const [flow, kassa, rahbar, report, audit] = await Promise.all([
    fetchFlow(date, date),
    fetchKunlikSotuv(date),
    fetchRahbarDays(date, date),
    fetchDayReport(date),
    fetchCalcAudit(date),
  ])
  return {
    terminal: flow.find((item) => item.day === date)?.entered,
    kassa: kassa.terminalNet,
    rahbar: rahbar.find((item) => item.day === date)?.terminalNet,
    // Karta bilan tushgan yoqilg'i puli (nasiya qaytishi alohida ko'rsatiladi)
    kunlik: report.data.fuel.card + report.data.credit.backCard,
    hisob: audit.sources.terminal.paid - audit.sources.terminal.refunded,
  }
}

const same = (value: number) => ({
  terminal: value,
  kassa: value,
  rahbar: value,
  kunlik: value,
  hisob: value,
})

describe('terminal summasi hamma panelda bir xil', () => {
  it("qaytarilgan pul ayriladi, yarim tundagi to'lov o'z kunida qoladi", async () => {
    expect(await everywhere(day)).toEqual(same(4_150_000))
    expect(await everywhere(next)).toEqual(same(70_000))
  })

  it('bank fayli yuklansa, panellardagi summa ikki marta qo‘shilmaydi', async () => {
    const saved = await importStatement(
      [
        {
          time: `${day}T10:01:00+05:00`,
          amount: 1_500_000,
          type: 'payment',
          kind: 'uzcard',
          id: '700100200300',
        },
      ],
      'test.xlsx',
    )
    expect(saved).toMatchObject({ saved: 1 })
    expect(await everywhere(day)).toEqual(same(4_150_000))
  })
})
