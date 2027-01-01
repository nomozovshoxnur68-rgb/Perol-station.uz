import type { Language } from './language'

/**
 * Zapravka Toshkent vaqti bilan ishlaydi (UTC+5, yozgi vaqtga o'tish yo'q).
 *
 * Bazada vaqtlar UTC da saqlanadi. "Bugun" yoki "shu oy" kabi davrlarni
 * hisoblashda kompyuterning soat mintaqasiga emas, doim Toshkent vaqtiga
 * tayanamiz — aks holda kecha 23:30 dagi sotuv "bugun"ga tushib qolishi mumkin.
 */
export const STATION_TIME_ZONE = 'Asia/Tashkent'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
const TASHKENT_OFFSET_MS = 5 * HOUR_MS

/** Sanani Toshkent vaqtiga "suradi"; natijani faqat getUTC*() bilan o'qish kerak */
function shiftToTashkent(date: Date): Date {
  return new Date(date.getTime() + TASHKENT_OFFSET_MS)
}

export interface DateParts {
  year: number
  month: number // 1..12
  day: number // 1..31
  weekday: number // 0 = yakshanba, 6 = shanba
}

/** Berilgan vaqt Toshkentda qaysi kun ekanini qaytaradi */
export function getTashkentDateParts(date: Date): DateParts {
  const shifted = shiftToTashkent(date)
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    weekday: shifted.getUTCDay(),
  }
}

/** "2026-12-06" ko'rinishidagi kalit (Toshkent bo'yicha) */
export function toDateKey(date: Date): string {
  const { year, month, day } = getTashkentDateParts(date)
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export interface TimeRange {
  /** Boshlanishi (shu vaqt ham kiradi), UTC ISO formatda */
  start: string
  /** Tugashi (shu vaqt kirmaydi), UTC ISO formatda */
  end: string
}

/**
 * Toshkent bo'yicha bir kunlik oraliq — bazadan "bugungi" yozuvlarni olish uchun:
 *   created_at >= start AND created_at < end
 */
export function getTashkentDayRange(date: Date = new Date()): TimeRange {
  const { year, month, day } = getTashkentDateParts(date)
  const startMs = Date.UTC(year, month - 1, day) - TASHKENT_OFFSET_MS
  return {
    start: new Date(startMs).toISOString(),
    end: new Date(startMs + DAY_MS).toISOString(),
  }
}

/** Toshkent bo'yicha bir oylik oraliq */
export function getTashkentMonthRange(date: Date = new Date()): TimeRange {
  const { year, month } = getTashkentDateParts(date)
  return {
    start: new Date(Date.UTC(year, month - 1, 1) - TASHKENT_OFFSET_MS).toISOString(),
    end: new Date(Date.UTC(year, month, 1) - TASHKENT_OFFSET_MS).toISOString(),
  }
}

// Oy va hafta kunlari nomlari. Brauzerlarning o'zbek tili qo'llovi har xil
// bo'lgani uchun nomlarni o'zimiz saqlaymiz — natija hamma qurilmada bir xil.
const MONTHS: Record<Language, readonly string[]> = {
  uz: [
    'yanvar',
    'fevral',
    'mart',
    'aprel',
    'may',
    'iyun',
    'iyul',
    'avgust',
    'sentabr',
    'oktabr',
    'noyabr',
    'dekabr',
  ],
  ru: [
    'января',
    'февраля',
    'марта',
    'апреля',
    'мая',
    'июня',
    'июля',
    'августа',
    'сентября',
    'октября',
    'ноября',
    'декабря',
  ],
}

const WEEKDAYS: Record<Language, readonly string[]> = {
  uz: ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'],
  ru: ['Воскресенье', 'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота'],
}

/** "6-dekabr, 2026" (uz) yoki "6 декабря 2026" (ru) */
export function formatLongDate(date: Date, language: Language): string {
  const { year, month, day } = getTashkentDateParts(date)
  const monthName = MONTHS[language][month - 1]
  return language === 'uz' ? `${day}-${monthName}, ${year}` : `${day} ${monthName} ${year}`
}

/** Hafta kuni nomi: "Yakshanba" / "Воскресенье" */
export function formatWeekday(date: Date, language: Language): string {
  return WEEKDAYS[language][getTashkentDateParts(date).weekday]
}

/** Soat va daqiqa: "09:57" (Toshkent vaqti) */
export function formatTime(date: Date): string {
  const shifted = shiftToTashkent(date)
  const hours = String(shifted.getUTCHours()).padStart(2, '0')
  const minutes = String(shifted.getUTCMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

// ── Grafik o'qlari uchun qisqa nomlar ─────────────────────────────────────

const SHORT_WEEKDAYS: Record<Language, readonly string[]> = {
  uz: ['Yak', 'Dush', 'Sesh', 'Chor', 'Pays', 'Jum', 'Shan'],
  ru: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'],
}

const SHORT_MONTHS: Record<Language, readonly string[]> = {
  uz: ['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyun', 'Iyul', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'],
  ru: ['Янв', 'Фев', 'Мар', 'Апр', 'Май', 'Июн', 'Июл', 'Авг', 'Сен', 'Окт', 'Ноя', 'Дек'],
}

/** Qisqa hafta kuni: "Dush" / "Пн" */
export function formatShortWeekday(date: Date, language: Language): string {
  return SHORT_WEEKDAYS[language][getTashkentDateParts(date).weekday]
}

/** Qisqa oy nomi: "Dek" / "Дек" */
export function formatShortMonth(date: Date, language: Language): string {
  return SHORT_MONTHS[language][getTashkentDateParts(date).month - 1]
}

/** Kun va qisqa oy: "6-dek" / "6 дек" */
export function formatDayMonth(date: Date, language: Language): string {
  const { day } = getTashkentDateParts(date)
  const month = formatShortMonth(date, language).toLowerCase()
  return language === 'uz' ? `${day}-${month}` : `${day} ${month}`
}

// ── Sana kalitlari ("2026-12-06") bilan ishlash ──────────────────────────

/** "2026-12-06" kalitidan sana (Toshkentda kun o'rtasi — chegaradan uzoq) */
export function dateFromKey(key: string): Date {
  return new Date(`${key}T07:00:00Z`) // 07:00 UTC = 12:00 Toshkent
}

/** Kun qo'shish/ayirish (Toshkentda yozgi vaqt yo'q, kun doim 24 soat) */
export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS)
}

/** Hafta boshi (dushanba) kaliti */
export function weekStartKey(date: Date): string {
  const daysSinceMonday = (getTashkentDateParts(date).weekday + 6) % 7
  return toDateKey(addDays(date, -daysSinceMonday))
}

/** Oy boshi kaliti: "2026-12-01". monthsAgo=1 — o'tgan oy */
export function monthStartKey(date: Date, monthsAgo = 0): string {
  const { year, month } = getTashkentDateParts(date)
  const index = year * 12 + (month - 1) - monthsAgo
  const targetYear = Math.floor(index / 12)
  const targetMonth = (index % 12) + 1
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-01`
}

/** "2026-12-06" ko'rinishidagi kalitmi (va shunday sana mavjudmi) */
export function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  return toDateKey(dateFromKey(value)) === value
}

/** Oxirgi `days` kun (bugun ham kiradi), Toshkent bo'yicha */
export function getTashkentLastDaysRange(days: number, date: Date = new Date()): TimeRange {
  return {
    start: getTashkentDayRange(addDays(date, -(days - 1))).start,
    end: getTashkentDayRange(date).end,
  }
}

// ── Forma maydonlari (<input type="datetime-local">) ─────────────────────

/** Vaqtni forma maydoni uchun yozadi (Toshkent vaqti): "2026-12-07T14:30" */
export function toTashkentInputValue(date: Date): string {
  return shiftToTashkent(date).toISOString().slice(0, 16)
}

/**
 * Forma maydonidagi "2026-12-07T14:30" (Toshkent vaqti) ni Date ga aylantiradi.
 * Noto'g'ri yoki mavjud bo'lmagan sana (masalan, 31-fevral) bo'lsa — null.
 */
export function fromTashkentInputValue(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value.trim())
  if (!match) return null
  const [, year, month, day, hours, minutes] = match
  const date = new Date(
    Date.UTC(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes)) -
      TASHKENT_OFFSET_MS,
  )
  return toTashkentInputValue(date) === match[0] ? date : null
}

/** Sana va vaqt: "7-dek, 14:30"; boshqa yil bo'lsa — "7-dek 2025, 14:30" */
export function formatDateTime(date: Date, language: Language, now: Date = new Date()): string {
  const { year } = getTashkentDateParts(date)
  const sameYear = year === getTashkentDateParts(now).year
  return `${formatDayMonth(date, language)}${sameYear ? '' : ` ${year}`}, ${formatTime(date)}`
}

/**
 * Uzun oraliqni ketma-ket bo'laklarga ajratadi: baza bitta so'rovda cheklangan kun qaytaradi
 * (masalan, daily_finance — 400 kun), ortig'i esa jimgina tushib qolardi.
 */
export function splitSpan(from: string, to: string, size: number): { from: string; to: string }[] {
  const parts: { from: string; to: string }[] = []
  for (let start = from; start <= to;) {
    const end = toDateKey(addDays(dateFromKey(start), size - 1))
    parts.push({ from: start, to: end < to ? end : to })
    start = toDateKey(addDays(dateFromKey(end), 1))
  }
  return parts
}
