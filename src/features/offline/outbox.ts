import {
  saveVehicleSale,
  saveVehicleSaleOnce,
  type VehicleSaleInput,
} from '@/features/vehicles/api'
import { AppError, toAppError, type AppErrorCode } from '@/lib/errors'

/**
 * Internetsiz sotuv: aloqa yo'q paytda kiritilgan sotuv telefonda (brauzer xotirasida)
 * navbatda turadi va aloqa tiklanganda o'zi yuboriladi.
 *
 * - Har sotuvning o'z belgisi (ref) bor — javob yetib kelmay qolib qayta yuborilsa ham
 *   bazada bitta bo'ladi (save_vehicle_sale_offline).
 * - Sotuv kiritilgan shoxobchaga tushadi (keyin boshqasi tanlangan bo'lsa ham).
 * - Faqat uni kiritgan odam tizimda bo'lganda yuboriladi (boshqa odam nomidan emas).
 * - Server rad etsa (masalan, yoqilg'i turi o'chirilgan) — yozuv navbatda xato bilan qoladi,
 *   odam ko'rib, qayta yuboradi yoki o'chiradi.
 */

const STORAGE_KEY = 'zapravka.outbox.v1'
const MAX_ITEMS = 500

export interface OutboxSale {
  ref: string
  userId: string
  branchId: string | null
  /** Navbatga qo'yilgan vaqt (ISO) */
  createdAt: string
  input: VehicleSaleInput
  /** Server rad etgan bo'lsa — sababi; internet xatosi bu yerga yozilmaydi */
  error: AppErrorCode | null
}

interface Session {
  userId: string
  branchId: string | null
}

let session: Session | null = null
let items: OutboxSale[] = load()
let flushing: Promise<number> | null = null
const listeners = new Set<() => void>()

function isSale(value: unknown): value is OutboxSale {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<OutboxSale>
  return (
    typeof item.ref === 'string' &&
    typeof item.userId === 'string' &&
    typeof item.createdAt === 'string' &&
    Boolean(item.input) &&
    typeof item.input?.recordedAt === 'string'
  )
}

function load(): OutboxSale[] {
  try {
    const raw = globalThis.localStorage?.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.filter(isSale) : []
  } catch {
    return []
  }
}

function save(next: OutboxSale[]) {
  items = next
  try {
    if (next.length > 0) globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(next))
    else globalThis.localStorage?.removeItem(STORAGE_KEY)
  } catch {
    // Xotira to'lgan yoki yopiq (maxfiy oyna) — navbat shu oyna yopilguncha xotirada qoladi
  }
  for (const listener of listeners) listener()
}

/** Ro'yxat o'zgarsa xabar beradi (useSyncExternalStore uchun) */
export function subscribeOutbox(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function outboxSnapshot(): OutboxSale[] {
  return items
}

/** Hozir tizimga kirgan odam va tanlangan shoxobcha (useOutboxSync qo'yadi) */
export function setOutboxSession(next: Session | null) {
  session = next
}

export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

function newRef(): string {
  return globalThis.crypto.randomUUID()
}

function enqueue(ref: string, current: Session, input: VehicleSaleInput) {
  // Juda ko'p yuborilmagan sotuv — yangisini qabul qilmaymiz (internet yo'q deb aytamiz)
  if (items.length >= MAX_ITEMS) throw new AppError('network', 'OUTBOX_FULL')
  save([
    ...items,
    {
      ref,
      userId: current.userId,
      branchId: current.branchId,
      createdAt: new Date().toISOString(),
      input,
      error: null,
    },
  ])
}

async function send(item: { ref: string; branchId: string | null; input: VehicleSaleInput }) {
  try {
    await saveVehicleSaleOnce(item.ref, item.branchId, item.input)
  } catch (caught) {
    // Baza hali yangilanmagan (N bosqich SQL qo'shilmagan) — oddiy yo'l bilan
    if (toAppError(caught).code === 'migrationMissing') {
      await saveVehicleSale(item.input)
      return
    }
    throw caught
  }
}

/**
 * Yangi sotuvni saqlaydi. Internet bo'lmasa yoki so'rov yetib bormasa — navbatga qo'yadi.
 * 'queued' — navbatda (aloqa tiklanganda yuboriladi).
 */
export async function createVehicleSale(input: VehicleSaleInput): Promise<'saved' | 'queued'> {
  const current = session
  if (!current) {
    await saveVehicleSale(input)
    return 'saved'
  }
  const ref = newRef()
  if (isOffline()) {
    enqueue(ref, current, input)
    return 'queued'
  }
  try {
    await send({ ref, branchId: current.branchId, input })
    return 'saved'
  } catch (caught) {
    if (toAppError(caught).code !== 'network') throw caught
    enqueue(ref, current, input)
    return 'queued'
  }
}

/** Navbatdagilarni yuboradi; nechtasi yuborilganini qaytaradi */
export function flushOutbox(): Promise<number> {
  if (flushing) return flushing
  flushing = (async () => {
    let sent = 0
    const current = session
    if (!current || isOffline()) return sent
    const mine = items.filter((item) => item.userId === current.userId && item.error === null)
    for (const item of mine) {
      try {
        await send(item)
        sent += 1
        save(items.filter((other) => other.ref !== item.ref))
      } catch (caught) {
        const code = toAppError(caught).code
        if (code === 'network') break
        save(items.map((other) => (other.ref === item.ref ? { ...other, error: code } : other)))
      }
    }
    return sent
  })().finally(() => {
    flushing = null
  })
  return flushing
}

/** Rad etilgan sotuvni qayta yuborishga qo'yadi */
export function retryOutboxItem(ref: string) {
  save(items.map((item) => (item.ref === ref ? { ...item, error: null } : item)))
}

/** Navbatdagi sotuvni o'chiradi (yuborilmaydi) */
export function discardOutboxItem(ref: string) {
  save(items.filter((item) => item.ref !== ref))
}

/** Testlar uchun: navbatni xotiradan qayta o'qiydi */
export function reloadOutboxForTests() {
  items = load()
  session = null
}
