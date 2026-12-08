import type { FuelKind, LocalizedText } from '@/features/dashboard/types'
import type { FuelUnit } from '@/lib/format'

/** Yoqilg'i turi (metan, propan, benzin, dizel) — narxi va rezervuar sig'imi bilan */
export interface FuelCategory {
  id: string
  kind: FuelKind
  name: LocalizedText
  unit: FuelUnit
  /** 1 birlik (L, m³, kg) sotuv narxi, so'm */
  price: number
  /** Rezervuar sig'imi; quvurdan keladigan metanda — null */
  capacity: number | null
  /** Grafik rangi (1..8) — turga doimiy bog'langan */
  colorSlot: number
  sortOrder: number
  isActive: boolean
}

export interface FuelCategoryInput {
  kind: FuelKind
  nameUz: string
  nameRu: string
  unit: FuelUnit
  price: number
  capacity: number | null
  isActive: boolean
}

/** Hisob bo'yicha qoldiq (fuel_stock ko'rinishidan) */
export interface FuelStock {
  categoryId: string
  stock: number
  lastCountedAt: string | null
}

export interface FuelDelivery {
  id: string
  categoryId: string
  quantity: number
  unitCost: number | null
  totalCost: number | null
  /** Shu partiya qanchadan sotiladi (1 birlik) */
  salePrice: number | null
  supplier: string | null
  documentNumber: string | null
  deliveredAt: string
  notes: string | null
  createdByName: string | null
}

export interface FuelDeliveryInput {
  categoryId: string
  quantity: number
  unitCost: number | null
  totalCost: number | null
  salePrice: number | null
  supplier: string | null
  documentNumber: string | null
  /** ISO vaqt */
  deliveredAt: string
  notes: string | null
}

export interface DeliveriesPage {
  rows: FuelDelivery[]
  total: number
}

/** Rezervuar o'lchovi: haqiqatda o'lchangan va hisob bo'yicha qoldiq */
export interface StockCount {
  id: string
  categoryId: string
  measured: number
  book: number
  /** measured − book: musbat — ortiqcha, manfiy — kamomad */
  difference: number
  countedAt: string
  notes: string | null
  createdByName: string | null
}

export interface StockCountInput {
  categoryId: string
  measured: number
  /** ISO vaqt; null — hozir */
  countedAt: string | null
  notes: string | null
}
