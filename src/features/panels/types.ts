import type { FuelKind, LocalizedText } from '@/features/dashboard/types'
import type { FuelUnit } from '@/lib/format'

/** Terminal turlari: karta terminallari va QR to'lovlar (bazadagi check bilan bir xil) */
/** Karta va QR turlari (bazadagi private.terminal_kinds() bilan bir xil) */
export const TERMINAL_KINDS = [
  'uzcard',
  'humo',
  'visa',
  'mastercard',
  'unionpay',
  'click',
  'payme',
  'uzum',
  'other',
] as const
export type TerminalKind = (typeof TERMINAL_KINDS)[number]

export function isTerminalKind(value: unknown): value is TerminalKind {
  return typeof value === 'string' && (TERMINAL_KINDS as readonly string[]).includes(value)
}

/** Kassa panelidagi yoqilg'i turi: narxi va shu kungi jami sotuvi */
export interface KassaFuel {
  id: string
  name: LocalizedText
  kind: FuelKind
  unit: FuelUnit
  colorSlot: number
  price: number
  isActive: boolean
  /** Shu kungi jami miqdor */
  quantity: number
  /** Shu kungi jami summa */
  amount: number
  /** Nechta yozuv kiritilgan */
  entries: number
}

export interface KassaPump {
  id: string
  name: string
  fuelId: string
  hasMeter: boolean
  isActive: boolean
  /** Hisoblagichning oxirgi ko'rsatkichi (yangi kiritish shundan hisoblanadi) */
  lastMeter: number
}

/** Kunlik sotuv yozuvi */
export interface KassaEntry {
  id: string
  fuelId: string
  pumpId: string | null
  pumpName: string | null
  quantity: number
  unitPrice: number
  amount: number
  meterStart: number | null
  meterEnd: number | null
  soldAt: string
  notes: string | null
  /** Ega/admin tuzatgan bo'lsa — sababi */
  editReason: string | null
  createdByName: string | null
  /** Qachon kiritilgan (UTC ISO). soldAt — qaysi kunning savdosi */
  createdAt: string | null
}

export interface TerminalLine {
  kind: TerminalKind
  count: number
  paid: number
  refunded: number
}

export interface ZReport {
  id: string
  kind: TerminalKind
  zTotal: number
  zCount: number | null
}

/** kassa_day(): bitta kunning to'liq hisobi */
export interface KassaDay {
  day: string
  today: string
  /** Kunlik (jami) sotuv summasi */
  salesTotal: number
  /** Terminal: tushgan − qaytarilgan */
  terminalNet: number
  /** Terminal — faqat yoqilg'i uchun (qarzni terminal orqali qaytarish bu yerga kirmaydi) */
  terminalFuel: number
  /** Nasiya: berilgani va qaytarilgani (kun bo'yicha) */
  credit: { given: number; backCash: number; backCard: number; backTransfer: number }
  /**
   * Kassada bo'lishi kerak bo'lgan naqd = sotuv − terminal (yoqilg'i) − nasiya + naqd qaytgan qarz.
   * null — ko'r sanoq: kassir kutilgan summani ko'rmaydi, faqat o'zi sanaganini yozadi
   * (faqat "hammasini ko'radi"ganlar — ega, buxgalter — ko'radi)
   */
  cashExpected: number | null
  /** Mashina bo'yicha kiritilgan sotuvlar (eski usul) */
  otherSales: { cash: number; card: number; transfer: number }
  fuels: KassaFuel[]
  pumps: KassaPump[]
  entries: KassaEntry[]
  terminal: TerminalLine[]
  zreports: ZReport[]
}

/** Kunlik sotuv qatori qanday kiritilgan: hisoblagich, litr (m³) yoki so'm */
export type DailyMode = 'meter' | 'quantity' | 'amount'

/** Narx o'zgargan paytdagi ko'rsatkich qayerdan olingan: qo'lda, kolonka qurilmasidan, taxminiy */
export type MarkSource = 'manual' | 'device' | 'estimate'

/**
 * Narx o'zgargan paytdagi ko'rsatkich: hisoblagichli kolonkada — raqamning o'zi,
 * hisoblagichsizda — shu paytgacha ESKI narxda sotilgani (litr yoki so'm).
 */
export interface PriceMark {
  mode: DailyMode
  value: number
  source: MarkSource
  /** Shu odam yozgan — o'zi tuzata oladi */
  mine: boolean
  byName: string | null
  at: string
}

/** Oldingi ko'rsatkichdan beri narxning bitta o'zgarishi */
export interface LinePriceChange {
  id: string
  startsAt: string
  oldPrice: number
  price: number
  /** Kunlik yozuv saqlangandan KEYIN o'zgargan */
  later: boolean
  /** Kolonka qurilmasining o'sha paytdagi ko'rsatkichi (±15 daqiqa) */
  device: number | null
  mark: PriceMark | null
}

export interface LinePrices {
  /** Oldingi ko'rsatkich olingan vaqt (hisoblagichsizda — kun boshi) */
  prevAt: string
  /** Hisob shu paytgacha */
  until: string
  /** Oldingi ko'rsatkich paytidagi narx */
  basePrice: number
  changes: LinePriceChange[]
}

/** Kunlik yozuvning bitta narxdagi qismi */
export interface DailyPart {
  price: number
  fromAt: string
  toAt: string
  mode: DailyMode
  from: number | null
  to: number | null
  quantity: number
  amount: number
  /** Qism oxiridagi ko'rsatkich qayerdan olingan (oxirgi qismda — null) */
  source: MarkSource | null
}

/** Shu kundagi narx o'zgarishi (sahifa tepasida: "14:30 · 4 000 → 4 300") */
export interface DayPriceChange {
  id: string
  fuelId: string
  oldPrice: number
  price: number
  startsAt: string
  byName: string | null
}

/**
 * Kunlik sotuv: bitta kolonka (yoki kolonkasiz yoqilg'i) uchun shu kunning BITTA yozuvi.
 * Saqlanganda qulflanadi; narxlar shu paytda yoziladi va keyin o'zgarmaydi.
 */
export interface DailyRow {
  id: string
  day: string
  fuelId: string
  pumpId: string | null
  mode: DailyMode
  /** false — boshqa xodimning yozuvi: ko'rsatkich, miqdor va summa yashirilgan */
  visible: boolean
  prevReading: number | null
  currReading: number | null
  quantity: number | null
  /** 1 birlik narxi; kun davomida narx o'zgargan bo'lsa — o'rtachasi (summa qismlardan aniq) */
  unitPrice: number
  amount: number | null
  /** Har narx bo'yicha qismlar (eski yozuvda — bo'sh) */
  parts: DailyPart[]
  /** Rahbar bitta narx yozgan — hammasi shu narxda */
  manualPrice: boolean
  soldAt: string
  /** Boshlang'ich ko'rsatkichni rahbar qo'lda yozgan (eski sana, daftardan) */
  prevManual: boolean
  transactionId: string | null
  shiftId: string | null
  /** Shu odam (yoki uning hozirgi smenasi) kiritgan */
  mine: boolean
  isLocked: boolean
  lockedAt: string | null
  lockedByName: string | null
  unlockedAt: string | null
  unlockedByName: string | null
  /** Rahbar / admin ochganda yozgan sabab */
  unlockReason: string | null
  unlockCount: number
  employeeName: string | null
  createdByName: string | null
  createdAt: string | null
  note: string | null
}

/** Kiritish qatori: kolonka yoki kolonkasiz yoqilg'i */
export interface DailyLine {
  /** Kolonka id (kolonkasizda — yoqilg'i id) */
  key: string
  fuelId: string
  pumpId: string | null
  pumpName: string | null
  hasMeter: boolean
  isActive: boolean
  /** Kolonka o'rnatilgandagi ko'rsatkich (hisoblagichsizda — null) */
  initialMeter: number | null
  /**
   * Hisoblagichli kolonka: yangi yozuvning boshlang'ichi — shu paytgacha (o'tgan kunda — kun
   * oxirigacha) eng oxirgi ko'rsatkich
   */
  prevReading: number | null
  /** O'sha ko'rsatkich olingan vaqt (hech narsa yo'q — null) */
  prevAt: string | null
  /** Keyinroq ko'rsatkich bor (eski kun): yangi yozuvning yakuniysi undan oshmaydi */
  hasLater: boolean
  nextReading: number | null
  nextAt: string | null
  /** Shu qatorga tegishli narx o'zgarishlari (kerak bo'lmasa — null) */
  prices: LinePrices | null
  /** Shu kunning hamma yozuvlari, vaqt bo'yicha */
  rows: DailyRow[]
  /** Shu kunning oxirgi yozuvi (yo'q — null) */
  row: DailyRow | null
}

/** Qo'shish oynasi: tanlangan kun va paytdagi hisoblagich zanjiri (daily_entry_context) */
export interface EntryPoint {
  reading: number
  at: string | null
  /** daily — kunlik yozuv, sale — mashina bo'yicha sotuv, initial — o'rnatilgandagi, none — yo'q */
  kind: 'daily' | 'sale' | 'initial' | 'none'
}

export interface EntryContext {
  day: string
  /** Yozuv vaqti (bo'sh tanlansa — bugun hozir, o'tgan kunda kun oxiri) */
  at: string
  today: boolean
  dayStart: string
  hasMeter: boolean
  /** Shu paytdan oldingi oxirgi ko'rsatkich (hisoblagichsizda — null) */
  prev: EntryPoint | null
  /** Shu paytdan keyingi birinchi ko'rsatkich (yo'q — null) */
  next: EntryPoint | null
  prices: LinePrices | null
  /** Shu daqiqada shu kolonkada boshqa yozuv bor */
  taken: boolean
  /** "Sotuvlar" bo'limida shu kunga shu yoqilg'idan yozilgan sotuv */
  otherSales: { count: number; quantity: number; amount: number }
}

/** open — smenada; scheduled — smena vaqti keldi, hali boshlanmagan; none — smenada emas */
export type ShiftState = 'open' | 'scheduled' | 'none' | 'manager'

export interface KassaShift {
  state: ShiftState
  id: string | null
  employeeName: string | null
  scheduledStart: string | null
  scheduledEnd: string | null
  openedAt: string | null
  /** Smenada bo'lmasa — keyingi rejadagi smenasi qachon boshlanadi */
  nextStart: string | null
}

/** kunlik_sotuv(): kassa_day + kunlik qatorlar, smena holati va kassa hisobi */
export interface KunlikDay extends KassaDay {
  lines: DailyLine[]
  /** Shu kundagi narx o'zgarishlari (hamma yoqilg'i) */
  priceChanges: DayPriceChange[]
  /** Narxni shu yerdan o'zgartira oladi (yoqilg'i bo'limini tahrirlash ruxsati) */
  canPrice: boolean
  /** Administrator yoki Rahbar: smenasiz kiritadi, qulfni sabab bilan ochadi */
  manager: boolean
  seeAll: boolean
  canCreate: boolean
  /** Shu kunga kirita oladimi (kassir — faqat bugun va smenada) */
  canEnter: boolean
  shift: KassaShift
  /** Shu kungi xarajatlar: naqd (kassadan) va boshqa */
  expenses: { cash: number; other: number; count: number }
  /** Kassada naqd = kassada bo'lishi kerak − naqd xarajat. null — ko'r sanoq */
  cashInTill: number | null
}

export interface DailySaleInput {
  fuelId: string
  pumpId: string | null
  /** Hisoblagichli — hozirgi ko'rsatkich; aks holda litr yoki so'm */
  value: number
  mode: DailyMode
  /** null — bugun */
  day: string | null
  /** null — o'sha paytdagi narxlar; son — hammasi bitta narxda (faqat rahbar) */
  unitPrice: number | null
  /** Narx o'zgargan paytdagi ko'rsatkichlar (shu yerda yozilgani) */
  marks: MarkInput[]
  /** Qulfi ochilgan yozuv: ko'rsatkich hozirgi, saqlangandan keyingi sotuv va narx ham kiradi */
  untilNow: boolean
  /** Ochilgan yozuvni tuzatish (bo'sh — yangi yozuv qo'shiladi) */
  id?: string | null
  /** Yozuv vaqti — faqat rahbar (bo'sh — bugun hozir, o'tgan kunda kun oxiri) */
  at?: string | null
  /** Boshlang'ich ko'rsatkich, daftardan — faqat rahbar (bo'sh — avtomatik) */
  prev?: number | null
  note?: string | null
}

export interface MarkInput {
  changeId: string
  value: number
  mode: DailyMode
  source: MarkSource
}

export interface SaleInput {
  fuelId: string
  /** Hisoblagichsiz: miqdor */
  quantity: number | null
  /** Hisoblagichsiz, summa bilan: miqdorni server hisoblaydi (summa ÷ narx) */
  amount?: number | null
  pumpId: string | null
  /** Hisoblagichli kolonka: oxirgi ko'rsatkich */
  meterEnd: number | null
  /** null — bugun */
  day: string | null
  /** null — yoqilg'i turining joriy narxi */
  unitPrice: number | null
  note: string | null
}

export interface SaleCorrection {
  id: string
  reason: string
  quantity: number | null
  meterEnd: number | null
  unitPrice: number | null
}

export interface TerminalPayment {
  id: string
  kind: TerminalKind
  amount: number
  isRefund: boolean
  paidAt: string
  receiptNo: string | null
  note: string | null
  editReason: string | null
  createdByName: string | null
  /** Qaysi bank terminali orqali (null — tanlanmagan) */
  bankId: string | null
  /** Qachon kiritilgan: to'lov kunidan keyin bo'lsa — eski chek yozilgan */
  createdAt: string | null
  /** Terminal qurilmasi o'zi yozgan (odam emas) */
  isAuto: boolean
  /** Odam o'zi yozganmi (kassir faqat o'z to'loviga chek biriktiradi) */
  isOwn: boolean
}

export interface PaymentInput {
  kind: TerminalKind
  amount: number
  isRefund: boolean
  receiptNo: string | null
  note: string | null
  /** To'lov vaqti; null — hozir (server soati). Kassir — bugun yoki kecha, ega — istalgan o'tgan kun */
  paidAt: string | null
  /** Qaysi bank terminali (undefined — o'zgartirilmaydi, null — tanlanmagan) */
  bankId?: string | null
}

export interface BankArrivalInput {
  kind: TerminalKind
  salesDay: string
  arrivedOn: string
  amount: number
  note: string | null
  /** Qaysi bank terminali (undefined — o'zgartirilmaydi, null — tanlanmagan) */
  bankId?: string | null
}

export interface ZReportInput {
  day: string
  kind: TerminalKind
  zTotal: number
  zCount: number | null
  /** Qaysi bank terminali (undefined — o'zgartirilmaydi, null — tanlanmagan) */
  bankId?: string | null
}

/** Yoqilg'i partiyasi (FIFO) */
export interface FuelBatch {
  id: string
  fuelId: string
  deliveredAt: string
  quantity: number
  unitCost: number | null
  totalCost: number | null
  salePrice: number | null
  supplier: string | null
  documentNumber: string | null
  sold: number
  remaining: number
  revenue: number
  costOfSold: number | null
  profit: number | null
  firstSaleAt: string | null
  finishedAt: string | null
}

export type BatchStatus = 'waiting' | 'selling' | 'finished'

export function batchStatus(batch: Pick<FuelBatch, 'sold' | 'remaining'>): BatchStatus {
  if (batch.remaining <= 0) return 'finished'
  return batch.sold > 0 ? 'selling' : 'waiting'
}

export interface Pump {
  id: string
  name: string
  fuelId: string
  hasMeter: boolean
  initialMeter: number
  /** Qaysi rezervuardan oladi (sotuv shu rezervuardan ayiriladi); null — ulanmagan */
  tankId: string | null
  sortOrder: number
  isActive: boolean
}

/** Kolonka qurilmasidan kelgan oxirgi hisoblagich va oxirgi kiritishdan beri quyilgan hajm */
export interface PumpMeter {
  pumpId: string
  meter: number | null
  meterAt: string | null
  volume: number | null
  volumeAt: string | null
}

export interface PumpInput {
  name: string
  fuelId: string
  hasMeter: boolean
  initialMeter: number
  tankId: string | null
  isActive: boolean
}

/** Ega/admin tuzatgan yoki o'chirgan yozuv (audit jurnalidan) */
export interface Correction {
  id: string
  table: 'fuel_transactions' | 'terminal_payments' | 'terminal_zreports'
  action: 'update' | 'delete'
  at: string
  recordId: string | null
  actorId: string | null
  actorName: string | null
  reason: string | null
  oldAmount: number | null
  newAmount: number | null
}

/** Rahbar paneli: bitta kunning savdosi (daily_finance dan) */
export interface RahbarDay {
  day: string
  /** Yoqilg'i savdosi jami */
  sales: number
  /** Naqd (kunlik sotuv − terminal + naqd sotuvlar) */
  cash: number
  /** Yoqilg'i uchun karta tushumi: terminal + karta bilan yozilgan sotuv − karta bilan qaytgan qarz */
  terminal: number
  /** Terminal paneliga kiritilgan pulning o'zi (sof) — shu panel bilan solishtirish uchun */
  terminalNet: number
  transfer: number
  otherIncome: number
  expense: number
  fuels: { fuelId: string; quantity: number; amount: number }[]
}
