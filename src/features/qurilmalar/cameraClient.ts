/**
 * /api/kamera bilan gaplashish (kamera kaliti bilan): qo'shish oynasidagi sinov va telefon-kamera
 * sahifasi shu yerdan foydalanadi. Kalit hech qayerga yozilmaydi va xabarlarga chiqmaydi.
 */

export const KEY_PATTERN = /^kz_[0-9a-f]{64}$/

const CAMERA_FAILURES = [
  'CAMERA_KEY_INVALID',
  'CAMERA_INACTIVE',
  'AI_NOT_CONFIGURED',
  'AI_ERROR',
  'IMAGE_INVALID',
  'NETWORK',
  'OTHER',
] as const
export type CameraFailure = (typeof CAMERA_FAILURES)[number]

export interface CameraReply {
  ok: true
  /** Kamera nomi (ping javobida) */
  camera: string | null
  /** false — kamera faqat ish joyini kuzatadi, raqam o'qimaydi */
  plates: boolean
  /** Ish joyi necha daqiqada bir suratga olinadi; null — kuzatilmaydi */
  watchEvery: number | null
  plate: string | null
  confidence: number | null
}

export type CameraResult = CameraReply | { ok: false; error: CameraFailure }

export function readReply(status: number, body: unknown): CameraResult {
  const data = (typeof body === 'object' && body !== null ? body : {}) as Record<string, unknown>
  if (status < 200 || status > 299 || data.ok !== true) {
    const code = CAMERA_FAILURES.find((item) => item === data.error)
    return { ok: false, error: code ?? (status === 401 ? 'CAMERA_KEY_INVALID' : 'OTHER') }
  }
  const number = (value: unknown) =>
    typeof value === 'number' && Number.isFinite(value) ? value : null
  return {
    ok: true,
    camera: typeof data.camera === 'string' ? data.camera : null,
    plates: data.plates !== false,
    watchEvery: number(data.watch_every),
    plate: typeof data.plate === 'string' && data.plate !== '' ? data.plate : null,
    confidence: number(data.confidence),
  }
}

async function post(key: string, query: string, init: RequestInit): Promise<CameraResult> {
  try {
    const response = await fetch(`/api/kamera${query}`, {
      method: 'POST',
      ...init,
      headers: { Authorization: `Bearer ${key}`, ...init.headers },
    })
    return readReply(response.status, await response.json().catch(() => null))
  } catch {
    return { ok: false, error: 'NETWORK' }
  }
}

/** "Men ishlayapman" — AI chaqirilmaydi, pul ketmaydi */
export const pingCamera = (key: string) =>
  post(key, '', {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ping: true }),
  })

/** Surat: raqamni AI o'qiydi va bazaga yozadi. test — faqat o'qiydi, yozmaydi */
export const sendPhoto = (key: string, image: Blob, test = false) =>
  post(key, test ? '?test=1' : '', { headers: { 'Content-Type': 'image/jpeg' }, body: image })
