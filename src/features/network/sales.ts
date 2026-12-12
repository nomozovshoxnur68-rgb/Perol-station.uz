import {
  saveVehicleSale,
  saveVehicleSaleOnce,
  type VehicleSaleInput,
} from '@/features/vehicles/api'
import { AppError, toAppError, type AppErrorCode } from '@/lib/errors'
import { isOnline } from './connection'

/**
 * Yangi sotuvni saqlash — faqat internet bilan.
 *
 * Avval (N bosqich) internet yo'q paytda sotuv telefonda navbatga qo'yilar edi. Bu maʼlumotlarni
 * chalkashtirib yuborgani uchun olib tashlandi: endi internet bo'lmasa sotuv saqlanmaydi va
 * xodim buni darhol ko'radi (sahifa ham "Internet yo'q" oynasi bilan yopiladi).
 *
 * Har sotuvning o'z belgisi (ref) bor: javob yetib kelmay qolsa, o'sha belgi bilan qayta
 * yuboriladi — bazada baribir bitta yozuv bo'ladi (save_vehicle_sale_offline), ikki marta emas.
 *
 * Eski versiyadan telefonda qolib ketgan navbat (zapravka.outbox.v1) yo'qolmaydi: uni kiritgan
 * odam tizimga kirganda o'sha belgilari bilan yuboriladi (takrorlanmaydi) — NetworkGuard.
 */

const LEFTOVER_KEY = 'zapravka.outbox.v1'
/** Javob kelmay qolsa — shuncha marta, o'sha belgi bilan qayta urinadi */
const SEND_ATTEMPTS = 3
const RETRY_DELAY = 1_500

export interface LeftoverSale {
  ref: string
  userId: string
  branchId: string | null
  createdAt: string
  input: VehicleSaleInput
  /** Server rad etgan bo'lsa — sababi */
  error: AppErrorCode | null
}

interface Session {
  userId: string
  branchId: string | null
}

let session: Session | null = null
let leftovers: LeftoverSale[] = load()
let flushing: Promise<number> | null = null
const listeners = new Set<() => void>()

function isLeftover(value: unknown): value is LeftoverSale {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<LeftoverSale>
  return (
    typeof item.ref === 'string' &&
    typeof item.userId === 'string' &&
    typeof item.createdAt === 'string' &&
    Boolean(item.input) &&
    typeof item.input?.recordedAt === 'string'
  )
}

function load(): LeftoverSale[] {
  try {
    const raw = globalThis.localStorage?.getItem(LEFTOVER_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed)
      ? parsed.filter(isLeftover).map((item) => ({ ...item, error: item.error ?? null }))
      : []
  } catch {
    return []
  }
}

function save(next: LeftoverSale[]) {
  leftovers = next
  try {
    if (next.length > 0) globalThis.localStorage?.setItem(LEFTOVER_KEY, JSON.stringify(next))
    else globalThis.localStorage?.removeItem(LEFTOVER_KEY)
  } catch {
    // Xotira yopiq (maxfiy oyna) — ro'yxat shu oyna yopilguncha xotirada qoladi
  }
  for (const listener of listeners) listener()
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function sendOnce(ref: string, branchId: string | null, input: VehicleSaleInput) {
  try {
    await saveVehicleSaleOnce(ref, branchId, input)
  } catch (caught) {
    // Baza hali yangilanmagan (N bosqich SQL qo'shilmagan) — oddiy yo'l bilan
    if (toAppError(caught).code === 'migrationMissing') {
      await saveVehicleSale(input)
      return
    }
    throw caught
  }
}

/** Javob kelmasa — o'sha belgi bilan yana urinadi (bazada baribir bitta yozuv bo'ladi) */
async function sendWithRetry(ref: string, branchId: string | null, input: VehicleSaleInput) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await sendOnce(ref, branchId, input)
      return
    } catch (caught) {
      const error = toAppError(caught)
      if (error.code !== 'network' || attempt >= SEND_ATTEMPTS || !isOnline()) throw error
      await wait(RETRY_DELAY * attempt)
    }
  }
}

/** Hozir tizimga kirgan odam va tanlangan shoxobcha (NetworkGuard qo'yadi) */
export function setSalesSession(next: Session | null) {
  session = next
}

/** Yangi sotuvni saqlaydi. Internet bo'lmasa — xato ("network"), hech narsa saqlanmaydi. */
export async function createVehicleSale(input: VehicleSaleInput): Promise<void> {
  if (!isOnline()) throw new AppError('network', 'OFFLINE')
  const current = session
  if (!current) {
    await saveVehicleSale(input)
    return
  }
  await sendWithRetry(globalThis.crypto.randomUUID(), current.branchId, input)
}

/** Ro'yxat o'zgarsa xabar beradi (useSyncExternalStore uchun) */
export function subscribeLeftovers(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function leftoverSnapshot(): LeftoverSale[] {
  return leftovers
}

/** Eski navbatdagi (shu odamniki) sotuvlarni yuboradi; nechtasi yuborilganini qaytaradi */
export function flushLeftovers(): Promise<number> {
  if (flushing) return flushing
  flushing = (async () => {
    let sent = 0
    const current = session
    if (!current || !isOnline()) return sent
    const mine = leftovers.filter((item) => item.userId === current.userId && item.error === null)
    for (const item of mine) {
      try {
        await sendWithRetry(item.ref, item.branchId, item.input)
        sent += 1
        save(leftovers.filter((other) => other.ref !== item.ref))
      } catch (caught) {
        const code = toAppError(caught).code
        if (code === 'network') break
        save(
          leftovers.map((other) => (other.ref === item.ref ? { ...other, error: code } : other)),
        )
      }
    }
    return sent
  })().finally(() => {
    flushing = null
  })
  return flushing
}

/** Rad etilgan sotuvni qayta yuborishga qo'yadi */
export function retryLeftover(ref: string) {
  save(leftovers.map((item) => (item.ref === ref ? { ...item, error: null } : item)))
}

/** Eski navbatdagi sotuvni o'chiradi (yuborilmaydi) */
export function discardLeftover(ref: string) {
  save(leftovers.filter((item) => item.ref !== ref))
}

/** Testlar uchun: ro'yxatni xotiradan qayta o'qiydi */
export function reloadLeftoversForTests() {
  leftovers = load()
  session = null
}
