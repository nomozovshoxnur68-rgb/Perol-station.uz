/**
 * Xarita bilan ishlash: koordinatalarni o'qish, masofa, xarita havolalari.
 * Hech qanday kalit (API key) kerak emas: xarita — OpenStreetMap, yo'l ko'rsatish —
 * Google Maps / Yandex Xaritalar ilovasida ochiladi.
 */

export interface LatLng {
  lat: number
  lng: number
}

function valid(lat: number, lng: number): LatLng | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null
  if (lat === 0 && lng === 0) return null
  return { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 }
}

const NUMBER = String.raw`(-?\d{1,3}(?:[.,]\d+)?)`

/**
 * Admin yozgan matndan koordinata: "41.311081, 69.240562", Google Maps havolasi
 * ("…/@41.31,69.24,15z", "…!3d41.31!4d69.24", "?q=41.31,69.24") yoki Yandex havolasi
 * ("?ll=69.24,41.31" — Yandex'da avval uzunlik, keyin kenglik).
 */
export function parseCoordinates(input: string): LatLng | null {
  let text = input.trim()
  if (!text) return null
  try {
    text = decodeURIComponent(text)
  } catch {
    // noto'g'ri kodlangan havola — o'zicha o'qiymiz
  }

  const isYandex = /yandex\./i.test(text)
  if (isYandex) {
    const match =
      /[?&](?:pt|ll|whatshere%5Bpoint%5D|whatshere\[point\])=(-?\d+\.\d+),(-?\d+\.\d+)/.exec(text)
    if (match) return valid(Number(match[2]), Number(match[1]))
  }

  const patterns = [
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, // Google: joyning aniq nuqtasi
    /@(-?\d+\.\d+),(-?\d+\.\d+)/, // Google: xarita markazi
    /[?&](?:q|query|ll|destination|center)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/,
  ]
  for (const pattern of patterns) {
    const match = pattern.exec(text)
    if (match) return valid(Number(match[1]), Number(match[2]))
  }

  // Oddiy juftlik: "41.311081, 69.240562" yoki "41,311081 69,240562"
  const plain = new RegExp(String.raw`^${NUMBER}\s*[,;\s]\s*${NUMBER}$`).exec(text)
  if (plain) {
    const lat = Number(plain[1]?.replace(',', '.'))
    const lng = Number(plain[2]?.replace(',', '.'))
    return valid(lat, lng)
  }
  return null
}

/** Ikki nuqta orasidagi masofa (km), Yer sharining egriligi bilan */
export function distanceKm(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Sahifa ichidagi kichik xarita (OpenStreetMap, kalitsiz) */
export function mapEmbedUrl({ lat, lng }: LatLng): string {
  const d = 0.006
  const bbox = [lng - d, lat - d * 0.6, lng + d, lat + d * 0.6].map((value) => value.toFixed(6))
  return `https://www.openstreetmap.org/export/embed.html?bbox=${bbox.join('%2C')}&layer=mapnik&marker=${lat}%2C${lng}`
}

/** Google Maps'da yo'l ko'rsatish */
export function googleDirectionsUrl({ lat, lng }: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
}

/** Yandex Xaritalarda yo'l ko'rsatish (mashinada) */
export function yandexDirectionsUrl({ lat, lng }: LatLng): string {
  return `https://yandex.uz/maps/?rtext=~${lat},${lng}&rtt=auto`
}

/** "1,2 km" / "850 m" */
export function formatDistance(km: number, language: 'uz' | 'ru'): string {
  if (km < 1)
    return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} ${language === 'ru' ? 'м' : 'm'}`
  const value = km < 10 ? km.toFixed(1).replace('.', ',') : String(Math.round(km))
  return `${value} ${language === 'ru' ? 'км' : 'km'}`
}
