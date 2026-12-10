import { useQuery } from '@tanstack/react-query'
import { useCurrentStationId } from '@/components/layout/branch'
import { toNumber } from '@/lib/api-client'
import { isDemoMode } from '@/lib/demo'
import type { Language } from '@/lib/language'
import type { FuelKindEnum, FuelUnitEnum } from '@/types/database'
import { fetchLookupRows } from './api'

/**
 * Tanlov maydonlari va jadvaldagi nomlar uchun qisqa ro'yxatlar:
 * yoqilg'i turlari, xodimlar, moliya toifalari, foydalanuvchilar.
 */
export interface LookupFuel {
  id: string
  kind: FuelKindEnum
  name_uz: string
  name_ru: string
  unit: FuelUnitEnum
  color_slot: number
  price_per_unit: number
  is_active: boolean
}

export interface LookupTank {
  id: string
  name: string
  fuel_category_id: string
  is_active: boolean
}

export interface LookupEmployee {
  id: string
  full_name: string
  is_active: boolean
  profile_id: string | null
}

export interface LookupCategory {
  id: string
  type: 'income' | 'expense'
  name_uz: string
  name_ru: string
  is_active: boolean
}

export interface LookupUser {
  id: string
  full_name: string
  email: string | null
  /** Ishlaydigan zapravkasi */
  station_id?: string | null
}

export interface Lookups {
  fuels: LookupFuel[]
  tanks: LookupTank[]
  employees: LookupEmployee[]
  categories: LookupCategory[]
  /** Hamma ko'rinadigan akkauntlar — "kim kiritgan" ustunidagi ismlar uchun */
  users: LookupUser[]
  /** Faqat tanlangan zapravkaning akkauntlari — tanlash ro'yxatlari uchun */
  stationUsers: LookupUser[]
}

export const EMPTY_LOOKUPS: Lookups = {
  fuels: [],
  tanks: [],
  employees: [],
  categories: [],
  users: [],
  stationUsers: [],
}

async function fetchLookups(stationId: string | null): Promise<Lookups> {
  const [fuels, tanks, employees, categories, users] = await Promise.all([
    fetchLookupRows<LookupFuel>(
      'fuel_categories',
      'id, kind, name_uz, name_ru, unit, color_slot, price_per_unit, is_active',
      'sort_order',
    ),
    // Faqat nomi uchun: rezervuar jadvali o'qilmasa ham, boshqa bo'limlar ishlayversin
    fetchLookupRows<LookupTank>(
      'fuel_tanks',
      'id, name, fuel_category_id, is_active',
      'sort_order',
    ).catch((): LookupTank[] => []),
    fetchLookupRows<LookupEmployee>(
      'employees',
      'id, full_name, is_active, profile_id',
      'full_name',
    ),
    fetchLookupRows<LookupCategory>(
      'finance_categories',
      'id, type, name_uz, name_ru, is_active',
      'sort_order',
    ),
    fetchLookupRows<LookupUser>('profiles', '*', 'full_name'),
  ])
  return {
    fuels: fuels.map((fuel) => ({ ...fuel, price_per_unit: toNumber(fuel.price_per_unit) })),
    tanks,
    employees,
    categories,
    users,
    stationUsers: stationId ? users.filter((user) => user.station_id === stationId) : users,
  }
}

export function useLookups() {
  const stationId = useCurrentStationId()
  const demo = import.meta.env.DEV && isDemoMode()
  return useQuery<Lookups>({
    queryKey: ['admin', 'lookups', demo ? 'demo' : 'live', stationId],
    queryFn: () =>
      import.meta.env.DEV && demo
        ? import('./demo').then((module) => module.demoLookups())
        : fetchLookups(stationId),
    staleTime: demo ? Infinity : 30_000,
  })
}

/** Nomlarni topish uchun yordamchilar */
export function lookupNames(lookups: Lookups, language: Language) {
  const fuel = new Map(lookups.fuels.map((item) => [item.id, item]))
  const tank = new Map(lookups.tanks.map((item) => [item.id, item.name]))
  const employee = new Map(lookups.employees.map((item) => [item.id, item.full_name]))
  const category = new Map(
    lookups.categories.map((item) => [item.id, language === 'ru' ? item.name_ru : item.name_uz]),
  )
  const user = new Map(lookups.users.map((item) => [item.id, item.full_name || item.email || '']))
  return {
    fuel: (id: unknown) => {
      const item = fuel.get(String(id))
      return item ? (language === 'ru' ? item.name_ru : item.name_uz) : '—'
    },
    tank: (id: unknown) => (id ? (tank.get(String(id)) ?? null) : null),
    fuelItem: (id: unknown) => fuel.get(String(id)) ?? null,
    employee: (id: unknown) => (id ? (employee.get(String(id)) ?? '—') : '—'),
    category: (id: unknown) => category.get(String(id)) ?? '—',
    user: (id: unknown) => (id ? (user.get(String(id)) ?? '—') : '—'),
  }
}
