// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import type { FinanceTotals } from '@/features/finance/calc'
import { sumFinance } from '@/features/finance/calc'
import { createDemoKinds, createDemoMoney, createDemoReport } from './demo-data'
import { moneyColumns } from './columns'
import { reportSheets } from './exportReport'
import { moneyRows, moneyScheme, soldFuels, sumRows, unitTotals } from './money'

const span = { from: '2026-12-01', to: '2026-12-07' }
const NOW = new Date('2026-12-07T10:00:00Z')

function build(split: boolean) {
  const t = i18n.getFixedT('uz')
  const report = createDemoReport(span.from, span.to, NOW)
  const days = createDemoMoney(span.from, span.to, NOW)
  const kinds = createDemoKinds(span.from, span.to, NOW)
  const totals: FinanceTotals = sumFinance(days)
  const rows = moneyRows(days, report.fuel, report.fuelDaily)
  const fuels = soldFuels(report.fuel, report.fuelDaily, span)
  const units = unitTotals(fuels).map((item) => item.unit)
  const columns = moneyColumns(rows, units, split, 'uz', t)
  const scheme = split ? moneyScheme(totals, fuels, kinds) : []
  const sheets = reportSheets({
    rows,
    byMonth: false,
    columns,
    fuels,
    kinds: split ? kinds : [],
    scheme,
    language: 'uz',
    t,
  })
  return { rows, columns, scheme, sheets, total: sumRows(rows) }
}

beforeAll(async () => {
  await i18n.changeLanguage('uz')
})

describe('hisobotning Excel fayli', () => {
  it('ekrandagi jadval bilan bir xil: terminal, naqd va jami qatori', () => {
    const { rows, sheets, total } = build(true)
    const [table] = sheets
    const headers = table.columns.map((column) => column.header)
    expect(headers.slice(0, 1)).toEqual(['Sana'])
    for (const name of ['Tushum', 'Terminal', 'Naqd', 'Naqd qoldi', 'Natija']) {
      expect(headers).toContain(name)
    }
    expect(table.rows).toHaveLength(rows.length + 1)
    const last = table.rows.at(-1)!
    expect(last[0]).toBe('Jami')
    expect(last[headers.indexOf('Terminal')]).toBe(total.card)
    expect(last[headers.indexOf('Naqd')]).toBe(total.cash)
    // Har kuni: tushum = terminal + naqd + o'tkazma + nasiya
    for (const row of table.rows) {
      const get = (name: string) => Number(row[headers.indexOf(name)] ?? 0)
      expect(get('Terminal') + get('Naqd') + get('Oʻtkazma') + get('Nasiya')).toBeCloseTo(
        get('Tushum'),
        0,
      )
    }
  })

  it("sxema varag'ida har qadamning qatorlari yig'indisi — uning natijasi", () => {
    const { scheme, sheets } = build(true)
    expect(sheets).toHaveLength(4)
    const rows = sheets[1].rows
    let sum = 0
    let results = 0
    for (const [name, value] of rows) {
      if (typeof name !== 'string') continue
      if (/^\d\. /.test(name)) sum = 0
      else if (name.startsWith('= ')) {
        expect(sum).toBeCloseTo(Number(value), 0)
        results += 1
      } else sum += Number(value)
    }
    expect(results).toBe(scheme.length)
  })

  it("to'lov turlarini ko'rishga ruxsat yo'q — faylda ham yo'q", () => {
    const { sheets } = build(false)
    expect(sheets).toHaveLength(2)
    const headers = sheets[0].columns.map((column) => column.header)
    for (const name of ['Terminal', 'Naqd', 'Oʻtkazma', 'Nasiya', 'Naqd qoldi']) {
      expect(headers).not.toContain(name)
    }
  })
})
