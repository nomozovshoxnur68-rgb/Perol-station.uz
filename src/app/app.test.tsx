// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { renderApp } from '@/test/renderApp'

beforeEach(async () => {
  localStorage.clear()
  await i18n.changeLanguage('uz')
  window.scrollTo = vi.fn() // jsdom'da sahifa aylantirish yo'q
})

afterEach(() => cleanup())

const GREETING = 'Assalomu alaykum, Test!'

describe('Bosh sahifa (yozuvlar hali yoʻq)', () => {
  it('salomlashish, 4 ta koʻrsatkich va boʻsh holatlarni koʻrsatadi', async () => {
    renderApp('/')

    expect(await screen.findByRole('heading', { name: GREETING })).toBeTruthy()
    expect(screen.getByText(/Bosh sahifa hali yozuvlarga ulanmagan/)).toBeTruthy()

    for (const title of [
      'Mashinalar soni',
      'Sotilgan yoqilgʻi',
      'Bugungi kirim',
      'Bugungi chiqim',
    ]) {
      expect(screen.getByRole('heading', { name: title })).toBeTruthy()
    }
    // Soxta raqam yo'q: har bir kartada "Hali yozuv yo'q"
    expect(screen.getAllByText('Hali yozuv yoʻq')).toHaveLength(4)
    expect(screen.getAllByText('Yoqilgʻi turlari hali qoʻshilmagan').length).toBeGreaterThan(0)
    expect(screen.getByText('Bu hafta hali yozuv yoʻq')).toBeTruthy()
    expect(await screen.findByText('Bugun hali mashina kelmagan')).toBeTruthy()
    expect(screen.getByText('Hali operatsiya yoʻq')).toBeTruthy()
    expect(screen.getByText('Bugun hali tushum yoʻq')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Bildirishnomalar' })).toBeTruthy()
  })
})

describe('Til almashtirish', () => {
  it('rus tiliga oʻtadi va tanlovni saqlaydi', async () => {
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: GREETING })

    await user.click(screen.getAllByRole('button', { name: 'Til' })[0])
    await user.click(screen.getByRole('button', { name: 'Русский' }))

    expect(await screen.findByRole('heading', { name: 'Здравствуйте, Test!' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Доход за сегодня' })).toBeTruthy()
    expect(localStorage.getItem('zapravka.language')).toBe('ru')
    expect(document.documentElement.lang).toBe('ru')
  })
})

describe('Navigatsiya', () => {
  it('telefondagi "Profil" menyusi ochiladi, boʻlimga oʻtadi va yopiladi', async () => {
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: GREETING })

    await user.click(screen.getByRole('button', { name: 'Profil' }))
    const dialog = screen.getByRole('dialog', { name: 'Profil' })
    await user.click(within(dialog).getByRole('link', { name: 'Xodimlar' }))

    expect(await screen.findByText('Bu boʻlim 5-bosqichda ishga tushadi')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('"Profil" menyusi Escape bilan yopiladi', async () => {
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: GREETING })

    await user.click(screen.getByRole('button', { name: 'Profil' }))
    expect(screen.getByRole('dialog', { name: 'Profil' })).toBeTruthy()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('telefondagi "+" tugmasi tezkor amallarni ochadi', async () => {
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: GREETING })

    await user.click(screen.getByRole('button', { name: 'Tezkor amallar' }))
    const dialog = screen.getByRole('dialog', { name: 'Tezkor amallar' })
    expect(within(dialog).getByRole('link', { name: 'Sotuv qoʻshish' })).toBeTruthy()
    expect(within(dialog).getByRole('link', { name: 'Hisobot olish' })).toBeTruthy()
  })

  it('qidiruv: "yoqilg\'i" yozib Enter bossa — Yoqilgʻi boʻlimiga oʻtadi', async () => {
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: GREETING })

    await user.type(screen.getByRole('combobox', { name: 'Qidiruv' }), "yoqilg'i")
    expect(screen.getByRole('option', { name: 'Yoqilgʻi' })).toBeTruthy()
    await user.keyboard('{Enter}')

    expect(await screen.findByRole('heading', { level: 1, name: 'Yoqilgʻi' })).toBeTruthy()
    expect(screen.queryByText('Bu boʻlim 4-bosqichda ishga tushadi')).toBeNull()
  })

  it('hisobotlar sahifasi ochiladi (baza ulanmagan — halol xabar)', async () => {
    renderApp('/reports')
    expect(await screen.findByRole('heading', { level: 1, name: 'Hisobotlar' })).toBeTruthy()
    expect(await screen.findByText(/Hisobot hali yozuvlarga ulanmagan/)).toBeTruthy()
  })

  it('admin panel administratorga ochiladi', async () => {
    renderApp('/admin/roles')
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Rollar va ruxsatlar' }),
    ).toBeTruthy()
    expect((await screen.findAllByText('Mashina va sotuv kiritish')).length).toBeGreaterThan(0)
  })

  it('admin panel boshqa rollarga yopiq', async () => {
    renderApp('/admin', { user: 'manager' })
    expect(await screen.findByText('Bu boʻlimga ruxsat yoʻq')).toBeTruthy()
  })

  it('mavjud boʻlmagan manzilda 404 sahifa', async () => {
    renderApp('/mavjud-emas')
    expect(await screen.findByText('Sahifa topilmadi')).toBeTruthy()
  })
})
