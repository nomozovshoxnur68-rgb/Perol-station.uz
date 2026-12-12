import { afterEach, describe, expect, it, vi } from 'vitest'
import { setConnectionForTests } from './connection'

const saveVehicleSale = vi.fn()
const saveVehicleSaleOnce = vi.fn()
vi.mock('@/features/vehicles/api', () => ({
  saveVehicleSale: (...args: unknown[]) => saveVehicleSale(...args),
  saveVehicleSaleOnce: (...args: unknown[]) => saveVehicleSaleOnce(...args),
}))

const { createVehicleSale, setSalesSession } = await import('./sales')

const INPUT = {
  id: null,
  recordedAt: '2026-12-12T10:00:00Z',
  plate: '01A123BC',
  vehicleType: 'car' as const,
  categoryId: 'fuel',
  quantity: 10,
  amount: 45_000,
  paymentMethod: 'cash' as const,
  notes: null,
}

afterEach(() => {
  setConnectionForTests('online')
  setSalesSession(null)
  saveVehicleSale.mockReset()
  saveVehicleSaleOnce.mockReset()
})

describe('sotuv faqat internet bilan saqlanadi', () => {
  it('internet yoʻq — hech narsa yuborilmaydi va "network" xatosi qaytadi', async () => {
    setSalesSession({ userId: 'u1', branchId: 'b1' })
    setConnectionForTests('offline')
    await expect(createVehicleSale(INPUT)).rejects.toMatchObject({ code: 'network' })
    expect(saveVehicleSaleOnce).not.toHaveBeenCalled()
    expect(saveVehicleSale).not.toHaveBeenCalled()
  })

  it('internet bor — shoxobcha va oʻz belgisi (ref) bilan bir marta yuboriladi', async () => {
    setSalesSession({ userId: 'u1', branchId: 'b1' })
    saveVehicleSaleOnce.mockResolvedValue('id-1')
    await createVehicleSale(INPUT)
    expect(saveVehicleSaleOnce).toHaveBeenCalledTimes(1)
    const [ref, branchId, input] = saveVehicleSaleOnce.mock.calls[0] ?? []
    expect(typeof ref).toBe('string')
    expect(branchId).toBe('b1')
    expect(input).toEqual(INPUT)
  })

  it('server rad etsa — qayta urinilmaydi, xato koʻrsatiladi', async () => {
    setSalesSession({ userId: 'u1', branchId: 'b1' })
    saveVehicleSaleOnce.mockRejectedValue(Object.assign(new Error('x'), { code: 'forbidden' }))
    await expect(createVehicleSale(INPUT)).rejects.toBeTruthy()
    expect(saveVehicleSaleOnce).toHaveBeenCalledTimes(1)
  })
})
