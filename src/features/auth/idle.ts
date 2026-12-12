import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { isInsideApp } from '@/features/app-download/download'
import { isDemoMode } from '@/lib/demo'
import { getSupabaseClient } from '@/lib/supabase'
import type { AppRole } from './types'

/**
 * Faol bo'lmaganda avtomatik chiqish.
 *
 * Kompyuter (masalan, kassadagi) ochiq qolib ketsa, boshqa odam kirib olmasligi uchun:
 * belgilangan vaqt davomida sichqoncha, klaviatura yoki ekranga tegilmasa — tizimdan
 * chiqariladi. Chiqishdan 1 daqiqa oldin ogohlantirish ko'rsatiladi.
 * Bir nechta varaq (tab) ochiq bo'lsa, istalgan birida ishlash hammasini "uyg'oq" saqlaydi.
 *
 * Telefon ilovasida (APK) avtomatik chiqish yo'q: telefon shaxsiy va o'zining ekran qulfi bor.
 * Aks holda ilova orqada bir oz turib qolsa ham, qaytib ochilganda qayta kirish so'ralardi.
 */

/** Bazada sozlama bo'lmasa (yoki o'qib bo'lmasa) — shu qiymatlar */
export const DEFAULT_IDLE_MINUTES = { admin: 15, staff: 60 } as const

/** Ogohlantirish chiqish vaqtidan shuncha oldin ko'rinadi */
export const IDLE_WARNING_MS = 60_000

const ACTIVITY_KEY = 'zapravka.lastActivity'
const IDLE_FLAG_KEY = 'zapravka.idleLogout'
const ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const

export interface IdleSettings {
  adminMinutes: number
  staffMinutes: number
}

function readStoredActivity(): number {
  try {
    const value = Number(localStorage.getItem(ACTIVITY_KEY))
    return Number.isFinite(value) ? value : 0
  } catch {
    return 0
  }
}

function storeActivity(time: number) {
  try {
    localStorage.setItem(ACTIVITY_KEY, String(time))
  } catch {
    // Brauzer xotirasi yopiq (maxfiy rejim) — faqat shu varaq hisobga olinadi
  }
}

/** Avtomatik chiqqanini login sahifasiga bildirish */
export function markIdleLogout() {
  try {
    sessionStorage.setItem(IDLE_FLAG_KEY, '1')
  } catch {
    // ahamiyatsiz
  }
}

/** Login sahifasi: "faol bo'lmaganingiz uchun chiqdingiz" xabarini ko'rsatish kerakmi */
export function readIdleLogoutFlag(): boolean {
  try {
    return sessionStorage.getItem(IDLE_FLAG_KEY) === '1'
  } catch {
    return false
  }
}

/** Xabar ko'rsatilgach — belgini o'chirish (sahifa yangilansa qayta chiqmasin) */
export function clearIdleLogoutFlag() {
  try {
    sessionStorage.removeItem(IDLE_FLAG_KEY)
  } catch {
    // ahamiyatsiz
  }
}

/** Bazadagi xavfsizlik sozlamalari (security_settings). Namuna rejimida serverga so'ralmaydi. */
export function useIdleSettings(enabled: boolean): IdleSettings {
  const demo = import.meta.env.DEV && isDemoMode()
  const query = useQuery({
    queryKey: ['auth', 'idle-settings'],
    queryFn: async (): Promise<IdleSettings | null> => {
      const client = getSupabaseClient()
      if (!client) return null
      const { data, error } = await client
        .from('security_settings')
        .select('admin_idle_minutes, staff_idle_minutes')
        .maybeSingle()
      if (error || !data) return null
      return { adminMinutes: data.admin_idle_minutes, staffMinutes: data.staff_idle_minutes }
    },
    enabled: enabled && !demo,
    staleTime: 10 * 60_000,
    retry: false,
  })
  return (
    query.data ?? {
      adminMinutes: DEFAULT_IDLE_MINUTES.admin,
      staffMinutes: DEFAULT_IDLE_MINUTES.staff,
    }
  )
}

/** Shu rol uchun necha daqiqa (namuna rejimida va telefon ilovasida — o'chiq) */
export function idleMinutesFor(
  role: AppRole,
  settings: IdleSettings,
  insideApp: boolean = isInsideApp(),
): number | null {
  if (import.meta.env.DEV && isDemoMode()) return null
  if (insideApp) return null
  return role === 'admin' ? settings.adminMinutes : settings.staffMinutes
}

/** Qolgan vaqtni hisoblash (sof funksiya — testlarda tekshiriladi) */
export function idleRemainingMs(minutes: number, lastActivity: number, now: number): number {
  return minutes * 60_000 - (now - lastActivity)
}

/**
 * minutes — null bo'lsa o'chiq. Vaqt tugaganda onTimeout bir marta chaqiriladi.
 * Qaytaradi: oxirgi daqiqada — necha soniya qolgani, aks holda null.
 */
export function useIdleTimer(minutes: number | null, onTimeout: () => void): number | null {
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null)
  const lastActivity = useRef(0)
  const lastStored = useRef(0)
  const fired = useRef(false)
  const timeoutRef = useRef(onTimeout)
  useEffect(() => {
    timeoutRef.current = onTimeout
  })

  useEffect(() => {
    if (minutes === null) return
    fired.current = false
    const start = Date.now()
    lastActivity.current = start
    storeActivity(start)

    const onActivity = () => {
      const now = Date.now()
      lastActivity.current = now
      if (now - lastStored.current > 5_000) {
        lastStored.current = now
        storeActivity(now)
      }
    }
    for (const name of ACTIVITY_EVENTS) {
      window.addEventListener(name, onActivity, { passive: true, capture: true })
    }

    const timer = window.setInterval(() => {
      if (fired.current) return
      const last = Math.max(lastActivity.current, readStoredActivity())
      const remaining = idleRemainingMs(minutes, last, Date.now())
      if (remaining <= 0) {
        fired.current = true
        setSecondsLeft(null)
        timeoutRef.current()
      } else if (remaining <= IDLE_WARNING_MS) {
        setSecondsLeft(Math.ceil(remaining / 1000))
      } else {
        setSecondsLeft(null)
      }
    }, 1_000)

    return () => {
      window.clearInterval(timer)
      for (const name of ACTIVITY_EVENTS) {
        window.removeEventListener(name, onActivity, { capture: true })
      }
    }
  }, [minutes])

  return minutes === null ? null : secondsLeft
}
