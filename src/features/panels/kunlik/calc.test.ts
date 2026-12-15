import { describe, expect, it } from 'vitest'
import type { DailyLine, DailyRow, KunlikDay } from '../types'
import {
  cashBreakdown,
  cashMatches,
  dailyInputError,
  dayState,
  lineEditable,
  previewDaily,
} from './calc'

const row = (over: Partial<DailyRow> = {}): DailyRow => ({
  id: 'r1',
  day: '2026-12-14',
  fuelId: 'f1',
  pumpId: 'p1',
  mode: 'meter',
  visible: true,
  prevReading: 1000,
  currReading: 1150,
  quantity: 150,
  unitPrice: 9900,
  amount: 1_485_000,
  soldAt: '2026-12-14T10:00:00Z',
  transactionId: 't1',
  shiftId: 's1',
  mine: true,
  isLocked: true,
  lockedAt: '2026-12-14T10:00:00Z',
  lockedByName: 'Kassir',
  unlockedAt: null,
  unlockedByName: null,
  unlockReason: null,
  unlockCount: 0,
  employeeName: 'Kassir',
  createdByName: 'Kassir',
  createdAt: '2026-12-14T10:00:00Z',
  note: null,
  ...over,
})

const line = (over: Partial<DailyLine> = {}): DailyLine => ({
  key: 'p1',
  fuelId: 'f1',
  pumpId: 'p1',
  pumpName: '1-kolonka',
  hasMeter: true,
  isActive: true,
  prevReading: 1000,
  hasLater: false,
  row: null,
  ...over,
})

const day = (over: Partial<KunlikDay> = {}): KunlikDay =>
  ({
    day: '2026-12-14',
    today: '2026-12-14',
    salesTotal: 2_000_000,
    terminalNet: 300_000,
    terminalFuel: 300_000,
    credit: { given: 0, backCash: 0, backCard: 0, backTransfer: 0 },
    cashExpected: 1_700_000,
    otherSales: { cash: 0, card: 0, transfer: 0 },
    fuels: [],
    pumps: [],
    entries: [],
    terminal: [],
    zreports: [],
    lines: [],
    manager: false,
    seeAll: false,
    canCreate: true,
    canEnter: true,
    shift: {
      state: 'open',
      id: 's1',
      employeeName: 'Kassir',
      scheduledStart: null,
      scheduledEnd: null,
      openedAt: null,
      nextStart: null,
    },
    expenses: { cash: 100_000, other: 40_000, count: 2 },
    cashInTill: 1_600_000,
    ...over,
  }) as KunlikDay

describe('previewDaily: kunlik formula', () => {
  it('hisoblagich: sotildi = hozirgi − oldingi, summa = litr × narx', () => {
    expect(previewDaily('meter', 1150.5, 1000, 9900)).toEqual({
      quantity: 150.5,
      amount: 1_489_950,
    })
    // Teng — o'sha kuni sotuv yo'q (0 litr)
    expect(previewDaily('meter', 1000, 1000, 9900)).toEqual({ quantity: 0, amount: 0 })
  })

  it('hozirgi oldingisidan kichik — ko‘rsatilmaydi va xato', () => {
    expect(previewDaily('meter', 999.999, 1000, 9900)).toBeNull()
    expect(dailyInputError('meter', 999.999, 1000, 9900)).toBe('meterBelowPrev')
    expect(dailyInputError('meter', 1000, 1000, 9900)).toBeNull()
  })

  it('suzuvchi nuqta xatosiz: 0,1 + 0,2 kabi', () => {
    expect(previewDaily('meter', 1000.3, 1000.1, 12_500)).toEqual({ quantity: 0.2, amount: 2500 })
  })

  it('summa bilan: litr = summa ÷ narx (bazadagidek 3 xona), summa aynan qoladi', () => {
    expect(previewDaily('amount', 1_000_000, null, 11_000)).toEqual({
      quantity: 90.909,
      amount: 1_000_000,
    })
  })

  it('litr bilan va narx yo‘q holat', () => {
    expect(previewDaily('quantity', 40, null, 12_500)).toEqual({ quantity: 40, amount: 500_000 })
    expect(previewDaily('quantity', 40, null, 0)).toBeNull()
    expect(dailyInputError('quantity', 40, null, 0)).toBe('noPrice')
    expect(previewDaily('quantity', null, null, 12_500)).toBeNull()
  })
})

describe('Kassa hisobi', () => {
  it('kassada naqd = sotuv − terminal − naqd xarajat; server bilan mos', () => {
    const data = day()
    expect(cashBreakdown(data).lines.map((item) => item.key)).toEqual([
      'sales',
      'terminal',
      'expenses',
    ])
    expect(cashMatches(data)).toBe(true)
    expect(cashMatches(day({ cashInTill: 1_650_000 }))).toBe(false)
  })

  it('nasiya va naqd qaytgan qarz bo‘lsa — formulaga qo‘shiladi', () => {
    const data = day({
      credit: { given: 200_000, backCash: 50_000, backCard: 0, backTransfer: 0 },
      cashInTill: 1_450_000,
    })
    expect(cashBreakdown(data).lines.map((item) => item.key)).toContain('creditGiven')
    expect(cashMatches(data)).toBe(true)
  })

  it('ko‘r sanoq: natija yo‘q', () => {
    expect(cashBreakdown(day({ cashInTill: null })).cash).toBeNull()
    expect(cashMatches(day({ cashInTill: null }))).toBe(true)
  })
})

describe('Kun holati va qatorni kiritish', () => {
  it('hammasi qulflangan — "locked", biri kiritilmagan yoki ochilgan — "open"', () => {
    expect(dayState([line({ row: row() }), line({ key: 'p2', row: row() })]).state).toBe('locked')
    expect(dayState([line({ row: row() }), line({ key: 'p2' })])).toMatchObject({
      state: 'open',
      done: 1,
      total: 2,
    })
    expect(dayState([line({ row: row({ isLocked: false }) })])).toMatchObject({
      state: 'open',
      reopened: 1,
    })
    // Faol bo'lmagan, yozuvsiz kolonka hisobga kirmaydi
    expect(dayState([line({ row: row() }), line({ key: 'p3', isActive: false })]).state).toBe(
      'locked',
    )
    expect(dayState([]).state).toBe('empty')
  })

  it('qulflangan qator kiritilmaydi; ochilganini faqat o‘sha smena yoki rahbar', () => {
    const data = day()
    expect(lineEditable(line(), data)).toBe(true)
    expect(lineEditable(line({ row: row() }), data)).toBe(false)
    expect(lineEditable(line({ row: row({ isLocked: false }) }), data)).toBe(true)
    expect(lineEditable(line({ row: row({ isLocked: false, mine: false }) }), data)).toBe(false)
    expect(
      lineEditable(line({ row: row({ isLocked: false, mine: false }) }), day({ manager: true })),
    ).toBe(true)
  })

  it('smenada emas yoki keyingi kun boshlangan — kiritib bo‘lmaydi', () => {
    expect(lineEditable(line(), day({ canEnter: false }))).toBe(false)
    expect(lineEditable(line({ hasLater: true }), day())).toBe(false)
  })
})
