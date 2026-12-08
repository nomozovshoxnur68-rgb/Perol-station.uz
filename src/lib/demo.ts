const DEMO_STORAGE_KEY = 'zapravka.demo'

/**
 * Namuna (demo) rejimi — FAQAT ishlab chiqish serverida (npm run dev) ishlaydi.
 * Yoqish:  http://localhost:5173/?demo=1    O'chirish:  ?demo=0
 * Mijoz ko'rinishi:  ?demo=mijoz  (oddiy foydalanuvchi sifatida kirilgan bo'ladi)
 *
 * Har doim `import.meta.env.DEV && isDemoMode()` ko'rinishida chaqiring:
 * tayyor ilovada (npm run build) DEV = false bo'ladi va demo kodi tashlab yuboriladi.
 */
function demoValue(): string | null {
  const param = new URLSearchParams(window.location.search).get('demo')
  try {
    if (param === '1' || param === 'mijoz') sessionStorage.setItem(DEMO_STORAGE_KEY, param)
    if (param === '0') sessionStorage.removeItem(DEMO_STORAGE_KEY)
    return sessionStorage.getItem(DEMO_STORAGE_KEY)
  } catch {
    return param
  }
}

export function isDemoMode(): boolean {
  const value = demoValue()
  return value === '1' || value === 'mijoz'
}

/** Namuna rejimida mijoz (oddiy foydalanuvchi) sifatida kirilganmi */
export function isCustomerDemo(): boolean {
  return demoValue() === 'mijoz'
}
