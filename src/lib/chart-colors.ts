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

/** Grafik "ramka" ranglari (o'q yozuvlari, to'r chiziqlari) */
export const CHART_CHROME = {
  grid: 'rgba(96, 140, 255, 0.12)', // shisha panel ustida xira to'r
  axisText: '#93a3cc', // --color-ink-muted
  cursor: '#61709b', // --color-ink-faint
  surface: '#0a1431', // --color-panel
  hover: 'rgba(96, 140, 255, 0.07)', // ustun ustiga kelgandagi fon
} as const

/**
 * Kirim va chiqim ranglari (ko'k va pushti-binafsha).
 * To'q fonda rang ko'rlik (CVD) tekshiruvidan o'tgan: ko'k ↔ binafsha juftligi o'tmadi,
 * shuning uchun chiqim uchun pushti-binafsha (series-5) tanlangan.
 */
export const FLOW_COLORS = {
  income: SERIES_COLORS[0],
  expense: SERIES_COLORS[4],
} as const
