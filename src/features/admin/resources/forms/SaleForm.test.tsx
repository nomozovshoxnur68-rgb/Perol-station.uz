// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { PriceItem } from '@/features/narx/types'
import i18n from '@/i18n'
import type { SaleRow } from '../rows'
import type { FormValues, ResourceFormProps } from '../types'
import { SaleForm } from './SaleForm'

const item = (id: string, price: number, startsAt: string, isLast: boolean): PriceItem => ({
  id,
  fuelId: 'f1',
  oldPrice: null,
  price,
  startsAt,
  createdAt: startsAt,
  note: null,
  byName: null,
  cancelledAt: null,
  cancelReason: null,
  isLast,
})

// 18-dekabr 14:30 gacha 4 300, keyin 4 500 so'm (Toshkent vaqti)
vi.mock('@/features/narx/queries', () => ({
  useFuelPrices: () => ({
    data: {
      canEdit: true,
      pumps: [],
      items: [
        item('c2', 4500, '2026-12-18T14:30:00+05:00', true),
        item('c1', 4300, '2026-12-01T08:00:00+05:00', false),
      ],
    },
  }),
}))
vi.mock('./formTanks', () => ({ useFormTanks: () => undefined, fuelLeft: () => null }))

const fuel = {
  id: 'f1',
  name_uz: 'Metan',
  name_ru: 'Метан',
  unit: 'm3',
  price_per_unit: 4500,
  color_slot: 1,
  is_active: true,
}
const ctx = {
  language: 'uz',
  lookups: { fuels: [fuel] },
  names: { fuelItem: (id: string) => (id === 'f1' ? fuel : undefined) },
  money: (value: number) => `${value} so'm`,
  qty: String,
} as unknown as ResourceFormProps<SaleRow>['ctx']

function Harness({ row = null }: { row?: SaleRow | null }) {
  const [values, setValues] = useState<FormValues>({
    categoryId: 'f1',
    quantity: row ? '10' : '',
    amount: row ? '40000' : '',
    recordedAt: '2026-12-18T15:00',
  })
  return (
    <>
      <SaleForm
        row={row}
        rows={[]}
        values={values}
        set={(patch) => setValues((current) => ({ ...current, ...patch }))}
        errors={{}}
        field={() => null}
        ctx={ctx}
      />
      <button
        type="button"
        onClick={() => setValues((current) => ({ ...current, recordedAt: '2026-12-18T14:00' }))}
      >
        avvalroq
      </button>
    </>
  )
}

const field = (name: string) => document.querySelector<HTMLInputElement>(`#sale-${name}`)!

beforeEach(async () => {
  await i18n.changeLanguage('uz')
})
afterEach(() => cleanup())

describe('Sotuv formasi: sotuv vaqtidagi narx', () => {
  it('vaqt narx o‘zgarishidan oldinga surilsa — summa eski narxda qayta hisoblanadi', () => {
    render(<Harness />)
    fireEvent.change(field('quantity'), { target: { value: '10' } })
    expect(field('amount').value).toBe('45000')

    fireEvent.click(screen.getByText('avvalroq'))
    expect(field('amount').value).toBe('43000')
    // Tugmadagi narx ham o'sha paytdagi
    expect(screen.getByText("4300 so'm")).toBeTruthy()
  })

  it('eski sotuv tahrirda saqlangan narxida va summasida qoladi', () => {
    const row = { id: 's1', categoryId: 'f1', unitPrice: 4000 } as unknown as SaleRow
    render(<Harness row={row} />)
    fireEvent.click(screen.getByText('avvalroq'))
    expect(field('amount').value).toBe('40000')
    fireEvent.change(field('quantity'), { target: { value: '20' } })
    expect(field('amount').value).toBe('80000')
  })
})
