import { useSyncExternalStore } from 'react'

/**
 * Telefon ilovasi (PWA):
 *  - "Ilovani o'rnatish" taklifi (Chrome / Android / Edge beradigan beforeinstallprompt);
 *  - eski versiyadan qolgan internetsiz rejimni tozalash. Tizim endi faqat internet bilan
 *    ishlaydi: service worker ro'yxatdan o'tkazilmaydi, eskisi o'chiriladi, saqlangan nusxalar
 *    (sahifa fayllari va maʼlumotlar) brauzer xotirasidan tozalanadi. public/sw.js — eski
 *    service worker o'rniga keladigan "o'zini o'chiruvchi" fayl.
 */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISS_KEY = 'zapravka.install.dismissed'
const DISMISS_FOR = 30 * 24 * 60 * 60 * 1000
/** Eski versiya maʼlumotlarni shu kalit bilan brauzer xotirasida saqlar edi */
const OLD_CACHE_KEY = 'zapravka.cache.v1'

let deferred: InstallPromptEvent | null = null
const listeners = new Set<() => void>()

function emit() {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function dismissedRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0)
    return Number.isFinite(at) && Date.now() - at < DISMISS_FOR
  } catch {
    return false
  }
}

/** Eski internetsiz rejimdan qolganlar (keyingi so'rovlar to'g'ridan-to'g'ri serverga borsin) */
function removeOfflineLeftovers() {
  try {
    localStorage.removeItem(OLD_CACHE_KEY)
  } catch {
    // maxfiy oyna — xotira yopiq
  }
  if ('serviceWorker' in navigator) {
    void navigator.serviceWorker
      .getRegistrations()
      .then((registrations) => Promise.all(registrations.map((item) => item.unregister())))
      .catch(() => undefined)
  }
  if (typeof caches !== 'undefined') {
    void caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key.startsWith('zapravka-')).map((key) => caches.delete(key))),
      )
      .catch(() => undefined)
  }
}

/** main.tsx da bir marta, React'dan oldin (hodisa juda erta kelishi mumkin) */
export function startPwa() {
  if (typeof window === 'undefined') return
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferred = event as InstallPromptEvent
    emit()
  })
  window.addEventListener('appinstalled', () => {
    deferred = null
    emit()
  })
  removeOfflineLeftovers()
}

async function install() {
  const event = deferred
  if (!event) return
  deferred = null
  emit()
  await event.prompt()
  await event.userChoice.catch(() => undefined)
}

function dismiss() {
  deferred = null
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()))
  } catch {
    // maxfiy oyna — eslab qololmaymiz
  }
  emit()
}

/** O'rnatish mumkin bo'lsa — { install, dismiss }, aks holda null */
export function useInstallPrompt(): { install: () => Promise<void>; dismiss: () => void } | null {
  const available = useSyncExternalStore(
    subscribe,
    () => deferred !== null && !dismissedRecently(),
    () => false,
  )
  return available ? { install, dismiss } : null
}
