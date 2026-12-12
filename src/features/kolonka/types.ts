import type { AppRole } from '@/features/auth/types'

/** Ma'lumot qayerdan keldi: kolonka qurilmasi yubordi yoki odam qo'lda kiritdi */
export type ReadingSource = 'device' | 'manual'

/** Kolonkaga ma'lumot kiritishga admin ruxsat bergan odam */
export interface PumpEditor {
  id: string
  fullName: string
  role: AppRole
}

/** Kolonkaning oxirgi yozuvi */
export interface PumpLastReading {
  recordedAt: string
  source: ReadingSource
  volume: number | null
  amount: number | null
  pressure: number | null
  temperature: number | null
  meterTotal: number | null
}

/** Kolonkalar paneli: bitta kolonkaning qisqa holati (pump_overview() dan) */
export interface PumpOverview {
  id: string
  name: string
  fuelId: string
  hasMeter: boolean
  initialMeter: number
  /** Qaysi rezervuardan oladi; null — ulanmagan */
  tankId: string | null
  sortOrder: number
  isActive: boolean
  /** Faqat admin ko'radi: "zk_…9f3a" */
  deviceKeyHint: string | null
  /** Qurilma oxirgi marta qachon ma'lumot yubordi (null — hech qachon) */
  deviceLastSeenAt: string | null
  /** Faqat admin uchun ma'lum: kalit yaratilganmi (boshqalarga — null) */
  hasKey: boolean | null
  last: PumpLastReading | null
  lastPressure: { value: number; at: string } | null
  today: {
    count: number
    volume: number
    amount: number
    pressureMin: number | null
    pressureMax: number | null
  }
  /** Kassir shu kolonka bo'yicha bugun kiritgan sotuv (Kassa paneli) */
  kassaToday: { quantity: number; amount: number }
  editors: PumpEditor[]
  /** Joriy foydalanuvchi shu kolonkaga ma'lumot kirita oladimi */
  canEdit: boolean
}

/** Bitta yozuv: quyilgan miqdor, summa, bosim, harorat, hisoblagich */
export interface PumpReading {
  id: string
  pumpId: string
  source: ReadingSource
  recordedAt: string
  volume: number | null
  unitPrice: number | null
  amount: number | null
  pressure: number | null
  temperature: number | null
  meterTotal: number | null
  note: string | null
  deviceRef: string | null
  createdBy: string | null
  createdByName: string | null
}

export interface PumpReadingInput {
  pumpId: string
  recordedAt: string
  volume: number | null
  unitPrice: number | null
  amount: number | null
  pressure: number | null
  temperature: number | null
  meterTotal: number | null
  note: string | null
}

/** Kassa panelida shu kolonka bo'yicha kiritilgan sotuv */
export interface PumpSale {
  id: string
  soldAt: string
  quantity: number
  amount: number
  meterStart: number | null
  meterEnd: number | null
}

/** Qurilma ulangan deb hisoblanadi: oxirgi 15 daqiqada ma'lumot yuborgan */
export const DEVICE_ONLINE_MS = 15 * 60 * 1000

export type DeviceState = 'online' | 'stale' | 'never'

export function deviceState(lastSeenAt: string | null, now: Date): DeviceState {
  if (!lastSeenAt) return 'never'
  return now.getTime() - new Date(lastSeenAt).getTime() <= DEVICE_ONLINE_MS ? 'online' : 'stale'
}
