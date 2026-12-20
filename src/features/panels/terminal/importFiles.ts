import { toDateKey } from '@/lib/dates'
import type { CellValue } from '@/lib/xlsx'
import { TERMINAL_KINDS, type TerminalKind } from '../types'
import { parseCsv, parseStatement, type StatementItem } from './bankStatement'
import type { KindSum } from './flow'

/**
 * Bank fayllarini o'qish va yuklashdan oldingi hisob. Hammasi shu brauzerda bo'ladi: serverga
 * faqat to'lov qatorlari va kartaning oxirgi 4 raqami ketadi.
 */

/**
 * old — eski .xls (Excel 97); type — jadval emas; read — fayl buzilgan yoki parolli;
 * header — sana va summa ustunlari topilmadi; empty — to'lov yo'q
 */
export type FileProblem = 'old' | 'type' | 'read' | 'header' | 'empty'

export interface StatementFile {
  key: string
  name: string
  rows: CellValue[][] | null
  problem: FileProblem | null
}

/** CSV matni: UTF-8 bo'lmasa — windows-1251 (ko'p banklar shunday beradi) */
export function decodeText(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1251').decode(bytes)
  }
}

const startsWith = (bytes: ArrayBuffer, sign: readonly number[]) => {
  const head = new Uint8Array(bytes.slice(0, sign.length))
  return sign.every((value, index) => head[index] === value)
}

/** Fayl turi nomidan emas, ichidan aniqlanadi: banklar .xls deb boshqa narsani ham beradi */
export async function readStatementFile(file: File): Promise<StatementFile> {
  const base = { key: `${file.name}:${file.size}:${file.lastModified}`, name: file.name }
  try {
    const bytes = await file.arrayBuffer()
    if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0])) return { ...base, rows: null, problem: 'old' }
    if (startsWith(bytes, [0x50, 0x4b])) {
      const { importXlsx } = await import('@/lib/xlsx')
      const sheets = await importXlsx(new Blob([bytes]), { keepTime: true })
      // Sarlavhasi topiladigan birinchi varaq
      const sheet = sheets.find((item) => parseStatement(item.rows, 'other').headerRow >= 0)
      return sheet
        ? { ...base, rows: sheet.rows, problem: null }
        : { ...base, rows: null, problem: 'header' }
    }
    if (!/\.(csv|txt)$/i.test(file.name) && file.type !== 'text/csv') {
      return { ...base, rows: null, problem: 'type' }
    }
    const rows = parseCsv(decodeText(bytes))
    return parseStatement(rows, 'other').headerRow >= 0
      ? { ...base, rows, problem: null }
      : { ...base, rows: null, problem: 'header' }
  } catch {
    return { ...base, rows: null, problem: 'read' }
  }
}

export const itemDay = (item: Pick<StatementItem, 'time'>): string => toDateKey(new Date(item.time))

export interface FileSummary {
  items: StatementItem[]
  /** Sanasi yoki summasi yo'q, kelajakdagi yoki 400 kundan eski qatorlar */
  skipped: number
  /** Bank komissiyasi va hisobga o'tkazish qatorlari */
  service: number
  /** Turi fayldan aniqlanmagan qatorlar */
  unknown: number
  first: string | null
  last: string | null
}

/** Fayldagi to'lovlar: bazaga yozib bo'lmaydiganlari oldindan chiqarib tashlanadi */
export function summarizeFile(
  rows: CellValue[][],
  defaultKind: TerminalKind | null,
  now: Date,
): FileSummary {
  const parsed = parseStatement(rows, defaultKind ?? 'other')
  const items = parsed.items.filter((item) => {
    const at = Date.parse(item.time)
    return at <= now.getTime() + 5 * 60_000 && at >= now.getTime() - 399 * 86_400_000
  })
  const days = items.map(itemDay).sort()
  return {
    items,
    skipped: parsed.skipped + parsed.items.length - items.length,
    service: parsed.service,
    unknown: parsed.defaulted,
    first: days[0] ?? null,
    last: days.at(-1) ?? null,
  }
}

/** Karta turlari bo'yicha sof summa (qaytarilganlari ayirilgan) */
export function kindTotals(items: readonly StatementItem[]): KindSum[] {
  return TERMINAL_KINDS.flatMap((kind) => {
    const own = items.filter((item) => item.kind === kind)
    if (own.length === 0) return []
    return [
      {
        kind,
        count: own.filter((item) => item.type === 'payment').length,
        net: own.reduce(
          (sum, item) => sum + (item.type === 'refund' ? -item.amount : item.amount),
          0,
        ),
      },
    ]
  })
}

/** Faqat shu kunlardagi to'lovlar; bo'sh — chegarasiz */
export function inRange(
  items: readonly StatementItem[],
  from: string,
  to: string,
): StatementItem[] {
  return items.filter((item) => {
    const day = itemDay(item)
    return (from === '' || day >= from) && (to === '' || day <= to)
  })
}
