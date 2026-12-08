import { describe, expect, it } from 'vitest'
import {
  decimalToInput,
  emptyToNull,
  normalizePlate,
  parseDecimal,
  roundTo,
  validateDateTimeInput,
  validateDecimal,
  validatePlate,
  validateEmail,
  validateNewPassword,
  validatePhone,
  validateRequired,
  validateTaxId,
} from './validation'

describe('forma tekshiruvlari', () => {
  it('email', () => {
    expect(validateEmail('')).toBe('required')
    expect(validateEmail('  ')).toBe('required')
    expect(validateEmail('admin')).toBe('emailInvalid')
    expect(validateEmail('admin@zapravka')).toBe('emailInvalid')
    expect(validateEmail(' admin@zapravka.uz ')).toBeNull()
  })

  it('majburiy maydon va uzunlik', () => {
    expect(validateRequired('', 10)).toBe('required')
    expect(validateRequired('12345678901', 10)).toBe('tooLong')
    expect(validateRequired('Navoiy', 10)).toBeNull()
  })

  it('telefon ixtiyoriy, lekin yozilsa toʻgʻri boʻlishi kerak', () => {
    expect(validatePhone('')).toBeNull()
    expect(validatePhone('+998 90 123-45-67')).toBeNull()
    expect(validatePhone('(90) 123 45 67')).toBeNull()
    expect(validatePhone('abc')).toBe('phoneInvalid')
    expect(validatePhone('12-34')).toBe('phoneInvalid')
    expect(validatePhone('+998 90 123 45 67 89 00')).toBe('phoneInvalid')
  })

  it('STIR — 9 ta raqam', () => {
    expect(validateTaxId('')).toBeNull()
    expect(validateTaxId('123456789')).toBeNull()
    expect(validateTaxId('12345678')).toBe('taxIdInvalid')
    expect(validateTaxId('12345678a')).toBe('taxIdInvalid')
  })

  it('yangi parol: kamida 10 belgi, harf va raqam, ikkala maydon bir xil', () => {
    expect(validateNewPassword('abc12345', 'abc12345')).toEqual({
      password: 'passwordTooShort',
      confirmation: null,
    })
    expect(validateNewPassword('1234567890', '1234567890')).toEqual({
      password: 'passwordWeak',
      confirmation: null,
    })
    expect(validateNewPassword('parolsiz-parol', 'parolsiz-parol')).toEqual({
      password: 'passwordWeak',
      confirmation: null,
    })
    expect(validateNewPassword('zapravka2026', 'zapravka2027')).toEqual({
      password: null,
      confirmation: 'passwordMismatch',
    })
    expect(validateNewPassword('zapravka2026', 'zapravka2026')).toEqual({
      password: null,
      confirmation: null,
    })
    // Supabase Auth faqat lotin harfini hisoblaydi — kirillcha harfli parol rad etiladi
    expect(validateNewPassword('заправка2026', 'заправка2026').password).toBe('passwordWeak')
  })

  it('boʻsh matn — null', () => {
    expect(emptyToNull('  ')).toBeNull()
    expect(emptyToNull(' Toshkent ')).toBe('Toshkent')
  })
})

describe('sonlar', () => {
  it('vergul, nuqta va boʻshliq bilan yozilgan sonni oʻqiydi', () => {
    expect(parseDecimal('1 250,5')).toBe(1250.5)
    expect(parseDecimal('1250.5')).toBe(1250.5)
    expect(parseDecimal('1 000')).toBe(1000)
    expect(parseDecimal('')).toBeNull()
    expect(parseDecimal('12a')).toBeNull()
    expect(parseDecimal('1,2,3')).toBeNull()
  })

  it('miqdor va summa qoidalari', () => {
    expect(validateDecimal('')).toBe('required')
    expect(validateDecimal('', { required: false })).toBeNull()
    expect(validateDecimal('abc')).toBe('numberInvalid')
    expect(validateDecimal('0', { positive: true })).toBe('mustBePositive')
    expect(validateDecimal('0')).toBeNull()
    expect(validateDecimal('-5')).toBe('mustNotBeNegative')
    expect(validateDecimal('100001', { max: 100000 })).toBe('numberTooLarge')
    expect(validateDecimal('12,345', { decimals: 3 })).toBeNull()
    expect(validateDecimal('12,3456', { decimals: 3 })).toBe('tooManyDecimals')
    expect(validateDecimal('65000,5')).toBe('tooManyDecimals')
  })

  it('yaxlitlash va maydonga yozish', () => {
    expect(roundTo(12.3456, 3)).toBe(12.346)
    expect(roundTo(1.005, 2)).toBe(1.01)
    expect(decimalToInput(1250.5)).toBe('1250,5')
    expect(decimalToInput(null)).toBe('')
  })
})

describe('davlat raqami', () => {
  it('bazadagidek tozalanadi', () => {
    expect(normalizePlate('01 a 123-bc')).toBe('01A123BC')
    expect(normalizePlate('  ')).toBeNull()
  })

  it('ixtiyoriy, lekin yozilsa 2–15 belgi', () => {
    expect(validatePlate('')).toBeNull()
    expect(validatePlate('01 A 123 BC')).toBeNull()
    expect(validatePlate('A')).toBe('plateInvalid')
    expect(validatePlate('---')).toBe('plateInvalid')
    expect(validatePlate('1234567890123456')).toBe('plateInvalid')
  })
})

describe('sana va vaqt maydoni', () => {
  const now = new Date('2026-12-07T10:00:00Z') // Toshkentda 15:00
  it('toʻgʻri, notoʻgʻri va kelajakdagi vaqt', () => {
    expect(validateDateTimeInput('2026-12-07T14:59', now)).toBeNull()
    expect(validateDateTimeInput('2026-12-07T15:04', now)).toBeNull()
    expect(validateDateTimeInput('2026-12-07T15:10', now)).toBe('dateInFuture')
    expect(validateDateTimeInput('', now)).toBe('dateInvalid')
  })
})
