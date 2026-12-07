import { describe, expect, it } from 'vitest'
import {
  cellRef,
  columnIndex,
  columnName,
  createEvaluator,
  evaluateFormula,
  parseCellRef,
  parseNumber,
} from './formula'

const SHEET = [
  ['Sana', 'Avto', 'Kirim', 'Chiqim', 'Natija'],
  ['01.12.2026', '10', '1 000 000', '250000', '=C2-D2'],
  ['02.12.2026', '12', '1200000', '300000', '=C3-D3'],
  ['03.12.2026', '8', '800000', '', '=C4-D4'],
  ['Jami', '=SUM(B2:B4)', '=SUM(C2:C4)', '=SUM(D2:D4)', '=SUM(E2:E4)'],
]

describe('manzillar', () => {
  it('ustun harflari', () => {
    expect(columnName(0)).toBe('A')
    expect(columnName(25)).toBe('Z')
    expect(columnName(26)).toBe('AA')
    expect(columnIndex('A')).toBe(0)
    expect(columnIndex('aa')).toBe(26)
    expect(cellRef(4, 2)).toBe('C5')
    expect(parseCellRef('C5')).toEqual({ row: 4, col: 2 })
    expect(parseCellRef('C0')).toBeNull()
    expect(parseCellRef('5C')).toBeNull()
  })

  it('sonlarni o‘qish: bo‘sh joy va vergul', () => {
    expect(parseNumber('1 250 000')).toBe(1250000)
    expect(parseNumber('12,5')).toBe(12.5)
    expect(parseNumber('-3')).toBe(-3)
    expect(parseNumber('Jami')).toBeNull()
    expect(parseNumber('12a')).toBeNull()
  })
})

describe('formulalar', () => {
  const value = createEvaluator(SHEET)

  it('arifmetika va katak manzillari', () => {
    expect(value(1, 4)).toBe(750000)
    expect(value(3, 4)).toBe(800000) // bo'sh katak = 0
    expect(evaluateFormula('=2+3*4')).toBe(14)
    expect(evaluateFormula('=(2+3)*4')).toBe(20)
    expect(evaluateFormula('=-2^2')).toBe(4)
    expect(evaluateFormula('=2^3^2')).toBe(64)
    expect(evaluateFormula('=0.1+0.2')).toBe(0.3)
    expect(evaluateFormula('=10/4')).toBe(2.5)
  })

  it('SUM, AVERAGE, MIN, MAX, COUNT', () => {
    expect(value(4, 1)).toBe(30)
    expect(value(4, 2)).toBe(3000000)
    expect(value(4, 4)).toBe(2450000)
    expect(evaluateFormula('=AVERAGE(B2:B4)', SHEET)).toBe(10)
    expect(evaluateFormula('=MIN(B2:B4)', SHEET)).toBe(8)
    expect(evaluateFormula('=MAX(B2:B4; 20)', SHEET)).toBe(20)
    // Matn va bo'sh kataklar sanalmaydi
    expect(evaluateFormula('=COUNT(A1:D4)', SHEET)).toBe(8)
    expect(evaluateFormula('=sum(b2:b3)*2', SHEET)).toBe(44)
    expect(evaluateFormula('=ROUND(10/3, 2)')).toBe(3.33)
    expect(evaluateFormula('=ABS(B2-B3)', SHEET)).toBe(2)
  })

  it('$ belgili manzillar', () => {
    expect(evaluateFormula('=$B$2+B$3', SHEET)).toBe(22)
  })

  it('xatolar', () => {
    expect(evaluateFormula('=1/0')).toBe('#DIV/0!')
    expect(evaluateFormula('=A1+1', SHEET)).toBe('#VALUE!')
    expect(evaluateFormula('=FOO(1)')).toBe('#NAME?')
    expect(evaluateFormula('=2+')).toBe('#ERROR!')
    expect(evaluateFormula('=(2')).toBe('#ERROR!')
    expect(evaluateFormula('=B2:B4', SHEET)).toBe('#VALUE!')
    expect(evaluateFormula('=AVERAGE(A1:A2)', SHEET)).toBe('#DIV/0!')
  })

  it('aylanma havola', () => {
    const loop = createEvaluator([['=B1', '=A1'], ['=A1+1']])
    expect(loop(0, 0)).toBe('#CYCLE!')
    expect(loop(0, 1)).toBe('#CYCLE!')
    expect(loop(1, 0)).toBe('#CYCLE!')
  })

  it('xato tarqaladi', () => {
    const sheet = createEvaluator([['=1/0', '=A1*2', '=SUM(A1:B1)']])
    expect(sheet(0, 1)).toBe('#DIV/0!')
    expect(sheet(0, 2)).toBe('#DIV/0!')
  })

  it('oddiy qiymatlar', () => {
    const sheet = createEvaluator([['Matn', '42', '']])
    expect(sheet(0, 0)).toBe('Matn')
    expect(sheet(0, 1)).toBe(42)
    expect(sheet(0, 2)).toBeNull()
    expect(sheet(5, 5)).toBeNull()
  })
})
