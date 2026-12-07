const DEMO_STORAGE_KEY = 'zapravka.demo'

/**
 * Namuna (demo) rejimi — FAQAT ishlab chiqish serverida (npm run dev) ishlaydi.
 * Yoqish:  http://localhost:5173/?demo=1    O'chirish:  ?demo=0
 *
 * Har doim `import.meta.env.DEV && isDemoMode()` ko'rinishida chaqiring:
 * tayyor ilovada (npm run build) DEV = false bo'ladi va demo kodi tashlab yuboriladi.
 */
export function isDemoMode(): boolean {
  const param = new URLSearchParams(window.location.search).get('demo')
  try {
    if (param === '1') sessionStorage.setItem(DEMO_STORAGE_KEY, '1')
    if (param === '0') sessionStorage.removeItem(DEMO_STORAGE_KEY)
    return sessionStorage.getItem(DEMO_STORAGE_KEY) === '1'
  } catch {
    return param === '1'
  }
}
