import type { LucideIcon } from 'lucide-react'

/**
 * Bildirishnomalar modeli: muhimlik darajasi, tartib, "ko'rildi" holati (har foydalanuvchiga alohida,
 * shu qurilmada) va ixtiyoriy ekran xabari (brauzer Notification — faqat foydalanuvchi ruxsat bersa).
 *
 * "Ko'rildi" — bildirishnomaning imzosi (sig) bo'yicha: masalan, nosozliklar soni o'zgarsa,
 * u yana "yangi" bo'ladi; o'zgarmasa — qayta-qayta qizil belgi chiqmaydi.
 */

export type NoteLevel = 'critical' | 'warning' | 'info'

export interface AppNote {
  id: string
  /** Bosilganda ochiladigan sahifa */
  to: string
  icon: LucideIcon
  level: NoteLevel
  title: string
  sub: string
  /** Holat imzosi: o'zgarsa — bildirishnoma yana yangi hisoblanadi */
  sig: string
}

const LEVEL_ORDER: Record<NoteLevel, number> = { critical: 0, warning: 1, info: 2 }

/** Avval eng muhimlari, bir xil darajada — kelgan tartibida */
export function sortNotes(notes: readonly AppNote[]): AppNote[] {
  return notes
    .map((note, index) => ({ note, index }))
    .sort((a, b) => LEVEL_ORDER[a.note.level] - LEVEL_ORDER[b.note.level] || a.index - b.index)
    .map((item) => item.note)
}

export type SeenMap = Record<string, string>

const seenKey = (userId: string) => `zapravka.notes.seen.${userId || 'guest'}`

export function readSeen(userId: string): SeenMap {
  try {
    const raw = localStorage.getItem(seenKey(userId))
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as SeenMap) : {}
  } catch {
    return {}
  }
}

/** Hozirgi bildirishnomalarni ko'rildi deb saqlaydi (yo'qolganlari ro'yxatdan o'chadi) */
export function markSeen(userId: string, notes: readonly AppNote[]): SeenMap {
  const map: SeenMap = Object.fromEntries(notes.map((note) => [note.id, note.sig]))
  try {
    localStorage.setItem(seenKey(userId), JSON.stringify(map))
  } catch {
    // Xotira yopiq (maxfiy oyna) — faqat shu ochilishda eslab qolinadi
  }
  return map
}

export function isUnseen(note: AppNote, seen: SeenMap): boolean {
  return seen[note.id] !== note.sig
}

// ── Ekran xabari (brauzer Notification) ─────────────────────────────────────

const PUSH_KEY = 'zapravka.notes.push'

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window
}

export function pushEnabled(): boolean {
  if (!pushSupported()) return false
  try {
    return Notification.permission === 'granted' && localStorage.getItem(PUSH_KEY) === '1'
  } catch {
    return false
  }
}

/** Ruxsat so'raydi va yoqadi. Natija: yoqildimi */
export async function enablePush(): Promise<boolean> {
  if (!pushSupported()) return false
  const permission =
    Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission
  const ok = permission === 'granted'
  try {
    if (ok) localStorage.setItem(PUSH_KEY, '1')
  } catch {
    // e'tiborsiz
  }
  return ok
}

export function disablePush(): void {
  try {
    localStorage.removeItem(PUSH_KEY)
  } catch {
    // e'tiborsiz
  }
}

export function pushDenied(): boolean {
  return pushSupported() && Notification.permission === 'denied'
}

/** Ekranga xabar chiqaradi (sahifa ko'rinmayotgan bo'lsa ham). Bosilganda sayt ochiladi */
export function showPush(note: AppNote, onOpen: (to: string) => void): void {
  if (!pushEnabled()) return
  try {
    const shown = new Notification(note.title, { body: note.sub, tag: note.id, icon: '/icons/icon-192.png' })
    shown.onclick = () => {
      window.focus()
      onOpen(note.to)
      shown.close()
    }
  } catch {
    // Ba'zi telefon brauzerlari faqat service worker orqali ruxsat beradi — jim o'tkazamiz
  }
}
