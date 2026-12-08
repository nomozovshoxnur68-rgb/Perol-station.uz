// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryGateway } from '@/features/auth/memoryGateway'
import type { Customer } from '@/features/auth/types'
import i18n from '@/i18n'
import { renderApp, TEST_PASSWORD } from '@/test/renderApp'

beforeEach(async () => {
  localStorage.clear()
  await i18n.changeLanguage('uz')
  window.scrollTo = vi.fn()
})

afterEach(() => cleanup())

/** Test mijozi (haqiqiy odam emas) */
const CUSTOMER: Customer = {
  id: 'customer-test',
  email: 'mijoz@example.com',
  fullName: 'Ali Valiyev',
  phone: null,
}

function customerGateway(options: Partial<Parameters<typeof createMemoryGateway>[0]> = {}) {
  return createMemoryGateway({
    profiles: [],
    customers: [CUSTOMER],
    passwords: { [CUSTOMER.email ?? '']: TEST_PASSWORD },
    initialUserId: CUSTOMER.id,
    ...options,
  })
}

describe('mijoz (oddiy foydalanuvchi) paneli', () => {
  it('mijoz bosh sahifaga kirsa — /mijoz ga oʻtadi va faqat 3 ta boʻlimni koʻradi', async () => {
    const { router } = renderApp('/', { gateway: customerGateway() })

    expect(await screen.findByRole('heading', { name: 'Salom, Ali!' })).toBeTruthy()
    expect(router.state.location.pathname).toBe('/mijoz')

    const nav = screen.getAllByRole('navigation')[0] as HTMLElement
    const links = within(nav)
      .getAllByRole('link')
      .map((link) => link.textContent?.trim())
    expect(links).toEqual(['Bosh sahifa', 'Narxlar va holat', 'Manzillar'])
    // Xodimlar bo'limlari umuman ko'rinmaydi
    expect(screen.queryByText('Sozlamalar')).toBeNull()
    expect(screen.queryByText('Moliya')).toBeNull()
  })

  it('mijoz admin yoki kassa manzilini yozsa ham — /mijoz ga qaytariladi', async () => {
    for (const path of ['/admin', '/kassa', '/settings']) {
      const { router } = renderApp(path, { gateway: customerGateway() })
      await screen.findByRole('heading', { name: 'Salom, Ali!' })
      expect(router.state.location.pathname).toBe('/mijoz')
      cleanup()
    }
  })

  it('"Narxlar va holat" va "Manzillar" sahifalari ochiladi', async () => {
    const user = userEvent.setup()
    const { router } = renderApp('/mijoz', { gateway: customerGateway() })
    await screen.findByRole('heading', { name: 'Salom, Ali!' })

    const nav = screen.getAllByRole('navigation')[0] as HTMLElement
    await user.click(within(nav).getByRole('link', { name: 'Narxlar va holat' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Narxlar va holat' })).toBeTruthy()
    expect(router.state.location.pathname).toBe('/mijoz/narxlar')

    await user.click(within(nav).getByRole('link', { name: 'Manzillar' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Filiallar manzili' })).toBeTruthy()
    expect(router.state.location.pathname).toBe('/mijoz/manzillar')
  })

  it('/mijoz ichidagi notoʻgʻri manzil bosh sahifaga qaytadi', async () => {
    const { router } = renderApp('/mijoz/yoq-sahifa', { gateway: customerGateway() })
    await screen.findByRole('heading', { name: 'Salom, Ali!' })
    expect(router.state.location.pathname).toBe('/mijoz')
  })
})

describe('roʻyxatdan oʻtish', () => {
  async function fillSignUp(password = 'yangi-parol-2026') {
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Ismingiz'), 'Vali Karimov')
    await user.type(screen.getByLabelText('Email'), 'vali@example.com')
    await user.type(screen.getByLabelText('Parol'), password)
    await user.type(screen.getByLabelText('Parolni takrorlang'), password)
    await user.click(screen.getByRole('button', { name: 'Roʻyxatdan oʻtish' }))
    return user
  }

  it('yangi akkaunt mijoz boʻladi va darhol /mijoz ga kiradi', async () => {
    const gateway = createMemoryGateway({ profiles: [], passwords: {}, initialUserId: null })
    const { router } = renderApp('/login?mode=signup', { gateway })
    await screen.findByRole('heading', { name: 'Yangi akkaunt' })

    await fillSignUp()

    expect(await screen.findByRole('heading', { name: 'Salom, Vali!' })).toBeTruthy()
    expect(router.state.location.pathname).toBe('/mijoz')
  })

  it('email tasdiqlash yoqilgan boʻlsa — "xatni oching" deydi', async () => {
    const gateway = createMemoryGateway({
      profiles: [],
      passwords: {},
      initialUserId: null,
      confirmEmail: true,
    })
    renderApp('/login?mode=signup', { gateway })
    await screen.findByRole('heading', { name: 'Yangi akkaunt' })

    await fillSignUp()

    expect(await screen.findByText('Emailingizni tasdiqlang')).toBeTruthy()
    expect(screen.getByText(/vali@example\.com manziliga xat yubordik/)).toBeTruthy()
  })

  it('band email va qisqa parolni qabul qilmaydi', async () => {
    const gateway = createMemoryGateway({
      profiles: [],
      customers: [{ ...CUSTOMER, email: 'vali@example.com' }],
      passwords: {},
      initialUserId: null,
    })
    renderApp('/login?mode=signup', { gateway })
    await screen.findByRole('heading', { name: 'Yangi akkaunt' })

    await fillSignUp('qisqa1')
    // Parol 10 belgidan qisqa — serverga yuborilmaydi
    expect(screen.queryByRole('heading', { name: 'Salom, Vali!' })).toBeNull()

    cleanup()
    renderApp('/login?mode=signup', { gateway })
    await screen.findByRole('heading', { name: 'Yangi akkaunt' })
    await fillSignUp()
    expect(
      await screen.findByText('Bu email bilan akkaunt allaqachon bor. “Kirish” boʻlimidan kiring.'),
    ).toBeTruthy()
  })

  it('Google oʻchiq boʻlsa — tugma bosilmaydi va sababi yoziladi', async () => {
    const gateway = createMemoryGateway({ profiles: [], passwords: {}, initialUserId: null })
    renderApp('/login', { gateway })
    await screen.findByRole('heading', { name: 'Tizimga kirish' })

    const google = await screen.findByRole('button', { name: /Google orqali kirish/ })
    expect(google).toHaveProperty('disabled', true)
    expect(screen.getByText('Google orqali kirish hali yoqilmagan')).toBeTruthy()
  })
})

describe('admin: filiallar va mijozlar', () => {
  it('admin menyusida yangi boʻlimlar bor va sahifalar ochiladi', async () => {
    const user = userEvent.setup()
    const { router } = renderApp('/admin/branches')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Filiallar va narxlar' }),
    ).toBeTruthy()

    await user.click(screen.getByRole('link', { name: /^Mijozlar/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Mijozlar' })).toBeTruthy()
    expect(router.state.location.pathname).toBe('/admin/customers')
  })

  it('xodim (operator) admin boʻlimlarini ocha olmaydi', async () => {
    renderApp('/admin/branches', { user: 'operator' })
    expect(await screen.findByRole('heading', { name: 'Bu boʻlimga ruxsat yoʻq' })).toBeTruthy()
  })
})
