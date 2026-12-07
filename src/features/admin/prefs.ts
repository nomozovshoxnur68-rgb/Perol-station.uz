import { useSyncExternalStore } from 'react'

/**
 * Admin panelning o'z sozlamalari (ielts-x.uz/admin → Settings kabi), shu brauzerda saqlanadi:
 * zichlik, matn o'lchami, yig'ilgan menyu,
 * "YANGI" belgilari, kam harakat, panel qaysi sahifada ochilishi va raqamlarni avtomatik yangilash.
 */
export interface AdminPrefs {
  density: 'comfortable' | 'compact'
  text: 'default' | 'large'
  sidebar: 'open' | 'collapsed'
  newBadges: boolean
  motion: 'full' | 'reduced'
  /** Panel ochilganda ko'rinadigan sahifa (segment, '' — bosh sahifa) */
  start: string
  /** Raqamlarni avtomatik yangilash, soniya (0 — o'chiq) */
  refresh: number
}

export const DEFAULT_PREFS: AdminPrefs = {
  density: 'comfortable',
  text: 'default',
  sidebar: 'open',
  newBadges: true,
  motion: 'full',
  start: '',
  refresh: 0,
}

export const REFRESH_OPTIONS = [0, 60, 300, 900] as const

const KEY = 'zapravka.admin.prefs'
const listeners = new Set<() => void>()
let cache: AdminPrefs | null = null

function read(): AdminPrefs {
  if (cache) return cache
  let saved: Partial<AdminPrefs> = {}
  try {
    saved = (JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<AdminPrefs> | null) ?? {}
  } catch {
    saved = {}
  }
  // Faqat ma'lum kalitlar (eski versiyadagi ortiqcha kalitlar tashlab yuboriladi)
  const known = Object.fromEntries(
    Object.entries(saved).filter(([key]) => key in DEFAULT_PREFS),
  ) as Partial<AdminPrefs>
  cache = { ...DEFAULT_PREFS, ...known }
  return cache
}

function emit() {
  for (const listener of listeners) listener()
}

export function setPref<K extends keyof AdminPrefs>(key: K, value: AdminPrefs[K]): void {
  cache = { ...read(), [key]: value }
  try {
    localStorage.setItem(KEY, JSON.stringify(cache))
  } catch {
    // Maxfiy oyna: faqat shu tashrif uchun
  }
  emit()
}

export function resetPrefs(): void {
  cache = { ...DEFAULT_PREFS }
  try {
    localStorage.removeItem(KEY)
  } catch {
    // e'tiborsiz
  }
  emit()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === KEY || event.key === null) {
      cache = null
      listener()
    }
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

export function useAdminPrefs(): AdminPrefs {
  return useSyncExternalStore(subscribe, read, () => DEFAULT_PREFS)
}

