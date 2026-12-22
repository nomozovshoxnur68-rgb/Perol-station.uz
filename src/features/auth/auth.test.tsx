// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from '@testing-library/react'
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

/**
 * Shoxobcha tugmasi sahifada ikki marta bor: kompyuter va telefon uchun (keraksizini CSS
 * yashiradi, testda CSS yo'q) — birinchisi olinadi.
 */
async function branchButton(name: RegExp) {
  const [first] = await screen.findAllByRole('button', { name })
  return first as HTMLElement
}

describe('zapravkalar va shoxobchalar', () => {
  const STIR_A = '301111111'
  const STIR_B = '302222222'
  const stations = [
    { id: 's-a', name: 'Alfa Gaz', taxId: STIR_A },
    { id: 's-b', name: 'Beta Metan', taxId: STIR_B },
  ]
  const branch = (
    id: string,
    name: string,
    station: (typeof stations)[number],
    isMain: boolean,
  ) => ({
    id,
    nameUz: name,
    nameRu: name,
    isMain,
    stationId: station.id,
    stationName: station.name,
  })
  const branches = [
    branch('a-1', 'Chilonzor', stations[0], true),
    branch('a-2', 'Sergeli', stations[0], false),
    branch('b-1', 'Beta Metan', stations[1], true),
  ]

  /** 1-bosqichdan o'tib, STIR va parolni yozadi (STIR null — maydonga tegilmaydi) */
  async function signIn(email: string, taxId: string | null) {
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'Tizimga kirish' })
    await user.type(screen.getByLabelText('Email'), email)
    await user.click(screen.getByRole('button', { name: 'Davom etish' }))
    if (taxId !== null) await user.type(screen.getByLabelText('Zapravka STIRi'), taxId)
    await user.type(screen.getByLabelText('Parol'), TEST_PASSWORD)
    await user.click(screen.getByRole('button', { name: 'Kirish' }))
    return user
  }

  function staffGateway(stationOf: Record<string, string> = { 'user-cashier': 's-b' }) {
    const cashier = testProfile('cashier')
    return createMemoryGateway({
      profiles: [cashier],
      passwords: { [cashier.email ?? '']: TEST_PASSWORD },
      stations,
      stationOf,
      branches,
    })
  }

  it('kassir boshqa zapravkaning STIRi bilan kira olmaydi, oʻziniki bilan oʻz zapravkasiga kiradi', async () => {
    renderApp('/', { user: null, gateway: staffGateway() })

    // STIR to'liq emas — serverga yuborilmaydi
    const user = await signIn('cashier@example.com', '30222')
    expect(screen.getByText('STIR 9 ta raqamdan iborat boʻlishi kerak')).toBeTruthy()

    const field = screen.getByLabelText('Zapravka STIRi')
    await user.clear(field)
    await user.type(field, STIR_A)
    await user.click(screen.getByRole('button', { name: 'Kirish' }))
    expect(await screen.findByText(/siz bu zapravkada ishlamaysiz/)).toBeTruthy()
    expect(localStorage.getItem('zapravka.lastTaxId')).toBeNull()

    // Parol saqlanib qoladi — faqat STIRni to'g'rilash kifoya
    await user.clear(screen.getByLabelText('Zapravka STIRi'))
    await user.type(screen.getByLabelText('Zapravka STIRi'), STIR_B)
    await user.click(screen.getByRole('button', { name: 'Kirish' }))
    // Yuqorida faqat o'z zapravkasining shoxobchasi (bitta — almashtirish tugmasisiz)
    expect((await screen.findAllByTitle('Shoxobcha: Beta Metan')).length).toBeGreaterThan(0)
    // Keyingi safar STIR o'zi yozilib turadi
    expect(localStorage.getItem('zapravka.lastTaxId')).toBe(STIR_B)
    // Bir necha marta kirib, panelni yuklaydi — kompyuter band bo'lsa sekin
  }, 180_000)

  it('STIRni boʻsh qoldirgan xodimdan u alohida ekranda soʻraladi', async () => {
    renderApp('/', { user: null, gateway: staffGateway() })
    const user = await signIn('cashier@example.com', null)

    expect(await screen.findByRole('heading', { name: 'Zapravka STIRini kiriting' })).toBeTruthy()
    expect(screen.queryByRole('navigation')).toBeNull()
    await user.type(screen.getByLabelText('Zapravka STIRi'), STIR_A)
    await user.click(screen.getByRole('button', { name: 'Kirish' }))
    expect(await screen.findByText(/siz bu zapravkada ishlamaysiz/)).toBeTruthy()

    await user.clear(screen.getByLabelText('Zapravka STIRi'))
    await user.type(screen.getByLabelText('Zapravka STIRi'), STIR_B)
    await user.click(screen.getByRole('button', { name: 'Kirish' }))
    expect((await screen.findAllByTitle('Shoxobcha: Beta Metan')).length).toBeGreaterThan(0)
  }, 180_000)

  it('zapravkaga biriktirilmagan xodim ichkariga kira olmaydi', async () => {
    renderApp('/', { user: null, gateway: staffGateway({}) })
    await signIn('cashier@example.com', STIR_A)
    expect(
      await screen.findByRole('heading', { name: 'Zapravkaga biriktirilmagansiz' }),
    ).toBeTruthy()
    expect(screen.queryByRole('navigation')).toBeNull()
  }, 180_000)

  it('ega faqat oʻz zapravkasining shoxobchalari orasida almashadi', async () => {
    const user = userEvent.setup()
    const owner = testProfile('owner')
    const gateway = createMemoryGateway({
      profiles: [owner],
      branches,
      // STIRi hali kiritilmagan zapravka — STIR so'ralmaydi
      stations: [{ ...stations[0], taxId: null }, stations[1]],
      stationOf: { [owner.id]: 's-a' },
      initialUserId: owner.id,
    })
    renderApp('/', { user: owner, gateway })
    await user.click(await branchButton(/Shoxobcha: Chilonzor/))
    expect(screen.queryByRole('button', { name: /Beta Metan/ })).toBeNull()
    await user.click(await screen.findByRole('button', { name: 'Sergeli' }))
    expect(await branchButton(/Shoxobcha: Sergeli/)).toBeTruthy()
  }, 180_000)

  it('admin hamma zapravkani guruhlangan holda koʻradi va boshqasiga oʻtadi', async () => {
    const user = userEvent.setup()
    const admin = testProfile('admin')
    const gateway = createMemoryGateway({
      profiles: [admin],
      stations,
      branches,
      initialUserId: admin.id,
    })
    renderApp('/', { user: admin, gateway })
    await user.click(await branchButton(/Shoxobcha: Alfa Gaz · Chilonzor/))
    const beta = await screen.findByRole('list', { name: 'Beta Metan' })
    await user.click(within(beta).getByRole('button'))
    expect(await branchButton(/Shoxobcha: Beta Metan/)).toBeTruthy()
  }, 180_000)
})

describe('chiqish va akkaunt holati', () => {
  it('profil menyusidagi "Chiqish" tugmasi tizimdan chiqaradi', async () => {
    const user = userEvent.setup()
    renderApp('/')
    await screen.findByRole('heading', { name: 'Assalomu alaykum, Test!' })

    await user.click(screen.getByRole('button', { name: 'Foydalanuvchi menyusi' }))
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

    expect(screen.queryAllByRole('link', { name: 'Xarajatlar' })).toHaveLength(0)
    expect(screen.queryAllByRole('link', { name: 'Kirimlar' })).toHaveLength(0)
    expect(screen.queryAllByRole('link', { name: 'Hisobotlar' })).toHaveLength(0)
    // Operatorning o'z ishi: kolonkalar, rezervuar, nosozliklar
    expect(screen.getAllByRole('link', { name: 'Kolonkalar' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('link', { name: 'Nosozliklar' }).length).toBeGreaterThan(0)
    // Tezkor amallar ham faqat ruxsat berilganlari
    expect(screen.queryByRole('link', { name: 'Xarajat qoʻshish' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Sotuv qoʻshish' })).toBeTruthy()
  })

  it('operator manzilni qoʻlda yozsa ham — "ruxsat yoʻq"', async () => {
    renderApp('/xarajatlar', { user: 'operator' })
    expect(await screen.findByRole('heading', { name: 'Bu boʻlimga ruxsat yoʻq' })).toBeTruthy()
    expect(screen.getByText(/sizning rolingiz \(Operator\)/)).toBeTruthy()
  })

  it('eski manzil yangi sahifaga olib boradi', async () => {
    const { router } = renderApp('/finance?new=expense', { user: 'accountant' })
    await waitFor(() => expect(router.state.location.pathname).toBe('/xarajatlar'))
    expect(router.state.location.search).toBe('?new=1')
  })

  it('profil menyusi foydalanuvchi ismi va rolini koʻrsatadi', async () => {
    const user = userEvent.setup()
    renderApp('/', { user: 'accountant' })
    await screen.findByRole('heading', { name: 'Assalomu alaykum, Test!' })
    await user.click(screen.getByRole('button', { name: 'Foydalanuvchi menyusi' }))
    const card = screen.getByText('Test accountant').parentElement as HTMLElement
    expect(within(card).getByText('Buxgalter')).toBeTruthy()
  })
})
