import { describe, expect, it } from 'vitest'
import { auditFormulas, auditSummary } from './calc'
import { demoCalcAudit } from './demo'
import type { AuditCheck, CalcAudit } from './types'

const NOW = new Date('2026-12-12T10:00:00+05:00')
const TODAY = '2026-12-12'

const byKey = (audit: CalcAudit) =>
  Object.fromEntries(auditFormulas(audit).map((formula) => [formula.key, formula]))

describe('Hisob markazi formulalari', () => {
  it('namuna maʼlumotda har bir formula qoʻshib chiqilganda natijaga teng', () => {
    for (const day of [TODAY, '2026-12-01', '2026-11-17']) {
      const formulas = auditFormulas(demoCalcAudit(day, NOW))
      expect(formulas.map((item) => item.key)).toEqual([
        'revenue',
        'split',
        'kassa',
        'cash',
        'profit',
      ])
      for (const formula of formulas) {
        expect(formula.ok, `${day} ${formula.key}`).toBe(true)
        expect(formula.sum).toBe(formula.result)
      }
    }
  })

  it('qismlar toʻgʻri ishora bilan olinadi', () => {
    const audit = demoCalcAudit(TODAY, NOW)
    const formulas = byKey(audit)
    const signs = (key: string) =>
      formulas[key]?.terms.map((term) => `${term.sign > 0 ? '+' : '-'}${term.key}`)
    expect(signs('revenue')).toEqual(['+kassa', '+device', '+vehicles'])
    expect(signs('split')).toEqual(['+cash', '+card', '+transfer', '+credit'])
    expect(signs('kassa')).toEqual(['+kassaSales', '-terminalFuel', '-creditGiven', '+creditCash'])
    expect(signs('cash')).toEqual([
      '+opening',
      '+fuelCash',
      '+incomeCash',
      '-expenseCash',
      '+cashIn',
      '-cashOut',
      '+creditCash',
    ])
    // Yoqilg'i xaridi foydada xarajat emas (tannarx orqali kiradi); nomaʼlum tannarx 0 — qism yo'q
    expect(signs('profit')).toEqual(['+revenue', '-cost', '+income', '-expense', '-commission'])
    expect(formulas.profit?.terms.find((term) => term.key === 'expense')?.value).toBe(
      audit.sources.expense.cash,
    )
  })

  it('kun boshidagi qoldiq boʻlmasa — kun davomidagi oqim bilan solishtiriladi', () => {
    const audit = demoCalcAudit(TODAY, NOW)
    const noOpening: CalcAudit = {
      ...audit,
      sources: { ...audit.sources, cash: { ...audit.sources.cash, opening: null } },
    }
    const cash = byKey(noOpening).cash
    expect(cash?.terms.some((term) => term.key === 'opening')).toBe(false)
    expect(cash?.result).toBe(audit.totals.cashFlow)
    expect(cash?.ok).toBe(true)
  })

  it('bazadagi natija qismlarga teng boʻlmasa — “mos emas”', () => {
    const audit = demoCalcAudit(TODAY, NOW)
    const broken: CalcAudit = {
      ...audit,
      totals: { ...audit.totals, revenue: audit.totals.revenue + 10_000 },
    }
    const formulas = byKey(broken)
    expect(formulas.revenue?.ok).toBe(false)
    expect(formulas.split?.ok).toBe(false)
    expect(formulas.revenue?.sum).toBe(audit.totals.revenue)
    // Yaxlitlash farqi (1 so'mgacha) xato hisoblanmaydi
    const rounded: CalcAudit = {
      ...audit,
      totals: { ...audit.totals, revenue: audit.totals.revenue + 1 },
    }
    expect(byKey(rounded).revenue?.ok).toBe(true)
  })

  it('natija yoʻq boʻlsa (null) — formula xato hisoblanmaydi', () => {
    const audit = demoCalcAudit(TODAY, NOW)
    const formulas = byKey({ ...audit, totals: { ...audit.totals, kassaExpected: null as never } })
    expect(formulas.kassa?.ok).toBe(true)
  })
})

describe('Umumiy natija', () => {
  const check = (status: AuditCheck['status']): AuditCheck => ({
    code: 'cash',
    status,
    values: {},
    fuels: [],
  })

  it('eng ogʻir holatni va sonlarni koʻrsatadi', () => {
    const audit = demoCalcAudit(TODAY, NOW)
    const formulas = auditFormulas(audit)
    const summary = auditSummary(audit.checks, formulas)
    expect(summary.total).toBe(audit.checks.length + formulas.length)
    expect(summary.warn).toBe(1)
    expect(summary.fail).toBe(0)
    expect(summary.worst).toBe('warn')
    expect(auditSummary([check('ok'), check('unknown')]).worst).toBe('unknown')
    expect(auditSummary([check('warn'), check('fail'), check('ok')])).toMatchObject({
      total: 3,
      ok: 1,
      warn: 1,
      fail: 1,
      worst: 'fail',
    })
    expect(auditSummary([]).worst).toBe('ok')
  })

  it('formula mos kelmasa — xato sifatida sanaladi', () => {
    const audit = demoCalcAudit(TODAY, NOW)
    const broken = auditFormulas({ ...audit, profit: { ...audit.profit, profit: 1 } })
    expect(auditSummary([], broken)).toMatchObject({ fail: 1, ok: 4, worst: 'fail' })
  })
})
