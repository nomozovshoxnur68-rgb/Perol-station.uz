import type { CameraDevice, CameraInput, CameraLink, WatchPost } from '@/features/ai/types'
import type { TerminalKind } from '@/features/panels/types'

/**
 * Kamera va terminal qo'shish oynalarining hisob-kitobi (sof funksiyalar): tayyor nom, ulash
 * manzillari va terminal raqamini tozalash.
 */

// ── Kamera ──────────────────────────────────────────────────────────────────

/** Kamera nima qiladi: raqam o'qiydi (kirish, kolonka, chiqish, boshqa joy) yoki ish joyini kuzatadi */
export const CAMERA_JOBS = ['entrance', 'pumps', 'exit', 'watch'] as const
export type CameraJob = (typeof CAMERA_JOBS)[number] | 'other'

export function cameraJob(camera: Pick<CameraDevice, 'place' | 'watchPost'>): CameraJob {
  if (camera.place !== 'other') return camera.place
  return camera.watchPost ? 'watch' : 'other'
}

export interface CameraDraft {
  job: CameraJob
  name: string
  pumpId: string
  post: WatchPost
  every: number
  link: CameraLink
  active: boolean
}

export function cameraDraft(camera: CameraDevice | null): CameraDraft {
  return {
    job: camera ? cameraJob(camera) : 'entrance',
    name: camera?.name ?? '',
    pumpId: camera?.pumpId ?? '',
    post: camera?.watchPost ?? 'cashbox',
    every: camera?.watchEvery ?? 5,
    link: camera?.link ?? 'phone',
    active: camera?.isActive ?? true,
  }
}

export function cameraInput(draft: CameraDraft, old: CameraDevice | null): CameraInput {
  const watching = draft.job === 'watch'
  // Raqam o'qiydigan kameraga ish joyi Smenalar → Ish jurnali bo'limida biriktirilgan bo'lishi
  // mumkin — tahrirlaganda u yo'qolmasin
  const keep = old && cameraJob(old) !== 'watch' ? old.watchPost : null
  return {
    name: draft.name.trim(),
    place: draft.job === 'watch' ? 'other' : draft.job,
    link: draft.link,
    pumpId: draft.job === 'pumps' ? draft.pumpId || null : null,
    watchPost: watching ? draft.post : keep,
    watchEvery: watching ? draft.every : (old?.watchEvery ?? 5),
    isActive: draft.active,
  }
}

/** Shu nom band bo'lsa — oxiriga raqam qo'shiladi ("Kirish kamerasi 2") */
export function uniqueName(base: string, taken: readonly string[]): string {
  const used = new Set(taken.map((name) => name.trim().toLowerCase()))
  const text = base.trim().slice(0, 56)
  if (!used.has(text.toLowerCase())) return text
  let number = 2
  while (used.has(`${text} ${number}`.toLowerCase())) number += 1
  return `${text} ${number}`
}

/** Telefon-kamera sahifasi. Kalit "#" dan keyin turadi: brauzer uni serverga yubormaydi */
export const PHONE_CAMERA_PATH = '/kamera-telefon'
export const phoneCameraUrl = (origin: string, key: string) =>
  `${origin}${PHONE_CAMERA_PATH}#${key}`

/** IP kameraning "HTTP Listening" oynasiga yoziladigan maydonlar */
export function ipCameraFields(origin: string, key: string) {
  const url = new URL(origin)
  const secure = url.protocol === 'https:'
  return {
    host: url.hostname,
    port: url.port || (secure ? '443' : '80'),
    protocol: secure ? 'HTTPS' : 'HTTP',
    path: `/api/kamera?key=${key}`,
  }
}

// ── Terminal ────────────────────────────────────────────────────────────────

/** QR orqali to'lovlar: banksiz ham qo'shiladi */
export const QR_KINDS = ['click', 'payme', 'uzum'] as const satisfies readonly TerminalKind[]
export const isQrKind = (kind: TerminalKind): boolean =>
  (QR_KINDS as readonly TerminalKind[]).includes(kind)

/** Chekdagi raqam: bo'sh joylarsiz ("9200 1234" → "92001234"); bazadagi qoida bilan bir xil */
export const cleanTerminalNo = (value: string) => value.replace(/[^0-9A-Za-z-]/g, '').slice(0, 40)

/** Bo'sh — mumkin (keyin yoziladi); yozilgan bo'lsa kamida 2 belgi */
export const terminalNoValid = (value: string) => value === '' || /^[0-9A-Za-z-]{2,40}$/.test(value)
