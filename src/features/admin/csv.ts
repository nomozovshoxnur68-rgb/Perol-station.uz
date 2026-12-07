import { toDateKey } from '@/lib/dates'
import { downloadBlob } from '@/lib/xlsx'

function cell(value: string | number): string {
  const text = String(value)
  return /[";\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** CSV fayl (Excel o'zbek/rus sozlamasida ";" ajratgich bilan to'g'ri ochadi) */
export function downloadCsv(name: string, rows: readonly Record<string, string | number>[]): void {
  if (rows.length === 0) return
  const header = Object.keys(rows[0])
  const lines = rows.map((row) => header.map((key) => cell(row[key] ?? '')).join(';'))
  const csv = `﻿${[header.map(cell).join(';'), ...lines].join('\r\n')}`
  downloadBlob(
    new Blob([csv], { type: 'text/csv;charset=utf-8' }),
    `${name}_${toDateKey(new Date())}.csv`,
  )
}
