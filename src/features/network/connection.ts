import { useSyncExternalStore } from 'react'

/**
 * Internet aloqasi bormi — butun ilova uchun bitta joyda.
 *
 * Tizim faqat internet bilan ishlaydi (maʼlumotlar buzilmasligi uchun): aloqa yo'q paytda
 * NetworkGuard sahifani yopib qo'yadi va hech narsa saqlanmaydi.
 *
 * Brauzerning o'zi aytgani (navigator.onLine) yetarli emas: Wi‑Fi ulangan, lekin internet yo'q
 * bo'lishi mumkin. Shuning uchun shubha tug'ilganda saytning kichik fayli (/manifest.webmanifest)
 * so'raladi — javob kelsa, aloqa bor.
 */

export type ConnectionState = 'online' | 'offline'

const PING_URL = '/manifest.webmanifest'
const PING_TIMEOUT = 6_000
/** Aloqa yo'q paytda shuncha vaqtda bir qayta tekshiriladi */
const OFFLINE_RETRY = 5_000

let state: ConnectionState = 'online'
let checking = false
let current: Promise<ConnectionState> | null = null
let retryTimer: ReturnType<typeof setTimeout> | null = null
let started = false
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function set(next: ConnectionState) {
  if (retryTimer) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
  if (next === 'offline') retryTimer = setTimeout(() => void checkConnection(), OFFLINE_RETRY)
  if (next === state) return
  state = next
  emit()
}

function canPing(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof fetch === 'function' &&
    import.meta.env.MODE !== 'test' &&
    window.location.protocol.startsWith('http')
  )
}

async function ping(): Promise<boolean> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), PING_TIMEOUT)
  try {
    const response = await fetch(`${PING_URL}?ping=${Date.now()}`, {
      method: 'HEAD',
      cache: 'no-store',
      signal: controller.signal,
    })
    // Server javob berdi (hatto xato kodi bilan bo'lsa ham) — demak internet bor
    return response.status > 0
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

/** Aloqani hozir tekshiradi (bir vaqtda faqat bitta so'rov) */
export function checkConnection(): Promise<ConnectionState> {
  if (current) return current
  checking = true
  emit()
  current = (async () => {
    let next: ConnectionState
    if (typeof navigator !== 'undefined' && navigator.onLine === false) next = 'offline'
    else if (!canPing()) next = 'online'
    else next = (await ping()) ? 'online' : 'offline'
    set(next)
    return next
  })().finally(() => {
    current = null
    checking = false
    emit()
  })
  return current
}

/** So'rov internet xatosi bilan tugadi — aloqa haqiqatan uzildimi, tekshiramiz */
export function reportNetworkFailure() {
  void checkConnection()
}

/** main.tsx da bir marta: brauzerning online / offline hodisalarini tinglaydi */
export function startConnectionWatch() {
  if (started || typeof window === 'undefined') return
  started = true
  if (navigator.onLine === false) set('offline')
  window.addEventListener('offline', () => set('offline'))
  window.addEventListener('online', () => void checkConnection())
  // Telefon uyqudan qaytganda yoki oyna qayta ochilganda — aloqani tekshiramiz
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state === 'offline') void checkConnection()
  })
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** 'online' yoki 'offline' (serverda va testda — har doim 'online') */
export function useConnection(): ConnectionState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => 'online',
  )
}

/** Hozir tekshirilyaptimi (tugmada aylanadigan belgi uchun) */
export function useConnectionChecking(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => checking,
    () => false,
  )
}

/** Hozirgi holat (React'dan tashqarida) */
export function isOnline(): boolean {
  return state === 'online' && (typeof navigator === 'undefined' || navigator.onLine !== false)
}

/** Testlar uchun: holatni qo'lda qo'yish */
export function setConnectionForTests(next: ConnectionState) {
  set(next)
  if (retryTimer) {
    clearTimeout(retryTimer)
    retryTimer = null
  }
}
