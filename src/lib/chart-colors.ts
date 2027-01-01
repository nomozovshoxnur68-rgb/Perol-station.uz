/**
 * Grafik ranglari (globals.css dagi --color-series-* bilan bir xil).
 * SVG grafiklarga (Recharts) aniq hex qiymat berish uchun shu yerda ham saqlanadi.
 *
 * Qoida: toifalarga rang doim shu tartibda beriladi (1, 2, 3 ...) va
 * filtrlanganda qayta bo'yalmaydi — rang toifaning o'ziga bog'langan.
 */
export const SERIES_COLORS = [
  '#338ced', // 1 ko'k
  '#e76624', // 2 to'q sariq
  '#00a888', // 3 moviy-yashil
  '#d28e05', // 4 sariq
  '#e24d8b', // 5 pushti
  '#0aac23', // 6 yashil
  '#9887ef', // 7 binafsha
  '#eb6263', // 8 qizil
] as const

/** 1..8 oralig'idagi slot raqami bo'yicha rang (noto'g'ri qiymatda 1-rang) */
export function seriesColor(slot: number): string {
  const index = Number.isInteger(slot) && slot >= 1 && slot <= SERIES_COLORS.length ? slot - 1 : 0
  return SERIES_COLORS[index]
}

/**
 * Grafik "ramka" ranglari (o'q yozuvlari, to'r chiziqlari).
 * CSS o'zgaruvchilari — yorug' va qorong'i mavzuda o'zi almashadi (globals.css).
 */
export const CHART_CHROME = {
  grid: 'var(--color-line)', // xira to'r
  axisText: 'var(--color-ink-muted)',
  cursor: 'var(--color-ink-faint)',
  surface: 'var(--color-card)', // nuqta atrofidagi halqa — karta foni rangida
  hover: 'color-mix(in srgb, var(--color-brand) 7%, transparent)', // ustun ustiga kelgandagi fon
} as const

/**
 * Kirim va chiqim ranglari (yashil va to'q sariq).
 * Ro'yxatda yonma-yon turgan 2- va 3-rang: rang ko'rlik (CVD) tekshiruvidan juft bo'lib o'tgan.
 */
export const FLOW_COLORS = {
  income: SERIES_COLORS[2],
  expense: SERIES_COLORS[1],
} as const

/**
 * To'lov turlari ranglari: naqd, terminal, o'tkazma, nasiya — hamma grafikda bir xil.
 * Shu tartibda yonma-yon turganda rang ko'rlik (CVD) tekshiruvidan o'tgan.
 */
export const PAY_COLORS = {
  cash: SERIES_COLORS[2],
  card: SERIES_COLORS[0],
  transfer: SERIES_COLORS[3],
  credit: SERIES_COLORS[6],
} as const
