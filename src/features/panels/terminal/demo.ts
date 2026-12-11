import { addDays, dateFromKey, getTashkentDayRange, toDateKey } from '@/lib/dates'
import type { TerminalKind } from '../types'
import type { ReconcileRow, TerminalSource, TerminalTransaction } from './api'
import type { Bank, BankLine, TerminalBanks } from './banks'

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

// ── Banklar (M bosqich) ─────────────────────────────────────────────────────

const DEMO_BANKS: Bank[] = [
  {
    id: 'demo-bank-1',
    name: 'Kapitalbank',
    shortName: 'KB',
    color: 'blue',
    kinds: ['uzcard', 'humo', 'visa', 'mastercard'],
    rates: { uzcard: 0.4, humo: 0.4, visa: 1.5, mastercard: 1.5 },
    arrivalDays: 1,
    note: null,
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 'demo-bank-2',
    name: 'Hamkorbank',
    shortName: 'HB',
    color: 'green',
    kinds: ['uzcard', 'humo', 'unionpay'],
    rates: { uzcard: 0.5, humo: 0.5, unionpay: 1.2 },
    arrivalDays: 2,
    note: null,
    sortOrder: 2,
    isActive: true,
  },
  {
    id: 'demo-bank-3',
    name: 'QR toʻlovlar',
    shortName: 'QR',
    color: 'teal',
    kinds: ['click', 'payme', 'uzum'],
    rates: { click: 1, payme: 1, uzum: 1 },
    arrivalDays: 1,
    note: 'Click, Payme, Uzum — bitta hisobga',
    sortOrder: 3,
    isActive: true,
  },
]

/** Satrdan barqaror tasodifiy son (0..1) */
function seededRandom(seed: string): () => number {
  let state = 0
  for (const char of seed) state = (Math.imul(state, 31) + char.charCodeAt(0)) | 0
  return () => {
    state = (Math.imul(state ^ (state >>> 15), 2_246_822_507) + 0x6d2b79f5) | 0
    return ((state >>> 0) % 100_000) / 100_000
  }
}

export function demoBanks(from: string, to: string, now: Date, all: boolean): TerminalBanks {
  const today = toDateKey(now)
  const lines: BankLine[] = []
  const share = all ? 1 : 0.35
  for (let key = from; key <= to; key = toDateKey(addDays(dateFromKey(key), 1))) {
    for (const bank of DEMO_BANKS) {
      for (const kind of bank.kinds) {
        const rand = seededRandom(`${key}-${bank.id}-${kind}`)
        const big = kind === 'uzcard' || kind === 'humo'
        const payCount = Math.round((big ? 18 + rand() * 30 : 2 + rand() * 9) * share)
        if (payCount === 0) continue
        const paid = Math.round((payCount * (90_000 + rand() * 120_000)) / 1000) * 1000
        const refunded = rand() > 0.85 ? Math.round((40_000 + rand() * 80_000) / 1000) * 1000 : 0
        const net = paid - refunded
        const rate = bank.rates[kind] ?? 0
        const commission = Math.round(((net * rate) / 100) * 100) / 100
        const expected = net - commission
        const past = key < today
        const due = toDateKey(addDays(dateFromKey(key), bank.arrivalDays)) <= today
        // Birinchi bank qurilmaga ulangan: bank yuborgan summa ham ko'rinadi
        const autoNet = bank.id === 'demo-bank-1' ? net + (rand() > 0.9 ? 50_000 : 0) : null
        const zMissing = rand() > 0.9
        const arrivalMissing = rand() > 0.88
        const short = rand() > 0.9 ? 30_000 : 0
        lines.push({
          day: key,
          bankId: bank.id,
          kind,
          payCount,
          paid,
          refunded,
          net,
          autoNet,
          autoCount: autoNet === null ? 0 : payCount,
          zTotal: past && !zMissing ? net + (rand() > 0.92 ? 20_000 : 0) : null,
          zCount: past && !zMissing ? payCount : null,
          zId: past && !zMissing ? `demo-z-${key}-${bank.id}-${kind}` : null,
          arrived: due && !arrivalMissing ? expected - short : null,
          arrivedOn:
            due && !arrivalMissing ? toDateKey(addDays(dateFromKey(key), bank.arrivalDays)) : null,
          arrivalId: due && !arrivalMissing ? `demo-a-${key}-${bank.id}-${kind}` : null,
          rate,
          commission,
          expected,
          arrivalDays: bank.arrivalDays,
        })
      }
    }
  }
  return { today, all, banks: DEMO_BANKS, lines }
}
