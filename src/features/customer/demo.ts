import { demoCurrentFuels } from '@/features/panels/demo'
import { AppError } from '@/lib/errors'
import { normalizePlate } from '@/lib/validation'
import { sortBranches } from './api'
import type {
  AdminCustomer,
  Branch,
  BranchFuel,
  BranchFuelInput,
  BranchInput,
  BranchStatusMode,
  CustomerPlate,
  CustomerStats,
  FuelSource,
} from './types'

/**
 * Namuna rejimi (faqat npm run dev, ?demo=1 yoki ?demo=mijoz) uchun xotiradagi ma'lumotlar.
 * Haqiqiy filial yoki mijoz emas — faqat ko'rinishni tekshirish uchun.
 */

const HOUR = 60 * 60 * 1000
const now = () => Date.now()
const ago = (hours: number) => new Date(now() - hours * HOUR).toISOString()

let seq = 100
const nextId = (prefix: string) => `${prefix}-${(seq += 1)}`

function fuel(
  branchId: string,
  id: string,
  values: Pick<BranchFuel, 'kind' | 'unit' | 'price' | 'pressure' | 'isAvailable' | 'sortOrder'> & {
    uz: string
    ru: string
  },
  updatedHoursAgo: number,
  sourceId: string | null,
): BranchFuel {
  return {
    id,
    branchId,
    sourceId,
    kind: values.kind,
    name: { uz: values.uz, ru: values.ru },
    unit: values.unit,
    price: values.price,
    pressure: values.pressure,
    isAvailable: values.isAvailable,
    sortOrder: values.sortOrder,
    priceUpdatedAt: ago(updatedHoursAgo * 6),
    pressureUpdatedAt: values.pressure === null ? null : ago(updatedHoursAgo),
  }
}

const branches: Branch[] = [
  {
    id: 'demo-branch-1',
    stationId: 'demo-station-1',
    stationName: 'Chilonzor Gaz',
    name: { uz: 'Markaziy shoxobcha', ru: 'Центральная заправка' },
    address: {
      uz: 'Toshkent, Chilonzor tumani, Bunyodkor shoh ko‘chasi',
      ru: 'Ташкент, Чиланзарский район, проспект Бунёдкор',
    },
    phone: '+998 71 200 00 00',
    latitude: 41.2856,
    longitude: 69.2034,
    is24h: false,
    opensAt: '06:00',
    closesAt: '02:00',
    daysOff: [],
    statusMode: 'auto',
    statusNote: null,
    isMain: true,
    isActive: true,
    sortOrder: 0,
    fuels: [],
  },
  {
    id: 'demo-branch-2',
    stationId: 'demo-station-1',
    stationName: 'Chilonzor Gaz',
    name: { uz: 'Sergeli filiali', ru: 'Филиал Сергели' },
    address: {
      uz: 'Toshkent, Sergeli tumani, Yangi Sergeli ko‘chasi',
      ru: 'Ташкент, Сергелийский район, улица Янги Сергели',
    },
    phone: '+998 71 200 00 01',
    latitude: 41.2275,
    longitude: 69.2216,
    is24h: true,
    opensAt: '00:00',
    closesAt: '23:59',
    daysOff: [],
    statusMode: 'auto',
    statusNote: null,
    isMain: false,
    isActive: true,
    sortOrder: 1,
    fuels: [],
  },
  {
    id: 'demo-branch-3',
    stationId: 'demo-station-2',
    stationName: 'Yunusobod Metan',
    name: { uz: 'Yunusobod Metan', ru: 'Юнусабад Метан' },
    address: {
      uz: 'Toshkent, Yunusobod tumani, Amir Temur shoh ko‘chasi',
      ru: 'Ташкент, Юнусабадский район, проспект Амира Темура',
    },
    phone: null,
    latitude: 41.3637,
    longitude: 69.2869,
    is24h: false,
    opensAt: '07:00',
    closesAt: '23:00',
    daysOff: [7],
    statusMode: 'closed',
    statusNote: 'Kompressor taʼmirlanmoqda, ertaga ochiladi',
    isMain: true,
    isActive: true,
    sortOrder: 2,
    fuels: [],
  },
]

branches[0].fuels = [
  fuel(
    'demo-branch-1',
    'demo-fuel-1',
    {
      kind: 'methane',
      unit: 'm3',
      price: 4500,
      pressure: 195,
      isAvailable: true,
      sortOrder: 0,
      uz: 'Metan',
      ru: 'Метан',
    },
    1,
    'demo-methane',
  ),
  fuel(
    'demo-branch-1',
    'demo-fuel-2',
    {
      kind: 'propane',
      unit: 'l',
      price: 6200,
      pressure: 12,
      isAvailable: true,
      sortOrder: 1,
      uz: 'Propan',
      ru: 'Пропан',
    },
    2,
    'demo-propane',
  ),
  fuel(
    'demo-branch-1',
    'demo-fuel-3',
    {
      kind: 'petrol',
      unit: 'l',
      price: 12500,
      pressure: null,
      isAvailable: true,
      sortOrder: 2,
      uz: 'AI-92',
      ru: 'АИ-92',
    },
    3,
    'demo-ai92',
  ),
  fuel(
    'demo-branch-1',
    'demo-fuel-4',
    {
      kind: 'petrol',
      unit: 'l',
      price: 14900,
      pressure: null,
      isAvailable: false,
      sortOrder: 3,
      uz: 'AI-95',
      ru: 'АИ-95',
    },
    3,
    null,
  ),
]
branches[1].fuels = [
  fuel(
    'demo-branch-2',
    'demo-fuel-5',
    {
      kind: 'methane',
      unit: 'm3',
      price: 4400,
      pressure: 172,
      isAvailable: true,
      sortOrder: 0,
      uz: 'Metan',
      ru: 'Метан',
    },
    4,
    'demo-b2-methane',
  ),
  fuel(
    'demo-branch-2',
    'demo-fuel-6',
    {
      kind: 'diesel',
      unit: 'l',
      price: 11800,
      pressure: null,
      isAvailable: true,
      sortOrder: 1,
      uz: 'Dizel',
      ru: 'Дизель',
    },
    5,
    'demo-b2-diesel',
  ),
]
branches[2].fuels = [
  fuel(
    'demo-branch-3',
    'demo-fuel-7',
    {
      kind: 'methane',
      unit: 'm3',
      price: 4500,
      pressure: 0,
      isAvailable: false,
      sortOrder: 0,
      uz: 'Metan',
      ru: 'Метан',
    },
    20,
    'demo-b3-methane',
  ),
]

/** Yoqilg'i turlari: birinchi shoxobchaniki — panellardagi (narxi u yerda o'zgaradi) */
type DemoSource = Omit<FuelSource, 'rowId'>
const otherSources: Record<string, DemoSource[]> = {
  'demo-branch-2': [
    source('demo-b2-methane', 'Metan', 'Метан', 'methane', 'm3', 4400),
    source('demo-b2-propane', 'Propan', 'Пропан', 'propane', 'l', 6400),
    source('demo-b2-diesel', 'Dizel', 'Дизель', 'diesel', 'l', 11_800),
  ],
  'demo-branch-3': [source('demo-b3-methane', 'Metan', 'Метан', 'methane', 'm3', 4500)],
}

function source(
  id: string,
  uz: string,
  ru: string,
  kind: DemoSource['kind'],
  unit: DemoSource['unit'],
  price: number,
): DemoSource {
  return { id, name: { uz, ru }, kind, unit, price, isActive: true }
}

const sourcesOf = (branchId: string): DemoSource[] =>
  branchId === 'demo-branch-1' ? demoCurrentFuels() : (otherSources[branchId] ?? [])

/** Bazadagi trigger kabi: bog'langan qatorning narxi, birligi va turi — yoqilg'i turinikidan */
function syncPrices(): void {
  for (const branch of branches) {
    const list = sourcesOf(branch.id)
    branch.fuels = branch.fuels.map((item) => {
      const from = list.find((entry) => entry.id === item.sourceId)
      if (!from || (from.price === item.price && from.unit === item.unit)) return item
      return {
        ...item,
        kind: from.kind,
        unit: from.unit,
        price: from.price,
        priceUpdatedAt: new Date().toISOString(),
      }
    })
  }
}

const plates: CustomerPlate[] = [{ id: 'demo-plate-1', plate: '01A123BC', label: 'Nexia 3' }]

function monthKey(offset: number): string {
  const date = new Date(now() + 5 * HOUR)
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() - offset)
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`
}

const MONTH_VISITS = [6, 9, 7, 11, 8, 12, 10, 9, 13, 11, 14, 5]

export async function demoBranches(): Promise<Branch[]> {
  syncPrices()
  return structuredClone(sortBranches(branches))
}

export async function demoCustomerStats(): Promise<CustomerStats> {
  const has = plates.length > 0
  const months = MONTH_VISITS.map((visits, index) => ({
    month: monthKey(11 - index),
    visits: has ? visits : 0,
  }))
  const total = months.reduce((sum, month) => sum + month.visits, 0)
  const metan = { uz: 'Metan', ru: 'Метан' }
  return {
    plates: plates.map((plate) => plate.plate),
    total,
    thisMonth: months[11]?.visits ?? 0,
    lastMonth: months[10]?.visits ?? 0,
    firstVisit: has ? ago(24 * 330) : null,
    lastVisit: has ? ago(26) : null,
    spent: has ? total * 82_000 : 0,
    fuels: has
      ? [
          {
            name: metan,
            unit: 'm3',
            quantity: total * 17.5,
            amount: total * 78_750,
            kind: 'methane',
            visits: total - 4,
          },
          {
            name: { uz: 'AI-92', ru: 'АИ-92' },
            unit: 'l',
            quantity: 52,
            amount: 650_000,
            kind: 'petrol',
            visits: 4,
          },
        ]
      : [],
    months,
    recent: has
      ? [26, 98, 170, 240, 330].map((hours, index) => ({
          at: ago(hours),
          plate: plates[0]?.plate ?? '',
          fuels: [{ name: metan, unit: 'm3', quantity: 18 + index, amount: (18 + index) * 4500 }],
        }))
      : [],
  }
}

export async function demoPlates(): Promise<CustomerPlate[]> {
  return structuredClone(plates)
}

export async function demoAddPlate(plate: string, label: string | null): Promise<void> {
  const normalized = normalizePlate(plate) ?? plate
  if (plates.length >= 5) throw new AppError('tooManyPlates')
  if (plates.some((item) => item.plate === normalized) || normalized === '99Z999ZZ') {
    throw new AppError('plateTaken')
  }
  plates.push({ id: nextId('demo-plate'), plate: normalized, label: label?.trim() || null })
}

export async function demoRemovePlate(id: string): Promise<void> {
  const index = plates.findIndex((plate) => plate.id === id)
  if (index >= 0) plates.splice(index, 1)
}

// ── Admin (namuna) ──

const stationNameOf = (stationId: string | null) =>
  branches.find((branch) => branch.stationId === stationId)?.stationName ?? null

function toBranch(id: string, input: BranchInput, fuels: BranchFuel[]): Branch {
  return {
    id,
    stationId: input.stationId,
    stationName: stationNameOf(input.stationId),
    name: { uz: input.nameUz.trim(), ru: input.nameRu.trim() || input.nameUz.trim() },
    address: { uz: input.addressUz, ru: input.addressRu },
    phone: input.phone,
    latitude: input.latitude,
    longitude: input.longitude,
    is24h: input.is24h,
    opensAt: input.opensAt,
    closesAt: input.closesAt,
    daysOff: input.daysOff,
    statusMode: input.statusMode,
    statusNote: input.statusNote,
    isMain: input.isMain,
    isActive: input.isActive,
    sortOrder: input.sortOrder,
    fuels,
  }
}

export async function demoSaveBranch(id: string | null, input: BranchInput): Promise<string> {
  const duplicate = branches.some(
    (branch) =>
      branch.id !== id &&
      branch.stationId === input.stationId &&
      branch.name.uz.trim().toLowerCase() === input.nameUz.trim().toLowerCase(),
  )
  if (duplicate) throw new AppError('duplicate')
  if (input.isMain) {
    for (const branch of branches) {
      if (branch.stationId === input.stationId) branch.isMain = branch.id === id
    }
  }
  if (id) {
    const index = branches.findIndex((branch) => branch.id === id)
    if (index < 0) throw new AppError('notFound')
    branches[index] = toBranch(id, input, branches[index]?.fuels ?? [])
    return id
  }
  const newId = nextId('demo-branch')
  branches.push(toBranch(newId, input, []))
  return newId
}

export async function demoSetBranchStatus(id: string, mode: BranchStatusMode, note: string | null) {
  const branch = branches.find((item) => item.id === id)
  if (!branch) throw new AppError('notFound')
  branch.statusMode = mode
  branch.statusNote = note?.trim() || null
}

export async function demoDeleteBranch(id: string): Promise<void> {
  const index = branches.findIndex((branch) => branch.id === id)
  if (index >= 0) branches.splice(index, 1)
}

function toFuel(id: string, input: BranchFuelInput, previous: BranchFuel | null): BranchFuel {
  const stamp = new Date().toISOString()
  return {
    id,
    branchId: input.branchId,
    sourceId: input.sourceId,
    kind: input.kind,
    name: { uz: input.nameUz.trim(), ru: input.nameRu.trim() || input.nameUz.trim() },
    unit: input.unit,
    price: input.price,
    pressure: input.pressure,
    isAvailable: input.isAvailable,
    sortOrder: input.sortOrder,
    priceUpdatedAt: previous && previous.price === input.price ? previous.priceUpdatedAt : stamp,
    pressureUpdatedAt:
      input.pressure === null
        ? null
        : previous && previous.pressure === input.pressure
          ? previous.pressureUpdatedAt
          : stamp,
  }
}

export async function demoSaveFuel(id: string | null, input: BranchFuelInput): Promise<void> {
  const branch = branches.find((item) => item.id === input.branchId)
  if (!branch) throw new AppError('notFound')
  const duplicate = branch.fuels.some(
    (item) => item.id !== id && item.name.uz.toLowerCase() === input.nameUz.trim().toLowerCase(),
  )
  if (duplicate) throw new AppError('duplicate')
  if (id) {
    const index = branch.fuels.findIndex((item) => item.id === id)
    if (index < 0) throw new AppError('notFound')
    branch.fuels[index] = toFuel(id, input, branch.fuels[index] ?? null)
  } else {
    branch.fuels.push(toFuel(nextId('demo-fuel'), input, null))
  }
  branch.fuels.sort((a, b) => a.sortOrder - b.sortOrder)
}

export async function demoFuelSources(branchId: string): Promise<FuelSource[]> {
  const fuels = branches.find((item) => item.id === branchId)?.fuels ?? []
  return sourcesOf(branchId).map((item) => ({
    ...item,
    rowId: fuels.find((row) => row.sourceId === item.id)?.id ?? null,
  }))
}

export async function demoImportFuels(branchId: string): Promise<number> {
  const missing = (await demoFuelSources(branchId)).filter((item) => item.rowId === null)
  for (const item of missing) {
    await demoSaveFuel(null, {
      branchId,
      sourceId: item.id,
      kind: item.kind,
      nameUz: item.name.uz,
      nameRu: item.name.ru,
      unit: item.unit,
      price: item.price,
      pressure: null,
      isAvailable: item.price > 0,
      sortOrder: 10,
    })
  }
  return missing.length
}

export async function demoQuickFuel(
  id: string,
  values: { price: number | null; pressure: number | null; isAvailable: boolean },
): Promise<void> {
  for (const branch of branches) {
    const index = branch.fuels.findIndex((item) => item.id === id)
    const current = branch.fuels[index]
    if (index >= 0 && current) {
      branch.fuels[index] = toFuel(
        id,
        {
          branchId: branch.id,
          sourceId: current.sourceId,
          kind: current.kind,
          nameUz: current.name.uz,
          nameRu: current.name.ru,
          unit: current.unit,
          sortOrder: current.sortOrder,
          ...values,
          price: values.price ?? current.price,
        },
        current,
      )
      return
    }
  }
  throw new AppError('notFound')
}

export async function demoDeleteFuel(id: string): Promise<void> {
  for (const branch of branches) {
    branch.fuels = branch.fuels.filter((item) => item.id !== id)
  }
}

/** Yangi zapravka (admin/stations.ts): birinchi shoxobchasi va yoqilg'ilari bilan */
export function demoAddStationBranch(
  station: { id: string; name: string; address: string },
  fuels: Omit<
    BranchFuelInput,
    'branchId' | 'sourceId' | 'pressure' | 'isAvailable' | 'sortOrder'
  >[],
): void {
  const id = nextId('demo-branch')
  const sources = fuels.map((item, index) =>
    source(`${id}-${index}`, item.nameUz, item.nameRu, item.kind, item.unit, item.price),
  )
  otherSources[id] = sources
  branches.push({
    id,
    stationId: station.id,
    stationName: station.name,
    name: { uz: station.name, ru: station.name },
    address: { uz: station.address, ru: null },
    phone: null,
    latitude: null,
    longitude: null,
    is24h: false,
    opensAt: '07:00',
    closesAt: '23:00',
    daysOff: [],
    statusMode: 'auto',
    statusNote: null,
    isMain: true,
    isActive: true,
    sortOrder: 0,
    fuels: fuels.map((item, index) =>
      toFuel(
        nextId('demo-fuel'),
        {
          ...item,
          branchId: id,
          sourceId: sources[index]?.id ?? null,
          pressure: null,
          isAvailable: item.price > 0,
          sortOrder: index,
        },
        null,
      ),
    ),
  })
}

/** Zapravka nomi o'zgardi */
export function demoRenameStation(stationId: string, name: string): void {
  for (const branch of branches) if (branch.stationId === stationId) branch.stationName = name
}

/** Zapravka o'chirildi — shoxobchalari bilan */
export function demoRemoveStation(stationId: string): void {
  for (let index = branches.length - 1; index >= 0; index -= 1) {
    if (branches[index]?.stationId === stationId) branches.splice(index, 1)
  }
}

const customers: AdminCustomer[] = [
  {
    id: 'demo-customer',
    email: 'mijoz@example.com',
    fullName: 'Namuna mijoz',
    phone: '+998 90 123 45 67',
    createdAt: ago(24 * 40),
    plates,
    visits: 115,
    lastVisit: ago(26),
  },
  {
    id: 'demo-customer-2',
    email: 'taksi@example.com',
    fullName: 'Taksi haydovchisi',
    phone: null,
    createdAt: ago(24 * 3),
    plates: [{ id: 'demo-plate-9', plate: '10B777AA', label: 'Cobalt' }],
    visits: 21,
    lastVisit: ago(5),
  },
  {
    id: 'demo-customer-3',
    email: 'yangi@example.com',
    fullName: 'Yangi foydalanuvchi',
    phone: null,
    createdAt: ago(2),
    plates: [],
    visits: 0,
    lastVisit: null,
  },
]

export async function demoAdminCustomers(): Promise<AdminCustomer[]> {
  return structuredClone(customers)
}

export async function demoCustomerToStaff(id: string): Promise<void> {
  const index = customers.findIndex((customer) => customer.id === id)
  if (index >= 0) customers.splice(index, 1)
}

export async function demoRemoveCustomerPlate(id: string): Promise<void> {
  for (const customer of customers) {
    customer.plates = customer.plates.filter((plate) => plate.id !== id)
  }
  await demoRemovePlate(id)
}
