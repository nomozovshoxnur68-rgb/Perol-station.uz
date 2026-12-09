import { addDays, dateFromKey, getTashkentDayRange, toDateKey } from '@/lib/dates'
import type { TerminalKind } from '../types'
import type { ReconcileRow, TerminalSource, TerminalTransaction } from './api'

/** Namuna rejimi (?demo=1): avtomatik kelgan terminal to'lovlari. Faqat ishlab chiqishda. */

const AMOUNTS = [
  150_000, 90_000, 230_000, 45_000, 120_000, 310_000, 60_000, 75_000, 185_000, 98_000,
]
const KINDS: TerminalKind[] = [
  'uzcard',
  'humo',
  'uzcard',
  'click',
  'uzcard',
  'payme',
  'humo',
  'uzcard',
  'uzcard',
  'click',
]

export function demoTransactions(from: string, to: string, now: Date): TerminalTransaction[] {
  const rows: TerminalTransaction[] = []
  for (let key = from; key <= to; key = toDateKey(addDays(dateFromKey(key), 1))) {
    const start = new Date(getTashkentDayRange(dateFromKey(key)).start).getTime()
    AMOUNTS.forEach((amount, index) => {
      const at = start + (8 * 60 + index * 67) * 60_000
      if (at > now.getTime()) return
      rows.push({
        id: `demo-t-${key}-${index}`,
        origin: index === 9 ? 'bank_file' : 'device',
        sourceName: index === 9 ? null : 'Uzcard terminal',
        kind: KINDS[index] ?? 'uzcard',
        direction: index === 6 ? 'out' : 'in',
        amount: index === 6 ? 20_000 : amount,
        occurredAt: new Date(at).toISOString(),
        reference: `RRN${41_2230 + index}`,
        cardMask: KINDS[index] === 'humo' ? '9860 ** **** 4411' : '8600 ** **** 1234',
        description: index === 6 ? 'Qaytarish' : null,
        importFile: index === 9 ? 'vypiska.xlsx' : null,
      })
    })
  }
  return rows.sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
}

export function demoReconcile(from: string, to: string, now: Date): ReconcileRow[] {
  const rows: ReconcileRow[] = []
  for (let key = to; key >= from; key = toDateKey(addDays(dateFromKey(key), -1))) {
    const today = key === toDateKey(now)
    const base: [TerminalKind, number, number][] = [
      ['uzcard', 4_820_000, today ? 4_820_000 : 4_410_000],
      ['humo', 2_140_000, 2_190_000],
      ['click', 610_000, 610_000],
    ]
    for (const [kind, manual, auto] of base) {
      rows.push({
        day: key,
        kind,
        manualIn: today ? manual : manual - 260_000 * Number(kind === 'uzcard'),
        manualRefund: 0,
        manualCount: 30,
        autoIn: auto,
        autoOut: kind === 'humo' ? 20_000 : 0,
        autoCount: 28,
        zTotal: today ? null : auto,
        bank: today ? null : auto - Math.round(auto * 0.01),
      })
    }
    if (rows.length > 30) break
  }
  return rows
}

export function demoSources(now: Date, admin: boolean): TerminalSource[] {
  return [
    {
      id: 'demo-src-1',
      name: 'Uzcard terminal',
      defaultKind: 'uzcard',
      isActive: true,
      hasKey: true,
      keyHint: admin ? 'zt_…71bd' : null,
      lastSeenAt: new Date(now.getTime() - 4 * 60_000).toISOString(),
    },
    {
      id: 'demo-src-2',
      name: 'Payme kabineti',
      defaultKind: 'payme',
      isActive: true,
      hasKey: false,
      keyHint: null,
      lastSeenAt: null,
    },
  ]
}
