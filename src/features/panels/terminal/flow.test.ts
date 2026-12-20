// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  byHour,
  cancelledIds,
  clockOf,
  filterItems,
  flowState,
  mapFlowDay,
  pickRange,
  sumItems,
  sumKinds,
  toVolume,
  type FlowItem,
} from './flow'

const item = (over: Partial<FlowItem>): FlowItem => ({
  id: 'a',
  origin: 'bank_file',
  kind: 'humo',
  direction: 'in',
  amount: 100_000,
  at: '2026-12-05T10:42:11+05:00',
  moved: false,
  terminalNo: 'T1',
  terminal: null,
  card: '**** 1234',
  reference: '100200300400',
  description: null,
  file: null,
  ...over,
})

const day = (over: Record<string, unknown>) =>
  mapFlowDay({ day: '2026-12-05', count: 2, paid: 300_000, refunds: 1, refunded: 100_000, ...over })

describe('kun hisobi', () => {
  it("qaytarilgan to'lov jamidan ayiriladi, soniga qo'shilmaydi", () => {
    const totals = sumItems([
      item({ id: 'a' }),
      item({ id: 'b', direction: 'out' }),
      item({ id: 'c', kind: 'uzcard', amount: 250_000, reference: '2' }),
    ])
    expect(totals).toMatchObject({
      count: 2,
      net: 250_000,
      refunds: 1,
      refunded: 100_000,
      top: 250_000,
    })
    expect(totals.kinds).toEqual([
      { kind: 'uzcard', count: 1, net: 250_000 },
      { kind: 'humo', count: 1, net: 0 },
    ])
  })

  it('holat: mos, farq, kiritilmagan, bank fayli yoʻq', () => {
    expect(flowState(day({ entered: 200_000 }))).toBe('match')
    expect(flowState(day({ entered: 200_999 }))).toBe('match')
    expect(flowState(day({ entered: 201_000 }))).toBe('gap')
    expect(flowState(day({ entered: null }))).toBe('notEntered')
    expect(flowState(day({ count: 0, refunds: 0, entered: 200_000 }))).toBe('noBank')
  })

  it('bir necha kunning karta turi jamlanadi', () => {
    const kinds = [{ kind: 'humo', count: 1, net: 10 }]
    expect(sumKinds([day({ kinds }), day({ kinds })])).toEqual([
      { kind: 'humo', count: 2, net: 20 },
    ])
  })

  it("litr faqat narx ma'lum bo'lganda hisoblanadi", () => {
    const fuel = { name: { uz: 'Propan', ru: 'Пропан' }, unit: 'l' as const, price: 5_600 }
    expect(toVolume(56_000, fuel)).toBe(10)
    expect(toVolume(56_000, null)).toBeNull()
    expect(day({ fuel: { name_uz: 'P', name_ru: 'P', unit: 'l', price: 0 } }).fuel).toBeNull()
  })
})

describe("to'lovlar ro'yxati", () => {
  it('soat Toshkent vaqti bilan, koʻchirilgani soatlarga kirmaydi', () => {
    expect(clockOf('2026-12-04T21:08:00Z')).toBe('02:08')
    const hours = byHour([item({}), item({ id: 'b', moved: true })])
    expect(hours[10]).toEqual({ net: 100_000, count: 1 })
    expect(hours.reduce((sum, hour) => sum + hour.count, 0)).toBe(1)
  })

  it("qaytarilgan to'lov RRN bo'yicha topiladi", () => {
    const rows = [
      item({ id: 'a' }),
      item({ id: 'b', direction: 'out' }),
      item({ id: 'c', reference: '9' }),
    ]
    expect([...cancelledIds(rows)]).toEqual(['a'])
  })

  it('qidiruv: summa, karta, RRN; karta turi va terminal', () => {
    const rows = [
      item({ id: 'a' }),
      item({ id: 'b', kind: 'visa', card: '**** 7777', reference: '55', amount: 123_000 }),
      item({ id: 'c', terminalNo: null, card: null, reference: null }),
    ]
    const find = (query: string) =>
      filterItems(rows, { kind: null, terminal: undefined, query }).map((row) => row.id)
    expect(find('123 000')).toEqual(['b'])
    expect(find('7777')).toEqual(['b'])
    expect(find('3004')).toEqual(['a'])
    expect(filterItems(rows, { kind: 'visa', terminal: undefined, query: '' })).toHaveLength(1)
    expect(filterItems(rows, { kind: null, terminal: null, query: '' })).toHaveLength(1)
  })

  it("ko'chirish oralig'i: oxirgi daqiqa kiradi, boshqa kun va ko'chirilgani kirmaydi", () => {
    const at = (id: string, time: string, over = {}) =>
      item({ id, at: `2026-12-03T${time}+05:00`, ...over })
    const rows = [
      at('a', '00:00:00'),
      at('b', '17:04:59'),
      at('c', '17:05:00'),
      at('d', '09:00:00', { moved: true }),
      at('e', '09:00:00', { terminalNo: 'T2' }),
      item({ id: 'f', at: '2026-12-04T09:00:00+05:00' }),
    ]
    const ids = (terminal?: string) =>
      pickRange(rows, '2026-12-03', terminal, '00:00', '17:04').map((row) => row.id)
    expect(ids('T1')).toEqual(['a', 'b'])
    expect(ids()).toEqual(['a', 'b', 'e'])
  })
})
