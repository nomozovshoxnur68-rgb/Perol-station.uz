import type { AppRole } from '@/types/database'

const DEMO_STORAGE_KEY = 'zapravka.demo'

/**
 * Namuna (demo) rejimi — FAQAT ishlab chiqish serverida (npm run dev) ishlaydi.
 * Yoqish:  http://localhost:5173/?demo=1    O'chirish:  ?demo=0
 * Mijoz ko'rinishi:  ?demo=mijoz  (oddiy foydalanuvchi sifatida kirilgan bo'ladi)
 * Xodim ko'rinishi:  ?demo=kassir | ega | menejer | operator | buxgalter
 *   (shu rol bilan kirilgan bo'ladi — menyu, bosh sahifa va ruxsatlar shu rolniki)
 *
 * Har doim `import.meta.env.DEV && isDemoMode()` ko'rinishida chaqiring:
 * tayyor ilovada (npm run build) DEV = false bo'ladi va demo kodi tashlab yuboriladi.
 */
const STAFF_DEMOS: Record<string, AppRole> = {
  '1': 'admin',
  kassir: 'cashier',
  ega: 'owner',
  menejer: 'manager',
  operator: 'operator',
  buxgalter: 'accountant',
}

function demoValue(): string | null {
  const param = new URLSearchParams(window.location.search).get('demo')
  try {
    if (param && (param in STAFF_DEMOS || param === 'mijoz')) {
      sessionStorage.setItem(DEMO_STORAGE_KEY, param)
    }
    if (param === '0') sessionStorage.removeItem(DEMO_STORAGE_KEY)
    return sessionStorage.getItem(DEMO_STORAGE_KEY)
  } catch {
    return param
  }
}

export function isDemoMode(): boolean {
  const value = demoValue()
  return value !== null && (value in STAFF_DEMOS || value === 'mijoz')
}

/** Namuna rejimida mijoz (oddiy foydalanuvchi) sifatida kirilganmi */
export function isCustomerDemo(): boolean {
  return demoValue() === 'mijoz'
}

/** Namuna rejimida qaysi rol bilan kirilgan (mijoz yoki demo o'chiq bo'lsa — admin) */
export function demoRole(): AppRole {
  return STAFF_DEMOS[demoValue() ?? ''] ?? 'admin'
}
