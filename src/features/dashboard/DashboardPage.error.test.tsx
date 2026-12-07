// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { renderApp } from '@/test/renderApp'
import { EMPTY_DASHBOARD, fetchDashboard } from './api'

// Ma'lumot olish funksiyasini soxta (mock) bilan almashtiramiz
vi.mock('./api', async (importOriginal) => {
  const original = await importOriginal<typeof import('./api')>()
  return { ...original, fetchDashboard: vi.fn() }
})

beforeEach(async () => {
  await i18n.changeLanguage('uz')
  window.scrollTo = vi.fn()
})

afterEach(() => {
  cleanup()
  vi.mocked(fetchDashboard).mockReset()
})

describe('Bosh sahifa: xato holati', () => {
  it('yuklashda xato boʻlsa xabar chiqadi, "Qayta urinish" ishlaydi', async () => {
    // Server "ishlamayapti": har bir so'rov xato qaytaradi
    vi.mocked(fetchDashboard).mockRejectedValue(new Error('Tarmoq xatosi'))

    const user = userEvent.setup()
    renderApp('/')

    expect(await screen.findByText('Maʼlumotlarni yuklab boʻlmadi')).toBeTruthy()

    // Server "tiklandi" — foydalanuvchi "Qayta urinish" ni bosadi
    vi.mocked(fetchDashboard).mockResolvedValue(EMPTY_DASHBOARD)
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }))

    expect(await screen.findByRole('heading', { name: 'Assalomu alaykum, Test!' })).toBeTruthy()
  })
})
