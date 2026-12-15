import { describe, expect, it } from 'vitest'
import { paidShare, partShares, payParts, sumPay, type PayTotals } from './calc'

const row = (values: Partial<PayTotals>): PayTotals => ({
  shifts: 0,
  days: 0,
  hours: 0,
  late: 0,
  missed: 0,
  openShifts: 0,
  overtimeHours: 0,
  overtimePay: 0,
  monthNow: 0,
  monthFull: 0,
  shiftPay: 0,
  sales: 0,
  percent: 0,
  bonus: 0,
  allowance: 0,
  fine: 0,
  totalNow: 0,
  totalFull: 0,
  paid: 0,
  leftNow: 0,
  leftFull: 0,
  planShifts: 0,
  planHours: 0,
  planPay: 0,
  forecast: 0,
  ...values,
})

describe('oylik hisoblash sxemasi', () => {
  it('qismlar: joriy oyda oylik maoshning bugungacha ulushi, nol qismlar tushadi', () => {
    const sample = row({
      monthNow: 1_500_000,
      monthFull: 4_500_000,
      shiftPay: 0,
      overtimePay: 40_000,
      percent: 60_000,
      bonus: 300_000,
      allowance: 100_000,
      fine: 50_000,
    })
    expect(payParts(sample, true)).toEqual([
      { key: 'month', value: 1_500_000 },
      { key: 'overtime', value: 40_000 },
      { key: 'percent', value: 60_000 },
      { key: 'extra', value: 400_000 },
      { key: 'fine', value: -50_000 },
    ])
    expect(payParts(sample, false)[0]).toEqual({ key: 'month', value: 4_500_000 })
    // Qismlar yig'indisi = hisoblangan summa
    const total = payParts(sample, true).reduce((sum, part) => sum + part.value, 0)
    expect(total).toBe(1_950_000)
  })

  it('ulushlar: faqat musbat qismlar, jami 100', () => {
    const shares = partShares([
      { key: 'month', value: 300 },
      { key: 'shift', value: 100 },
      { key: 'fine', value: -50 },
    ])
    expect(shares).toEqual([
      { key: 'month', share: 75 },
      { key: 'shift', share: 25 },
    ])
    expect(partShares([{ key: 'fine', value: -10 }])).toEqual([])
  })

  it('jamoa yig‘indisi va soatlar yaxlitlanadi', () => {
    const total = sumPay([
      row({ shifts: 2, hours: 0.1, totalFull: 100, paid: 40, planPay: 10, forecast: 110 }),
      row({ shifts: 3, hours: 0.2, totalFull: 200, paid: 0, missed: 1, forecast: 200 }),
    ])
    expect(total.shifts).toBe(5)
    expect(total.hours).toBe(0.3)
    expect(total.totalFull).toBe(300)
    expect(total.paid).toBe(40)
    expect(total.missed).toBe(1)
    expect(total.forecast).toBe(310)
    expect(sumPay([]).totalNow).toBe(0)
  })

  it('berilgan qismi 0–100', () => {
    expect(paidShare(50, 200)).toBe(25)
    expect(paidShare(300, 200)).toBe(100)
    expect(paidShare(0, 0)).toBe(0)
    expect(paidShare(10, 0)).toBe(100)
  })
})
