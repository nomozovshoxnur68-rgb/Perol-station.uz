import { addDays, dateFromKey, toDateKey } from '@/lib/dates'
import { demoRole } from '@/lib/demo'
import { AppError } from '@/lib/errors'
import { COINS, NOTES, sumCounts } from './calc'
import type { CashCount, Counts, NaqdDay, NaqdEditInput, NaqdSaveInput, RecentCount } from './types'

/**
 * Naqd pul paneli — namuna rejimi (faqat npm run dev, ?demo=...). Sahifa xotirasida saqlanadi.
 * Raqamlar sanadan hosil qilinadi; haqiqiy ilovada hech qachon ishlatilmaydi.
 */

function seeded(key: string): () => number {
  let seed = [...key].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 2654435761), 7)
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

const CASHIER = 'Nodira Aliyeva'
const ADMIN = 'Administrator'
const PAST_DAYS = 20
const store = new Map<string, CashCount>()

function demoNotes(key: string): { notes: Counts; coins: Counts } {
  const rand = seeded(`naqd-${key}`)
  const pick = (max: number) => Math.floor(rand() * max)
  return {
    notes: {
      '200000': 8 + pick(12),
      '100000': 5 + pick(10),
      '50000': 4 + pick(8),
      '20000': pick(6),
      '10000': 2 + pick(9),
      '5000': pick(12),
      '2000': pick(8),
      '1000': pick(15),
    },
    coins: { '500': pick(6), '200': pick(5) },
  }
}

const clean = (counts: Counts): Counts =>
  Object.fromEntries(Object.entries(counts).filter(([, pieces]) => pieces > 0))

/** Kassada bo'lishi kerak: o'tgan kunlarda sanoqqa yaqin (ba'zan kamomad yoki ortiqcha) */
function expectedOf(key: string, total: number | null): number {
  const rand = seeded(`naqd-exp-${key}`)
  if (total === null) return 3_000_000 + Math.round(rand() * 400) * 10_000
  const roll = rand()
  const gap = roll < 0.6 ? 0 : roll < 0.8 ? -(5 + Math.round(rand() * 40)) * 1000 : 2000
  return total - gap
}

function pastCount(key: string): CashCount {
  const { notes, coins } = demoNotes(key)
  const cleanNotes = clean(notes)
  const cleanCoins = clean(coins)
  const lockedAt = new Date(dateFromKey(key))
  lockedAt.setHours(21, 5 + (Number(key.slice(8)) % 40), 0, 0)
  const auto = Number(key.slice(8)) % 7 === 0
  const edited = Number(key.slice(8)) % 9 === 0
  const total = sumCounts(cleanNotes) + sumCounts(cleanCoins)
  return {
    id: `demo-naqd-${key}`,
    day: key,
    status: 'locked',
    hidden: false,
    notes: cleanNotes,
    coins: cleanCoins,
    total,
    note: null,
    countedBy: CASHIER,
    employee: CASHIER,
    createdAt: lockedAt.toISOString(),
    updatedAt: lockedAt.toISOString(),
    lockedAt: lockedAt.toISOString(),
    lockedBy: auto ? null : CASHIER,
    lockSource: auto ? 'shift_end' : 'manual',
    editedAt: edited ? new Date(lockedAt.getTime() + 3_600_000).toISOString() : null,
    editedBy: edited ? ADMIN : null,
    editReason: edited ? 'Kassa qayta sanaldi: bitta 50 000 lik ikki marta yozilgan' : null,
    editCount: edited ? 1 : 0,
    history: edited
      ? [
          {
            at: new Date(lockedAt.getTime() + 3_600_000).toISOString(),
            by: ADMIN,
            reason: 'Kassa qayta sanaldi: bitta 50 000 lik ikki marta yozilgan',
            before: total + 50_000,
            after: total,
            notes: { ...cleanNotes, '50000': (cleanNotes['50000'] ?? 0) + 1 },
            coins: cleanCoins,
          },
        ]
      : [],
    mine: demoRole() === 'cashier',
  }
}

function countOf(key: string, now: Date): CashCount | null {
  const today = toDateKey(now)
  const stored = store.get(key)
  if (stored) return stored
  if (key >= today) return null
  const first = toDateKey(addDays(now, -PAST_DAYS))
  return key >= first ? pastCount(key) : null
}

function roleFlags() {
  const role = demoRole()
  const manager = role === 'admin' || role === 'owner'
  return {
    role,
    manager,
    admin: role === 'admin',
    seeAll: manager || role === 'accountant',
    onShift: role === 'cashier',
  }
}

export function demoNaqdDay(day: string | null, now: Date): NaqdDay {
  const today = toDateKey(now)
  const key = day ?? today
  const flags = roleFlags()
  if (key < today && !flags.seeAll) throw new AppError('onlyToday')
  const count = countOf(key, now)
  const expected = expectedOf(key, key < today && count ? count.total : null)
  const recent: RecentCount[] = []
  for (let back = 0; back <= 30; back += 1) {
    const dayKey = toDateKey(addDays(now, -back))
    const item = countOf(dayKey, now)
    if (!item) continue
    recent.push({
      id: item.id,
      day: dayKey,
      status: item.status,
      total: item.total,
      countedBy: item.countedBy,
      lockedAt: item.lockedAt,
      lockSource: item.lockSource,
      editCount: item.editCount,
      expected: flags.seeAll ? expectedOf(dayKey, dayKey < today ? item.total : null) : null,
    })
  }
  const shiftStart = new Date(now)
  shiftStart.setHours(8, 0, 0, 0)
  const shiftEnd = new Date(now)
  shiftEnd.setHours(20, 0, 0, 0)
  const opening = 500_000
  const fuelCash = Math.max(0, expected - opening + 380_000)
  return {
    day: key,
    today,
    notes: [...NOTES],
    coins: [...COINS],
    count: count ? { ...count, history: flags.seeAll ? count.history : [] } : null,
    manager: flags.manager,
    admin: flags.admin,
    seeAll: flags.seeAll,
    canCreate: flags.role !== 'accountant',
    canEnter:
      (!count || count.status === 'draft') &&
      flags.role !== 'accountant' &&
      (flags.manager || (key === today && flags.onShift)),
    canEdit: flags.admin && count?.status === 'locked',
    shift: flags.onShift
      ? {
          state: 'open',
          id: 'demo-shift',
          employeeName: CASHIER,
          scheduledStart: shiftStart.toISOString(),
          scheduledEnd: shiftEnd.toISOString(),
          openedAt: shiftStart.toISOString(),
          nextStart: null,
        }
      : flags.manager
        ? {
            state: 'manager',
            id: null,
            employeeName: null,
            scheduledStart: null,
            scheduledEnd: null,
            openedAt: null,
            nextStart: null,
          }
        : {
            state: 'none',
            id: null,
            employeeName: null,
            scheduledStart: null,
            scheduledEnd: null,
            openedAt: null,
            nextStart: addDays(shiftStart, 1).toISOString(),
          },
    expected: flags.seeAll
      ? {
          opening,
          fuelCash,
          incomeCash: 120_000,
          expenseCash: 380_000 - 120_000 + 260_000,
          cashIn: 0,
          cashOut: 0,
          creditCash: 0,
          flow: expected - opening,
          expected,
          gap: count ? count.total - expected : null,
        }
      : null,
    recent,
  }
}

export function demoNaqdSave(input: NaqdSaveInput, now: Date): CashCount {
  const today = toDateKey(now)
  const key = input.day ?? today
  const existing = countOf(key, now)
  if (existing?.status === 'locked') throw new AppError('countLocked')
  const flags = roleFlags()
  const name = flags.onShift ? CASHIER : flags.admin ? ADMIN : 'Rustam Karimov'
  const at = now.toISOString()
  const count: CashCount = {
    id: existing?.id ?? `demo-naqd-${key}`,
    day: key,
    status: input.lock ? 'locked' : 'draft',
    hidden: false,
    notes: clean(input.notes),
    coins: clean(input.coins),
    total: sumCounts(input.notes) + sumCounts(input.coins),
    note: input.note,
    countedBy: name,
    employee: flags.onShift ? CASHIER : null,
    createdAt: existing?.createdAt ?? at,
    updatedAt: at,
    lockedAt: input.lock ? at : null,
    lockedBy: input.lock ? name : null,
    lockSource: input.lock ? 'manual' : null,
    editedAt: null,
    editedBy: null,
    editReason: null,
    editCount: 0,
    history: [],
    mine: true,
  }
  store.set(key, count)
  return count
}

export function demoNaqdEdit(input: NaqdEditInput, now: Date): CashCount {
  const key = input.id.replace('demo-naqd-', '')
  const existing = countOf(key, now)
  if (!existing) throw new AppError('notFound')
  if (demoRole() !== 'admin') throw new AppError('forbidden')
  const total = sumCounts(input.notes) + sumCounts(input.coins)
  const at = now.toISOString()
  const count: CashCount = {
    ...existing,
    notes: clean(input.notes),
    coins: clean(input.coins),
    total,
    note: input.note ?? existing.note,
    status: 'locked',
    lockedAt: existing.lockedAt ?? at,
    lockSource: existing.lockSource ?? 'manual',
    editedAt: at,
    editedBy: ADMIN,
    editReason: input.reason,
    editCount: existing.editCount + 1,
    history: [
      ...existing.history,
      {
        at,
        by: ADMIN,
        reason: input.reason,
        before: existing.total,
        after: total,
        notes: existing.notes,
        coins: existing.coins,
      },
    ],
  }
  store.set(key, count)
  return count
}
