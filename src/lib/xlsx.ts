/**
 * Excel (.xlsx) fayl yaratish va o'qish. ExcelJS kutubxonasi og'ir bo'lgani uchun
 * faqat kerak bo'lganda yuklanadi (tugma bosilganda).
 */

export type CellValue = string | number | null

export interface SheetColumn {
  header: string
  /** Ustun kengligi (belgilar soni) */
  width?: number
  /** Son formati: masalan, '#,##0' yoki '0.0' */
  numFmt?: string
}

export interface CellStyle {
  bold?: boolean
  italic?: boolean
  underline?: boolean
  align?: 'left' | 'center' | 'right'
}

export interface SheetData {
  name: string
  columns: SheetColumn[]
  /** Qatorlar: son, matn yoki formula ("=SUM(B2:B8)") */
  rows: CellValue[][]
  /** Katak uslublari: "r:c" (0 dan boshlab, sarlavhasiz) → uslub */
  styles?: Record<string, CellStyle>
}

/** Faylni brauzerda yuklab olish */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.append(link)
  link.click()
  link.remove()
  // Brauzer faylni olib bo'lguncha kutamiz
  window.setTimeout(() => URL.revokeObjectURL(url), 2_000)
}

/** Jadvallarni .xlsx faylga yozadi va yuklab beradi */
export async function exportXlsx(filename: string, sheets: SheetData[]): Promise<void> {
  downloadBlob(await buildXlsx(sheets), filename)
}

/** Jadvallardan .xlsx fayl (Blob) — yuklab berish yoki OneDrive'ga yozish uchun */
export async function buildXlsx(sheets: SheetData[]): Promise<Blob> {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  workbook.creator = 'Zapravka Manager'
  workbook.created = new Date()

  for (const sheet of sheets) {
    const worksheet = workbook.addWorksheet(sheet.name.slice(0, 31) || 'Sheet', {
      views: [{ state: 'frozen', ySplit: 1 }],
    })
    worksheet.columns = sheet.columns.map((column) => ({
      header: column.header,
      width: column.width ?? 16,
      style: column.numFmt ? { numFmt: column.numFmt } : {},
    }))
    const header = worksheet.getRow(1)
    header.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } }
    header.alignment = { vertical: 'middle' }

    sheet.rows.forEach((row, rowIndex) => {
      const excelRow = worksheet.addRow(
        row.map((value) =>
          typeof value === 'string' && value.startsWith('=')
            ? { formula: value.slice(1) }
            : (value ?? ''),
        ),
      )
      row.forEach((_, columnIndex) => {
        const style = sheet.styles?.[`${rowIndex}:${columnIndex}`]
        if (!style) return
        const cell = excelRow.getCell(columnIndex + 1)
        cell.font = { bold: style.bold, italic: style.italic, underline: style.underline }
        if (style.align) cell.alignment = { horizontal: style.align }
      })
    })
  }

  const buffer = await workbook.xlsx.writeBuffer()
  return new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  })
}

/**
 * .xlsx faylni o'qiydi: har bir varaq — qatorlar ro'yxati.
 * Formula bo'lsa, formula matni ("=SUM(...)") saqlanadi — ilova o'zi qayta hisoblaydi.
 * keepTime: sana-vaqt kataklari to'liq ("2026-12-15T05:42:00.000Z") qaytadi (bank ko'chirmasi uchun).
 */
export async function importXlsx(
  file: Blob,
  { keepTime = false }: { keepTime?: boolean } = {},
): Promise<{ name: string; rows: CellValue[][] }[]> {
  const { default: ExcelJS } = await import('exceljs')
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(await file.arrayBuffer())

  return workbook.worksheets.map((worksheet) => {
    const rows: CellValue[][] = []
    worksheet.eachRow({ includeEmpty: true }, (row, rowNumber) => {
      const values: CellValue[] = []
      row.eachCell({ includeEmpty: true }, (cell, columnNumber) => {
        values[columnNumber - 1] = readCell(cell.value, keepTime)
      })
      rows[rowNumber - 1] = Array.from(values, (value) => value ?? null)
    })
    return { name: worksheet.name, rows: Array.from(rows, (row) => row ?? []) }
  })
}

function readCell(value: unknown, keepTime = false): CellValue {
  if (value === null || value === undefined) return null
  if (typeof value === 'number' || typeof value === 'string') return value
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (value instanceof Date)
    return keepTime ? value.toISOString() : value.toISOString().slice(0, 10)
  if (typeof value === 'object') {
    const record = value as Record<string, unknown>
    if (typeof record.formula === 'string') return `=${record.formula}`
    if (typeof record.sharedFormula === 'string') {
      return typeof record.result === 'number' ? record.result : null
    }
    if (Array.isArray(record.richText)) {
      return (record.richText as { text?: string }[]).map((part) => part.text ?? '').join('')
    }
    if (typeof record.text === 'string') return record.text
    if (typeof record.result === 'number' || typeof record.result === 'string') return record.result
  }
  return String(value)
}
