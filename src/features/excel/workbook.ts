import { daysIn, groupByMonth } from '@/features/reports/calc'
import type { ReportData } from '@/features/reports/types'
import type { CellStyle, CellValue, SheetData } from '@/lib/xlsx'
import { createEvaluator, parseNumber } from './formula'

/** Ilovadagi varaq: foydalanuvchi yozgan matnlar va uslublar ("r:c" → uslub) */
export interface Sheet {
  id: string
  name: string
  cells: string[][]
  styles: Record<string, CellStyle>
}

export interface SheetLabels {
  daily: string
  monthly: string
  date: string
  month: string
  vehicles: string
  income: string
  expense: string
  result: string
  total: string
}

/** "2026-12-06" → "06.12.2026" (matn sifatida — son bo'lib qolmasligi uchun) */
function dotted(key: string): string {
  const [year, month, day] = key.split('-')
  return `${day}.${month}.${year}`
}

/** Sarlavha va "Jami" qatori qalin */
function boldRows(rows: number[], width: number): Record<string, CellStyle> {
  const styles: Record<string, CellStyle> = {}
  for (const row of rows) {
    for (let col = 0; col < width; col += 1) styles[`${row}:${col}`] = { bold: true }
  }
  return styles
}

/**
 * Hisobot jadvali: Sana | Avtomobillar | Kirim | Chiqim | Natija (=Kirim−Chiqim)
 * oxirida "Jami" qatori SUM formulalari bilan.
 */
function reportSheet(
  id: string,
  name: string,
  firstHeader: string,
  rows: { label: string; vehicles: number; revenue: number; expenses: number }[],
  labels: SheetLabels,
): Sheet {
  const cells: string[][] = [
    [firstHeader, labels.vehicles, labels.income, labels.expense, labels.result],
  ]
  rows.forEach((row, index) => {
    const line = index + 2
    cells.push([
      row.label,
      String(row.vehicles),
      String(Math.round(row.revenue)),
      String(Math.round(row.expenses)),
      `=C${line}-D${line}`,
    ])
  })
  const last = rows.length + 1
  const totalRow = rows.length + 1
  cells.push(
    rows.length > 0
      ? [
          labels.total,
          `=SUM(B2:B${last})`,
          `=SUM(C2:C${last})`,
          `=SUM(D2:D${last})`,
          `=SUM(E2:E${last})`,
        ]
      : [labels.total, '0', '0', '0', '0'],
  )
  return { id, name, cells, styles: boldRows([0, totalRow], 5) }
}

/** Hisobotdan ikki varaq: so'nggi 30 kun va so'nggi 12 oy */
export function buildReportSheets(
  report: ReportData | undefined,
  today: string,
  monthLabel: (key: string) => string,
  labels: SheetLabels,
): Sheet[] {
  const days = report ? daysIn(report.days, { from: shiftKey(today, -29), to: today }) : []
  const months = report ? groupByMonth(report.days) : []
  return [
    reportSheet(
      'daily',
      labels.daily,
      labels.date,
      days.map((day) => ({ ...day, label: dotted(day.key) })),
      labels,
    ),
    reportSheet(
      'monthly',
      labels.monthly,
      labels.month,
      months.map((month) => ({ ...month, label: monthLabel(month.key) })),
      labels,
    ),
  ]
}

function shiftKey(key: string, days: number): string {
  const date = new Date(`${key}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

/** Ilova varag'i → .xlsx varag'i (birinchi qator — sarlavha, formulalar saqlanadi) */
export function toSheetData(sheet: Sheet): SheetData {
  const width = Math.max(1, ...sheet.cells.map((row) => row.length))
  const header = sheet.cells[0] ?? []
  const body = sheet.cells.slice(1)
  // Ustun son bo'lsa — minglik ajratgichli format
  const evaluate = createEvaluator(sheet.cells)
  const numeric = Array.from({ length: width }, (_, col) =>
    body.some((_, index) => typeof evaluate(index + 1, col) === 'number'),
  )
  const styles: Record<string, CellStyle> = {}
  for (const [key, style] of Object.entries(sheet.styles)) {
    const [row, col] = key.split(':').map(Number)
    if (row >= 1) styles[`${row - 1}:${col}`] = style
  }
  return {
    name: sheet.name,
    columns: Array.from({ length: width }, (_, col) => ({
      header: header[col] ?? '',
      width: 16,
      numFmt: numeric[col] ? '#,##0.##' : undefined,
    })),
    rows: body.map((row) =>
      Array.from({ length: width }, (_, col): CellValue => {
        const raw = (row[col] ?? '').trim()
        if (raw === '') return null
        if (raw.startsWith('=')) return raw
        return parseNumber(raw) ?? raw
      }),
    ),
    styles,
  }
}

/** .xlsx dan o'qilgan qatorlar → ilova varag'i */
export function fromImported(id: string, name: string, rows: CellValue[][]): Sheet {
  return {
    id,
    name,
    cells: rows.map((row) => row.map((value) => (value === null ? '' : String(value)))),
    styles: {},
  }
}
