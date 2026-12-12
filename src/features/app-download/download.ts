import { useSyncExternalStore } from 'react'

/**
 * Telefon ilovasini (Android APK) yuklab olish — hamma uchun (kirmasdan ham).
 *
 *  - APK sayt bilan birga turadi: public/download/zapravka-manager.apk → /download/zapravka-manager.apk
 *    (vercel.json: yuklab olinadigan fayl sifatida beriladi). Yangi APK yig'ilganda shu fayl
 *    almashtiriladi va APP_VERSION android/app/build.gradle dagi versionName bilan bir xil qilinadi.
 *  - Ilova saytning o'zini ochadi, shuning uchun sayt yangilansa ilova ham o'zi yangilanadi.
 *  - Ilovaning ichida taklif ko'rsatilmaydi: Capacitor o'z belgisini (window.Capacitor) qo'yadi,
 *    yangi APK esa brauzer nomiga APP_USER_AGENT ni qo'shadi (capacitor.config.ts).
 *  - iPhone'da APK ishlamaydi — u yerda saytni "Bosh ekranga qo'shish" yo'li ko'rsatiladi.
 */

export const APP_PAGE_PATH = '/ilova'
export const APP_APK_PATH = '/download/zapravka-manager.apk'
/** android/app/build.gradle → versionName */
export const APP_VERSION = '1.1'
export const APP_USER_AGENT = 'ZapravkaManagerApp'

export type DevicePlatform = 'android' | 'ios' | 'desktop'

interface NavigatorLike {
  userAgent: string
  platform?: string
  maxTouchPoints?: number
}

/** Qaysi qurilmadan kirilgan: Android telefon/planshet, iPhone/iPad yoki kompyuter */
export function detectPlatform(nav: NavigatorLike | undefined = globalThis.navigator): DevicePlatform {
  if (!nav) return 'desktop'
  const ua = nav.userAgent
  if (/android/i.test(ua)) return 'android'
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios'
  // iPadOS 13+ o'zini kompyuter (Macintosh) deb ko'rsatadi — sensorli ekrandan tanib olamiz
  if (/macintosh/i.test(ua) && (nav.maxTouchPoints ?? 0) > 1) return 'ios'
  return 'desktop'
}

interface CapacitorLike {
  isNativePlatform?: () => boolean
}

/** Sayt telefon ilovasining (APK) ichida ochilganmi */
export function isInsideApp(
  win: (Window & { Capacitor?: CapacitorLike }) | undefined = globalThis.window,
): boolean {
  if (!win) return false
  try {
    if (win.Capacitor?.isNativePlatform?.()) return true
  } catch {
    // Capacitor belgisi buzilgan bo'lsa — brauzer nomiga qaraymiz
  }
  return win.navigator?.userAgent.includes(APP_USER_AGENT) ?? false
}

const DISMISS_KEY = 'zapravka.app.dismissed'
/** "Yopish" bosilgach taklif shuncha vaqt ko'rsatilmaydi */
export const DISMISS_FOR = 14 * 24 * 60 * 60 * 1000

const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function readDismissedAt(): number {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) ?? 0)
    return Number.isFinite(at) ? at : 0
  } catch {
    return 0
  }
}

export function offerDismissed(now = Date.now()): boolean {
  const at = readDismissedAt()
  return at > 0 && now - at < DISMISS_FOR
}

export function dismissOffer() {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()))
  } catch {
    // maxfiy oyna — eslab qololmaymiz, faqat shu safar yopiladi
  }
  for (const listener of listeners) listener()
}

/** Pastdagi "Ilovani yuklab oling" taklifi yopilganmi (yopilsa 14 kun chiqmaydi) */
export function useOfferDismissed(): boolean {
  return useSyncExternalStore(subscribe, () => offerDismissed(), () => true)
}

/** Fayl hajmi MB da (bir xona aniqlikda): 7287840 → "7.0" */
export function formatMegabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1)
}

/** APK fayl hajmi — serverdan so'raladi (fayl yuklanmaydi, faqat sarlavhasi) */
export async function fetchApkSize(): Promise<number | null> {
  const response = await fetch(APP_APK_PATH, { method: 'HEAD', cache: 'no-store' })
  if (!response.ok) return null
  const type = response.headers.get('content-type') ?? ''
  // Fayl yo'q bo'lsa server index.html qaytaradi — uni APK deb hisoblamaymiz
  if (type.includes('text/html')) return null
  const length = Number(response.headers.get('content-length'))
  return Number.isFinite(length) && length > 0 ? length : null
}
