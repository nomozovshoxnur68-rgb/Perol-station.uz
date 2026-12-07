// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchFuelCategories } from '@/features/fuel/api'
import type { FuelCategory } from '@/features/fuel/types'
import i18n from '@/i18n'
import { getTashkentDayRange } from '@/lib/dates'
import { AppError } from '@/lib/errors'
import { renderApp } from '@/test/renderApp'
import {
  deleteVehicle,
  listVehicleSales,
  saveVehicleSale,
  type VehicleSale,
  type VehicleSalesPage,
} from './api'

// Server bilan ishlaydigan funksiyalar soxta (mock) bilan almashtiriladi
vi.mock('./api', async (importOriginal) => {
  const original = await importOriginal<typeof import('./api')>()
  return {
    ...original,
    listVehicleSales: vi.fn(),
    saveVehicleSale: vi.fn(),
    deleteVehicle: vi.fn(),
  }
})
vi.mock('@/features/fuel/api', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/features/fuel/api')>()
  return { ...original, fetchFuelCategories: vi.fn() }
})

/** Raqamlarda uzilmaydigan bo'shliq ishlatiladi: "130 000 soʻm" */

const CATEGORIES: FuelCategory[] = [
  {
    id: 'propane',
    kind: 'propane',
    name: { uz: 'Propan', ru: 'Пропан' },
    unit: 'l',
    price: 6500,
    capacity: 8000,
    colorSlot: 2,
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 'methane',
    kind: 'methane',
    name: { uz: 'Metan', ru: 'Метан' },
    unit: 'm3',
    price: 4500,
    capacity: null,
    colorSlot: 1,
    sortOrder: 2,
    isActive: true,
  },
  {
    id: 'diesel',
    kind: 'diesel',
    name: { uz: 'Dizel', ru: 'Дизель' },
    unit: 'l',
    price: 12000,
    capacity: 10000,
    colorSlot: 3,
    sortOrder: 3,
    isActive: false,
  },
]

function sale(overrides: Partial<VehicleSale>): VehicleSale {
  return {
    id: 'v1',
    rowKey: 't1',
    recordedAt: '2026-12-07T05:00:00Z',
    plate: '01A111AA',
    vehicleType: 'car',
    notes: null,
    categoryId: 'propane',
    quantity: 10,
    unitPrice: 6500,
    amount: 65000,
    paymentMethod: 'cash',
    employeeName: 'Operator Xodim',
    createdByName: 'Operator Vali',
    ...overrides,
  }
}

const PAGE: VehicleSalesPage = {
  totalRows: 2,
  vehicleCount: 2,
  totalAmount: 132_500,
  byFuel: [
    { categoryId: 'propane', quantity: 10, amount: 65_000 },
    { categoryId: 'methane', quantity: 15, amount: 67_500 },
  ],
  rows: [
    sale({
      id: 'v2',
      rowKey: 't2',
      plate: '30B222BB',
      vehicleType: 'taxi',
      categoryId: 'methane',
      quantity: 15,
      unitPrice: 4500,
      amount: 67_500,
      paymentMethod: 'card',
    }),
    sale({}),
  ],
}

const EMPTY_PAGE: VehicleSalesPage = {
  totalRows: 0,
  vehicleCount: 0,
  totalAmount: 0,
  byFuel: [],
  rows: [],
}

beforeEach(async () => {
  localStorage.clear()
  await i18n.changeLanguage('uz')
  window.scrollTo = vi.fn()
  vi.mocked(fetchFuelCategories).mockResolvedValue(CATEGORIES)
  vi.mocked(listVehicleSales).mockResolvedValue(PAGE)
  vi.mocked(saveVehicleSale).mockResolvedValue('new-id')
  vi.mocked(deleteVehicle).mockResolvedValue()
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

async function openNewForm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'Yangi yozuv' }))
  return screen.findByRole('dialog', { name: 'Yangi mashina va sotuv' })
}

describe('mashinalar roʻyxati', () => {
  it('bugungi yozuvlar va jami summalar koʻrinadi', async () => {
    renderApp('/vehicles')

    expect(await screen.findByRole('heading', { name: 'Mashinalar' })).toBeTruthy()
    expect((await screen.findAllByText('30B222BB')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('01A111AA').length).toBeGreaterThan(0)
    expect(screen.getByText('132 500')).toBeTruthy()

    const today = getTashkentDayRange(new Date())
    expect(listVehicleSales).toHaveBeenCalledWith({
      range: today,
      categoryId: null,
      paymentMethod: null,
      vehicleType: null,
      plate: null,
      page: 0,
      pageSize: 20,
    })
  })

  it('raqam boʻyicha qidiruv va filtr serverga yuboriladi', async () => {
    const user = userEvent.setup()
    renderApp('/vehicles')
    await screen.findAllByText('30B222BB')

    await user.selectOptions(screen.getByLabelText('Toʻlov'), 'card')
    await user.type(screen.getByRole('searchbox', { name: 'Davlat raqami' }), '777')

    await waitFor(() =>
      expect(listVehicleSales).toHaveBeenLastCalledWith(
        expect.objectContaining({ paymentMethod: 'card', plate: '777', page: 0 }),
      ),
    )
  })

  it('yozuv yoʻq boʻlsa — tushunarli boʻsh holat', async () => {
    vi.mocked(listVehicleSales).mockResolvedValue(EMPTY_PAGE)
    renderApp('/vehicles', { user: 'operator' })

    expect(await screen.findByText('Bu davrda yozuv yoʻq')).toBeTruthy()
  })

  it('server xatosida "Qayta urinish" ishlaydi', async () => {
    vi.mocked(listVehicleSales)
      .mockRejectedValueOnce(new AppError('network'))
      .mockResolvedValue(PAGE)
    const user = userEvent.setup()
    renderApp('/vehicles')

    expect(await screen.findByText(/Serverga ulanib boʻlmadi/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Qayta urinish' }))
    expect((await screen.findAllByText('30B222BB')).length).toBeGreaterThan(0)
  })
})

describe('yangi sotuv', () => {
  it('operator kiritadi: miqdor yozilsa summa narx boʻyicha toʻladi', async () => {
    const user = userEvent.setup()
    renderApp('/vehicles', { user: 'operator' })
    const dialog = within(await openNewForm(user))

    await user.type(dialog.getByLabelText('Davlat raqami'), '01 a 777 aa')
    await user.type(dialog.getByLabelText('Miqdor (L)'), '20')
    expect(dialog.getByLabelText('Toʻlangan summa (soʻm)')).toHaveProperty('value', '130000')
    // Faol bo'lmagan yoqilg'i yangi sotuvda tanlanmaydi
    expect(dialog.queryByRole('option', { name: /Dizel/ })).toBeNull()

    await user.click(dialog.getByRole('button', { name: 'Karta' }))
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }))

    expect(await screen.findByText('Yozuv saqlandi')).toBeTruthy()
    expect(saveVehicleSale).toHaveBeenCalledWith({
      id: null,
      recordedAt: expect.any(String),
      plate: '01A777AA',
      vehicleType: 'car',
      categoryId: 'propane',
      quantity: 20,
      amount: 130_000,
      paymentMethod: 'card',
      notes: null,
    })
    // Operator yozuvlarni o'zgartira olmaydi
    expect(screen.queryByRole('button', { name: /oʻzgartirish$/ })).toBeNull()
  })

  it('summa yozilsa miqdor hisoblanadi; narxdan farq qilsa ogohlantiradi', async () => {
    const user = userEvent.setup()
    renderApp('/vehicles', { user: 'cashier' })
    const dialog = within(await openNewForm(user))

    await user.type(dialog.getByLabelText('Toʻlangan summa (soʻm)'), '65000')
    expect(dialog.getByLabelText('Miqdor (L)')).toHaveProperty('value', '10')

    await user.clear(dialog.getByLabelText('Miqdor (L)'))
    await user.type(dialog.getByLabelText('Miqdor (L)'), '11')
    expect(dialog.getByText(/Narx boʻyicha .*71.500 soʻm boʻlishi kerak edi/)).toBeTruthy()
  })

  it('notoʻgʻri maʼlumot yuborilmaydi', async () => {
    const user = userEvent.setup()
    renderApp('/vehicles', { user: 'cashier' })
    const dialog = within(await openNewForm(user))

    await user.type(dialog.getByLabelText('Davlat raqami'), 'A')
    fireEvent.change(dialog.getByLabelText('Kelgan vaqti'), {
      target: { value: '2099-01-01T10:00' },
    })
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }))

    expect(dialog.getByText(/Raqam 2–15 ta harf va raqamdan/)).toBeTruthy()
    expect(dialog.getByText('Kelajakdagi vaqtni kiritib boʻlmaydi')).toBeTruthy()
    expect(dialog.getAllByText('Toʻldirish shart').length).toBe(2)
    expect(saveVehicleSale).not.toHaveBeenCalled()
  })

  it('"Saqlab, yana qoʻshish": forma ochiq qoladi va tozalanadi', async () => {
    const user = userEvent.setup()
    renderApp('/vehicles', { user: 'operator' })
    const dialog = within(await openNewForm(user))

    await user.type(dialog.getByLabelText('Miqdor (L)'), '5')
    await user.click(dialog.getByRole('button', { name: 'Saqlab, yana qoʻshish' }))

    expect(await dialog.findByText('Yozuv saqlandi')).toBeTruthy()
    expect(dialog.getByLabelText('Miqdor (L)')).toHaveProperty('value', '')
    expect(saveVehicleSale).toHaveBeenCalledTimes(1)
  })

  it('bosh sahifadagi tugma (?new=1) formani darhol ochadi', async () => {
    renderApp('/vehicles?new=1', { user: 'cashier' })
    expect(await screen.findByRole('dialog', { name: 'Yangi mashina va sotuv' })).toBeTruthy()
  })

  it('buxgalter faqat koʻradi: qoʻshish tugmasi yoʻq, ?new=1 ham ochmaydi', async () => {
    renderApp('/vehicles?new=1', { user: 'accountant' })
    await screen.findAllByText('30B222BB')
    expect(screen.queryByRole('button', { name: 'Yangi yozuv' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('server rad etsa — xato forma ichida koʻrinadi', async () => {
    vi.mocked(saveVehicleSale).mockRejectedValue(new AppError('timeInFuture'))
    const user = userEvent.setup()
    renderApp('/vehicles', { user: 'operator' })
    const dialog = within(await openNewForm(user))

    await user.type(dialog.getByLabelText('Miqdor (L)'), '5')
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }))
    expect(await dialog.findByText('Kelajakdagi vaqtni kiritib boʻlmaydi.')).toBeTruthy()
  })
})

describe('oʻzgartirish va oʻchirish', () => {
  it('menejer oʻzgartiradi: forma eski qiymatlar bilan ochiladi', async () => {
    const user = userEvent.setup()
    renderApp('/vehicles', { user: 'manager' })
    const [edit] = await screen.findAllByRole('button', { name: '01A111AA — oʻzgartirish' })
    await user.click(edit)

    const dialog = within(await screen.findByRole('dialog', { name: 'Yozuvni oʻzgartirish' }))
    expect(dialog.getByLabelText('Davlat raqami')).toHaveProperty('value', '01A111AA')
    expect(dialog.getByLabelText('Miqdor (L)')).toHaveProperty('value', '10')
    // O'zgartirishda "yana qo'shish" tugmasi yo'q
    expect(dialog.queryByRole('button', { name: 'Saqlab, yana qoʻshish' })).toBeNull()

    await user.clear(dialog.getByLabelText('Toʻlangan summa (soʻm)'))
    await user.type(dialog.getByLabelText('Toʻlangan summa (soʻm)'), '60000')
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }))

    await waitFor(() =>
      expect(saveVehicleSale).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'v1', amount: 60_000, quantity: 10 }),
      ),
    )
  })

  it('menejer oʻchiradi — avval tasdiqlash soʻraladi', async () => {
    const user = userEvent.setup()
    renderApp('/vehicles', { user: 'manager' })
    const [remove] = await screen.findAllByRole('button', { name: '01A111AA — oʻchirish' })
    await user.click(remove)

    const dialog = within(await screen.findByRole('dialog', { name: 'Yozuv oʻchirilsinmi?' }))
    await user.click(dialog.getByRole('button', { name: 'Oʻchirish' }))

    expect(await screen.findByText('Yozuv oʻchirildi')).toBeTruthy()
    expect(deleteVehicle).toHaveBeenCalledWith('v1')
  })
})
