import { useSyncExternalStore } from 'react'

/**
 * Telefon ilovasi (PWA):
 *  - service worker (dist/sw.js, faqat tayyor saytda) — ilova internetsiz ham ochiladi;
 *  - "Ilovani o'rnatish" taklifi (Chrome / Android / Edge beradigan beforeinstallprompt).
 */

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISS_KEY = 'zapravka.install.dismissed'
const DISMISS_FOR = 30 * 24 * 60 * 60 * 1000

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
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined)
    })
  }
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
