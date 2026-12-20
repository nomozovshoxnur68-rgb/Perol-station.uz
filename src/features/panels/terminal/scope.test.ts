// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { FlowDay, KindSum } from './flow'
import {
  commonUnit,
  compareDays,
  linesToFlow,
  railCards,
  scopeDay,
  scopeDays,
  scopeTotals,
  signedNumber,
  wrongKinds,
} from './scope'

const sum = (list: readonly KindSum[]) => list.reduce((all, item) => all + item.net, 0)
const kind = (name: KindSum['kind'], net: number, count = 1): KindSum => ({
  kind: name,
  count,
  net,
})

/** Kun: bank = null — fayl yuklanmagan; entered = null — kassaga kiritilmagan */
function flow(day: string, entered: KindSum[] | null, bank: KindSum[] | null): FlowDay {
  return {
    day,
    count: (bank ?? []).reduce((all, item) => all + item.count, 0),
    paid: sum(bank ?? []),
    refunds: 0,
    refunded: 0,
    moved: 0,
    kinds: bank ?? [],
    terminals: [],
    entered: entered ? sum(entered) : null,
    enteredCount: (entered ?? []).reduce((all, item) => all + item.count, 0),
    enteredKinds: entered ?? [],
    sale: null,
    fuel: { name: { uz: 'Propan', ru: 'Пропан' }, unit: 'l', price: 5600 },
  }
}

describe('kun holati', () => {
  it('kiritilgan pul bankka teng — mos', () => {
    const day = flow('2026-12-04', [kind('humo', 100_000)], [kind('humo', 100_000)])
    expect(scopeDay(day, null)).toMatchObject({ state: 'match', diff: 0, entered: 100_000 })
    expect(scopeDay(day, 'humo')).toMatchObject({ state: 'match', diff: 0 })
  })

  it('bir karta kam kiritilgan: Umumiy ham, o‘sha karta ham farqni ko‘rsatadi', () => {
    const day = flow(
      '2026-12-03',
      [kind('humo', 100_000), kind('uzcard', 50_000)],
      [kind('humo', 340_000), kind('uzcard', 50_000)],
    )
    expect(scopeDay(day, null)).toMatchObject({ state: 'gap', diff: 240_000 })
    expect(scopeDay(day, 'humo')).toMatchObject({ state: 'gap', diff: 240_000 })
    expect(scopeDay(day, 'uzcard')).toMatchObject({ state: 'match' })
  })

  it('jami teng, lekin karta turi adashgan', () => {
    const day = flow('2026-12-05', [kind('visa', 70_000)], [kind('mastercard', 70_000)])
    expect(scopeDay(day, null)).toMatchObject({ state: 'kinds', diff: 0 })
    expect(wrongKinds(day)).toEqual(['visa', 'mastercard'])
    expect(scopeDay(day, 'visa')).toMatchObject({ state: 'missing', diff: -70_000 })
    expect(scopeDay(day, 'mastercard')).toMatchObject({ state: 'notEntered', diff: 70_000 })
  })

  it('bank fayli yo‘q kun xato deb hisoblanmaydi', () => {
    const day = flow('2026-12-20', [kind('humo', 100_000)], null)
    expect(scopeDay(day, null)).toMatchObject({ state: 'noBank', diff: null, bank: null })
    expect(scopeDay(day, 'humo')).toMatchObject({ state: 'noBank', diff: null })
    expect(scopeDay(day, 'uzcard')).toBeNull()
  })
})

describe('jami', () => {
  const days = [
    flow('2026-12-03', [kind('humo', 100_000, 2)], [kind('humo', 340_000, 3)]),
    flow('2026-12-02', [kind('humo', 50_000)], [kind('humo', 50_000)]),
    flow('2026-12-01', [kind('uzcard', 80_000, 4)], null),
  ]

  it('farq faqat bank fayli bor kunlardan olinadi', () => {
    expect(scopeTotals(scopeDays(days, null))).toMatchObject({
      entered: 230_000,
      bank: 390_000,
      diff: 240_000,
      count: 8,
      problems: 1,
      noBank: 1,
      days: 3,
      compared: true,
    })
  })

  it('kartalar yig‘indisi Umumiyga teng', () => {
    const [all, ...kinds] = railCards(days, [], null)
    expect(kinds.map((card) => card.scope)).toEqual(['uzcard', 'humo'])
    for (const key of ['entered', 'bank', 'count', 'diff'] as const) {
      expect(kinds.reduce((total, card) => total + card.totals[key], 0)).toBe(all?.totals[key])
    }
    expect(kinds.reduce((total, card) => total + (card.share ?? 0), 0)).toBeCloseTo(100)
  })

  it('qabul qilinadigan karta puli bo‘lmasa ham ko‘rinadi', () => {
    expect(railCards(days, ['visa'], null).map((card) => card.scope)).toEqual([
      null,
      'uzcard',
      'humo',
      'visa',
    ])
  })

  it('hajm: bitta kunniki noma’lum bo‘lsa — jami ham ko‘rsatilmaydi', () => {
    const [first, ...rest] = days
    expect(scopeTotals(scopeDays(days, null)).volume).toBeGreaterThan(0)
    expect(scopeTotals(scopeDays([{ ...first!, fuel: null }, ...rest], null)).volume).toBeNull()
  })

  it('birlik: litr va m³ aralashsa — yo‘q, noma’lum kun hisobga olinmaydi', () => {
    const [first, second] = days
    expect(commonUnit([first!, { ...second!, fuel: null }])).toBe('l')
    expect(commonUnit([first!, { ...second!, fuel: { ...second!.fuel!, unit: 'm3' } }])).toBeNull()
  })
})

describe('boshqa panellar bilan', () => {
  it('teng bo‘lmagan kunlarnigina qaytaradi, ikki tomondan ham', () => {
    expect(
      compareDays(
        [
          { day: '2026-12-02', entered: 100 },
          { day: '2026-12-01', entered: 50 },
        ],
        [
          { day: '2026-12-01', terminalNet: 50 },
          { day: '2026-12-02', terminalNet: 70 },
          { day: '2026-12-03', terminalNet: 10 },
        ],
      ),
    ).toEqual([
      { day: '2026-12-02', diff: -30 },
      { day: '2026-12-03', diff: 10 },
    ])
  })

  it('kassirning o‘z qatorlaridan kunlar yig‘iladi', () => {
    const line = (over: object) =>
      ({
        day: '2026-12-01',
        kind: 'humo',
        payCount: 1,
        paid: 100,
        refunded: 0,
        net: 100,
        autoNet: null,
        autoCount: 0,
        ...over,
      }) as Parameters<typeof linesToFlow>[0][number]
    const [day] = linesToFlow([line({}), line({ net: 50, paid: 50 }), line({ kind: 'uzcard' })])
    expect(day).toMatchObject({ entered: 250, enteredCount: 3, count: 0 })
    expect(day?.enteredKinds).toEqual([kind('humo', 150, 2), kind('uzcard', 100)])
  })
})

it('farq ishorasi', () => {
  expect(signedNumber(0)).toBe('0')
  expect(signedNumber(340_000).replace(/\s/g, ' ')).toBe('+340 000')
  expect(signedNumber(-340_000).replace(/\s/g, ' ')).toBe('−340 000')
})
