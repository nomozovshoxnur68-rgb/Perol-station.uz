import type { KassaShift } from '@/features/panels/types'

/** Kupyura → soni: {"200000": 3, "5000": 12} */
export type Counts = Record<string, number>

/** draft — yozilmoqda (avtomatik saqlanadi); locked — qulflangan */
export type CountStatus = 'draft' | 'locked'
/** manual — "Saqlash va qulflash"; shift_end — smena yopilganda; day_end — kun tugaganda */
export type LockSource = 'manual' | 'shift_end' | 'day_end'

/** Administrator o'zgartirgani: sababi va avvalgi raqamlar */
export interface CountEdit {
  at: string
  by: string | null
  reason: string
  before: number
  after: number
  notes: Counts
  coins: Counts
}

export interface CashCount {
  id: string
  day: string
  status: CountStatus
  /** true — sanoq bor, lekin bu odamga summasi ko'rsatilmaydi (smenada emas, o'zi sanamagan) */
  hidden: boolean
  notes: Counts
  coins: Counts
  total: number
  note: string | null
  countedBy: string | null
  employee: string | null
  createdAt: string | null
  updatedAt: string | null
  lockedAt: string | null
  lockedBy: string | null
  lockSource: LockSource | null
  editedAt: string | null
  editedBy: string | null
  editReason: string | null
  editCount: number
  history: CountEdit[]
  mine: boolean
}

/**
 * Kassada qancha bo'lishi kerak (Kunlik hisobot va Hisob markazi bilan bir xil formula):
 *   kutilgan = kun boshidagi qoldiq + yoqilg'i naqd + naqd kirim − naqd xarajat
 *              + kassaga qo'shilgan − kassadan olingan + naqd qaytgan nasiya
 */
export interface ExpectedCash {
  opening: number | null
  fuelCash: number
  incomeCash: number
  expenseCash: number
  cashIn: number
  cashOut: number
  creditCash: number
  flow: number
  expected: number
  /** sanalgan − kutilgan (sanoq bo'lmasa — null) */
  gap: number | null
}

export interface RecentCount {
  id: string
  day: string
  status: CountStatus
  total: number
  countedBy: string | null
  lockedAt: string | null
  lockSource: LockSource | null
  editCount: number
  /** null — ko'r sanoq (xodimga ko'rsatilmaydi) */
  expected: number | null
}

export interface NaqdDay {
  day: string
  today: string
  /** Banknotalar va tangalar (kattasidan) */
  notes: number[]
  coins: number[]
  count: CashCount | null
  /** Administrator yoki Rahbar — smenasiz kiritadi */
  manager: boolean
  /** Qulflanganini o'zgartira oladi */
  admin: boolean
  /** Kutilgan summa va hammaning sanog'ini ko'radi */
  seeAll: boolean
  canCreate: boolean
  canEnter: boolean
  canEdit: boolean
  shift: KassaShift
  expected: ExpectedCash | null
  recent: RecentCount[]
}

export interface NaqdSaveInput {
  notes: Counts
  coins: Counts
  note: string | null
  /** true — saqlab qulflash; false — qoralama (avtomatik saqlash) */
  lock: boolean
  /** null — bugun */
  day: string | null
}

export interface NaqdEditInput {
  id: string
  notes: Counts
  coins: Counts
  reason: string
  note: string | null
}
