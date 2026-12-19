import type { FuelKind } from '@/features/dashboard/types'
import type { FuelUnit } from '@/lib/format'

/**
 * Mijoz paneli va admin paneldagi "Filiallar" bo'limi turlari.
 * Bazada: supabase/migrations/20261213120000_customers_branches.sql
 */

/** auto — ish vaqtiga qarab; open / closed — admin qo'lda qo'ygan */
export type BranchStatusMode = 'auto' | 'open' | 'closed'

/** Hafta kuni: 1 — dushanba ... 7 — yakshanba */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7
export const WEEKDAYS: readonly Weekday[] = [1, 2, 3, 4, 5, 6, 7]

export interface BranchFuel {
  id: string
  branchId: string
  /** Narxi olinadigan yoqilg'i turi (o'zi yangilanadi); null — narx qo'lda yoziladi */
  sourceId: string | null
  kind: FuelKind
  name: { uz: string; ru: string }
  unit: FuelUnit
  price: number
  /** Bosim (atm); benzin/dizelda odatda yo'q */
  pressure: number | null
  isAvailable: boolean
  sortOrder: number
  priceUpdatedAt: string
  pressureUpdatedAt: string | null
}

export interface Branch {
  id: string
  /** Qaysi zapravkaniki (baza yangilanmagan bo'lsa — null) */
  stationId: string | null
  stationName: string | null
  name: { uz: string; ru: string }
  address: { uz: string | null; ru: string | null }
  phone: string | null
  latitude: number | null
  longitude: number | null
  is24h: boolean
  /** "HH:MM" (Toshkent vaqti) */
  opensAt: string
  closesAt: string
  daysOff: Weekday[]
  statusMode: BranchStatusMode
  statusNote: string | null
  isMain: boolean
  isActive: boolean
  sortOrder: number
  fuels: BranchFuel[]
}

/** Admin formasidan keladigan filial ma'lumotlari */
export interface BranchInput {
  /** Yangi shoxobcha qaysi zapravkaga qo'shiladi (keyin o'zgarmaydi); null — hozir tanlangani */
  stationId: string | null
  nameUz: string
  nameRu: string
  addressUz: string | null
  addressRu: string | null
  phone: string | null
  latitude: number | null
  longitude: number | null
  is24h: boolean
  opensAt: string
  closesAt: string
  daysOff: Weekday[]
  statusMode: BranchStatusMode
  statusNote: string | null
  isMain: boolean
  isActive: boolean
  sortOrder: number
}

export interface BranchFuelInput {
  branchId: string
  /** Bog'langan bo'lsa narx, birlik va tur shundan olinadi (bazada ham shunday) */
  sourceId: string | null
  kind: FuelKind
  nameUz: string
  nameRu: string
  unit: FuelUnit
  price: number
  pressure: number | null
  isAvailable: boolean
  sortOrder: number
}

/** Shoxobchaning yoqilg'i turi: mijozlar ro'yxatidagi qatorni shunga bog'lash mumkin */
export interface FuelSource {
  id: string
  name: { uz: string; ru: string }
  kind: FuelKind
  unit: FuelUnit
  price: number
  isActive: boolean
  /** Mijozlar ro'yxatidagi qaysi qator shunga bog'langan; null — hali yo'q */
  rowId: string | null
}

/** Mijozning mashinasi (davlat raqami) */
export interface CustomerPlate {
  id: string
  plate: string
  label: string | null
}

export interface VisitFuel {
  name: { uz: string; ru: string }
  unit: FuelUnit
  quantity: number
  amount: number
}

export interface CustomerStats {
  plates: string[]
  total: number
  thisMonth: number
  lastMonth: number
  firstVisit: string | null
  lastVisit: string | null
  spent: number
  fuels: (VisitFuel & { kind: FuelKind; visits: number })[]
  /** Oxirgi 12 oy: "YYYY-MM" → tashriflar soni */
  months: { month: string; visits: number }[]
  recent: { at: string; plate: string; fuels: VisitFuel[] }[]
}

/** Admin: mijozlar ro'yxati */
export interface AdminCustomer {
  id: string
  email: string | null
  fullName: string
  phone: string | null
  createdAt: string
  plates: CustomerPlate[]
  visits: number
  lastVisit: string | null
}
