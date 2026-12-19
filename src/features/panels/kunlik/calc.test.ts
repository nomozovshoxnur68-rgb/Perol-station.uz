import { describe, expect, it } from 'vitest'
import type { DailyLine, DailyMode, DailyRow, KunlikDay, LinePriceChange } from '../types'
import {
  EMPTY_DRAFT,
  activeChanges,
  cashBreakdown,
  cashMatches,
  dailyInputError,
  dayState,
  estimateMark,
  estimateStep,
  lineEditable,
  markField,
  markProblem,
  previewDaily,
  previewSteps,
  withoutEstimates,
  type PriceStep,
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
  parts: [],
  manualPrice: false,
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
  prices: null,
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
    priceChanges: [],
    canPrice: false,
    ...over,
  }) as KunlikDay

describe('previewDaily: kunlik formula', () => {
  it('hisoblagich: sotildi = hozirgi − oldingi, summa = litr × narx', () => {
    expect(previewDaily('meter', 1150.5, 1000, 9900)).toEqual({
      quantity: 150.5,
      amount: 1_489_950,
      parts: [{ price: 9900, quantity: 150.5, amount: 1_489_950, estimate: false }],
    })
    // Teng — o'sha kuni sotuv yo'q (0 litr)
    expect(previewDaily('meter', 1000, 1000, 9900)).toMatchObject({ quantity: 0, amount: 0 })
  })

  it('hozirgi oldingisidan kichik — ko‘rsatilmaydi va xato', () => {
    expect(previewDaily('meter', 999.999, 1000, 9900)).toBeNull()
    expect(dailyInputError('meter', 999.999, 1000, 9900)).toBe('meterBelowPrev')
    expect(dailyInputError('meter', 1000, 1000, 9900)).toBeNull()
  })

  it('suzuvchi nuqta xatosiz: 0,1 + 0,2 kabi', () => {
    expect(previewDaily('meter', 1000.3, 1000.1, 12_500)).toMatchObject({
      quantity: 0.2,
      amount: 2500,
    })
  })

  it('summa bilan: litr = summa ÷ narx (bazadagidek 3 xona), summa aynan qoladi', () => {
    expect(previewDaily('amount', 1_000_000, null, 11_000)).toMatchObject({
      quantity: 90.909,
      amount: 1_000_000,
    })
  })

  it('litr bilan va narx yo‘q holat', () => {
    expect(previewDaily('quantity', 40, null, 12_500)).toMatchObject({
      quantity: 40,
      amount: 500_000,
    })
    expect(previewDaily('quantity', 40, null, 0)).toBeNull()
    expect(dailyInputError('quantity', 40, null, 0)).toBe('noPrice')
    expect(previewDaily('quantity', null, null, 12_500)).toBeNull()
  })
})

const change = (over: Partial<LinePriceChange> = {}): LinePriceChange => ({
  id: 'c1',
  startsAt: '2026-12-14T07:00:00Z',
  oldPrice: 4300,
  price: 4500,
  later: false,
  device: null,
  mark: null,
  ...over,
})

const step = (
  id: string,
  price: number,
  value: number | null,
  mode: DailyMode = 'meter',
): PriceStep => ({
  change: { id, price },
  mark: value === null ? null : { value, mode, source: 'manual' },
})

describe('Narx kun davomida o‘zgarsa', () => {
  it('hisoblagich: shu ko‘rsatkichgacha eski narx, keyingisi yangi narx', () => {
    const result = previewSteps('meter', 1150, 1000, 4300, [step('c1', 4500, 1060)])
    expect(result).toEqual({
      quantity: 150,
      amount: 60 * 4300 + 90 * 4500,
      parts: [
        { price: 4300, quantity: 60, amount: 258_000, estimate: false },
        { price: 4500, quantity: 90, amount: 405_000, estimate: false },
      ],
    })
  })

  it('bir kunda bir necha marta: har qism o‘z narxida, jami litr o‘zgarmaydi', () => {
    const steps = [step('c1', 4500, 1010.5), step('c2', 4400, 1080), step('c3', 4700, 1080)]
    const result = previewSteps('meter', 1100, 1000, 4300, steps)
    expect(result?.parts.map((part) => part.quantity)).toEqual([10.5, 69.5, 0, 20])
    expect(result?.quantity).toBe(100)
    expect(result?.amount).toBe(10.5 * 4300 + 69.5 * 4500 + 20 * 4700)
  })

  it('hisoblagichsiz: har qismda shu narxda sotilgani (litr yoki so‘m)', () => {
    const litr = previewSteps('quantity', 30, null, 6300, [step('c1', 6500, 20, 'quantity')])
    expect(litr).toMatchObject({ quantity: 50, amount: 20 * 6300 + 30 * 6500 })
    const sum = previewSteps('amount', 650_000, null, 6300, [step('c1', 6500, 630_000, 'amount')])
    expect(sum).toMatchObject({ quantity: 200, amount: 1_280_000 })
  })

  it('ko‘rsatkich yozilmagan yoki oraliqdan tashqarida — hisob chiqmaydi', () => {
    const empty = [step('c1', 4500, null)]
    expect(previewSteps('meter', 1150, 1000, 4300, empty)).toBeNull()
    expect(markProblem('meter', 1150, 1000, empty)).toEqual({ id: 'c1', error: 'markRequired' })
    for (const value of [999, 1151]) {
      const steps = [step('c1', 4500, value)]
      expect(previewSteps('meter', 1150, 1000, 4300, steps)).toBeNull()
      expect(markProblem('meter', 1150, 1000, steps)).toEqual({ id: 'c1', error: 'markRange' })
    }
    // Keyingi o'zgarishdagi raqam oldingisidan kichik bo'lolmaydi
    const steps = [step('c1', 4500, 1100), step('c2', 4600, 1050)]
    expect(markProblem('meter', 1150, 1000, steps)).toEqual({ id: 'c2', error: 'markRange' })
  })

  it('kolonka ishlamagan (0 litr) — ko‘rsatkich so‘ralmaydi', () => {
    const steps = [step('c1', 4500, null)]
    expect(markProblem('meter', 1000, 1000, steps)).toBeNull()
    expect(previewSteps('meter', 1000, 1000, 4300, steps)).toMatchObject({ quantity: 0, amount: 0 })
  })

  it('taxminiy: vaqtga mutanosib va doim oraliqda', () => {
    const times = { prevAt: '2026-12-14T05:00:00Z', until: '2026-12-14T15:00:00Z' }
    const at = (changeAt: string) => estimateMark(1000, 1200, { ...times, changeAt })
    expect(at('2026-12-14T07:30:00Z')).toBe(1050)
    expect(at('2026-12-14T01:00:00Z')).toBe(1000)
    expect(at('2026-12-14T20:00:00Z')).toBe(1200)
    expect(estimateMark(1200, 1000, { ...times, changeAt: times.until })).toBeNull()
  })

  it('taxminiy: yonidagi aniq ko‘rsatkichdan foydalanadi', () => {
    const times = { prevAt: '2026-12-14T05:00:00Z', until: '2026-12-14T15:00:00Z' }
    const draft = {
      ...EMPTY_DRAFT,
      marks: { c1: { value: '1180', mode: 'meter' as const, source: 'manual' as const } },
    }
    const fields = [
      markField(change({ startsAt: '2026-12-14T07:00:00Z' }), 'meter', draft, false),
      markField(change({ id: 'c2', startsAt: '2026-12-14T11:00:00Z' }), 'meter', draft, false),
    ]
    // 1180 (07:00) → 1200 (15:00): 11:00 da yarmi
    expect(estimateStep(fields, 'c2', 1000, 1200, times)).toBe(1190)
  })

  it('hozirgi ko‘rsatkich o‘zgarsa — taxmin o‘chadi, qo‘lda yozilgani qoladi', () => {
    const manual = { value: '1060', mode: 'meter' as const, source: 'manual' as const }
    expect(withoutEstimates({ c1: manual, c2: { ...manual, source: 'estimate' } })).toEqual({
      c1: manual,
    })
  })

  it('boshqa kassir yozgan ko‘rsatkichni faqat rahbar o‘zgartiradi', () => {
    const saved = change({
      mark: {
        mode: 'meter',
        value: 1060.5,
        source: 'manual',
        mine: false,
        byName: 'Kassir 1',
        at: '2026-12-14T07:02:00Z',
      },
    })
    expect(markField(saved, 'meter', EMPTY_DRAFT, false)).toMatchObject({
      text: '1060,5',
      value: 1060.5,
      readOnly: true,
      dirty: false,
    })
    expect(markField(saved, 'meter', EMPTY_DRAFT, true).readOnly).toBe(false)
    // Kolonkaga hisoblagich keyin qo'yilgan bo'lsa, eski raqam ishlatilmaydi
    expect(markField(saved, 'quantity', EMPTY_DRAFT, false).value).toBeNull()
  })

  it('saqlangandan keyingi o‘zgarish qayta hisobga faqat "hozirgi" tanlansa kiradi', () => {
    const prices = {
      prevAt: '2026-12-13T18:00:00Z',
      until: '2026-12-14T10:00:00Z',
      basePrice: 4300,
      changes: [change(), change({ id: 'c2', later: true })],
    }
    const reopened = line({ row: row({ isLocked: false }), prices })
    expect(activeChanges(reopened, false).map((item) => item.id)).toEqual(['c1'])
    expect(activeChanges(reopened, true).map((item) => item.id)).toEqual(['c1', 'c2'])
    expect(activeChanges(line({ prices }), false)).toHaveLength(2)
    expect(activeChanges(line(), false)).toEqual([])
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
