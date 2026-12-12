import { DEMO_FUELS } from '@/features/reports/demo-data'
import type { PaymentMethodEnum } from '@/types/database'
import type { Lookups } from './lookups'
import type {
  CameraEventRow,
  CashRow,
  CategoryRow,
  DeliveryRow,
  EmployeeRow,
  ExpenseRow,
  FuelTypeRow,
  IncomeRow,
  SaleRow,
  ShiftRow,
  StockCountRow,
} from './rows'

/**
 * NAMUNA ma'lumotlar — faqat ishlab chiqishda (?demo=1) admin panel dizaynini ko'rish uchun.
 * Ilovaning haqiqiy versiyasiga kirmaydi (dinamik import, import.meta.env.DEV).
 */

const HOUR = 3_600_000
const DAY = 24 * HOUR
const ago = (ms: number) => new Date(Date.now() - ms).toISOString()
const dayKey = (daysAgo: number) => new Date(Date.now() - daysAgo * DAY).toISOString().slice(0, 10)
const PAY: readonly PaymentMethodEnum[] = ['cash', 'card', 'cash', 'transfer', 'card', 'cash']

const EMPLOYEES: EmployeeRow[] = [
  ['Aziz Karimov', 'Menejer', 'demo-6', 410],
  ['Jasur Toshmatov', 'Kassir', 'demo-4', 260],
  ['Bekzod Yusupov', 'Operator', 'demo-2', 180],
  ['Sardor Aliyev', 'Operator', 'demo-3', 120],
  ['Dilnoza Rahimova', 'Buxgalter', 'demo-5', 95],
  ['Otabek Nazarov', 'Operator', null, 40],
  ['Rustam Qodirov', 'Qorovul', null, 700],
].map(([name, job, profile, days], index) => ({
  id: `demo-emp-${index + 1}`,
  profile_id: profile as string | null,
  full_name: name as string,
  job_title: job as string,
  phone: `+998 90 ${String(301 + index * 13)} ${String(11 + index * 7).padStart(2, '0')} ${String(40 + index).padStart(2, '0')}`,
  hired_on: dayKey(days as number),
  is_active: index !== 6,
  notes: index === 6 ? 'Mavsumiy ishchi' : null,
}))

const CATEGORIES: CategoryRow[] = [
  ['income', 'Avtomoyka', 'Автомойка'],
  ['income', 'Doʻkon', 'Магазин'],
  ['income', 'Ijara', 'Аренда'],
  ['expense', 'Elektr energiyasi', 'Электроэнергия'],
  ['expense', 'Ish haqi', 'Зарплата'],
  ['expense', 'Taʼmirlash', 'Ремонт'],
  ['expense', 'Soliqlar', 'Налоги'],
  ['expense', 'Xoʻjalik buyumlari', 'Хозтовары'],
].map(([type, uz, ru], index) => ({
  id: `demo-cat-${index + 1}`,
  type: type as CategoryRow['type'],
  name_uz: uz,
  name_ru: ru,
  sort_order: index,
  is_active: true,
}))

export function demoLookups(): Lookups {
  const users = [
    { id: 'demo-user', full_name: 'Namuna foydalanuvchi', email: 'demo@example.com' },
    { id: 'demo-2', full_name: 'Bekzod Yusupov', email: 'bekzod@example.com' },
    { id: 'demo-3', full_name: 'Sardor Aliyev', email: 'sardor@example.com' },
    { id: 'demo-4', full_name: 'Jasur Toshmatov', email: 'jasur@example.com' },
    { id: 'demo-5', full_name: 'Dilnoza Rahimova', email: 'dilnoza@example.com' },
    { id: 'demo-6', full_name: 'Aziz Karimov', email: 'aziz@example.com' },
    { id: 'demo-7', full_name: 'Malika Ergasheva', email: 'malika@example.com' },
  ]
  return {
    fuels: DEMO_FUELS.map((fuel) => ({
      id: fuel.id,
      kind: fuel.kind,
      name_uz: fuel.name.uz,
      name_ru: fuel.name.ru,
      unit: fuel.unit,
      color_slot: fuel.colorSlot,
      price_per_unit: fuel.price,
      is_active: true,
    })),
    tanks: [
      { id: 'demo-tank-propane', name: 'Propan №1', fuel_category_id: 'demo-propane' },
      { id: 'demo-tank-ai92', name: 'AI-92 №1', fuel_category_id: 'demo-petrol' },
      { id: 'demo-tank-ai92-2', name: 'AI-92 №2', fuel_category_id: 'demo-petrol' },
      { id: 'demo-tank-methane', name: 'Metan ballonlari', fuel_category_id: 'demo-methane' },
    ].map((tank) => ({ ...tank, is_active: true })),
    employees: EMPLOYEES.map(({ id, full_name, is_active, profile_id }) => ({
      id,
      full_name,
      is_active,
      profile_id,
    })),
    categories: CATEGORIES,
    users,
    stationUsers: users,
  }
}

export const demoEmployees = async (): Promise<EmployeeRow[]> => EMPLOYEES

export const demoCategories = async (): Promise<CategoryRow[]> => CATEGORIES

export async function demoShifts(): Promise<ShiftRow[]> {
  const rows: ShiftRow[] = []
  for (let day = 0; day < 6; day += 1) {
    for (let slot = 0; slot < 2; slot += 1) {
      const employee = EMPLOYEES[(day * 2 + slot) % 5]
      const start = Date.now() - day * DAY - (slot ? 4 : 14) * HOUR
      const status = day === 0 && slot === 1 ? 'open' : day === 0 ? 'closed' : 'closed'
      rows.push({
        id: `demo-shift-${day}-${slot}`,
        employee_id: employee.id,
        status,
        scheduled_start: new Date(start).toISOString(),
        scheduled_end: new Date(start + 12 * HOUR).toISOString(),
        opened_at: new Date(start + 5 * 60_000).toISOString(),
        closed_at: status === 'open' ? null : new Date(start + 12 * HOUR).toISOString(),
        notes: null,
      })
    }
  }
  rows.unshift({
    id: 'demo-shift-next',
    employee_id: EMPLOYEES[2].id,
    status: 'scheduled',
    scheduled_start: new Date(Date.now() + 8 * HOUR).toISOString(),
    scheduled_end: new Date(Date.now() + 20 * HOUR).toISOString(),
    opened_at: null,
    closed_at: null,
    notes: 'Tungi smena',
  })
  return rows
}

export async function demoFuelTypes(): Promise<FuelTypeRow[]> {
  return DEMO_FUELS.map((fuel, index) => ({
    id: fuel.id,
    kind: fuel.kind,
    name_uz: fuel.name.uz,
    name_ru: fuel.name.ru,
    unit: fuel.unit,
    price_per_unit: fuel.price,
    tank_capacity: fuel.capacity,
    color_slot: fuel.colorSlot,
    sort_order: index,
    is_active: true,
  }))
}

export async function demoDeliveries(): Promise<DeliveryRow[]> {
  return Array.from({ length: 9 }, (_, index) => {
    const fuel = DEMO_FUELS[index % DEMO_FUELS.length]
    const quantity = fuel.unit === 'm3' ? 4_000 + index * 150 : 6_000 + index * 200
    const unitCost = Math.round(fuel.price * 0.82)
    return {
      id: `demo-delivery-${index + 1}`,
      fuel_category_id: fuel.id,
      quantity,
      unit_cost: unitCost,
      total_cost: unitCost * quantity,
      sale_price: fuel.price,
      supplier: index % 2 ? 'Uzbekneftegaz' : 'Hududgaz',
      document_number: `YuX-${2410 + index}`,
      delivered_at: ago(index * 3 * DAY + 5 * HOUR),
      employee_id: EMPLOYEES[index % 3].id,
      notes: null,
      tank_id:
        { 'demo-propane': 'demo-tank-propane', 'demo-petrol': 'demo-tank-ai92' }[fuel.id] ?? null,
      refill_id: null,
      document_quantity: index % 3 === 1 ? quantity + 40 : null,
      volume_before: index % 3 === 1 ? 2_100 : null,
      volume_after: index % 3 === 1 ? 2_100 + quantity : null,
      entry_method: index % 3 === 1 ? ('levels' as const) : ('quantity' as const),
    }
  })
}

export async function demoStockCounts(): Promise<StockCountRow[]> {
  return Array.from({ length: 6 }, (_, index) => {
    const fuel = DEMO_FUELS[index % DEMO_FUELS.length]
    const book = fuel.stock + index * 40
    const measured = book - (index % 3) * 12
    return {
      id: `demo-count-${index + 1}`,
      fuel_category_id: fuel.id,
      measured_quantity: measured,
      book_quantity: book,
      difference: measured - book,
      counted_at: ago(index * 2 * DAY + 2 * HOUR),
      employee_id: EMPLOYEES[0].id,
      notes: index === 1 ? 'Oylik oʻlchov' : null,
    }
  })
}

export async function demoSales(): Promise<SaleRow[]> {
  const plates = [
    '01A123QA',
    '10B456LA',
    '90Z789KA',
    '01A777AA',
    '40C321BA',
    '30D555DA',
    '01K909MB',
  ]
  return Array.from({ length: 40 }, (_, index) => {
    const fuel = DEMO_FUELS[index % DEMO_FUELS.length]
    const quantity = fuel.unit === 'm3' ? 20 + (index % 5) * 4 : 25 + (index % 6) * 5
    return {
      id: `demo-sale-${index + 1}`,
      vehicleId: `demo-vehicle-${index + 1}`,
      rowKey: `demo-sale-${index + 1}`,
      recordedAt: ago(index * 47 * 60_000 + 6 * 60_000),
      plate: index % 6 === 5 ? null : plates[index % plates.length],
      plateFromCamera: index % 6 === 2,
      vehicleType: index % 5 === 1 ? 'taxi' : index % 7 === 3 ? 'minibus' : 'car',
      notes: null,
      categoryId: fuel.id,
      quantity,
      unitPrice: fuel.price,
      amount: quantity * fuel.price,
      paymentMethod: PAY[index % PAY.length],
      employeeName: EMPLOYEES[(index % 3) + 1].full_name,
      createdByName: EMPLOYEES[(index % 3) + 1].full_name,
    }
  })
}

export async function demoIncome(): Promise<IncomeRow[]> {
  return Array.from({ length: 14 }, (_, index) => ({
    id: `demo-income-${index + 1}`,
    category_id: CATEGORIES[index % 3].id,
    amount: [80_000, 120_000, 1_500_000][index % 3] + index * 5_000,
    payment_method: PAY[index % PAY.length],
    received_at: ago(index * 11 * HOUR + HOUR),
    employee_id: EMPLOYEES[1].id,
    description: index % 3 === 2 ? 'Doʻkon ijarasi' : null,
  }))
}

export async function demoExpenses(): Promise<ExpenseRow[]> {
  return Array.from({ length: 12 }, (_, index) => ({
    id: `demo-expense-${index + 1}`,
    category_id: CATEGORIES[3 + (index % 5)].id,
    amount: [350_000, 2_500_000, 420_000, 1_200_000, 90_000][index % 5] + index * 10_000,
    payment_method: index % 4 === 1 ? 'transfer' : 'cash',
    spent_at: ago(index * 15 * HOUR + 3 * HOUR),
    employee_id: EMPLOYEES[4].id,
    description: index % 5 === 1 ? 'Noyabr oyi uchun' : null,
  }))
}

export async function demoCash(): Promise<CashRow[]> {
  const rows: CashRow[] = []
  for (let day = 0; day < 4; day += 1) {
    rows.push(
      {
        id: `demo-cash-${day}-open`,
        record_type: 'opening',
        amount: 500_000,
        recorded_at: ago(day * DAY + 14 * HOUR),
        employee_id: EMPLOYEES[1].id,
        description: null,
      },
      {
        id: `demo-cash-${day}-out`,
        record_type: 'cash_out',
        amount: 5_000_000 + day * 250_000,
        recorded_at: ago(day * DAY + 6 * HOUR),
        employee_id: EMPLOYEES[0].id,
        description: 'Inkassatsiya',
      },
    )
    if (day > 0) {
      rows.push({
        id: `demo-cash-${day}-close`,
        record_type: 'closing',
        amount: 9_400_000 - day * 120_000,
        recorded_at: ago(day * DAY + 2 * HOUR),
        employee_id: EMPLOYEES[1].id,
        description: null,
      })
    }
  }
  return rows
}

export async function demoCameraEvents(): Promise<CameraEventRow[]> {
  const plates = ['01A123QA', '10B456LA', '90Z789KA', null, '01A777AA', '40C321BA']
  return Array.from({ length: 16 }, (_, index) => {
    const plate = plates[index % plates.length]
    const offline = index === 9
    return {
      id: `demo-cam-${index + 1}`,
      camera_name: ['Kirish', 'Kolonkalar', 'Chiqish'][index % 3],
      event_type: offline
        ? 'camera_offline'
        : index % 3 === 2
          ? 'vehicle_departure'
          : 'vehicle_arrival',
      source: 'camera',
      status: index < 4 ? 'new' : index % 5 === 0 ? 'dismissed' : 'confirmed',
      occurred_at: ago(index * 23 * 60_000 + 2 * 60_000),
      detected_plate: offline ? null : plate,
      plate_confidence: offline || !plate ? null : 88 + (index % 10),
      corrected_plate: index === 5 ? '10B456LB' : null,
      notes: null,
    }
  })
}
