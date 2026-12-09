import { describe, expect, it } from 'vitest'
import { detectKind, parseAmount, parseCsv, parseDateTime, parseStatement } from './bankStatement'

describe("bank ko'chirmasi", () => {
  it("summalarni har xil yozuvdan o'qiydi", () => {
    expect(parseAmount('150 000,00')).toBe(150000)
    expect(parseAmount('150,000.50')).toBe(150000.5)
    expect(parseAmount('1.250.000')).toBe(1250000)
    expect(parseAmount('-5 000')).toBe(-5000)
    expect(parseAmount('12,5')).toBe(12.5)
    expect(parseAmount('45 000 soʻm')).toBe(45000)
    expect(parseAmount(2500)).toBe(2500)
    expect(parseAmount('Итого')).toBeNull()
    expect(parseAmount('')).toBeNull()
  })

  it("sanani Toshkent vaqti bilan o'qiydi", () => {
    expect(parseDateTime('15.12.2026 10:42')).toBe('2026-12-15T10:42:00+05:00')
    expect(parseDateTime('15/12/26')).toBe('2026-12-15T00:00:00+05:00')
    expect(parseDateTime('2026-12-15 08:05:09')).toBe('2026-12-15T08:05:09+05:00')
    expect(parseDateTime('2026-12-15T05:42:00.000Z')).toBe('2026-12-15T05:42:00.000Z')
    expect(parseDateTime('15.12.2026', '10:42')).toBe('2026-12-15T10:42:00+05:00')
    // Excel soni: 46371.5 = 2026-12-15 12:00
    expect(parseDateTime(46371.5)).toBe('2026-12-15T12:00:00+05:00')
    expect(parseDateTime('32.13.2026')).toBeNull()
    expect(parseDateTime('Jami')).toBeNull()
  })

  it("to'lov turini matn yoki karta raqamidan topadi", () => {
    expect(detectKind('UZCARD')).toBe('uzcard')
    expect(detectKind('', 'Оплата через Payme')).toBe('payme')
    expect(detectKind('', '', '9860 12** **** 4411')).toBe('humo')
    expect(detectKind('', '', '8600 55** **** 1234')).toBe('uzcard')
    expect(detectKind('Visa')).toBeNull()
  })

  it("kirim/chiqim ustunli ko'chirma (rus tilida)", () => {
    const rows = [
      ['ООО "Zapravka"', null, null],
      ['Выписка по терминалу', null, null],
      ['Дата операции', 'RRN', 'Номер карты', 'Кредит', 'Дебет', 'Назначение'],
      ['15.12.2026 09:10', '412233', '8600 12** **** 1234', '150 000,00', '', 'Оплата'],
      ['15.12.2026 09:40', '412240', '9860 33** **** 0001', '', '20 000,00', 'Возврат'],
      ['15.12.2026 10:05', '412251', '', '45 000,00', '', 'Click'],
      ['Итого', '', '', '195 000,00', '20 000,00', ''],
    ]
    const result = parseStatement(rows, 'other')
    expect(result.headerRow).toBe(2)
    expect(result.skipped).toBe(1)
    expect(result.items).toEqual([
      {
        time: '2026-12-15T09:10:00+05:00',
        amount: 150000,
        type: 'payment',
        kind: 'uzcard',
        id: '412233',
        card: '8600 12** **** 1234',
        description: 'Оплата',
      },
      {
        time: '2026-12-15T09:40:00+05:00',
        amount: 20000,
        type: 'refund',
        kind: 'humo',
        id: '412240',
        card: '9860 33** **** 0001',
        description: 'Возврат',
      },
      {
        time: '2026-12-15T10:05:00+05:00',
        amount: 45000,
        type: 'payment',
        kind: 'click',
        id: '412251',
        description: 'Click',
      },
    ])
  })

  it('bitta summa ustuni (manfiy — chiqim) va standart tur', () => {
    const rows = [
      ['Sana', 'Vaqt', 'Summa', 'Izoh'],
      ['2026-12-15', 0.4458333333, 90000, 'Toʻlov'],
      ['2026-12-15', 0.5, -3000, 'Komissiya'],
    ]
    const result = parseStatement(rows, 'uzcard')
    expect(result.items).toEqual([
      {
        time: '2026-12-15T10:42:00+05:00',
        amount: 90000,
        type: 'payment',
        kind: 'uzcard',
        description: 'Toʻlov',
      },
      {
        time: '2026-12-15T12:00:00+05:00',
        amount: 3000,
        type: 'refund',
        kind: 'uzcard',
        description: 'Komissiya',
      },
    ])
    expect(result.defaulted).toBe(2)
  })

  it("sarlavha topilmasa — bo'sh natija", () => {
    expect(
      parseStatement(
        [
          ['a', 'b'],
          [1, 2],
        ],
        'other',
      ),
    ).toMatchObject({ headerRow: -1, items: [] })
  })

  it("CSV: ajratuvchini o'zi topadi, qo'shtirnoqni tushunadi", () => {
    expect(parseCsv('﻿Дата;Сумма;Описание\r\n15.12.2026;"1 000,50";"Оплата; чек"\r\n')).toEqual([
      ['Дата', 'Сумма', 'Описание'],
      ['15.12.2026', '1 000,50', 'Оплата; чек'],
    ])
    expect(parseCsv('date,amount\n2026-12-15,500')).toEqual([
      ['date', 'amount'],
      ['2026-12-15', '500'],
    ])
  })
})
