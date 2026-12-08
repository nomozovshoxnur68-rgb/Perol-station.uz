// @vitest-environment jsdom
import { cleanup, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { AppError } from '@/lib/errors'
import { renderApp, testProfile } from '@/test/renderApp'
import {
  changePassword,
  fetchProfiles,
  fetchStationSettings,
  updateOwnProfile,
  updateStationSettings,
  updateUserAccess,
} from './api'

// Server bilan ishlaydigan funksiyalar soxta (mock) bilan almashtiriladi
vi.mock('./api', () => ({
  changePassword: vi.fn(),
  fetchProfiles: vi.fn(),
  fetchStationSettings: vi.fn(),
  updateOwnProfile: vi.fn(),
  updateStationSettings: vi.fn(),
  updateUserAccess: vi.fn(),
}))

const STATION = {
  stationName: 'Zapravka',
  address: null,
  phone: null,
  taxId: null,
  currencyCode: 'UZS',
}

beforeEach(async () => {
  localStorage.clear()
  await i18n.changeLanguage('uz')
  window.scrollTo = vi.fn()
  vi.mocked(fetchStationSettings).mockResolvedValue(STATION)
  vi.mocked(updateOwnProfile).mockResolvedValue()
  vi.mocked(updateStationSettings).mockResolvedValue()
  vi.mocked(changePassword).mockResolvedValue()
  vi.mocked(updateUserAccess).mockResolvedValue()
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('profil', () => {
  it('ism va telefonni saqlaydi', async () => {
    const user = userEvent.setup()
    renderApp('/settings', { user: 'manager' })
    await screen.findByRole('heading', { name: 'Sozlamalar' })

    const name = screen.getByLabelText('Ism va familiya')
    await user.clear(name)
    await user.type(name, 'Ali Valiyev')
    await user.type(screen.getByLabelText('Telefon'), '+998 90 123 45 67')
    await user.click(screen.getByRole('button', { name: 'Saqlash' }))

    expect(await screen.findByText('Saqlandi')).toBeTruthy()
    expect(updateOwnProfile).toHaveBeenCalledWith('user-manager', {
      fullName: 'Ali Valiyev',
      phone: '+998 90 123 45 67',
    })
  })

  it('notoʻgʻri telefon raqamini yubormaydi', async () => {
    const user = userEvent.setup()
    renderApp('/settings', { user: 'manager' })
    await screen.findByRole('heading', { name: 'Sozlamalar' })

    await user.type(screen.getByLabelText('Telefon'), 'abc')
    await user.click(screen.getByRole('button', { name: 'Saqlash' }))

    expect(screen.getByText('Telefon raqami notoʻgʻri. Masalan: +998 90 123 45 67')).toBeTruthy()
    expect(updateOwnProfile).not.toHaveBeenCalled()
  })

  it('parol: qisqa, kuchsiz yoki mos kelmasa yubormaydi, toʻgʻri boʻlsa oʻzgartiradi', async () => {
    const user = userEvent.setup()
    renderApp('/settings', { user: 'cashier' })
    await screen.findByRole('heading', { name: 'Sozlamalar' })
    const submit = screen.getByRole('button', { name: 'Parolni oʻzgartirish' })

    await user.type(screen.getByLabelText('Yangi parol'), 'qisqa')
    await user.click(submit)
    expect(screen.getByText('Parol kamida 10 ta belgidan iborat boʻlishi kerak')).toBeTruthy()

    // Uzun, lekin raqamsiz
    await user.type(screen.getByLabelText('Yangi parol'), '-uzun-parol')
    await user.click(submit)
    expect(
      screen.getByText('Parolda kamida bitta lotin harfi (a–z) va bitta raqam boʻlishi kerak'),
    ).toBeTruthy()

    await user.type(screen.getByLabelText('Yangi parol'), '2026')
    await user.type(screen.getByLabelText('Yangi parolni takrorlang'), 'boshqa-parol')
    await user.click(submit)
    expect(screen.getByText('Parollar bir xil emas')).toBeTruthy()
    expect(changePassword).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('Yangi parolni takrorlang'))
    await user.type(screen.getByLabelText('Yangi parolni takrorlang'), 'qisqa-uzun-parol2026')
    await user.click(submit)

    expect(await screen.findByText('Parol oʻzgartirildi')).toBeTruthy()
    expect(changePassword).toHaveBeenCalledWith('qisqa-uzun-parol2026')
  })
})

describe('shoxobcha maʼlumotlari', () => {
  it('admin boʻlmagan foydalanuvchi faqat koʻradi', async () => {
    const user = userEvent.setup()
    renderApp('/settings', { user: 'manager' })
    await user.click(await screen.findByRole('tab', { name: 'Shoxobcha' }))

    expect(
      await screen.findByText('Bu maʼlumotlarni faqat administrator oʻzgartira oladi.'),
    ).toBeTruthy()
    expect(screen.getByLabelText('Shoxobcha nomi')).toHaveProperty('disabled', true)
    expect(screen.queryByRole('button', { name: 'Saqlash' })).toBeNull()
  })

  it('admin oʻzgartiradi; STIR notoʻgʻri boʻlsa yubormaydi', async () => {
    const user = userEvent.setup()
    renderApp('/settings?tab=station')
    const name = await screen.findByLabelText('Shoxobcha nomi')

    await user.type(screen.getByLabelText('STIR'), '12345')
    await user.click(screen.getByRole('button', { name: 'Saqlash' }))
    expect(screen.getByText('STIR 9 ta raqamdan iborat boʻlishi kerak')).toBeTruthy()
    expect(updateStationSettings).not.toHaveBeenCalled()

    await user.type(screen.getByLabelText('STIR'), '6789')
    await user.clear(name)
    await user.type(name, 'Navoiy AGZS')
    await user.click(screen.getByRole('button', { name: 'Saqlash' }))

    expect(await screen.findByText('Saqlandi')).toBeTruthy()
    expect(updateStationSettings).toHaveBeenCalledWith({
      stationName: 'Navoiy AGZS',
      address: null,
      phone: null,
      taxId: '123456789',
    })
  })
})

describe('foydalanuvchilarni boshqarish', () => {
  const admin = testProfile('admin')
  const newcomer = testProfile('operator', {
    id: 'user-new',
    email: 'yangi@example.com',
    fullName: 'Yangi Xodim',
    isActive: false,
  })

  it('"Foydalanuvchilar" boʻlimi faqat adminga koʻrinadi', async () => {
    renderApp('/settings?tab=users', { user: 'manager' })
    await screen.findByRole('heading', { name: 'Sozlamalar' })
    expect(screen.queryByRole('tab', { name: 'Foydalanuvchilar' })).toBeNull()
    // Manzilda ?tab=users bo'lsa ham — profil ochiladi
    expect(screen.getByRole('tab', { name: 'Profil', selected: true })).toBeTruthy()
    expect(fetchProfiles).not.toHaveBeenCalled()
  })

  it('admin yangi foydalanuvchiga rol beradi va faol qiladi', async () => {
    vi.mocked(fetchProfiles).mockResolvedValue([admin, newcomer])
    const user = userEvent.setup()
    renderApp('/settings?tab=users')

    const row = (await screen.findByText('Yangi Xodim')).closest('li') as HTMLElement
    expect(within(row).getByText('Tasdiqlanmagan')).toBeTruthy()
    expect(screen.getByText(/Tasdiqlanmagan foydalanuvchilar: 1/)).toBeTruthy()

    // O'zining roli va holatini o'zgartira olmaydi
    expect(screen.getByLabelText('Test admin roli')).toHaveProperty('disabled', true)
    expect(screen.getByRole('switch', { name: 'Test admin — faol' })).toHaveProperty(
      'disabled',
      true,
    )

    await user.selectOptions(screen.getByLabelText('Yangi Xodim roli'), 'cashier')
    expect(updateUserAccess).toHaveBeenLastCalledWith('user-new', {
      role: 'cashier',
      isActive: undefined,
    })

    await user.click(screen.getByRole('switch', { name: 'Yangi Xodim — faol' }))
    expect(updateUserAccess).toHaveBeenLastCalledWith('user-new', {
      role: undefined,
      isActive: true,
    })
  })

  it('server rad etsa — tushunarli xato chiqadi', async () => {
    vi.mocked(fetchProfiles).mockResolvedValue([admin, newcomer])
    vi.mocked(updateUserAccess).mockRejectedValue(new AppError('lastAdmin'))
    const user = userEvent.setup()
    renderApp('/settings?tab=users')

    await user.click(await screen.findByRole('switch', { name: 'Yangi Xodim — faol' }))
    expect(await screen.findByText(/Kamida bitta faol administrator qolishi shart/)).toBeTruthy()
  })

  it('tarmoq xatosida "Qayta urinish" bor va ishlaydi', async () => {
    vi.mocked(fetchProfiles)
      .mockRejectedValueOnce(new AppError('network'))
      .mockResolvedValue([admin, newcomer])
    const user = userEvent.setup()
    renderApp('/settings?tab=users')

    expect(await screen.findByText(/Serverga ulanib boʻlmadi/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }))
    expect(await screen.findByText('Yangi Xodim')).toBeTruthy()
  })

  it('namuna rejimida "Qayta urinish" tugmasi chiqmaydi (foydasi yoʻq)', async () => {
    vi.mocked(fetchProfiles).mockRejectedValue(new AppError('demo'))
    renderApp('/settings?tab=users')

    expect(await screen.findByText(/Namuna rejimida bu amal ishlamaydi/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Qayta urinish' })).toBeNull()
  })
})
