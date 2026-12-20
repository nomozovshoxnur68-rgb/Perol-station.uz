import type { AiTaskResult } from '@/lib/ai-task'
import { addDays, dateFromKey, formatTime, fromTashkentInputValue, toDateKey } from '@/lib/dates'
import { parseDecimal } from '@/lib/validation'
import { demoAddPayment, demoKassaDay, demoPayments } from '../demo'
import type { TerminalKind } from '../types'
import type { TerminalSource, TerminalSourceInput } from './api'
import type { Bank, BankLine, TerminalBanks } from './banks'
import { sumItems, type FlowDay, type FlowItem } from './flow'
import type {
  AddReceiptInput,
  AddReceiptResult,
  ReceiptHeader,
  ReceiptInfo,
  Slip,
} from './receipts'

/** Namuna rejimi (?demo=1): terminal to'lovlari. Faqat ishlab chiqishda. */

// ── Kunma-kun to'lovlar ─────────────────────────────────────────────────────

const TERMINAL_OF = (kind: TerminalKind) =>
  kind === 'uzcard' || kind === 'click' || kind === 'other' ? '92001234' : '12D001GA'

/** Namunada ko'chirilgan to'lovlar: id → savdo kuni (sahifa yangilansa, yo'qoladi) */
const movedFlow = new Map<string, string>()

/**
 * Bank ko'chirmasi: kassaga kiritilgan to'lovlarning o'zi (bugungisi hali yuklanmagan). Tekshirib
 * ko'rish uchun: chorshanba — bitta Humo kiritilmagan; har oyning 5-kuni — Visa yozilmagan turda.
 */
function flowOfBankDay(key: string, now: Date): FlowItem[] {
  if (key >= toDateKey(now)) return []
  const rand = seededRandom(`flow-${key}`)
  const digits = (length: number) => Array.from({ length }, () => Math.floor(rand() * 10)).join('')
  const item = (
    id: string,
    kind: TerminalKind,
    amount: number,
    at: string,
    direction: 'in' | 'out' = 'in',
  ): FlowItem => ({
    id: `demo-f-${key}-${id}`,
    origin: 'bank_file',
    kind,
    direction,
    amount,
    at,
    moved: false,
    terminalNo: TERMINAL_OF(kind),
    terminal: TERMINAL_OF(kind) === '92001234' ? 'Kassa terminali' : null,
    card: kind === 'other' || kind === 'click' ? null : `**** ${digits(4)}`,
    reference: `6${digits(11)}`,
    description: kind === 'other' ? 'QR' : null,
    file: 'vypiska.xlsx',
  })
  const items = demoPayments(key, key).map((payment, index) =>
    item(
      String(index),
      key.endsWith('-05') && payment.kind === 'visa' ? 'mastercard' : payment.kind,
      payment.amount,
      payment.paidAt,
      payment.isRefund ? 'out' : 'in',
    ),
  )
  const noon = dateFromKey(key).getTime()
  if (dateFromKey(key).getUTCDay() === 3) {
    items.push(item('missed', 'humo', 340_000, new Date(noon + 5 * 3_600_000).toISOString()))
  }
  // Bekor qilingan to'lov: to'lov va qaytarish bir xil RRN bilan
  const cancelled = item('cancel', 'uzcard', 120_000, new Date(noon).toISOString())
  items.push(cancelled, {
    ...cancelled,
    id: `${cancelled.id}-r`,
    direction: 'out',
    at: new Date(noon + 4 * 60_000).toISOString(),
  })
  return items
}

export function demoFlowDay(day: string, now: Date): FlowItem[] {
  // Boshqa kundan shu kunga ko'chirilganlar bilan birga
  const days = new Set([day, ...[...movedFlow.keys()].map((id) => id.slice(7, 17))])
  return [...days]
    .flatMap((key) => flowOfBankDay(key, now).map((item) => ({ item, key })))
    .filter(({ item, key }) => (movedFlow.get(item.id) ?? key) === day)
    .map(({ item }) => ({ ...item, moved: movedFlow.has(item.id) }))
    .sort((a, b) => a.at.localeCompare(b.at))
}

export function demoFlow(from: string, to: string, now: Date): FlowDay[] {
  const days: FlowDay[] = []
  for (let key = to; key >= from; key = toDateKey(addDays(dateFromKey(key), -1))) {
    const items = demoFlowDay(key, now)
    const totals = sumItems(items)
    const kassa = demoKassaDay(key, now)
    if (items.length === 0 && kassa.terminal.length === 0) continue
    const terminals = [...new Set(items.map((item) => item.terminalNo))].map((no) => {
      const own = sumItems(items.filter((item) => item.terminalNo === no))
      return { no, count: own.count, net: own.net }
    })
    const enteredKinds = kassa.terminal.map((line) => ({
      kind: line.kind,
      count: line.count,
      net: line.paid - line.refunded,
    }))
    days.push({
      day: key,
      count: totals.count,
      paid: totals.net + totals.refunded,
      refunds: totals.refunds,
      refunded: totals.refunded,
      moved: items.filter((item) => item.moved).length,
      kinds: totals.kinds,
      terminals: terminals.sort((a, b) => b.net - a.net),
      entered: enteredKinds.length > 0 ? kassa.terminalNet : null,
      enteredCount: enteredKinds.reduce((sum, item) => sum + item.count, 0),
      enteredKinds,
      sale: kassa.salesTotal > 0 ? kassa.salesTotal : null,
      fuel: { name: { uz: 'Propan', ru: 'Пропан' }, unit: 'l', price: 5_600 },
    })
  }
  return days
}

export async function demoMoveFlow({
  ids,
  day,
}: {
  ids: string[]
  day: string | null
}): Promise<number> {
  await new Promise((resolve) => window.setTimeout(resolve, 300))
  for (const id of ids) {
    if (day === null || id.slice(7, 17) === day) movedFlow.delete(id)
    else movedFlow.set(id, day)
  }
  return ids.length
}

/** Namuna: shu oynada qo'shilgan terminallar (sahifa yangilansa, yo'qoladi) */
const addedSources: TerminalSource[] = []
const linkAt = new Map<string, number>()

export async function demoSaveSource(
  id: string | null,
  input: TerminalSourceInput,
): Promise<string> {
  await new Promise((resolve) => window.setTimeout(resolve, 300))
  const known = addedSources.find((source) => source.id === id)
  if (known) Object.assign(known, input)
  if (id) return id
  const source: TerminalSource = {
    ...input,
    id: `demo-src-new-${addedSources.length + 1}`,
    hasKey: false,
    keyHint: null,
    lastSeenAt: null,
  }
  addedSources.push(source)
  return source.id
}

export async function demoTerminalKey(id: string): Promise<string> {
  await new Promise((resolve) => window.setTimeout(resolve, 300))
  linkAt.set(id, Date.now() + 9_000)
  return `zt_${'0123456789abcdef'.repeat(4)}`
}

export function demoSources(now: Date, admin: boolean): TerminalSource[] {
  const list: TerminalSource[] = [
    {
      id: 'demo-src-1',
      name: 'Kassa terminali',
      defaultKind: 'uzcard',
      bankId: 'demo-bank-1',
      terminalNo: '92001234',
      intake: 'api',
      isActive: true,
      hasKey: true,
      keyHint: admin ? 'zt_…71bd' : null,
      lastSeenAt: new Date(now.getTime() - 4 * 60_000).toISOString(),
    },
    {
      id: 'demo-src-2',
      name: 'Hamkorbank terminali',
      defaultKind: 'humo',
      bankId: 'demo-bank-2',
      terminalNo: '80045671',
      intake: 'cheque',
      isActive: true,
      hasKey: false,
      keyHint: null,
      lastSeenAt: null,
    },
    {
      id: 'demo-src-3',
      name: 'Payme',
      defaultKind: 'payme',
      bankId: null,
      terminalNo: null,
      intake: 'statement',
      isActive: true,
      hasKey: false,
      keyHint: null,
      lastSeenAt: null,
    },
    ...addedSources,
  ]
  return list.map((source) => {
    const at = linkAt.get(source.id)
    if (at === undefined) return source
    return {
      ...source,
      hasKey: true,
      keyHint: admin ? 'zt_…cdef' : null,
      lastSeenAt: now.getTime() >= at ? new Date(at).toISOString() : null,
    }
  })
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
    kinds: ['click', 'payme', 'uzum', 'other'],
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
  for (let key = from; key <= to; key = toDateKey(addDays(dateFromKey(key), 1))) {
    // Kassir faqat o'zi kiritganini ko'radi — namunada har uchinchi to'lov
    const payments = demoPayments(key, key).filter((_, index) => all || index % 3 === 0)
    for (const bank of DEMO_BANKS) {
      for (const kind of bank.kinds) {
        const own = payments.filter((item) => item.bankId === bank.id && item.kind === kind)
        if (own.length === 0) continue
        const rand = seededRandom(`${key}-${bank.id}-${kind}`)
        const sumOf = (refund: boolean) =>
          own.reduce((sum, item) => sum + (item.isRefund === refund ? item.amount : 0), 0)
        const payCount = own.filter((item) => !item.isRefund).length
        const paid = sumOf(false)
        const refunded = sumOf(true)
        const net = paid - refunded
        const rate = bank.rates[kind] ?? 0
        const commission = Math.round(((net * rate) / 100) * 100) / 100
        const expected = net - commission
        const past = key < today
        const due = toDateKey(addDays(dateFromKey(key), bank.arrivalDays)) <= today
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
          autoNet: null,
          autoCount: 0,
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

// ── Cheklar (X bosqich) ─────────────────────────────────────────────────────

export const DEMO_RECEIPT_HEADER: ReceiptHeader = {
  station: 'Namuna AYOQSH',
  taxId: '123456789',
  branch: { uz: 'Asosiy shoxobcha', ru: 'Главный филиал' },
  address: { uz: 'Toshkent shahri, Namuna koʻchasi 1', ru: 'г. Ташкент, ул. Образцовая 1' },
  phone: '+998 90 000 00 00',
}

const addedReceipts = new Map<string, { info: ReceiptInfo; image: string }>()

/** Uchdan ikki qismida surat bor: biri AI o'qigan, biri qo'lda biriktirilgan, qolgani — terminaldan */
export function demoReceipts(from: string, to: string): ReceiptInfo[] {
  return demoPayments(from, to).flatMap((payment, index): ReceiptInfo[] => {
    const added = addedReceipts.get(payment.id)
    if (added) return [added.info]
    if (index % 3 === 2) return []
    const rand = seededRandom(payment.id)
    const digits = (length: number) =>
      Array.from({ length }, () => Math.floor(rand() * 10)).join('')
    return [
      {
        paymentId: payment.id,
        hasImage: index % 3 === 0,
        rrn: `6${digits(11)}`,
        authCode: digits(6),
        terminalNo: `9200${digits(4)}`,
        merchant: 'NAMUNA AYOQSH TOSHKENT',
        cardLast4: payment.kind === 'click' || payment.kind === 'payme' ? null : digits(4),
        source: index % 3 === 0 ? 'ai' : 'device',
        confidence: index % 3 === 0 ? 88 + Math.floor(rand() * 11) : null,
      },
    ]
  })
}

/** Namuna surati: stol ustidagi oq qog'oz (haqiqiy chek emas) */
export function demoReceiptImage(paymentId: string): string | null {
  const added = addedReceipts.get(paymentId)
  if (added) return added.image
  const canvas = document.createElement('canvas')
  canvas.width = 600
  canvas.height = 800
  const context = canvas.getContext('2d')
  if (!context) return null
  context.fillStyle = '#7c6a58'
  context.fillRect(0, 0, 600, 800)
  context.translate(300, 400)
  context.rotate(-0.04)
  context.fillStyle = '#f7f5ef'
  context.fillRect(-170, -330, 340, 660)
  context.fillStyle = '#333'
  context.textAlign = 'center'
  context.font = '700 30px monospace'
  context.fillText('NAMUNA', 0, -260)
  context.font = '20px monospace'
  for (let line = 0; line < 14; line += 1) {
    context.fillText('• • • • • • • • • • •', 0, -190 + line * 34)
  }
  return canvas.toDataURL('image/jpeg', 0.8)
}

let reads = 0
/** Namuna: navbat bilan — aniq chek, shubhali chek, Z-hisobot, yana aniq chek, rad etilgan */
export async function demoReadSlip(now: Date): Promise<AiTaskResult<Slip>> {
  await new Promise((resolve) => window.setTimeout(resolve, 700))
  const turn = reads
  reads += 1
  const at = new Date(now.getTime() - (20 + turn * 7) * 60_000)
  const base: Slip = {
    document: 'payment',
    kind: turn % 2 === 0 ? 'uzcard' : 'humo',
    amount: 180_000 + turn * 35_000,
    isRefund: false,
    approved: true,
    date: toDateKey(at),
    time: formatTime(at),
    receiptNo: `00${410 + turn}`,
    rrn: `65301${1_000_000 + turn}`,
    authCode: `${204_100 + turn}`,
    cardLast4: turn % 2 === 0 ? '1234' : '4411',
    terminalNo: '92001234',
    merchant: 'NAMUNA AYOQSH TOSHKENT',
    bankId: 'demo-bank-1',
    confidence: 96,
  }
  switch (turn % 5) {
    case 1:
      return {
        ok: true,
        data: {
          ...base,
          date: toDateKey(addDays(now, -3)),
          time: null,
          bankId: null,
          confidence: 61,
        },
      }
    case 2:
      return { ok: true, data: { ...base, document: 'zreport', amount: 4_820_000 } }
    case 4:
      return { ok: true, data: { ...base, approved: false } }
    default:
      return { ok: true, data: base }
  }
}

export async function demoAddReceipt(input: AddReceiptInput): Promise<AddReceiptResult> {
  await new Promise((resolve) => window.setTimeout(resolve, 400))
  const { draft, slip, image } = input
  const at = fromTashkentInputValue(draft.at) ?? new Date()
  const id = `demo-slip-${crypto.randomUUID()}`
  demoAddPayment({
    id,
    kind: draft.kind ?? 'other',
    bankId: draft.bankId,
    amount: parseDecimal(draft.amount) ?? 0,
    isRefund: draft.isRefund,
    paidAt: at.toISOString(),
    receiptNo: draft.receiptNo.trim() || null,
    note: null,
    editReason: null,
    createdByName: 'Dilnoza (kassir)',
    createdAt: new Date().toISOString(),
    isAuto: false,
    isOwn: true,
  })
  addedReceipts.set(id, {
    image,
    info: {
      paymentId: id,
      hasImage: true,
      rrn: slip?.rrn ?? null,
      authCode: slip?.authCode ?? null,
      terminalNo: slip?.terminalNo ?? null,
      merchant: slip?.merchant ?? null,
      cardLast4: slip?.cardLast4 ?? null,
      source: slip ? 'ai' : 'manual',
      confidence: slip?.confidence ?? null,
    },
  })
  return { status: 'saved', paymentId: id, exact: false, paidAt: at.toISOString() }
}
