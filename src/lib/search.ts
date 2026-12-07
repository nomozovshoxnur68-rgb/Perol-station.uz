/**
 * Qidiruv uchun matnni "tozalaydi": kichik harf, tutuq belgilari olib tashlanadi.
 * Shunda "yoqilg'i", "yoqilgʻi", "Yoqilg`i" va "yoqilgi" bir xil topiladi.
 */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFC')
    .toLocaleLowerCase()
    .replace(/[ʻʼ'`‘’]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Matn ichida qidiruv so'zi bormi (tozalangan holda) */
export function matchesSearch(text: string, query: string): boolean {
  const needle = normalizeSearch(query)
  return needle === '' || normalizeSearch(text).includes(needle)
}
