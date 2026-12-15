import { describe, expect, it } from 'vitest'
import {
  COINS,
  NOTES,
  countsToDraft,
  draftToCounts,
  gapTone,
  parsePieces,
  pieceCount,
  sameCounts,
  stepPieces,
  sumCounts,
} from './calc'

describe('naqd pul hisobi', () => {
  it('kupyuralar kattasidan kichigiga', () => {
    expect([...NOTES]).toEqual([...NOTES].sort((a, b) => b - a))
    expect([...COINS]).toEqual([...COINS].sort((a, b) => b - a))
    expect(NOTES[0]).toBe(200_000)
  })

  it('sonni o‘qish: bo‘sh — 0, noto‘g‘ri — null', () => {
    expect(parsePieces('')).toBe(0)
    expect(parsePieces(' 12 ')).toBe(12)
    expect(parsePieces('1 200')).toBe(1200)
    expect(parsePieces('-1')).toBeNull()
    expect(parsePieces('1.5')).toBeNull()
    expect(parsePieces('abc')).toBeNull()
    expect(parsePieces('100001')).toBeNull()
    expect(parsePieces('100000')).toBe(100_000)
  })

  it('maydonlardan sonlar va jami summa (bazadagi bilan bir xil)', () => {
    const { counts, invalid } = draftToCounts(
      { '200000': '2', '5000': '3', '1000': '0', '50000': '' },
      NOTES,
    )
    expect(invalid).toEqual([])
    expect(counts).toEqual({ '200000': 2, '5000': 3 })
    const coins = draftToCounts({ '500': '2' }, COINS).counts
    expect(sumCounts(counts) + sumCounts(coins)).toBe(416_000)
    expect(pieceCount(counts)).toBe(5)
  })

  it('noto‘g‘ri maydon ko‘rsatiladi', () => {
    expect(draftToCounts({ '200000': 'x', '1000': '4' }, NOTES)).toEqual({
      counts: { '1000': 4 },
      invalid: ['200000'],
    })
  })

  it('saqlangan sonlar maydonga qaytadi va solishtiriladi', () => {
    expect(countsToDraft({ '200000': 3, '1000': 0 })).toEqual({ '200000': '3' })
    expect(sameCounts({ '200000': 3 }, { '200000': 3, '1000': 0 })).toBe(true)
    expect(sameCounts({ '200000': 3 }, { '200000': 2 })).toBe(false)
  })

  it('± tugmalari 0 dan pastga tushmaydi', () => {
    expect(stepPieces('', 1)).toBe('1')
    expect(stepPieces('1', -1)).toBe('')
    expect(stepPieces('', -1)).toBe('')
    expect(stepPieces('9', 1)).toBe('10')
  })

  it('farq: kamomad, ortiqcha, mos', () => {
    expect(gapTone(0)).toBe('ok')
    expect(gapTone(0.4)).toBe('ok')
    expect(gapTone(-5000)).toBe('short')
    expect(gapTone(2000)).toBe('over')
  })
})
