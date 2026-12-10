// @vitest-environment jsdom
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { AppError } from '@/lib/errors'
import { renderApp } from '@/test/renderApp'
import {
  createDelivery,
  createFuelCategory,
  deleteFuelCategory,
  fetchDeliveries,
  fetchFuelCategories,
  fetchFuelStock,
  fetchStockCounts,
  nextColorSlot,
  recordStockCount,
} from './api'
import type { FuelCategory } from './types'

vi.mock('./api', async (importOriginal) => {
  const original = await importOriginal<typeof import('./api')>()
  return {
    ...original,
    fetchFuelCategories: vi.fn(),
    fetchFuelStock: vi.fn(),
    fetchStockCounts: vi.fn(),
    fetchDeliveries: vi.fn(),
    createDelivery: vi.fn(),
    updateDelivery: vi.fn(),
    deleteDelivery: vi.fn(),
    createFuelCategory: vi.fn(),
    updateFuelCategory: vi.fn(),
    setFuelCategoryActive: vi.fn(),
    deleteFuelCategory: vi.fn(),
    recordStockCount: vi.fn(),
  }
})

const CATEGORIES: FuelCategory[] = [
  {
    id: 'methane',
    kind: 'methane',
    name: { uz: 'Metan', ru: 'Метан' },
    unit: 'm3',
    price: 4500,
    capacity: null,
    colorSlot: 1,
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 'propane',
    kind: 'propane',
    name: { uz: 'Propan', ru: 'Пропан' },
    unit: 'l',
    price: 6500,
    capacity: 8000,
    colorSlot: 2,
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

beforeEach(async () => {
  localStorage.clear()
  await i18n.changeLanguage('uz')
  window.scrollTo = vi.fn()
  vi.mocked(fetchFuelCategories).mockResolvedValue(CATEGORIES)
  vi.mocked(fetchFuelStock).mockResolvedValue([
    { categoryId: 'methane', stock: -50, lastCountedAt: null },
    { categoryId: 'propane', stock: 1350, lastCountedAt: '2026-12-07T09:30:00Z' },
    { categoryId: 'diesel', stock: 0, lastCountedAt: null },
  ])
  vi.mocked(fetchStockCounts).mockResolvedValue([])
  vi.mocked(fetchDeliveries).mockResolvedValue({ rows: [], total: 0 })
  vi.mocked(createDelivery).mockResolvedValue()
  vi.mocked(createFuelCategory).mockResolvedValue()
  vi.mocked(recordStockCount).mockResolvedValue()
})

afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})

describe('qoldiq', () => {
  it('faol turlar qoldigʻi, sigʻim va manfiy qoldiq ogohlantirishi', async () => {
    renderApp('/fuel?tab=stock', { user: 'operator' })

    expect(await screen.findByText('1 350 L')).toBeTruthy()
    expect(screen.getByText('Sigʻim: 8 000 L')).toBeTruthy()
    expect(screen.getByText(/Qoldiq manfiy/)).toBeTruthy()
    // Faol bo'lmagan tur ko'rsatilmaydi
    expect(screen.queryByText('Dizel')).toBeNull()
    // Operator o'lchov kirita olmaydi
    expect(screen.queryByRole('button', { name: 'Oʻlchov kiritish' })).toBeNull()
  })

  it('menejer oʻlchov kiritadi', async () => {
    const user = userEvent.setup()
    renderApp('/fuel?tab=stock', { user: 'manager' })

    const [, propaneButton] = await screen.findAllByRole('button', { name: 'Oʻlchov kiritish' })
    await user.click(propaneButton)
    const dialog = within(await screen.findByRole('dialog', { name: 'Rezervuar oʻlchovi' }))
    expect(dialog.getByText('Hisob boʻyicha hozir: 1 350 L')).toBeTruthy()

    await user.type(dialog.getByLabelText('Oʻlchangan miqdor (L)'), '1 320,5')
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }))

    expect(await screen.findByText('Oʻlchov saqlandi')).toBeTruthy()
    expect(recordStockCount).toHaveBeenCalledWith({
      categoryId: 'propane',
      measured: 1320.5,
      countedAt: expect.any(String),
      notes: null,
    })
  })
})

describe('qabul qilish', () => {
  it('bosh sahifadagi tugma (?new=delivery) formani ochadi; operator saqlaydi', async () => {
    const user = userEvent.setup()
    renderApp('/fuel?new=delivery', { user: 'operator' })

    const dialog = within(await screen.findByRole('dialog', { name: 'Yoqilgʻi qabul qilish' }))
    await user.selectOptions(await dialog.findByLabelText('Yoqilgʻi turi'), 'propane')
    await user.type(dialog.getByLabelText('Miqdor (L)'), '1000')
    await user.type(dialog.getByLabelText('Birlik narxi (soʻm)'), '9000')
    await user.type(dialog.getByLabelText('Yetkazib beruvchi'), 'Neft baza')
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }))

    expect(await screen.findByText('Qabul saqlandi')).toBeTruthy()
    expect(createDelivery).toHaveBeenCalledWith({
      categoryId: 'propane',
      quantity: 1000,
      unitCost: 9000,
      totalCost: 9_000_000,
      // Sotuv narxi yozilmasa — yoqilg'i turining hozirgi narxi (partiya foydasi uchun)
      salePrice: 6500,
      supplier: 'Neft baza',
      documentNumber: null,
      deliveredAt: expect.any(String),
      notes: null,
    })
  })

  it('miqdorsiz qabul yuborilmaydi', async () => {
    const user = userEvent.setup()
    renderApp('/fuel?tab=deliveries', { user: 'operator' })

    await user.click(await screen.findByRole('button', { name: 'Qabul qilish' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Yoqilgʻi qabul qilish' }))
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }))

    expect(dialog.getByText('Toʻldirish shart')).toBeTruthy()
    expect(createDelivery).not.toHaveBeenCalled()
  })

  it('kassir ham qabul qila oladi', async () => {
    renderApp('/fuel?new=delivery', { user: 'cashier' })
    expect(await screen.findByRole('dialog', { name: 'Yoqilgʻi qabul qilish' })).toBeTruthy()
  })

  it('faqat koʻrish ruxsati borlar (buxgalter) qabul qila olmaydi', async () => {
    renderApp('/fuel?new=delivery', { user: 'accountant' })
    expect(await screen.findByText('Hali qabul yozuvi yoʻq')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Qabul qilish' })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('turlar va narxlar', () => {
  it('menejer yangi tur qoʻshadi: hali yoʻq yoqilgʻi va nomlar avtomatik', async () => {
    const user = userEvent.setup()
    renderApp('/fuel?tab=types', { user: 'manager' })

    await user.click(await screen.findByRole('button', { name: 'Yangi tur' }))
    const dialog = within(await screen.findByRole('dialog', { name: 'Yangi yoqilgʻi turi' }))
    expect(dialog.getByLabelText('Nomi (oʻzbekcha)')).toHaveProperty('value', 'Benzin AI-92')
    expect(dialog.getByLabelText('Nomi (ruscha)')).toHaveProperty('value', 'Бензин АИ-92')

    await user.type(dialog.getByLabelText('Sotuv narxi (soʻm, 1 birlik uchun)'), '9500')
    await user.click(dialog.getByRole('button', { name: 'Saqlash' }))

    await waitFor(() =>
      expect(createFuelCategory).toHaveBeenCalledWith(
        {
          kind: 'petrol',
          nameUz: 'Benzin AI-92',
          nameRu: 'Бензин АИ-92',
          unit: 'l',
          price: 9500,
          capacity: null,
          isActive: true,
        },
        CATEGORIES,
      ),
    )
  })

  it('operator faqat koʻradi', async () => {
    renderApp('/fuel?tab=types', { user: 'operator' })
    expect(
      await screen.findByText('Turlar va narxlarni faqat administrator yoki menejer oʻzgartiradi.'),
    ).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Yangi tur' })).toBeNull()
    expect(screen.queryByRole('switch')).toBeNull()
  })

  it('sotuv bogʻlangan turni oʻchirib boʻlmaydi — tushunarli xabar', async () => {
    vi.mocked(deleteFuelCategory).mockRejectedValue(new AppError('inUse'))
    const user = userEvent.setup()
    renderApp('/fuel?tab=types', { user: 'admin' })

    await user.click(await screen.findByRole('button', { name: 'Propan — oʻchirish' }))
    const dialog = within(
      await screen.findByRole('dialog', { name: 'Yoqilgʻi turi oʻchirilsinmi?' }),
    )
    await user.click(dialog.getByRole('button', { name: 'Oʻchirish' }))

    expect(await dialog.findByText(/boshqa yozuvlar bogʻlangan/)).toBeTruthy()
  })

  it('yangi turga band boʻlmagan rang beriladi', () => {
    expect(nextColorSlot(CATEGORIES)).toBe(4)
    expect(nextColorSlot([])).toBe(1)
  })
})
