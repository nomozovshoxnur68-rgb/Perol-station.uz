import { describe, expect, it } from 'vitest'
import {
  ageOn,
  birthDateFromPinfl,
  buildPlan,
  cleanDocNumber,
  copyWeek,
  daysToBirthday,
  employeeWarnings,
  formatPhone,
  spanBetween,
  sumActivities,
  templateSpan,
} from './calc'
import type { Employee, Shift, ShiftTemplate } from './types'

const day: ShiftTemplate = {
  id: 'kun',
  name: 'Kunduzgi',
  startsAt: '08:00',
  endsAt: '20:00',
  colorSlot: 1,
  sortOrder: 1,
  isActive: true,
}
const night: ShiftTemplate = { ...day, id: 'tun', startsAt: '20:00', endsAt: '08:00' }

describe('Ish staji va yosh', () => {
  it('toʻliq yil va oylarni sanaydi', () => {
    expect(spanBetween('2024-03-15', '2026-12-10')).toEqual({ years: 2, months: 8 })
    expect(spanBetween('2026-11-10', '2026-12-10')).toEqual({ years: 0, months: 1 })
    expect(spanBetween('2026-11-11', '2026-12-10')).toEqual({ years: 0, months: 0 })
    // 31-yanvarda kirgan odam fevralning oxirgi kunida bir oy ishlagan boʻladi
    expect(spanBetween('2026-01-31', '2026-02-28')).toEqual({ years: 0, months: 1 })
    // Kelajakdagi sana manfiy boʻlib ketmaydi
    expect(spanBetween('2027-01-01', '2026-12-10')).toEqual({ years: 0, months: 0 })
  })

  it('tugʻilgan kungacha yosh oshmaydi', () => {
    expect(ageOn('1990-12-11', '2026-12-10')).toBe(35)
    expect(ageOn('1990-12-10', '2026-12-10')).toBe(36)
    expect(daysToBirthday('1990-12-10', '2026-12-10')).toBe(0)
    expect(daysToBirthday('1990-01-01', '2026-12-31')).toBe(1)
    // 29-fevral oddiy yilda 1-martda nishonlanadi
    expect(daysToBirthday('2000-02-29', '2027-02-28')).toBe(1)
  })

  it('JSHSHIRdan tugʻilgan sanani oladi', () => {
    expect(birthDateFromPinfl('31012900123456')).toBe('1990-12-10')
    expect(birthDateFromPinfl('51503050123456')).toBe('2005-03-15')
    expect(birthDateFromPinfl('33113900123456')).toBeNull()
    expect(birthDateFromPinfl('3101290')).toBeNull()
  })
})

describe('Karta eslatmalari', () => {
  const employee = {
    isActive: true,
    phone: '+998901234567',
    personal: { docNumber: 'AD1234567', docExpiresOn: '2026-12-20', birthDate: '1990-12-12' },
  } as unknown as Employee

  it('hujjat muddati va tugʻilgan kunni eslatadi', () => {
    expect(employeeWarnings(employee, '2026-12-10', true)).toEqual([
      { code: 'docExpiring', days: 10 },
      { code: 'birthday', days: 2 },
    ])
    expect(employeeWarnings(employee, '2026-12-25', true)).toEqual([
      { code: 'docExpired', days: 5 },
    ])
  })

  it('ruxsati yoʻq odamga hujjat haqida yozmaydi, boʻshagan xodimni tekshirmaydi', () => {
    const hidden = { ...employee, personal: null, phone: null } as Employee
    expect(employeeWarnings(hidden, '2026-12-10', false)).toEqual([{ code: 'phoneMissing' }])
    expect(employeeWarnings({ ...hidden, isActive: false }, '2026-12-10', true)).toEqual([])
  })
})

describe('Smena jadvali', () => {
  it('tungi smena ertasi kuni tugaydi (Toshkent vaqti)', () => {
    expect(templateSpan('2026-12-10', day)).toEqual({
      start: '2026-12-10T03:00:00.000Z',
      end: '2026-12-10T15:00:00.000Z',
    })
    expect(templateSpan('2026-12-31', night)).toEqual({
      start: '2026-12-31T15:00:00.000Z',
      end: '2027-01-01T03:00:00.000Z',
    })
  })

  it('hafta kunlari boʻyicha tuzadi', () => {
    // 2026-12-07 — dushanba
    const plan = buildPlan({
      employees: ['a'],
      template: day,
      post: null,
      from: '2026-12-07',
      to: '2026-12-20',
      pattern: { mode: 'weekdays', days: [1, 7] },
    })
    expect(plan.map((item) => item.start.slice(0, 10))).toEqual([
      '2026-12-07',
      '2026-12-13',
      '2026-12-14',
      '2026-12-20',
    ])
  })

  it('navbatma-navbat: biri dam olganda ikkinchisi ishlaydi', () => {
    const plan = buildPlan({
      employees: ['a', 'b'],
      template: day,
      post: 'cashbox',
      from: '2026-12-07',
      to: '2026-12-14',
      pattern: { mode: 'rotation', on: 2, off: 2, stagger: true },
    })
    const of = (id: string) =>
      plan.filter((item) => item.employeeId === id).map((item) => Number(item.start.slice(8, 10)))
    expect(of('a')).toEqual([7, 8, 11, 12])
    expect(of('b')).toEqual([9, 10, 13, 14])
    expect(plan.every((item) => item.post === 'cashbox')).toBe(true)
  })

  it('oʻtgan haftadan nusxa: bekor qilingan va jadvalsiz smenalarsiz', () => {
    const shift = {
      employeeId: 'a',
      templateId: 'kun',
      post: 'pumps',
      state: 'done',
      scheduledStart: '2026-12-07T03:00:00.000Z',
      scheduledEnd: '2026-12-07T15:00:00.000Z',
    } as Shift
    const plan = copyWeek([
      shift,
      { ...shift, state: 'cancelled' },
      { ...shift, scheduledStart: null, scheduledEnd: null },
    ])
    expect(plan).toEqual([
      {
        employeeId: 'a',
        templateId: 'kun',
        post: 'pumps',
        start: '2026-12-14T03:00:00.000Z',
        end: '2026-12-14T15:00:00.000Z',
      },
    ])
  })
})

describe('Jurnal va yozuvlar', () => {
  it('ish turlarini daqiqaga qoʻshib, saralaydi', () => {
    const log = (activity: 'serving' | 'cleaning', from: string, to: string) => ({
      activity,
      startedAt: `2026-12-10T${from}:00Z`,
      endedAt: `2026-12-10T${to}:00Z`,
    })
    expect(
      sumActivities([
        log('cleaning', '04:00', '04:20'),
        log('serving', '05:00', '05:30'),
        log('serving', '06:00', '06:15'),
      ]),
    ).toEqual([
      { activity: 'serving', minutes: 45, count: 2 },
      { activity: 'cleaning', minutes: 20, count: 1 },
    ])
  })

  it('telefon va hujjat raqamini bir xil koʻrinishga keltiradi', () => {
    expect(formatPhone('901234567')).toBe('+998 90 123 45 67')
    expect(formatPhone('+998 (90) 123-45-67')).toBe('+998 90 123 45 67')
    expect(formatPhone(' +7 999 000 ')).toBe('+7 999 000')
    expect(cleanDocNumber(' ad 1234567 ')).toBe('AD1234567')
  })
})
