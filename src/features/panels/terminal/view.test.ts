// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { readDay } from '@/lib/dayParam'
import { panelPath } from '@/app/navigation'
import { periodSpan, readView, terminalLink, writeView } from './view'

const TODAY = '2026-12-20'
const read = (query: string, seesAll = true) => readView(new URLSearchParams(query), TODAY, seesAll)

describe('manzildan o‘qish', () => {
  it('odatda: hamma karta, shu oy, kunma-kun', () => {
    expect(read('')).toEqual({
      kind: null,
      section: 'days',
      period: 'month',
      day: null,
      span: { from: '2026-12-01', to: TODAY },
    })
  })

  it('karta va kun', () => {
    expect(read('karta=humo&kun=2026-12-05')).toMatchObject({
      kind: 'humo',
      day: '2026-12-05',
      span: { from: '2026-12-05', to: '2026-12-05' },
    })
  })

  it('noto‘g‘ri yoki kelajakdagi qiymatlar tashlab yuboriladi', () => {
    expect(read('karta=tilla&kun=2026-12-21&bolim=x&davr=y')).toEqual(read(''))
    expect(read('kun=2026-02-31').day).toBeNull()
  })

  it('kassirga kunma-kun hisob yopiq: o‘zi kiritadigan bo‘lim ochiladi', () => {
    expect(read('bolim=kunlar', false)).toMatchObject({ section: 'entry', day: TODAY })
  })

  it('oraliq teskari yoki juda uzun bo‘lsa — tuzatiladi', () => {
    expect(read('davr=oraliq&dan=2026-12-10&gacha=2026-12-02').span).toEqual({
      from: '2026-12-02',
      to: '2026-12-10',
    })
    expect(read('davr=oraliq&dan=2025-01-01&gacha=2026-12-20').span).toEqual({
      from: '2026-09-19',
      to: '2026-12-20',
    })
  })
})

it('davrlar', () => {
  expect(periodSpan('week', TODAY)).toEqual({ from: '2026-12-14', to: TODAY })
  expect(periodSpan('last30', TODAY)).toEqual({ from: '2026-11-21', to: TODAY })
  expect(periodSpan('previous', TODAY)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
})

it('yozish: boshqa parametrlar qoladi, davr tanlansa kun yopiladi', () => {
  const next = writeView(new URLSearchParams('demo=1&kun=2026-12-05&karta=humo'), {
    period: 'week',
  })
  expect(next.toString()).toBe('demo=1&karta=humo&davr=hafta')
})

describe('panellararo havola', () => {
  it('Terminalning aniq kuni va kartasi', () => {
    expect(terminalLink('2026-12-05')).toBe('/terminal?kun=2026-12-05')
    expect(read(terminalLink('2026-12-05', 'humo').split('?')[1] ?? '')).toMatchObject({
      kind: 'humo',
      day: '2026-12-05',
    })
  })

  it('kun bilan ishlaydigan panel o‘sha kunda, qolgani o‘zi ochiladi', () => {
    expect(panelPath('cash', '2026-12-05')).toBe('/naqd-pul?kun=2026-12-05')
    expect(panelPath('terminal', '2026-12-05')).toBe(terminalLink('2026-12-05'))
    expect(panelPath('nasiya', '2026-12-05')).toBe('/nasiya')
    expect(panelPath('kassa', null)).toBe('/kassa')
  })

  it('o‘tgan kun o‘qiladi, bugun va kelajak — parametrsiz holat', () => {
    expect(readDay(new URLSearchParams('kun=2026-12-05'), TODAY)).toBe('2026-12-05')
    expect(readDay(new URLSearchParams(`kun=${TODAY}`), TODAY)).toBeNull()
    expect(readDay(new URLSearchParams('kun=salom'), TODAY)).toBeNull()
  })
})
