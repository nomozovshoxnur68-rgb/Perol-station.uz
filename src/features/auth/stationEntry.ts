/**
 * Shu qurilmada qaysi xodim qaysi zapravkaning STIRini kiritgani ("userId:stationId") va
 * kirish sahifasida o'zi yozilib turadigan oxirgi STIR.
 *
 * Bu faqat ekran uchun belgi: sahifa yangilanganda STIR qayta so'ralmaydi. Zapravkalar
 * ma'lumotini bir-biridan baza ajratadi (xodimning profiles.station_id si va RLS) —
 * bu yozuvni qo'lda o'zgartirish begona zapravkaga yo'l ochmaydi.
 */
const ENTRY_KEY = 'zapravka.station'
const LAST_TAX_ID_KEY = 'zapravka.lastTaxId'

// Brauzer saqlashga ruxsat bermasa ham, sahifa yopilguncha esda turadi
let memoryEntry: string | null = null

export function rememberStation(userId: string, stationId: string): void {
  memoryEntry = `${userId}:${stationId}`
  try {
    localStorage.setItem(ENTRY_KEY, memoryEntry)
  } catch {
    // memoryEntry kifoya
  }
}

export function hasEnteredStation(userId: string, stationId: string): boolean {
  const expected = `${userId}:${stationId}`
  if (memoryEntry === expected) return true
  try {
    return localStorage.getItem(ENTRY_KEY) === expected
  } catch {
    return false
  }
}

export function forgetStation(): void {
  memoryEntry = null
  try {
    localStorage.removeItem(ENTRY_KEY)
  } catch {
    // Saqlash taqiqlangan bo'lsa, o'chiradigan narsa ham yo'q
  }
}

/** Oxirgi marta muvaffaqiyatli kiritilgan STIR (sir emas — hujjatlarda ochiq yoziladi) */
export function readLastTaxId(): string {
  try {
    const value = localStorage.getItem(LAST_TAX_ID_KEY) ?? ''
    return /^[0-9]{9}$/.test(value) ? value : ''
  } catch {
    return ''
  }
}

export function saveLastTaxId(taxId: string): void {
  try {
    localStorage.setItem(LAST_TAX_ID_KEY, taxId)
  } catch {
    // Muhim emas
  }
}

/** Faqat raqamlar, ko'pi bilan 9 ta ("303 456 789" → "303456789") */
export function cleanTaxId(value: string): string {
  return value.replace(/\D/g, '').slice(0, 9)
}
