// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { renderApp } from '@/test/renderApp'
import { mapProfitReport } from './profit'

/** Rahbar panelining "Foyda va zarar" bo'limi: bazadan kelgan hisob to'g'ri ko'rinadi */

const day = (date: string, profit: number) => ({
  day: date,
  revenue: profit > 0 ? 500000 : 0,
  unknown_revenue: 0,
  cost: profit > 0 ? 300000 : 0,
  income: 0,
  expense: profit > 0 ? 200000 - profit : -profit,
  commission: 0,
  profit,
})

const report = mapProfitReport({
  from: '2026-12-11',
  to: '2026-12-12',
  current: {
    revenue: 1_250_000,
    unknown_revenue: 250_000,
    cost: 600_000,
    gross: 400_000,
    income: 100_000,
    expense: 180_000,
    fuel_purchase: 900_000,
    commission: 20_000,
    profit: 300_000,
    complete: false,
    active_days: 2,
    loss_days: 1,
    days: [day('2026-12-11', -40_000), day('2026-12-12', 340_000)],
    fuels: [
      { fuel_category_id: 'f1', quantity: 200, revenue: 1_000_000, cost: 600_000, profit: 400_000 },
      { fuel_category_id: 'f2', quantity: 20, revenue: 250_000, cost: null, profit: null },
    ],
    expenses: [
      { category_id: 'e1', code: 'electricity', name_uz: 'Elektr energiyasi', name_ru: 'Электроэнергия', amount: 180_000, count: 3, in_profit: true },
      { category_id: 'e2', code: 'fuel_purchase', name_uz: 'Yoqilgʻi xaridi', name_ru: 'Закупка топлива', amount: 900_000, count: 1, in_profit: false },
    ],
    income_categories: [],
  },
  previous: { revenue: 1_000_000, profit: 200_000, cost: 500_000, expense: 200_000, gross: 300_000 },
  credit_balance: 55_000,
})

vi.mock('./profit', async (original) => ({
  ...(await original<object>()),
  fetchProfitReport: vi.fn(async () => report),
}))

beforeEach(async () => {
  localStorage.clear()
  await i18n.changeLanguage('uz')
  window.scrollTo = vi.fn()
})

afterEach(() => cleanup())

describe('Foyda va zarar', () => {
  it('egaga sof foyda, oʻzgarish, ogohlantirish va tarkibni koʻrsatadi', { timeout: 120_000 }, async () => {
    renderApp('/rahbar', { user: 'owner' })

    expect(await screen.findByRole('heading', { name: 'Foyda va zarar' })).toBeTruthy()
    // Sof foyda va oldingi davrga nisbatan +50 %
    expect((await screen.findAllByText('300 000')).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/\+50%/).length).toBeGreaterThan(0)
    // Xarid narxi noma'lum savdo haqida ogohlantirish va havola
    const warning = screen.getByText(/250 000 soʻmlik savdoning xarid narxi kiritilmagan/)
    expect(
      within(warning).getByRole('link', { name: 'Yoqilgʻi qabuli' }).getAttribute('href'),
    ).toBe('/yoqilgi-qabuli')
    // "Yoqilg'i xaridi" foydadan ikkinchi marta ayirilmaydi — alohida izoh
    expect(screen.getByText(/Yoqilgʻi uchun toʻlangan: 900 000/)).toBeTruthy()
    expect(screen.getByText(/Nasiyada turgan pul: 55 000/)).toBeTruthy()
    expect(screen.getByText('Xarid narxi yoʻq')).toBeTruthy()

    // Kunlik ustun bosilganda — tafsilot (zarar kuni)
    const chart = screen.getByRole('group', { name: /Kunlik foyda va zarar/ })
    const bars = within(chart).getAllByRole('button')
    expect(bars).toHaveLength(2)
    await userEvent.click(bars[0]!)
    expect(within(chart).getByRole('status').textContent?.replace(/\s+/g, ' ')).toContain('Zarar: −40 000')
  })
})
