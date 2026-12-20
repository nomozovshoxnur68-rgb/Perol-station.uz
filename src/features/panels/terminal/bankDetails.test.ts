// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { CellValue } from '@/lib/xlsx'
import { parseDetails } from './bankDetails'
import { hideLongNumbers, maskCard } from './cards'

/** Hamma raqamlar to'qima: haqiqiy ko'chirma yoki karta raqami bu yerga yozilmaydi */

const HEAD: CellValue[] = ['Дата', '№ док', 'Счёт', 'Дебет', 'Кредит', 'Детали']
const row = (debit: string, credit: string, details: string): CellValue[] => [
  '05.12.2026',
  '1',
  '00000000000000000000',
  debit,
  credit,
  details,
]
const uzcard = (credit: string, card: string, qr = '') =>
  row(
    '',
    credit,
    `Покупка товаров на сумму ${qr}05.12.2026 10:42:11 TID: 30100001 RRN:100200300400 ПК ${credit} ${card} SHOP`,
  )
const humo = (amount: string, card: string, word = 'Оплата', debit = '') =>
  row(
    debit,
    debit ? '' : amount,
    `Терминал (05.12.2026 23:59:07 (06.12.2026)) - ${word} на сумму ${amount} ПК ${card}, TID 12D001GA, RRN 100200300401`,
  )

describe('parseDetails', () => {
  it('Uzcard qatori: vaqt, terminal, RRN va kartaning oxirgi 4 raqami', () => {
    const result = parseDetails([HEAD, uzcard('150,000.00', '8600000000001234')])
    expect(result?.items).toEqual([
      {
        time: '2026-12-05T10:42:11+05:00',
        amount: 150_000,
        type: 'payment',
        kind: 'uzcard',
        id: '100200300400',
        terminal: '30100001',
        card: '**** 1234',
      },
    ])
  })

  it("QR to'lov: kartasiz, alohida tur", () => {
    const result = parseDetails([HEAD, uzcard('80,000.00', '9999000000000000', 'TEZ QR ')])
    expect(result?.items[0]).toMatchObject({ kind: 'other', description: 'QR', amount: 80_000 })
    expect(result?.items[0]).not.toHaveProperty('card')
  })

  it("Humo terminali: karta turi raqamning boshidan, kech to'lov o'z kunida", () => {
    const result = parseDetails([
      HEAD,
      humo('60,000.00', '9860000000000001'),
      humo('61,000.00', '4000000000000002'),
      humo('62,000.00', '5500000000000003'),
      humo('63,000.00', '6200000000000004'),
    ])
    expect(result?.items.map((item) => item.kind)).toEqual([
      'humo',
      'visa',
      'mastercard',
      'unionpay',
    ])
    expect(result?.items[0]?.time).toBe('2026-12-05T23:59:07+05:00')
  })

  it("bekor qilingan to'lov — qaytarish", () => {
    const result = parseDetails([
      HEAD,
      humo('60,000.00', '9860000000000001'),
      humo('60,000.00', '9860000000000001', 'Отмена оплаты', '60,000.00'),
    ])
    expect(result?.items.map((item) => item.type)).toEqual(['payment', 'refund'])
  })

  it("komissiya va o'tkazma — xizmat; summasi mos kelmagan to'lov — tushunarsiz", () => {
    const result = parseDetails([
      HEAD,
      uzcard('150,000.00', '8600000000001234'),
      row('1,500.00', '', 'Комиссия банка за 05.12.2026 TID: 30100001'),
      row('900,000.00', '', 'Перевод между счетами'),
      row('', '70,000.00', String(uzcard('71,000.00', '8600000000001235')[5])),
      row('', '70,000.00', 'Непонятная запись TID: 30100001 RRN:100200300499'),
    ])
    expect(result).toMatchObject({ service: 2, skipped: 2 })
    expect(result?.items).toHaveLength(1)
  })

  it("to'liq karta raqami natijaning hech qayerida qolmaydi", () => {
    const text = JSON.stringify(
      parseDetails([
        HEAD,
        uzcard('150,000.00', '8600000000001234'),
        humo('60,000.00', '9860000000000001'),
      ]),
    )
    expect(text).not.toMatch(/\d{13,}/)
    expect(text).not.toContain('SHOP')
  })

  it("boshqa turdagi fayl — null (oddiy o'qishga qoladi)", () => {
    expect(
      parseDetails([
        ['Дата', 'Сумма'],
        ['05.12.2026', 1000],
      ]),
    ).toBeNull()
  })
})

describe('karta raqamini yashirish', () => {
  it('faqat oxirgi 4 raqam qoladi', () => {
    expect(maskCard('8600 0000 0000 1234')).toBe('**** 1234')
    expect(maskCard('860000******1234')).toBe('**** 1234')
  })
  it('matn ichidagi uzun raqam ham yashiriladi', () => {
    expect(hideLongNumbers('karta 8600000000001234 dan')).not.toMatch(/\d{13}/)
  })
})
