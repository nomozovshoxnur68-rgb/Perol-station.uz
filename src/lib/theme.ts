import { useEffect, useSyncExternalStore } from 'react'

/**
 * Sayt mavzusi: yorug' · qorong'i · qurilma bo'yicha. Tanlanmagan bo'lsa — qorong'i.
 * Butun ilova va admin panel uchun bitta sozlama, shu brauzerda saqlanadi.
 *
 * index.html dagi kichik skript sahifa yuklanishidan OLDIN shu kalitni o'qib,
 * <html data-theme="..."> ni qo'yadi — oq/qora "miltillash" bo'lmasin.
 */
export type ThemePref = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export const THEME_KEY = 'zapravka.theme'
const PREFS: readonly ThemePref[] = ['light', 'dark', 'system']

/** Telefon brauzerining yuqori paneli rangi (sahifa foni bilan bir xil) */
const THEME_COLOR: Record<ResolvedTheme, string> = { light: '#fbfcfb', dark: '#151515' }

const listeners = new Set<() => void>()
let cache: ThemePref | null = null

function readPref(): ThemePref {
  if (cache) return cache
  let saved: string | null = null
  try {
    saved = localStorage.getItem(THEME_KEY)
    // Oldin mavzu faqat admin panel sozlamalarida saqlanardi
    if (saved === null) {
      const admin = JSON.parse(localStorage.getItem('zapravka.admin.prefs') ?? '{}') as {
        theme?: string
      }
      saved = typeof admin.theme === 'string' ? admin.theme : null
    }
  } catch {
    saved = null
  }
  cache = PREFS.find((pref) => pref === saved) ?? 'dark'
  return cache
}

export function setThemePref(pref: ThemePref): void {
  cache = pref
  try {
    localStorage.setItem(THEME_KEY, pref)
  } catch {
    // Maxfiy oyna: faqat shu tashrif uchun
  }
  for (const listener of listeners) listener()
}

function subscribePref(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (event.key === THEME_KEY || event.key === null) {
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

export function useThemePref(): ThemePref {
  return useSyncExternalStore(subscribePref, readPref, () => 'dark')
}

function darkQuery(): MediaQueryList | undefined {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : undefined
}

function subscribeScheme(listener: () => void) {
  const media = darkQuery()
  media?.addEventListener('change', listener)
  return () => media?.removeEventListener('change', listener)
}

function systemIsDark(): boolean {
  return darkQuery()?.matches ?? false
}

/** Haqiqiy mavzu: "qurilma bo'yicha" tanlansa — qurilmaning sozlamasi */
export function useResolvedTheme(): ResolvedTheme {
  const pref = useThemePref()
  const dark = useSyncExternalStore(subscribeScheme, systemIsDark, () => false)
  if (pref === 'system') return dark ? 'dark' : 'light'
  return pref
}

/** Tanlangan mavzuni <html> ga qo'yadi (ilovaning eng tepasida bir marta chaqiriladi) */
export function useApplyTheme(): void {
  const theme = useResolvedTheme()
  useEffect(() => {
    const root = document.documentElement
    root.dataset.theme = theme
    root.style.colorScheme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', THEME_COLOR[theme])
  }, [theme])
}
