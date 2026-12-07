import { describe, expect, it } from 'vitest'
import {
  formatCompactNumber,
  formatNumber,
  formatPercent,
  formatPlate,
  formatQuantity,
  formatSignedUZS,
  formatUZS,
} from './format'

// Testlarda bo'shliqni oddiy " " ko'rinishida yozish uchun NBSP ni almashtiramiz
const plain = (text: string) => text.replaceAll(' ', ' ')

describe('formatNumber', () => {
  it('butun sonlarni 3 xonadan boʻladi', () => {
    expect(plain(formatNumber(25000000))).toBe('25 000 000')
    expect(plain(formatNumber(1000))).toBe('1 000')
    expect(formatNumber(999)).toBe('999')
    expect(formatNumber(0)).toBe('0')
  })

  it('kasr qismini vergul bilan yozadi va ortiqcha nollarni olib tashlaydi', () => {
    expect(plain(formatNumber(1250.5, 3))).toBe('1 250,5')
    expect(formatNumber(0.1234, 3)).toBe('0,123')
    expect(formatNumber(12.0, 3)).toBe('12')
  })

  it('manfiy sonlarni toʻgʻri koʻrsatadi, "-0" chiqarmaydi', () => {
    expect(plain(formatNumber(-350000))).toBe('-350 000')
    expect(formatNumber(-0.2)).toBe('0')
  })

  it('notoʻgʻri qiymat uchun chiziqcha qaytaradi', () => {
    expect(formatNumber(Number.NaN)).toBe('—')
    expect(formatNumber(Number.POSITIVE_INFINITY)).toBe('—')
  })

  it('raqam qatorga boʻlinib ketmasligi uchun NBSP ishlatadi', () => {
    expect(formatNumber(1000)).toBe('1 000')
  })
})

describe('formatUZS', () => {
  it('oʻzbek va rus tilida soʻm yozadi', () => {
    expect(plain(formatUZS(25000000, 'uz'))).toBe('25 000 000 soʻm')
    expect(plain(formatUZS(980000, 'ru'))).toBe('980 000 сум')
  })

  it('tiyinlarni yaxlitlaydi', () => {
    expect(plain(formatUZS(1499.6, 'uz'))).toBe('1 500 soʻm')
  })

  it('kirim/chiqim belgisini qoʻyadi', () => {
    expect(plain(formatSignedUZS(1250000, 'uz'))).toBe('+1 250 000 soʻm')
    expect(plain(formatSignedUZS(-350000, 'uz'))).toBe('-350 000 soʻm')
    expect(plain(formatSignedUZS(0, 'ru'))).toBe('0 сум')
  })
})

describe('formatQuantity', () => {
  it('oʻlchov birligini tilga qarab yozadi', () => {
    expect(plain(formatQuantity(1800, 'm3', 'uz'))).toBe('1 800 m³')
    expect(plain(formatQuantity(1250.5, 'l', 'ru'))).toBe('1 250,5 л')
    expect(plain(formatQuantity(42.125, 'kg', 'uz'))).toBe('42,125 kg')
  })
})

describe('formatCompactNumber va formatPercent', () => {
  it('katta sonlarni qisqartiradi', () => {
    expect(plain(formatCompactNumber(18_500_000, 'uz'))).toBe('18,5 mln')
    expect(plain(formatCompactNumber(20_000_000, 'ru'))).toBe('20 млн')
    expect(plain(formatCompactNumber(1_250_000_000, 'uz'))).toBe('1,3 mlrd')
    expect(plain(formatCompactNumber(250_000, 'uz'))).toBe('250 ming')
    expect(plain(formatCompactNumber(250_000, 'ru'))).toBe('250 тыс.')
    expect(plain(formatCompactNumber(5_000, 'uz'))).toBe('5 000')
    expect(formatCompactNumber(0, 'uz')).toBe('0')
  })

  it('foizni belgisiz yozadi', () => {
    expect(formatPercent(12.345)).toBe('12,3%')
    expect(formatPercent(-8)).toBe('8%')
  })
})

describe('formatPlate', () => {
  it('harf va raqam guruhlarini ajratadi', () => {
    expect(formatPlate('01A123BC')).toBe('01 A 123 BC')
    expect(formatPlate('01123ABC')).toBe('01 123 ABC')
    expect(formatPlate('10B456LA')).toBe('10 B 456 LA')
  })
})
