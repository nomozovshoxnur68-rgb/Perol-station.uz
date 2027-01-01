import { requireClient, toNumber } from './api-client'
import { AppError, toAppError } from './errors'

/**
 * Fayl ombori (UzCloud S3). Fayl avval bazaga yoziladi, server uni keyin UzCloud'ga ko'chiradi
 * (api/fayl.ts). Bu yerda — ko'chirilgan faylni UzCloud'dan ochish va admin sahifasining holati.
 *
 * Kalitlar brauzerda yo'q: server 5 daqiqalik havola beradi, ruxsatni esa baza tekshiradi.
 */

export type StoredKind = 'document' | 'expense' | 'terminal'
export interface StoredFile {
  name: string
  mime: string
  /** data:<mime>;base64,… — bazadan kelgani bilan bir xil ko'rinish */
  dataUrl: string
}

type Raw = Record<string, unknown>
const obj = (value: unknown): Raw =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : {}
const text = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null

// Jadvallar hali types/database.ts da yo'q — untyped (xuddi boshqa yangi bo'limlardagidek)
type Untyped = {
  rpc(name: string, args?: Raw): PromiseLike<{ data: unknown; error: { message: string } | null }>
}
const untyped = () => requireClient() as unknown as Untyped

async function callServer(task: 'open' | 'check', body: Raw = {}): Promise<Response> {
  const { data } = await requireClient().auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new AppError('reauthenticate')
  return fetch(`/api/fayl?task=${task}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

// ── Ochish ──────────────────────────────────────────────────────────────────

const REMEMBER_MS = 5 * 60_000
const DOWNLOAD_TIMEOUT_MS = 15_000
const ATTEMPTS = 2

/** Ombor yoqilganmi — 5 daqiqa eslab qolinadi, har bir rasm uchun qayta so'ralmaydi */
let known: { enabled: boolean; until: number } | null = null
const remember = (enabled: boolean) => {
  known = { enabled, until: Date.now() + REMEMBER_MS }
  return enabled
}
export const forgetStore = () => {
  known = null
}

async function isEnabled(): Promise<boolean> {
  if (known && known.until > Date.now()) return known.enabled
  // Xato (masalan, migratsiya hali qo'shilmagan) — o'chiq deb hisoblanadi
  const { data, error } = await untyped().rpc('file_store_enabled')
  return remember(!error && data === true)
}

async function download(url: string, size: number): Promise<Uint8Array> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, {
        // Hujjat brauzer keshida qolib ketmasin
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      })
      if (!response.ok) throw new Error(`S3 ${response.status}`)
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (bytes.length !== size) throw new Error('S3 size')
      return bytes
    } catch (error) {
      if (attempt >= ATTEMPTS) throw error
    }
  }
}

/** Fayl turi bazadan olinadi — ombor nima desa ham, sahifa boshqa turda ochmaydi */
function toDataUrl(bytes: Uint8Array, mime: string): string {
  let raw = ''
  // Bo'laklab: bitta chaqiruvga millionlab argument sig'maydi
  for (let index = 0; index < bytes.length; index += 0x8000) {
    raw += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  }
  return `data:${mime};base64,${btoa(raw)}`
}

/**
 * Faylni UzCloud'dan ochadi. null — ombor o'chiq, fayl hali ko'chirilmagan yoki UzCloud javob
 * bermadi: chaqirgan kod uni avvalgidek bazadan oladi, odam xatoni ko'rmaydi.
 */
export async function openStored(kind: StoredKind, id: string): Promise<StoredFile | null> {
  try {
    if (!(await isEnabled())) return null
    const response = await callServer('open', { kind, id })
    const file = obj(obj(await response.json()).file)
    const url = text(file.url)
    const mime = text(file.mime)
    if (!response.ok) {
      // Ruxsat yo'qligini baza qayta tekshirib, aniq xabar beradi; ombor buzilgan emas
      if (response.status >= 500) remember(false)
      return null
    }
    if (!url || !mime) return null
    const bytes = await download(url, toNumber(file.size))
    return { name: text(file.name) ?? '', mime, dataUrl: toDataUrl(bytes, mime) }
  } catch {
    // 5 daqiqa davomida har bir fayl uchun qayta kutib o'tirmaydi — to'g'ri bazadan ochiladi
    remember(false)
    return null
  }
}

// ── Admin panel → Tizim ─────────────────────────────────────────────────────

/** Server (api/fayl.ts) qaytaradigan xatolar — matni tarjimada: admin.files.errors.<kod> */
export const STORE_ERRORS = [
  'S3_NOT_CONFIGURED',
  'S3_AUTH',
  'S3_DENIED',
  'S3_BUCKET',
  'S3_UNREACHABLE',
  'S3_QUOTA',
  'S3_MISMATCH',
  'S3_PUBLIC',
  'S3_CORS',
  'S3_FAILED',
  'CONTENT_INVALID',
  'NET_MISSING',
  'SERVER',
] as const
export type StoreError = (typeof STORE_ERRORS)[number]
const storeError = (code: unknown): StoreError =>
  STORE_ERRORS.find((item) => item === code) ?? 'SERVER'

export interface StoreStatus {
  enabled: boolean
  total: number
  totalSize: number
  copied: number
  copiedSize: number
  failed: number
  lastError: StoreError | null
  lastRunAt: string | null
}

export async function fetchStoreStatus(): Promise<StoreStatus> {
  const { data, error } = await untyped().rpc('file_store_status')
  if (error) throw toAppError(error)
  const row = obj(data)
  return {
    enabled: row.enabled === true,
    total: toNumber(row.total),
    totalSize: toNumber(row.total_size),
    copied: toNumber(row.copied),
    copiedSize: toNumber(row.copied_size),
    failed: toNumber(row.failed),
    lastError: row.last_error ? storeError(row.last_error) : null,
    lastRunAt: text(row.last_run_at),
  }
}

/** UzCloud bilan ulanishni boshidan oxirigacha sinaydi; null — hammasi joyida */
export async function checkStore(): Promise<StoreError | null> {
  let response: Response
  try {
    response = await callServer('check')
  } catch (error) {
    throw toAppError(error)
  }
  if (response.status === 401) throw new AppError('reauthenticate')
  if (response.status === 403) throw new AppError('forbidden')
  const body = obj(await response.json().catch(() => null))
  return response.ok && body.ok === true ? null : storeError(body.error)
}

export async function switchStore(on: boolean): Promise<void> {
  const { error } = await untyped().rpc('file_store_switch', { p_on: on })
  if (error) throw toAppError(error)
  forgetStore()
}

/** Ko'chirishni darhol boshlaydi (ish serverda, fonda ketadi) */
export async function runStore(): Promise<StoreError | null> {
  const { error } = await untyped().rpc('file_store_run')
  if (!error) return null
  if (error.message.includes('FILE_NET_MISSING')) return 'NET_MISSING'
  throw toAppError(error)
}
