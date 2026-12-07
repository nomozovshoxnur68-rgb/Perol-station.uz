// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { renderApp, TEST_PASSWORD, testProfile } from '@/test/renderApp'

beforeEach(async () => {
  localStorage.clear()
  await i18n.changeLanguage('uz')
  window.scrollTo = vi.fn()
})

afterEach(() => cleanup())

describe('kirish (login)', () => {
  it('tizimga kirmagan odam login sahifasiga yoʻnaltiriladi', async () => {
    const { router } = renderApp('/settings', { user: null })

    expect(await screen.findByRole('heading', { name: 'Tizimga kirish' })).toBeTruthy()
    expect(router.state.location.pathname).toBe('/login')
    expect(router.state.location.search).toBe('?next=%2Fsettings')
  })

  it('boʻsh yoki notoʻgʻri email bilan yubormaydi', async () => {
    const user = userEvent.setup()
    renderApp('/login', { user: null })
    await screen.findByRole('heading', { name: 'Tizimga kirish' })

    await user.click(screen.getByRole('button', { name: 'Kirish' }))
    // Email ham, parol ham bo'sh — ikkalasida xato
    expect(screen.getAllByText('Toʻldirish shart')).toHaveLength(2)

    await user.type(screen.getByLabelText('Email'), 'admin')
    await user.click(screen.getByRole('button', { name: 'Kirish' }))
    expect(screen.getByText('Email notoʻgʻri. Masalan: ism@example.com')).toBeTruthy()
  })

  it('notoʻgʻri parol — xato xabari, parol maydoni tozalanadi', async () => {
    const user = userEvent.setup()
    renderApp('/login', { user: null })
    await screen.findByRole('heading', { name: 'Tizimga kirish' })

    await user.type(screen.getByLabelText('Email'), 'admin@example.com')
    await user.type(screen.getByLabelText('Parol'), 'notogri-parol')
    await user.click(screen.getByRole('button', { name: 'Kirish' }))

    expect(await screen.findByRole('alert')).toHaveProperty(
      'textContent',
      'Email yoki parol notoʻgʻri.',
    )
    expect(screen.getByLabelText('Parol')).toHaveProperty('value', '')
  })

  it('toʻgʻri parol bilan kirib, ochmoqchi boʻlgan sahifasiga qaytadi', async () => {
    const user = userEvent.setup()
    const { router } = renderApp('/settings', { user: null })
    await screen.findByRole('heading', { name: 'Tizimga kirish' })

    await user.type(screen.getByLabelText('Email'), 'admin@example.com')
    await user.type(screen.getByLabelText('Parol'), TEST_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Kirish' }))

    expect(await screen.findByRole('heading', { name: 'Sozlamalar' })).toBeTruthy()
    expect(router.state.location.pathname).toBe('/settings')
  })

  it('parolni koʻrsatish tugmasi ishlaydi', async () => {
    const user = userEvent.setup()
    renderApp('/login', { user: null })
    await screen.findByRole('heading', { name: 'Tizimga kirish' })

    const password = screen.getByLabelText('Parol')
    expect(password).toHaveProperty('type', 'password')
    await user.click(screen.getByRole('button', { name: 'Parolni koʻrsatish' }))
    expect(password).toHaveProperty('type', 'text')
  })

  it('Supabase sozlanmagan boʻlsa — nima qilish kerakligini aytadi', async () => {
    renderApp('/', { gateway: null })
    expect(await screen.findByText('Maʼlumotlar bazasi (Supabase) hali ulanmagan.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Kirish' })).toBeNull()
  })
})

describe('chiqish va akkaunt holati', () => {
  it('sidebar dagi "Chiqish" tugmasi tizimdan chiqaradi', async () => {
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: 'Assalomu alaykum, Test!' })

    await user.click(screen.getByRole('button', { name: 'Chiqish' }))
    expect(await screen.findByRole('heading', { name: 'Tizimga kirish' })).toBeTruthy()
  })

  it('faol boʻlmagan foydalanuvchi ichkariga kira olmaydi', async () => {
    const user = userEvent.setup()
    renderApp('/', { user: testProfile('cashier', { isActive: false }) })

    expect(await screen.findByRole('heading', { name: 'Akkaunt hali faol emas' })).toBeTruthy()
    expect(screen.getByText('cashier@example.com')).toBeTruthy()
    expect(screen.queryByRole('navigation')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Chiqish' }))
    expect(await screen.findByRole('heading', { name: 'Tizimga kirish' })).toBeTruthy()
  })
})

describe('rollar boʻyicha ruxsatlar', () => {
  it('operator moliya boʻlimlarini menyuda koʻrmaydi', async () => {
    renderApp('/', { user: 'operator' })
    await screen.findByRole('heading', { name: 'Assalomu alaykum, Test!' })

    expect(screen.queryAllByRole('link', { name: 'Kirim-chiqim' })).toHaveLength(0)
    expect(screen.queryAllByRole('link', { name: 'Moliya' })).toHaveLength(0)
    expect(screen.queryAllByRole('link', { name: 'Hisobotlar' })).toHaveLength(0)
    expect(screen.getAllByRole('link', { name: 'Mashinalar' }).length).toBeGreaterThan(0)
    // Tezkor amallar ham faqat ruxsat berilganlari
    expect(screen.queryByRole('link', { name: 'Xarajat qoʻshish' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Sotuv qoʻshish' })).toBeTruthy()
  })

  it('operator manzilni qoʻlda yozsa ham — "ruxsat yoʻq"', async () => {
    renderApp('/finance', { user: 'operator' })
    expect(await screen.findByRole('heading', { name: 'Bu boʻlimga ruxsat yoʻq' })).toBeTruthy()
    expect(screen.getByText(/Sizning rolingiz: Operator/)).toBeTruthy()
  })

  it('sidebar foydalanuvchi ismi va rolini koʻrsatadi', async () => {
    renderApp('/', { user: 'accountant' })
    await screen.findByRole('heading', { name: 'Assalomu alaykum, Test!' })
    const settingsLinks = screen.getAllByRole('link', { name: /Test accountant/ })
    expect(within(settingsLinks[0] as HTMLElement).getByText('Buxgalter')).toBeTruthy()
  })
})
