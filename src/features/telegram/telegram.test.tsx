// @vitest-environment jsdom
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { AppError } from '@/lib/errors'
import { renderApp } from '@/test/renderApp'
import {
  createTelegramLink,
  fetchTelegram,
  manageBot,
  unlinkTelegram,
  type TelegramState,
} from './api'

// Server bilan ishlaydigan funksiyalar soxta (mock) bilan almashtiriladi
vi.mock('./api', () => ({
  createTelegramLink: vi.fn(),
  fetchTelegram: vi.fn(),
  isTelegramDemo: () => false,
  manageBot: vi.fn(),
  unlinkTelegram: vi.fn(),
}))

const OFF: TelegramState = { bot: null, canManage: true, links: [] }
const LINK = {
  id: '1001',
  name: 'Ali (@ali)',
  user: 'Ali Valiyev',
  mine: true,
  place: null,
  lastUsedAt: null,
}
const ON: TelegramState = { bot: 'zapravka_test_bot', canManage: true, links: [] }
const PAGE = '/settings?tab=telegram'

beforeEach(async () => {
  localStorage.clear()
  await i18n.changeLanguage('uz')
  window.scrollTo = vi.fn()
  vi.mocked(createTelegramLink).mockResolvedValue('https://t.me/zapravka_test_bot?start=abc')
  vi.mocked(unlinkTelegram).mockResolvedValue(null)
})
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('Telegram bot sozlamasi', () => {
  it('ulanmagan: admin qadamlarni koʻradi, token yoʻq boʻlsa — nima qilishni', async () => {
    vi.mocked(fetchTelegram).mockResolvedValue(OFF)
    vi.mocked(manageBot).mockResolvedValue('BOT_TOKEN_MISSING')
    renderApp(PAGE, { user: 'admin' })
    expect(await screen.findByText(/@BotFather’ni oching/)).toBeTruthy()
    expect(screen.getByText(/Tokenni hech kimga yubormang/)).toBeTruthy()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Botni ulash' }))
    expect(await screen.findByText(/TELEGRAM_BOT_TOKEN topilmadi/)).toBeTruthy()
    expect(manageBot).toHaveBeenCalledWith('connect', expect.anything())
    expect(screen.queryByText('Ulangan Telegram akkauntlar')).toBeNull()
  })

  it('ega botni ulay olmaydi, oddiy xodimda boʻlim yoʻq', async () => {
    vi.mocked(fetchTelegram).mockResolvedValue({ ...OFF, canManage: false })
    renderApp(PAGE, { user: 'owner' })
    expect(await screen.findByText(/Uni administrator ulaydi/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Botni ulash' })).toBeNull()
    cleanup()
    renderApp(PAGE, { user: 'manager' })
    await screen.findByRole('heading', { name: 'Sozlamalar' })
    expect(screen.queryByRole('tab', { name: 'Telegram bot' })).toBeNull()
  })

  it('oʻz Telegram’ini ulaydi: havola chiqadi, ulangach oyna buni aytadi', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchTelegram).mockResolvedValue(ON)
    renderApp(PAGE, { user: 'owner' })
    await user.click(await screen.findByRole('button', { name: 'Telegramimni ulash' }))
    const open = await screen.findByRole('link', { name: 'Telegram’da ochish' })
    expect(open.getAttribute('href')).toBe('https://t.me/zapravka_test_bot?start=abc')
    expect(open.getAttribute('rel')).toContain('noopener')
    expect(createTelegramLink).toHaveBeenCalledTimes(1)
    vi.mocked(fetchTelegram).mockResolvedValue({ ...ON, links: [LINK] })
    await waitFor(() => expect(screen.getByText(/Telegram ulandi/)).toBeTruthy(), {
      timeout: 10_000,
    })
  })

  it('uzish — tasdiqdan keyin; migratsiya qoʻshilmagan boʻlsa — aniq xabar', async () => {
    const user = userEvent.setup()
    vi.mocked(fetchTelegram).mockResolvedValue({ ...ON, links: [LINK] })
    renderApp(PAGE, { user: 'admin' })
    expect(await screen.findByText(/zapravka tanlanmagan/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Uzish' }))
    expect(unlinkTelegram).not.toHaveBeenCalled()
    await user.click(screen.getAllByRole('button', { name: 'Uzish' }).at(-1)!)
    await waitFor(() => expect(unlinkTelegram).toHaveBeenCalledWith('1001', expect.anything()))
    cleanup()
    vi.mocked(fetchTelegram).mockRejectedValue(new AppError('migrationMissing'))
    renderApp(PAGE, { user: 'admin' })
    expect(await screen.findByText(/SQL faylni ishga tushirish kerak/)).toBeTruthy()
  })
})
