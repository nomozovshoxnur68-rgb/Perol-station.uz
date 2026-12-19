// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { addDays, toDateKey, toTashkentInputValue } from '@/lib/dates'
import { openTestDb, pgClient, session } from '@/test/pgClient'
import { addTerminalPayment } from '../api'
import {
  addReceipt,
  attachReceipt,
  fetchReceiptHeader,
  fetchReceiptImage,
  fetchReceipts,
  mapSlip,
  type Slip,
  type SlipDraft,
} from './receipts'

/**
 * Cheklar so'rovlari haqiqiy baza sxemasiga mosligini tekshiradi: eski sana bilan yozish, rasm,
 * takror chek. Qoidalarning o'zi — supabase/tests/cheklar.test.ts.
 */

vi.mock('@/lib/api-client', async (original) => ({
  ...(await original<object>()),
  requireClient: () => pgClient,
}))

const IMAGE = `data:image/jpeg;base64,${'A'.repeat(200)}==`
const now = new Date()
const old = addDays(now, -10)
const users = { admin: '', owner: '', cashier: '' }
let bankId = ''

const slip: Slip = mapSlip({
  document: 'payment',
  kind: 'uzcard',
  amount: 250000,
  rrn: '635100000001',
  auth_code: '123456',
  terminal_no: '92001234',
  merchant: 'AYOQSH',
  card_last4: '1234',
  confidence: 96,
})
const draft = (over: Partial<SlipDraft> = {}): SlipDraft => ({
  kind: 'uzcard',
  bankId,
  amount: '250 000',
  at: toTashkentInputValue(old),
  receiptNo: '0042',
  isRefund: false,
  ...over,
})

beforeAll(async () => {
  const { db, createUser } = await openTestDb()
  users.admin = await createUser('admin@example.com', 'Admin')
  users.owner = await createUser('ega@example.com', 'Ega')
  users.cashier = await createUser('kassir@example.com', 'Kassir')
  await db.query(
    "update public.profiles set role = 'owner'::public.app_role, is_active = true where id = $1",
    [users.owner],
  )
  await db.query(
    "update public.profiles set role = 'cashier'::public.app_role, is_active = true where id = $1",
    [users.cashier],
  )
  session.actor = users.owner
  const banks = await session.helpers!.queryAs(
    db,
    users.owner,
    "insert into public.banks (name, kinds) values ('Kapitalbank', array['uzcard','humo']) returning id",
    [],
  )
  bankId = String(banks.rows[0]!.id)
}, 120_000)

afterAll(async () => {
  await session.db?.close()
})

describe('chekdan toʻlov', () => {
  it('eski sanadagi chek oʻz kuniga yoziladi va ombordan rasmi bilan ochiladi', async () => {
    const result = await addReceipt({ draft: draft(), slip, image: IMAGE })
    expect(result.status).toBe('saved')
    expect(toDateKey(new Date(result.paidAt))).toBe(toDateKey(old))

    const rows = await fetchReceipts(toDateKey(old), toDateKey(old))
    expect(rows).toEqual([
      {
        paymentId: result.paymentId,
        hasImage: true,
        rrn: '635100000001',
        authCode: '123456',
        terminalNo: '92001234',
        merchant: 'AYOQSH',
        cardLast4: '1234',
        source: 'ai',
        confidence: 96,
      },
    ])
    expect(await fetchReceiptImage(result.paymentId)).toBe(IMAGE)

    const twin = await addReceipt({ draft: draft(), slip, image: IMAGE, force: true })
    expect(twin).toMatchObject({
      status: 'duplicate',
      exact: true,
      paymentId: result.paymentId,
    })
  })

  it('kassir eski kunga yoza olmaydi — tushunarli xato', async () => {
    session.actor = users.cashier
    await expect(
      addReceipt({ draft: draft({ receiptNo: '9' }), slip: null, image: IMAGE }),
    ).rejects.toMatchObject({ code: 'onlyYesterday' })
    const payment = { kind: 'uzcard' as const, amount: 1000, isRefund: false, receiptNo: null }
    await expect(
      addTerminalPayment({ ...payment, note: null, paidAt: old.toISOString() }),
    ).rejects.toMatchObject({ code: 'onlyYesterday' })
    await addTerminalPayment({ ...payment, note: null, paidAt: addDays(now, -1).toISOString() })
    session.actor = users.owner
  })

  it('rasmsiz toʻlovga keyin surat biriktiriladi', async () => {
    const result = await addReceipt({
      draft: draft({ receiptNo: '77', at: toTashkentInputValue(addDays(now, -5)) }),
      slip: null,
      image: IMAGE,
    })
    await attachReceipt(result.paymentId, IMAGE, null)
    const day = toDateKey(addDays(now, -5))
    expect((await fetchReceipts(day, day))[0]).toMatchObject({ source: 'manual', hasImage: true })
  })

  it('chek sarlavhasi keladi', async () => {
    const header = await fetchReceiptHeader()
    expect(header.branch.uz).not.toBe('')
    expect(header.station).not.toBe('')
  })
})
