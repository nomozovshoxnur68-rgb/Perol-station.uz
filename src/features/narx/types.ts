import type { DailyMode, MarkSource } from '@/features/panels/types'

/** Yoqilg'i narxining bitta o'zgarishi: qaysi sana va soatdan, qanchadan qanchaga, kim */
export interface PriceItem {
  id: string
  fuelId: string
  /** null — birinchi narx */
  oldPrice: number | null
  price: number
  /** Shu paytdan amal qiladi */
  startsAt: string
  createdAt: string
  note: string | null
  byName: string | null
  cancelledAt: string | null
  cancelReason: string | null
  /** Shu yoqilg'ining hozir amaldagi (oxirgi) narxi */
  isLast: boolean
}

/** Narx oynasi uchun: kolonka va uning oxirgi ma'lum ko'rsatkichi */
export interface PricePump {
  id: string
  name: string
  fuelId: string
  hasMeter: boolean
  lastMeter: number | null
  /** Kolonka qurilmasi oxirgi 15 daqiqada yuborgan ko'rsatkich */
  deviceMeter: number | null
}

export interface PriceHistory {
  canEdit: boolean
  /** Eng yangisi birinchi */
  items: PriceItem[]
  pumps: PricePump[]
}

export interface PriceMarkInput {
  pumpId: string
  mode: DailyMode
  value: number
  source: MarkSource
}

export interface SetPriceInput {
  fuelId: string
  price: number
  /** null — hozir (server vaqti) */
  at: string | null
  note: string | null
  marks: PriceMarkInput[]
}

export interface SetPriceResult {
  startsAt: string
  /** Shu vaqtdan keyin eski narxda yozilgan sotuvlar soni (ular o'zgarmaydi) */
  laterSales: number
}

export interface SaveMarkInput {
  changeId: string
  pumpId: string | null
  value: number
  mode: DailyMode
  source: MarkSource
}
