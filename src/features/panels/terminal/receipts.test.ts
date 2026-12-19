// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { addDays, toDateKey } from '@/lib/dates'
import type { TerminalPayment } from '../types'
import type { Bank } from './banks'
import { isLate, receiptFileName, receiptRows } from './receiptDoc'
import { wrapText } from './receiptImage'
import {
  canEnterDay,
  draftError,
  EMPTY_DRAFT,
  matchesReceipt,
  pickBank,
  slipDraft,
  slipProblems,
  type ReceiptInfo,
  type Slip,
} from './receipts'

/** 2026-12-19, 15:00 (Toshkent) */
const NOW = new Date('2026-12-19T10:00:00Z')
const TODAY = toDateKey(NOW)

const bank = (id: string, kinds: Bank['kinds'], isActive = true): Bank => ({
  id,
  name: id,
  shortName: null,
  color: 'blue',
  kinds,
  rates: {},
  arrivalDays: 1,
  note: null,
  isActive,
  sortOrder: 0,
})
const BANKS = [bank('kapital', ['uzcard', 'humo']), bank('hamkor', ['uzcard', 'visa'])]

const slip = (over: Partial<Slip> = {}): Slip => ({
  document: 'payment',
  kind: 'humo',
  amount: 250_000,
  isRefund: false,
  approved: true,
  date: TODAY,
  time: '14:05',
  receiptNo: '0042',
  rrn: '635100000001',
  authCode: '123456',
  cardLast4: '1234',
  terminalNo: '92001234',
  merchant: 'AYOQSH',
  bankId: null,
  confidence: 95,
  ...over,
})
const problems = (over: Partial<Slip>, manager = true) =>
  slipProblems(slip(over), BANKS, NOW, manager)

const payment = (over: Partial<TerminalPayment> = {}): TerminalPayment => ({
  id: 'p1',
  kind: 'uzcard',
  bankId: 'kapital',
  amount: 250_000,
  isRefund: false,
  paidAt: '2026-12-19T09:05:00Z',
  receiptNo: '0042',
  note: null,
  editReason: null,
  createdByName: 'Dilnoza',
  createdAt: '2026-12-19T09:06:00Z',
  isAuto: false,
  isOwn: true,
  ...over,
})
const info = (over: Partial<ReceiptInfo> = {}): ReceiptInfo => ({
  paymentId: 'p1',
  hasImage: true,
  rrn: '635100000001',
  authCode: '123456',
  terminalNo: '92001234',
  merchant: 'AYOQSH',
  cardLast4: '1234',
  source: 'ai',
  confidence: 95,
  ...over,
})

describe('qaysi kunga yozsa boʻladi', () => {
  it('kassir — bugun va kecha, ega — istalgan oʻtgan kun; kelajak — hech kim', () => {
    const day = (n: number) => toDateKey(addDays(NOW, n))
    expect([0, -1, -2, -400, 1].map((n) => canEnterDay(day(n), NOW, false))).toEqual([
      true,
      true,
      false,
      false,
      false,
    ])
    expect([0, -1, -2, -400, 1].map((n) => canEnterDay(day(n), NOW, true))).toEqual([
      true,
      true,
      true,
      true,
      false,
    ])
  })
})

describe('bank tanlash', () => {
  it('kartani bitta bank qabul qilsa — oʻsha, aniq', () => {
    expect(pickBank('humo', null, BANKS, null)).toEqual({ id: 'kapital', sure: true })
  })
  it('ikkita bank mos kelsa — odatdagisi taklif qilinadi, lekin aniq emas', () => {
    expect(pickBank('uzcard', null, BANKS, 'hamkor')).toEqual({ id: 'hamkor', sure: false })
  })
  it('chekda yozilgan bank shu kartani qabul qilmasa — ishonilmaydi', () => {
    expect(pickBank('humo', 'hamkor', BANKS, null)).toEqual({ id: 'kapital', sure: true })
  })
  it('bank kiritilmagan zapravkada — savol yoʻq', () => {
    expect(pickBank('uzcard', null, [], null)).toEqual({ id: null, sure: true })
    expect(pickBank('uzcard', null, [bank('eski', ['uzcard'], false)], null).id).toBeNull()
  })
})

describe('oʻzi yozilsinmi', () => {
  it('hammasi aniq oʻqilgan chek — savolsiz yoziladi', () => {
    expect(problems({})).toEqual([])
    expect(problems({ kind: 'uzcard', bankId: 'kapital' })).toEqual([])
  })
  it('shubhali chek hech qachon oʻzi yozilmaydi', () => {
    expect(problems({ amount: null })).toEqual(['amount'])
    expect(problems({ amount: 25_000_000 })).toEqual(['bigAmount'])
    expect(problems({ kind: null })).toEqual(['kind'])
    expect(problems({ kind: 'uzcard' })).toEqual(['bank'])
    expect(problems({ date: null })).toEqual(['date'])
    expect(problems({ time: null })).toEqual(['time'])
    expect(problems({ time: '18:00' })).toEqual(['future'])
    expect(problems({ approved: false })).toEqual(['declined'])
    expect(problems({ confidence: 60 })).toEqual(['unsure'])
    expect(problems({ date: '2025-12-19' })).toEqual(['oldDate'])
  })
  it('kassirning eski cheki — ega kiritadi', () => {
    expect(problems({ date: '2026-12-15' }, false)).toEqual(['tooOld'])
    expect(problems({ date: '2026-12-15' }, true)).toEqual([])
  })
  it('Z-hisobot va boshqa qogʻoz toʻlov boʻlib yozilmaydi', () => {
    expect(problems({ document: 'zreport' })).toEqual(['zreport'])
    expect(problems({ document: 'other' })).toEqual(['notPayment'])
  })
})

describe('forma', () => {
  it('oʻqilgan qiymatlar formaga tushadi', () => {
    expect(slipDraft(slip(), BANKS, NOW)).toEqual({
      kind: 'humo',
      bankId: 'kapital',
      amount: '250000',
      at: `${TODAY}T14:05`,
      receiptNo: '0042',
      isRefund: false,
    })
    expect(slipDraft(slip({ date: null }), BANKS, NOW).at).toBe('')
  })
  it('toʻliq boʻlmagan yoki notoʻgʻri forma saqlanmaydi', () => {
    const good = slipDraft(slip(), BANKS, NOW)
    expect(draftError(good, NOW, false)).toBeNull()
    expect(draftError(EMPTY_DRAFT, NOW, true)).toBe('kind')
    expect(draftError({ ...good, amount: '0' }, NOW, true)).toBe('amount')
    expect(draftError({ ...good, at: `${TODAY}T` }, NOW, true)).toBe('date')
    expect(draftError({ ...good, at: `${TODAY}T18:00` }, NOW, true)).toBe('future')
    expect(draftError({ ...good, at: '2026-12-10T10:00' }, NOW, false)).toBe('tooOld')
    expect(draftError({ ...good, at: '2026-12-10T10:00' }, NOW, true)).toBeNull()
  })
})

describe('cheklar ombori', () => {
  it('summa, chek raqami, RRN, karta oxiri va kassir boʻyicha topadi', () => {
    for (const query of ['', '250000', '250 000', '0042', '6351', '1234', 'diln']) {
      expect(matchesReceipt(payment(), info(), query), query).toBe(true)
    }
    for (const query of ['777', 'uzcard-9', '2 500 001']) {
      expect(matchesReceipt(payment(), info(), query), query).toBe(false)
    }
    expect(matchesReceipt(payment({ receiptNo: null }), null, '250')).toBe(true)
  })
  it('keyin kiritilgani Toshkent kuni boʻyicha aniqlanadi', () => {
    expect(isLate(payment())).toBe(false)
    // Toshkentda 00:30 — UTC boʻyicha hali oldingi kun
    expect(isLate(payment({ createdAt: '2026-12-19T19:30:00Z' }))).toBe(true)
    expect(isLate(payment({ createdAt: null }))).toBe(false)
  })
})

describe('chek qogʻozi', () => {
  const header = {
    station: 'Namuna AYOQSH',
    taxId: '123456789',
    branch: { uz: 'Asosiy', ru: 'Главный' },
    address: { uz: 'Toshkent', ru: null },
    phone: null,
  }
  const rows = (over: Partial<TerminalPayment> = {}, more: ReceiptInfo | null = info()) =>
    receiptRows({
      payment: payment(over),
      info: more,
      header,
      bank: 'Kapitalbank',
      language: 'uz',
      t: i18n.getFixedT('uz'),
    })
  const text = (list: ReturnType<typeof rows>) => JSON.stringify(list)

  it('sana, karta, summa va RRN yoziladi; fiskal chek emasligi aytiladi', () => {
    const shown = text(rows())
    for (const part of [
      'Namuna AYOQSH',
      '19.12.2026',
      '14:05',
      'UZCARD •••• 1234',
      '635100000001',
      'Kapitalbank',
      'fiskal chek emas',
    ]) {
      expect(shown).toContain(part)
    }
    // Tarjimasi yoʻq kalit chekka chiqib ketmagan
    expect(shown).not.toMatch(/cheques\.|panels\./)
  })
  it('qaytarish minus bilan, eski chekda kiritilgan vaqti ham yoziladi', () => {
    const shown = rows({ isRefund: true, createdAt: '2026-12-22T09:00:00Z' })
    expect(shown.find((row) => row.type === 'total')).toMatchObject({
      value: expect.stringMatching(/^−/),
    })
    expect(text(shown)).toContain('22.12.2026 14:00')
  })
  it('surati va raqamlari yoʻq toʻlovda ham chek chiqadi', () => {
    expect(text(rows({ receiptNo: null }, null))).toContain('UZCARD')
  })
  it('fayl nomi tushunarli', () => {
    expect(receiptFileName(payment())).toBe('chek_2026-12-19_14-05_uzcard_250000')
  })
  it('uzun matn qogʻozga sigʻadi', () => {
    const lines = wrapText('NAMUNA YOQILGI SHOXOBCHASI 12345678901234567890', 12, (v) => v.length)
    expect(lines.every((line) => line.length <= 12)).toBe(true)
    expect(lines.join('').replace(/\s/g, '')).toBe('NAMUNAYOQILGISHOXOBCHASI12345678901234567890')
  })
})
