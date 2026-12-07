import { describe, expect, it } from 'vitest'
import {
  addDays,
  dateFromKey,
  formatDayMonth,
  formatShortMonth,
  formatShortWeekday,
  monthStartKey,
  weekStartKey,
  formatLongDate,
  formatTime,
  formatWeekday,
  getTashkentDateParts,
  getTashkentDayRange,
  getTashkentMonthRange,
  toDateKey,
  formatDateTime,
  fromTashkentInputValue,
  getTashkentLastDaysRange,
  isDateKey,
  toTashkentInputValue,
} from './dates'

describe('Toshkent kuni oraligʻi', () => {
  it('UTC boʻyicha kechqurun = Toshkentda ertasi kun', () => {
    // 20:00 UTC = 01:00 Toshkent (7-dekabr)
    expect(getTashkentDayRange(new Date('2026-12-06T20:00:00Z'))).toEqual({
      start: '2026-12-06T19:00:00.000Z',
      end: '2026-12-07T19:00:00.000Z',
    })
  })

  it('Toshkentda 23:59 hali ham oʻsha kun', () => {
    // 18:59:59 UTC = 23:59:59 Toshkent (6-dekabr)
    expect(getTashkentDayRange(new Date('2026-12-06T18:59:59Z'))).toEqual({
      start: '2026-12-05T19:00:00.000Z',
      end: '2026-12-06T19:00:00.000Z',
    })
  })

  it('yil almashinuvini toʻgʻri hisoblaydi', () => {
    expect(toDateKey(new Date('2026-12-31T19:30:00Z'))).toBe('2027-01-01')
    expect(toDateKey(new Date('2026-12-31T18:30:00Z'))).toBe('2026-12-31')
  })

  it('oy oraligʻini Toshkent boʻyicha beradi', () => {
    expect(getTashkentMonthRange(new Date('2026-12-15T10:00:00Z'))).toEqual({
      start: '2026-11-30T19:00:00.000Z',
      end: '2026-12-31T19:00:00.000Z',
    })
  })

  it('kun qismlarini qaytaradi', () => {
    expect(getTashkentDateParts(new Date('2026-12-06T10:00:00Z'))).toEqual({
      year: 2026,
      month: 12,
      day: 6,
      weekday: 0, // yakshanba
    })
  })
})

describe('sana va vaqt formatlari', () => {
  const date = new Date('2026-12-06T04:57:00Z') // Toshkentda 09:57

  it('uzun sana', () => {
    expect(formatLongDate(date, 'uz')).toBe('6-dekabr, 2026')
    expect(formatLongDate(date, 'ru')).toBe('6 декабря 2026')
  })

  it('hafta kuni', () => {
    expect(formatWeekday(date, 'uz')).toBe('Yakshanba')
    expect(formatWeekday(date, 'ru')).toBe('Воскресенье')
  })

  it('soat Toshkent vaqtida', () => {
    expect(formatTime(date)).toBe('09:57')
  })
})

describe('grafik yorliqlari va sana kalitlari', () => {
  const sunday = new Date('2026-12-06T10:00:00Z')

  it('qisqa nomlar', () => {
    expect(formatShortWeekday(sunday, 'uz')).toBe('Yak')
    expect(formatShortWeekday(sunday, 'ru')).toBe('Вс')
    expect(formatShortMonth(sunday, 'uz')).toBe('Dek')
    expect(formatDayMonth(sunday, 'uz')).toBe('6-dek')
    expect(formatDayMonth(sunday, 'ru')).toBe('6 дек')
  })

  it('kalitdan sana va qaytib kalitga', () => {
    expect(toDateKey(dateFromKey('2026-12-06'))).toBe('2026-12-06')
    expect(toDateKey(addDays(dateFromKey('2026-12-31'), 1))).toBe('2027-01-01')
  })

  it('hafta boshi — dushanba', () => {
    expect(weekStartKey(sunday)).toBe('2026-11-30')
    expect(weekStartKey(dateFromKey('2026-11-30'))).toBe('2026-11-30')
  })

  it('oy boshi va oldingi oylar', () => {
    expect(monthStartKey(sunday)).toBe('2026-12-01')
    expect(monthStartKey(sunday, 11)).toBe('2026-01-01')
    expect(monthStartKey(sunday, 12)).toBe('2025-12-01')
  })
})

describe('forma maydonlari uchun Toshkent vaqti', () => {
  it('UTC vaqtni Toshkent vaqtidagi maydon qiymatiga aylantiradi va qaytaradi', () => {
    const date = new Date('2026-12-06T19:30:00Z') // Toshkentda 7-dekabr 00:30
    expect(toTashkentInputValue(date)).toBe('2026-12-07T00:30')
    expect(fromTashkentInputValue('2026-12-07T00:30')?.toISOString()).toBe(
      '2026-12-06T19:30:00.000Z',
    )
  })

  it('notoʻgʻri yoki mavjud boʻlmagan sanani rad etadi', () => {
    expect(fromTashkentInputValue('')).toBeNull()
    expect(fromTashkentInputValue('2026-02-31T10:00')).toBeNull()
    expect(fromTashkentInputValue('2026-12-07 10:00')).toBeNull()
    expect(fromTashkentInputValue('2026-12-07T25:00')).toBeNull()
  })

  it('sana kalitini tekshiradi', () => {
    expect(isDateKey('2026-12-07')).toBe(true)
    expect(isDateKey('2026-02-30')).toBe(false)
    expect(isDateKey('07.12.2026')).toBe(false)
  })

  it('oxirgi 7 kun oraligʻi bugungi kun oxirigacha', () => {
    const range = getTashkentLastDaysRange(7, new Date('2026-12-07T10:00:00Z'))
    expect(range).toEqual({
      start: '2026-11-30T19:00:00.000Z',
      end: '2026-12-07T19:00:00.000Z',
    })
  })

  it('sana va vaqtni chiqaradi, boshqa yil boʻlsa yilni qoʻshadi', () => {
    const now = new Date('2026-12-07T10:00:00Z')
    expect(formatDateTime(new Date('2026-12-07T09:30:00Z'), 'uz', now)).toBe('7-dek, 14:30')
    expect(formatDateTime(new Date('2025-11-03T04:05:00Z'), 'ru', now)).toBe('3 ноя 2025, 09:05')
  })
})
