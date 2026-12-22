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
  it('salomlashish, koʻrsatkichlar va boʻsh holatlarni koʻrsatadi', async () => {
    renderApp('/')

    expect(await screen.findByRole('heading', { name: GREETING })).toBeTruthy()
    expect(await screen.findByText(/Baza ulanmagan/)).toBeTruthy()

    for (const title of [
      'Mashinalar soni',
      'Sotilgan yoqilgʻi',
      'Bugungi kirim',
      'Bugungi chiqim',
      'Faol kolonka',
      'Oʻrtacha chek',
    ]) {
      expect(screen.getByRole('heading', { name: title })).toBeTruthy()
    }
    // Soxta raqam yo'q: har bir kartada "Hali yozuv yo'q"
    expect(screen.getAllByText('Hali yozuv yoʻq')).toHaveLength(6)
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
    expect(await screen.findByRole('heading', { name: 'Доход за сегодня' })).toBeTruthy()
    expect(localStorage.getItem('zapravka.language')).toBe('ru')
    expect(document.documentElement.lang).toBe('ru')
  })
})

describe('Navigatsiya', () => {
  it('telefondagi "Menyu" oynasi ochiladi, boʻlimga oʻtadi va yopiladi', async () => {
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: GREETING })

    await user.click(screen.getByRole('button', { name: 'Menyu' }))
    const dialog = screen.getByRole('dialog', { name: 'Menyu' })
    await user.click(within(dialog).getByRole('link', { name: 'Xodimlar' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Xodimlar' })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('"Menyu" oynasi Escape bilan yopiladi', async () => {
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: GREETING })

    await user.click(screen.getByRole('button', { name: 'Menyu' }))
    expect(screen.getByRole('dialog', { name: 'Menyu' })).toBeTruthy()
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

  it('qidiruv: "nasiya" yozib Enter bossa — Nasiya boʻlimiga oʻtadi', async () => {
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: GREETING })

    await user.type(screen.getByRole('combobox', { name: 'Qidiruv' }), 'nasiya')
    expect(screen.getByRole('option', { name: 'Nasiya' })).toBeTruthy()
    await user.keyboard('{Enter}')

    expect(await screen.findByRole('heading', { level: 1, name: 'Nasiya' })).toBeTruthy()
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
    expect(await screen.findByText(/hamma boʻlimga toʻliq kiradi/)).toBeTruthy()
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
