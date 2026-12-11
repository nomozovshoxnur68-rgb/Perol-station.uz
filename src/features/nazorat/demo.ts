import type { SealReport, VoidedRecord } from './types'

/** Namuna rejimi: bitta qo'lda tegilgan yozuv bilan (ogohlantirish qanday ko'rinishini ko'rsatadi) */
export function demoSeal(now: Date): SealReport {
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
  return {
    ok: false,
    chainOk: true,
    brokenAt: null,
    entries: 18_420,
    changed: { count: 0, items: [] },
    missing: { count: 0, items: [] },
    gone: { count: 0, items: [] },
    direct: {
      count: 1,
      items: [
        {
          table: 'expenses',
          id: '9f3c2a10-1b7e-4c55-9d1a-2f6e8b0c4d21',
          op: 'update',
          at: hoursAgo(26),
        },
      ],
    },
    checkedAt: now.toISOString(),
  }
}

export function demoVoided(now: Date): VoidedRecord[] {
  const hoursAgo = (hours: number) => new Date(now.getTime() - hours * 3_600_000).toISOString()
  return [
    {
      table: 'terminal_payments',
      id: 'd-1',
      amount: 185_000,
      quantity: null,
      at: hoursAgo(5.2),
      createdBy: 'Dilnoza Karimova',
      createdAt: hoursAgo(5.2),
      voidedBy: 'Akmal Rahimov',
      voidedAt: hoursAgo(4.9),
      reason: 'Ikki marta kiritilgan, chek №1184',
    },
    {
      table: 'fuel_transactions',
      id: 'd-2',
      amount: 96_000,
      quantity: 24,
      at: hoursAgo(28),
      createdBy: 'Sardor Toʻxtayev',
      createdAt: hoursAgo(28),
      voidedBy: 'Akmal Rahimov',
      voidedAt: hoursAgo(27),
      reason: 'Miqdor xato yozilgan, qayta kiritildi',
    },
    {
      table: 'expenses',
      id: 'd-3',
      amount: 350_000,
      quantity: null,
      at: hoursAgo(50),
      createdBy: 'Malika Yusupova',
      createdAt: hoursAgo(50),
      voidedBy: 'Malika Yusupova',
      voidedAt: hoursAgo(49),
      reason: 'Boshqa kunga tegishli edi',
    },
  ]
}
