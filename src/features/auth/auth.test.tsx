// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { renderApp, TEST_PASSWORD, testProfile } from '@/test/renderApp'
import { createMemoryGateway } from './memoryGateway'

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

    // 1-bosqich: email bo'sh — keyingisiga o'tmaydi
    await user.click(screen.getByRole('button', { name: 'Davom etish' }))
    expect(screen.getAllByText('Toʻldirish shart')).toHaveLength(1)

    await user.type(screen.getByLabelText('Email'), 'admin')
    await user.click(screen.getByRole('button', { name: 'Davom etish' }))
    expect(screen.getByText('Email notoʻgʻri. Masalan: ism@example.com')).toBeTruthy()

    // 2-bosqich: parol bo'sh — yubormaydi; "O'zgartirish" — emailga qaytadi
    await user.clear(screen.getByLabelText('Email'))
    await user.type(screen.getByLabelText('Email'), 'admin@example.com')
    await user.click(screen.getByRole('button', { name: 'Davom etish' }))
    await user.click(screen.getByRole('button', { name: 'Kirish' }))
    expect(screen.getAllByText('Toʻldirish shart')).toHaveLength(1)
    await user.click(screen.getByRole('button', { name: 'Oʻzgartirish' }))
    expect(screen.getByLabelText('Email')).toHaveProperty('value', 'admin@example.com')
  })

  it('notoʻgʻri parol — xato xabari, parol maydoni tozalanadi', async () => {
    const user = userEvent.setup()
    renderApp('/login', { user: null })
    await screen.findByRole('heading', { name: 'Tizimga kirish' })

    await user.type(screen.getByLabelText('Email'), 'admin@example.com')
    await user.click(screen.getByRole('button', { name: 'Davom etish' }))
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
    await user.click(screen.getByRole('button', { name: 'Davom etish' }))
    await user.type(screen.getByLabelText('Parol'), TEST_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Kirish' }))

    expect(await screen.findByRole('heading', { name: 'Sozlamalar' })).toBeTruthy()
    expect(router.state.location.pathname).toBe('/settings')
  })

  it('parolni koʻrsatish tugmasi ishlaydi', async () => {
    const user = userEvent.setup()
    renderApp('/login', { user: null })
    await screen.findByRole('heading', { name: 'Tizimga kirish' })
    await user.type(screen.getByLabelText('Email'), 'admin@example.com')
    await user.click(screen.getByRole('button', { name: 'Davom etish' }))

    const password = screen.getByLabelText('Parol')
    expect(password).toHaveProperty('type', 'password')
    await user.click(screen.getByRole('button', { name: 'Parolni koʻrsatish' }))
    expect(password).toHaveProperty('type', 'text')
  })

  it('Supabase sozlanmagan boʻlsa — nima qilish kerakligini aytadi', async () => {
    renderApp('/', { gateway: null })
    expect(await screen.findByText('Maʼlumotlar bazasi (Supabase) hali ulanmagan.')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Davom etish' })).toBeNull()
  })
})

describe('shoxobchalar', () => {
  const branches = [
    { id: 'b-1', nameUz: 'Chilonzor', nameRu: 'Чиланзар', isMain: true },
    { id: 'b-2', nameUz: 'Sergeli', nameRu: 'Сергели', isMain: false },
  ]

  it('kassir faqat oʻz shoxobchasiga kiradi; tanlangani yuqorida koʻrinadi', async () => {
    const user = userEvent.setup()
    const cashier = testProfile('cashier')
    const gateway = createMemoryGateway({
      profiles: [cashier],
      passwords: { [cashier.email ?? '']: TEST_PASSWORD },
      branches,
      branchAccess: { [cashier.id]: ['b-2'] },
    })
    renderApp('/', { user: null, gateway })
    await screen.findByRole('heading', { name: 'Tizimga kirish' })
    await user.type(screen.getByLabelText('Email'), 'cashier@example.com')
    await user.click(screen.getByRole('button', { name: 'Davom etish' }))

    // Asosiy shoxobcha tanlanib turadi — kassir unga biriktirilmagan
    const select = await screen.findByLabelText('Shoxobcha')
    expect(select).toHaveProperty('value', 'b-1')
    await user.type(screen.getByLabelText('Parol'), TEST_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Kirish' }))
    expect(await screen.findByText(/Siz bu shoxobchaga biriktirilmagansiz/)).toBeTruthy()

    // Parol saqlanib qoladi — faqat shoxobchani almashtirish kifoya
    await user.selectOptions(select, 'b-2')
    await user.click(screen.getByRole('button', { name: 'Kirish' }))
    // Ichkarida: yuqorida faqat o'z shoxobchasi (bitta — almashtirish tugmasisiz)
    expect(await screen.findByTitle('Shoxobcha: Sergeli')).toBeTruthy()
    // Keyingi safar shu shoxobcha o'zi tanlanadi
    expect(localStorage.getItem('zapravka.lastBranch')).toBe('b-2')
    // Ikki marta kirib, panelni yuklaydi — kompyuter band bo'lsa sekin
  }, 180_000)

  it('admin yuqoridagi tugmadan boshqa shoxobchaga oʻtadi', async () => {
    const user = userEvent.setup()
    const admin = testProfile('owner')
    const gateway = createMemoryGateway({
      profiles: [admin],
      branches,
      initialUserId: admin.id,
    })
    renderApp('/', { user: admin, gateway })
    const chip = await screen.findByRole('button', { name: /Shoxobcha: Chilonzor/ })
    await user.click(chip)
    await user.click(await screen.findByRole('button', { name: 'Sergeli' }))
    expect(await screen.findByRole('button', { name: /Shoxobcha: Sergeli/ })).toBeTruthy()
  }, 180_000)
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
