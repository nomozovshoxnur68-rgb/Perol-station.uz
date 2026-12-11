import { describe, expect, it } from 'vitest'
import { emptyDay, type FinanceDay } from '@/features/finance/calc'
import {
  autoShare,
  BANKNOTES,
  cashSteps,
  cashTime,
  changePercent,
  cleanBanknotes,
  nextRuleDay,
  sumBanknotes,
} from './calc'

const split = (cash: number, card = 0) => ({ cash, card, transfer: 0, total: cash + card })

describe('Kassani sanash', () => {
  it('kupyuralar summasini chiqaradi', () => {
    expect(sumBanknotes({ 200000: 2, 100000: 3, 5000: 1 })).toBe(705_000)
    expect(sumBanknotes({ 1000: -5, 2000: 1.5, abc: 3 })).toBe(0)
    expect([...BANKNOTES]).toEqual([...BANKNOTES].sort((a, b) => b - a))
  })

  it('boʻsh kupyuralar saqlanmaydi', () => {
    expect(cleanBanknotes({ 100000: 3, 50000: 0 })).toEqual({ 100000: 3 })
    expect(cleanBanknotes({ 100000: 0 })).toBeNull()
  })

  it('oʻtgan kunning sanogʻi oʻsha kunga yoziladi', () => {
    const now = new Date('2026-12-10T09:30:00Z')
    expect(cashTime('2026-12-10', 'closing', now)).toBe(now.toISOString())
    // Toshkentda 9-dekabr: 8-dekabr 19:00Z — 9-dekabr 19:00Z
    expect(cashTime('2026-12-09', 'opening', now)).toBe('2026-12-08T19:01:00.000Z')
    expect(cashTime('2026-12-09', 'closing', now)).toBe('2026-12-09T18:59:00.000Z')
  })
})

describe('Kassa sxemasi', () => {
  const day: FinanceDay = {
    ...emptyDay('2026-12-10'),
    fuel: split(5_000_000, 2_000_000),
    other: split(300_000),
    expense: split(400_000),
    cashOut: 4_000_000,
    opening: 1_000_000,
  }

  it('har bir ustun oldingisi tugagan joydan boshlanadi', () => {
    const steps = cashSteps(day)
    expect(steps.map((step) => step.code)).toEqual([
      'opening',
      'fuel',
      'income',
      'expense',
      'cashOut',
      'expected',
    ])
    const moves = steps.slice(1, -1)
    moves.forEach((step, index) => expect(step.from).toBe(steps[index]?.to))
    expect(steps.at(-1)).toMatchObject({ value: 1_900_000, from: 0 })
    expect(moves.at(-1)?.to).toBe(1_900_000)
  })

  it('kun boshi sanalmagan boʻlsa, noldan boshlaydi', () => {
    const steps = cashSteps({ ...day, opening: null })
    expect(steps[0]).toMatchObject({ code: 'opening', value: 0 })
    expect(steps.at(-1)?.value).toBe(900_000)
  })
})

describe('Ulushlar', () => {
  it('asos boʻlmasa, foiz chiqarilmaydi', () => {
    expect(changePercent(120, 100)).toBeCloseTo(20)
    expect(changePercent(120, 0)).toBeNull()
  })

  it('tizim yozganlarning ulushi', () => {
    expect(autoShare([])).toBe(0)
    expect(autoShare([{ source: 'manual' }, { source: 'service' }, { source: 'rule' }])).toBe(67)
  })
})

describe('Takrorlanadigan yozuvning keyingi kuni', () => {
  const rule = {
    every: 'month' as const,
    weekDay: null,
    monthDay: 5,
    startsOn: '2026-01-01',
    endsOn: null,
    isActive: true,
  }

  it('oylik, haftalik va kunlik', () => {
    expect(nextRuleDay(rule, '2026-12-10')).toBe('2027-01-05')
    expect(nextRuleDay(rule, '2026-12-05')).toBe('2026-12-05')
    // 31 — qisqa oyda oxirgi kun
    expect(nextRuleDay({ ...rule, monthDay: 31 }, '2027-02-10')).toBe('2027-02-28')
    // 2026-12-10 — payshanba, 1 — dushanba
    expect(nextRuleDay({ ...rule, every: 'week', weekDay: 1 }, '2026-12-10')).toBe('2026-12-14')
    expect(nextRuleDay({ ...rule, every: 'day' }, '2026-12-10')).toBe('2026-12-10')
  })

  it('toʻxtagan, tugagan va hali boshlanmagan', () => {
    expect(nextRuleDay({ ...rule, isActive: false }, '2026-12-10')).toBeNull()
    expect(nextRuleDay({ ...rule, endsOn: '2026-12-31' }, '2026-12-10')).toBeNull()
    expect(nextRuleDay({ ...rule, every: 'day', startsOn: '2027-03-01' }, '2026-12-10')).toBe(
      '2027-03-01',
    )
  })
})
