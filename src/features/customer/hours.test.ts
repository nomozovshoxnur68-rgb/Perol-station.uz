import { describe, expect, it } from 'vitest'
import { branchOpenState, closesSoon, tashkentClock } from './hours'
import type { Branch } from './types'

type Hours = Pick<Branch, 'statusMode' | 'is24h' | 'opensAt' | 'closesAt' | 'daysOff'>

const base: Hours = {
  statusMode: 'auto',
  is24h: false,
  opensAt: '07:00:00',
  closesAt: '23:00:00',
  daysOff: [],
}

/** Toshkent vaqti: 2026-12-07 — dushanba */
function at(day: number, time: string): Date {
  const [h, m] = time.split(':').map(Number)
  return new Date(Date.UTC(2026, 11, day, (h ?? 0) - 5, m ?? 0))
}

describe('tashkentClock', () => {
  it('Toshkent vaqti va hafta kuni (UTC+5)', () => {
    expect(tashkentClock(at(7, '00:30'))).toEqual({ weekday: 1, minutes: 30 })
    expect(tashkentClock(at(13, '23:59'))).toEqual({ weekday: 7, minutes: 23 * 60 + 59 })
  })
})

describe('branchOpenState', () => {
  it('oddiy kun: ish vaqtida ochiq, undan tashqari yopiq', () => {
    expect(branchOpenState(base, at(7, '12:00'))).toEqual({
      open: true,
      reason: 'hours',
      closesAt: '23:00',
    })
    expect(branchOpenState(base, at(7, '06:30'))).toEqual({
      open: false,
      reason: 'hours',
      opensAt: '07:00',
      opensOn: 'today',
    })
    expect(branchOpenState(base, at(7, '23:00'))).toEqual({
      open: false,
      reason: 'hours',
      opensAt: '07:00',
      opensOn: 'tomorrow',
    })
  })

  it('tun bo‘yi: 06:00–02:00', () => {
    const night = { ...base, opensAt: '06:00', closesAt: '02:00' }
    expect(branchOpenState(night, at(7, '23:30')).open).toBe(true)
    expect(branchOpenState(night, at(8, '01:30'))).toEqual({
      open: true,
      reason: 'hours',
      closesAt: '02:00',
    })
    expect(branchOpenState(night, at(8, '03:00'))).toEqual({
      open: false,
      reason: 'hours',
      opensAt: '06:00',
      opensOn: 'today',
    })
  })

  it('dam olish kuni: yakshanba yopiq, keyingi ochilish — dushanba', () => {
    const sundayOff = { ...base, daysOff: [7 as const] }
    expect(branchOpenState(sundayOff, at(13, '12:00'))).toEqual({
      open: false,
      reason: 'dayOff',
      opensAt: '07:00',
      opensOn: 'tomorrow',
    })
    // Shanba kechqurun yopilgach — keyingisi dushanba (hafta kuni sifatida)
    expect(branchOpenState(sundayOff, at(12, '23:30'))).toEqual({
      open: false,
      reason: 'hours',
      opensAt: '07:00',
      opensOn: 1,
    })
  })

  it('tun bo‘yi + dam olish: shanba kechasi ochilgan ish yakshanba 01:00 da davom etadi', () => {
    const night = { ...base, opensAt: '06:00', closesAt: '02:00', daysOff: [7 as const] }
    expect(branchOpenState(night, at(13, '01:00')).open).toBe(true)
    expect(branchOpenState(night, at(13, '10:00')).open).toBe(false)
  })

  it('24 soat va qo‘lda qo‘yilgan holat', () => {
    expect(branchOpenState({ ...base, is24h: true }, at(7, '03:00'))).toEqual({
      open: true,
      reason: '24h',
      closesAt: null,
    })
    expect(branchOpenState({ ...base, statusMode: 'closed' }, at(7, '12:00'))).toEqual({
      open: false,
      reason: 'manual',
      opensAt: null,
      opensOn: null,
    })
    expect(branchOpenState({ ...base, statusMode: 'open' }, at(7, '03:00')).open).toBe(true)
  })

  it('haftaning hamma kuni dam olish — keyingi ochilish nomaʼlum', () => {
    const allOff = { ...base, daysOff: [1, 2, 3, 4, 5, 6, 7] as Hours['daysOff'] }
    expect(branchOpenState(allOff, at(7, '12:00'))).toEqual({
      open: false,
      reason: 'dayOff',
      opensAt: null,
      opensOn: null,
    })
  })
})

describe('closesSoon', () => {
  it('yopilishga bir soatdan kam qolgan bo‘lsa — ha', () => {
    expect(closesSoon(branchOpenState(base, at(7, '22:15')), at(7, '22:15'))).toBe(true)
    expect(closesSoon(branchOpenState(base, at(7, '20:00')), at(7, '20:00'))).toBe(false)
  })
})
