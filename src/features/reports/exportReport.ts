import type { TFunction } from 'i18next'
import { formatUnit } from '@/lib/format'
import type { Language } from '@/lib/language'
import { exportXlsx, type CellStyle, type CellValue, type SheetData } from '@/lib/xlsx'
import type { DateSpan } from './calc'
import type { MoneyColumn } from './columns'
import { dotted, rowLabel } from './labels'
import { sumRows, type KindTotal, type MoneyRow, type SchemeStep, type SoldFuel } from './money'

interface ReportSheets {
  rows: readonly MoneyRow[]
  byMonth: boolean
  columns: readonly MoneyColumn[]
  fuels: readonly SoldFuel[]
  kinds: readonly KindTotal[]
  scheme: readonly SchemeStep[]
  language: Language
  t: TFunction
}

const MONEY = '#,##0'
const boldRow = (row: number, cells: number): Record<string, CellStyle> =>
  Object.fromEntries(
    Array.from({ length: cells }, (_, index) => [`${row}:${index}`, { bold: true }]),
  )

/** Hisobotning Excel varaqlari: kunlik jadval, hisoblash sxemasi, terminal va yoqilg'i */
export function reportSheets(input: ReportSheets): SheetData[] {
  const { rows, byMonth, columns, fuels, kinds, scheme, language, t } = input
  const total = sumRows(rows)
  const sheets: SheetData[] = [
    {
      name: byMonth ? t('reports.table.monthlyTitle') : t('reports.table.title'),
      columns: [
        { header: t('reports.table.date'), width: 16 },
        ...columns.map((column) => ({
          header: column.label,
          width: 18,
          numFmt: column.digits > 0 ? '#,##0.0' : MONEY,
        })),
      ],
      rows: [
        ...rows.map((row) => [
          byMonth ? rowLabel(row.key, true, language).full : dotted(row.key),
          ...columns.map((column) => column.value(row)),
        ]),
        [t('reports.table.total'), ...columns.map((column) => column.value(total))],
      ],
      styles: boldRow(rows.length, columns.length + 1),
    },
  ]

  if (scheme.length > 0) {
    const lines: CellValue[][] = []
    const styles: Record<string, CellStyle> = {}
    scheme.forEach((step, index) => {
      Object.assign(styles, boldRow(lines.length, 1))
      lines.push([`${index + 1}. ${t(`reports.scheme.step.${step.key}.title`)}`, null])
      for (const line of step.lines) {
        const name = line.fuel ? line.fuel.name[language] : t(`reports.scheme.line.${line.key}`)
        lines.push([`${line.sign < 0 ? '−' : '+'} ${name}`, line.sign * line.value])
      }
      Object.assign(styles, boldRow(lines.length, 2))
      lines.push([`= ${t(`reports.scheme.line.${step.total}`)}`, step.value])
      lines.push([null, null])
    })
    sheets.push({
      name: t('reports.scheme.title'),
      columns: [
        { header: t('reports.scheme.title'), width: 40 },
        { header: t('reports.fuel.amount'), width: 20, numFmt: MONEY },
      ],
      rows: lines,
      styles,
    })
  }

  if (kinds.length > 0) {
    sheets.push({
      name: t('reports.pay.card'),
      columns: [
        { header: t('reports.kinds.kind'), width: 20 },
        { header: t('reports.kinds.payments'), width: 14, numFmt: MONEY },
        { header: t('reports.fuel.amount'), width: 20, numFmt: MONEY },
      ],
      rows: kinds.map((item) => [t(`panels.kinds.${item.kind}`), item.count, item.net]),
    })
  }

  sheets.push({
    name: t('reports.fuel.title'),
    columns: [
      { header: t('reports.fuel.name'), width: 20 },
      { header: t('reports.fuel.quantity'), width: 16, numFmt: '#,##0.###' },
      { header: t('reports.fuel.unit'), width: 10 },
      { header: t('reports.fuel.price'), width: 18, numFmt: MONEY },
      { header: t('reports.fuel.amount'), width: 20, numFmt: MONEY },
    ],
    rows: fuels.map((fuel) => [
      fuel.name[language],
      fuel.quantity,
      formatUnit(fuel.unit, language),
      fuel.price,
      fuel.amount,
    ]),
  })
  return sheets
}

export async function exportReport(span: DateSpan, input: ReportSheets): Promise<void> {
  await exportXlsx(`hisobot_${span.from}_${span.to}.xlsx`, reportSheets(input))
}
