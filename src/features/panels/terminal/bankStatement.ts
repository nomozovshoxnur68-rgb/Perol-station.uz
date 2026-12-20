import type { CellValue } from '@/lib/xlsx'
import type { TerminalKind } from '../types'
import { parseDetails } from './bankDetails'
import { hideLongNumbers, maskCard } from './cards'

/**
 * Bank ko'chirmasi (Excel yoki CSV) → terminal to'lovlari.
 *
 * Banklarning fayli har xil: ustunlar nomidan (o'zbek, rus, ingliz) sana, summa, kirim/chiqim,
 * RRN, karta va to'lov turi topiladi. Sanasi yoki summasi yo'q qatorlar (masalan, "Итого")
 * tashlab ketiladi. Vaqt mintaqasi ko'rsatilmagan bo'lsa — Toshkent vaqti deb olinadi.
 * Hamma ma'lumoti bitta "Детали" matnida keladigan hisob ko'chirmasi — bankDetails.ts.
 * Karta raqami shu yerning o'zida yashiriladi: serverga faqat oxirgi 4 raqami ketadi.
 */

export interface StatementItem {
  time: string
  amount: number
  type: 'payment' | 'refund'
  kind: TerminalKind
  id?: string
  card?: string
  /** Terminal raqami (TID) */
  terminal?: string
  description?: string
}

export type StatementColumn =
  | 'date'
  | 'time'
  | 'amount'
  | 'credit'
  | 'debit'
  | 'reference'
  | 'card'
  | 'terminal'
  | 'kind'
  | 'description'

export interface StatementResult {
  items: StatementItem[]
  skipped: number
  /** To'lov emas: bank komissiyasi va savdo pulining hisobga o'tkazilishi */
  service: number
  /** Topilgan ustunlar (0 dan) */
  columns: Partial<Record<StatementColumn, number>>
  headerRow: number
  /** Turi fayldan aniqlanmagan qatorlar — tanlangan standart tur qo'yildi */
  defaulted: number
}

const PATTERNS: [StatementColumn, RegExp][] = [
  // Tartib muhim: aniqrog'i oldin
  ['credit', /кредит|kirim|приход|credit|поступлен|зачислен|oborot.*kredit/],
  ['debit', /дебет|chiqim|расход|debit|списан|oborot.*debet/],
  [
    'reference',
    /\brrn\b|reference|референс|\bref\b|чек|chek|kvitansiya|квитанц|транзакц|tranzaksiya|номер операц|operation id|\bid\b/,
  ],
  ['card', /карт|karta|card|\bpan\b/],
  ['terminal', /\btid\b|терминал|terminal/],
  [
    'kind',
    /платежн.*систем|payment system|тип карт|card type|tizim|система|\bturi\b|\bтип\b|\btype\b/,
  ],
  ['time', /^(время|vaqt|time)$/],
  ['date', /дата|sana|date|время|vaqt|time/],
  ['amount', /сумма|summa|amount|miqdor|qiymat/],
  [
    'description',
    /назначен|описан|izoh|tavsif|description|comment|purpose|maqsad|мерчант|merchant/,
  ],
]

const text = (value: CellValue | undefined): string =>
  value === null || value === undefined ? '' : String(value).trim()

const norm = (value: CellValue | undefined): string =>
  text(value).toLowerCase().replace(/\s+/g, ' ')

/** Sarlavha qatorini va ustunlarni topadi */
function detectColumns(rows: CellValue[][]): {
  headerRow: number
  columns: StatementResult['columns']
} {
  let best = { headerRow: -1, columns: {} as StatementResult['columns'], score: 0 }
  rows.slice(0, 40).forEach((row, rowIndex) => {
    const columns: StatementResult['columns'] = {}
    row.forEach((cell, columnIndex) => {
      const value = norm(cell)
      if (!value || value.length > 60) return
      const match = PATTERNS.find(
        ([key, pattern]) => columns[key] === undefined && pattern.test(value),
      )
      if (match) columns[match[0]] = columnIndex
    })
    const hasMoney =
      columns.amount !== undefined || columns.credit !== undefined || columns.debit !== undefined
    const score = Object.keys(columns).length + (columns.date !== undefined && hasMoney ? 10 : 0)
    if (score > best.score) best = { headerRow: rowIndex, columns, score }
  })
  return best.score >= 11 ? best : { headerRow: -1, columns: {} }
}

/** "150 000,00" / "150,000.00" / "-5 000" / 1500 → son; bo'lmasa null */
export function parseAmount(value: CellValue | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  let raw = text(value)
    .replace(/[\s  ']/g, '')
    .replace(/(so['ʻ`’]?m|сум|uzs)$/i, '')
  if (!raw) return null
  const negative = /^[-−(]/.test(raw) || /-$/.test(raw)
  raw = raw.replace(/^[-−+(]|[-)]$/g, '')
  const lastComma = raw.lastIndexOf(',')
  const lastDot = raw.lastIndexOf('.')
  if (lastComma !== -1 && lastDot !== -1) {
    // Oxirgisi — kasr belgisi
    raw = lastComma > lastDot ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(/,/g, '')
  } else if (lastComma !== -1) {
    raw = /,\d{1,2}$/.test(raw)
      ? raw.replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.')
      : raw.replace(/,/g, '')
  } else if ((raw.match(/\./g) ?? []).length > 1) {
    raw = raw.replace(/\./g, '')
  }
  if (!/^\d+(\.\d+)?$/.test(raw)) return null
  const number = Number(raw)
  return Number.isFinite(number) ? (negative ? -number : number) : null
}

const pad = (value: number | string) => String(value).padStart(2, '0')

/** Toshkent vaqti (+05:00) bilan ISO */
function tashkentIso(
  year: number,
  month: number,
  day: number,
  hours = 0,
  minutes = 0,
  seconds = 0,
) {
  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hours > 23 ||
    minutes > 59 ||
    seconds > 59
  ) {
    return null
  }
  return `${year}-${pad(month)}-${pad(day)}T${pad(hours)}:${pad(minutes)}:${pad(seconds)}+05:00`
}

/** Sana (va vaqt): "15.12.2026 10:42", "2026-12-15T10:42:00", Excel soni (46000.44) */
export function parseDateTime(value: CellValue | undefined, timeValue?: CellValue): string | null {
  if (typeof value === 'number') {
    if (value < 20_000 || value > 80_000) return null
    // Excel: 1899-12-30 dan beri kunlar; kasr qismi — vaqt (Toshkent bo'yicha yozilgan)
    const ms = Math.round((value - 25_569) * 86_400_000)
    const date = new Date(ms)
    return tashkentIso(
      date.getUTCFullYear(),
      date.getUTCMonth() + 1,
      date.getUTCDate(),
      date.getUTCHours(),
      date.getUTCMinutes(),
      date.getUTCSeconds(),
    )
  }
  const raw = `${text(value)} ${typeof timeValue === 'number' ? '' : text(timeValue)}`.trim()
  if (!raw) return null
  // To'liq ISO (vaqt mintaqasi bilan) — o'zgarishsiz
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(raw)) {
    return Number.isNaN(Date.parse(raw)) ? null : raw
  }
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(raw)
  if (match) {
    const [, y, m, d, h, min, s] = match
    return tashkentIso(
      Number(y),
      Number(m),
      Number(d),
      Number(h ?? 0),
      Number(min ?? 0),
      Number(s ?? 0),
    )
  }
  match = /^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})(?:[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/.exec(
    raw,
  )
  if (match) {
    const [, d, m, y, h, min, s] = match
    const year = Number(y) < 100 ? 2000 + Number(y) : Number(y)
    return tashkentIso(year, Number(m), Number(d), Number(h ?? 0), Number(min ?? 0), Number(s ?? 0))
  }
  return null
}

/** Excel vaqt ustuni soni (0.4458 → 10:42) bo'lsa — sanaga qo'shiladi */
function withTimeFraction(iso: string, timeValue: CellValue | undefined): string {
  if (typeof timeValue !== 'number' || timeValue < 0 || timeValue >= 1) return iso
  const seconds = Math.round(timeValue * 86_400)
  return iso.replace(
    /T\d{2}:\d{2}:\d{2}/,
    `T${pad(Math.floor(seconds / 3600))}:${pad(Math.floor((seconds % 3600) / 60))}:${pad(seconds % 60)}`,
  )
}

/** Matn yoki karta raqamidan to'lov turi */
export function detectKind(...values: string[]): TerminalKind | null {
  const joined = values.join(' ').toLowerCase()
  if (/uzcard|узкард|uzkart/.test(joined)) return 'uzcard'
  if (/humo|хумо|xumo/.test(joined)) return 'humo'
  if (/click|клик/.test(joined)) return 'click'
  if (/payme|пэйми|пейми/.test(joined)) return 'payme'
  const digits = values
    .map((value) => value.replace(/\s/g, ''))
    .find((value) => /^\d{4}/.test(value))
  if (digits?.startsWith('8600') || digits?.startsWith('5614')) return 'uzcard'
  if (digits?.startsWith('9860')) return 'humo'
  return null
}

const REFUND = /возврат|qaytar|refund|отмена|bekor|reversal|сторно/

export function parseStatement(rows: CellValue[][], defaultKind: TerminalKind): StatementResult {
  const details = parseDetails(rows)
  if (details) return details
  const { headerRow, columns } = detectColumns(rows)
  const result: StatementResult = {
    items: [],
    skipped: 0,
    service: 0,
    columns,
    headerRow,
    defaulted: 0,
  }
  if (headerRow < 0) return result

  for (const row of rows.slice(headerRow + 1)) {
    if (!row || row.every((cell) => text(cell) === '')) continue
    const at = (key: StatementColumn) =>
      columns[key] === undefined ? undefined : row[columns[key]]
    let time = parseDateTime(at('date'), at('time'))
    if (time) time = withTimeFraction(time, at('time'))
    const credit = parseAmount(at('credit'))
    const debit = parseAmount(at('debit'))
    const amount = parseAmount(at('amount'))
    const kindText = text(at('kind'))
    const description = hideLongNumbers(text(at('description'))).slice(0, 300)
    const cardRaw = text(at('card'))

    let value: number | null = null
    let refund = false
    if (credit !== null && credit !== 0) {
      value = Math.abs(credit)
    } else if (debit !== null && debit !== 0) {
      value = Math.abs(debit)
      refund = true
    } else if (amount !== null && amount !== 0) {
      value = Math.abs(amount)
      refund = amount < 0
    }
    if (!time || value === null || value > 10_000_000_000) {
      result.skipped += 1
      continue
    }
    if (REFUND.test(`${kindText} ${description}`.toLowerCase())) refund = true

    const detected = detectKind(kindText, description, cardRaw)
    if (!detected) result.defaulted += 1
    const card = maskCard(cardRaw)
    const terminal = text(at('terminal'))
    const reference = text(at('reference')).slice(0, 80)

    result.items.push({
      time,
      amount: Math.round(value * 100) / 100,
      type: refund ? 'refund' : 'payment',
      kind: detected ?? defaultKind,
      ...(reference ? { id: reference } : {}),
      ...(card ? { card } : {}),
      ...(/^[0-9A-Za-z-]{2,40}$/.test(terminal) ? { terminal } : {}),
      ...(description ? { description } : {}),
    })
  }
  return result
}

/** CSV matni → qatorlar (ajratuvchi: ; , yoki tab — birinchi qatordan aniqlanadi) */
export function parseCsv(content: string): CellValue[][] {
  const clean = content.replace(/^﻿/, '')
  const firstLine = clean.split(/\r?\n/, 1)[0] ?? ''
  const delimiter = [';', '\t', ','].reduce((best, candidate) =>
    firstLine.split(candidate).length > firstLine.split(best).length ? candidate : best,
  )
  const rows: CellValue[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let index = 0; index < clean.length; index += 1) {
    const char = clean[index]
    if (quoted) {
      if (char === '"' && clean[index + 1] === '"') {
        cell += '"'
        index += 1
      } else if (char === '"') {
        quoted = false
      } else {
        cell += char
      }
    } else if (char === '"') {
      quoted = true
    } else if (char === delimiter) {
      row.push(cell)
      cell = ''
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && clean[index + 1] === '\n') index += 1
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += char
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows
}
