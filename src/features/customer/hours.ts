import type { Branch, Weekday } from './types'

/**
 * Filial hozir ochiqmi? — Toshkent vaqti bo'yicha (UTC+5, yozgi vaqt yo'q).
 *
 * Qoidalar:
 *  - admin qo'lda "Ochiq" yoki "Yopiq" qo'ygan bo'lsa — shu (masalan, ta'mirlash);
 *  - 24 soat ishlasa — dam olish kunidan boshqa har doim ochiq;
 *  - yopilish vaqti ochilishdan oldin bo'lsa (06:00–02:00) — tun bo'yi ishlaydi:
 *    soat 01:00 da hali "kechagi" ish kuni davom etyapti;
 *  - dam olish kuni — ish kuni boshlanadigan kun (kechasi 00:00–02:00 oldingi kunga tegishli).
 */

export type OpenState =
  | {
      open: true
      reason: 'manual' | '24h' | 'hours'
      /** Bugun (yoki tunda) yopilish vaqti "HH:MM"; 24 soat / qo'lda — null */
      closesAt: string | null
    }
  | {
      open: false
      reason: 'manual' | 'dayOff' | 'hours'
      /** Keyingi ochilish: vaqti va qaysi kun (bugun / ertaga / hafta kuni); noma'lum — null */
      opensAt: string | null
      opensOn: 'today' | 'tomorrow' | Weekday | null
    }

const DAY_MINUTES = 24 * 60
const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000

/** "07:30" yoki "07:30:00" → 450 daqiqa */
export function toMinutes(value: string): number {
  const [hours, minutes] = value.split(':').map(Number)
  return (hours || 0) * 60 + (minutes || 0)
}

/** Ish vaqtini qisqa ko'rinishda: "07:00:00" → "07:00" */
export function shortTime(value: string): string {
  return value.slice(0, 5)
}

/** Toshkentdagi hafta kuni (1 — dushanba ... 7 — yakshanba) va kun boshidan o'tgan daqiqalar */
export function tashkentClock(now: Date): { weekday: Weekday; minutes: number } {
  const shifted = new Date(now.getTime() + TASHKENT_OFFSET_MS)
  const day = shifted.getUTCDay() // 0 — yakshanba
  return {
    weekday: (day === 0 ? 7 : day) as Weekday,
    minutes: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  }
}

function addDays(weekday: Weekday, days: number): Weekday {
  return (((((weekday - 1 + days) % 7) + 7) % 7) + 1) as Weekday
}

type Hours = Pick<Branch, 'statusMode' | 'is24h' | 'opensAt' | 'closesAt' | 'daysOff'>

export function branchOpenState(branch: Hours, now: Date = new Date()): OpenState {
  if (branch.statusMode === 'open') return { open: true, reason: 'manual', closesAt: null }
  if (branch.statusMode === 'closed') {
    return { open: false, reason: 'manual', opensAt: null, opensOn: null }
  }

  const { weekday, minutes } = tashkentClock(now)
  const off = new Set(branch.daysOff)
  const works = (day: Weekday) => !off.has(day)

  /** Bugundan keyingi birinchi ish kuni (1..7 kun ichida) */
  const nextWorkingDay = (): { day: Weekday; inDays: number } | null => {
    for (let inDays = 1; inDays <= 7; inDays += 1) {
      const day = addDays(weekday, inDays)
      if (works(day)) return { day, inDays }
    }
    return null
  }
  const label = (inDays: number, day: Weekday) =>
    inDays === 0 ? 'today' : inDays === 1 ? 'tomorrow' : day

  if (branch.is24h) {
    if (works(weekday)) return { open: true, reason: '24h', closesAt: null }
    const next = nextWorkingDay()
    return {
      open: false,
      reason: 'dayOff',
      opensAt: next ? '00:00' : null,
      opensOn: next ? label(next.inDays, next.day) : null,
    }
  }

  const opens = toMinutes(branch.opensAt)
  const closes = toMinutes(branch.closesAt)
  const overnight = closes <= opens

  if (!overnight) {
    if (works(weekday) && minutes >= opens && minutes < closes) {
      return { open: true, reason: 'hours', closesAt: shortTime(branch.closesAt) }
    }
  } else {
    // Bugun ochilgan va yarim tundan keyin yopiladi
    if (works(weekday) && minutes >= opens) {
      return { open: true, reason: 'hours', closesAt: shortTime(branch.closesAt) }
    }
    // Kecha ochilgan, hali yopilmagan (masalan, soat 01:00, yopilish 02:00)
    if (minutes < closes && works(addDays(weekday, -1))) {
      return { open: true, reason: 'hours', closesAt: shortTime(branch.closesAt) }
    }
  }

  // Yopiq: keyingi ochilish
  const opensAt = shortTime(branch.opensAt)
  if (works(weekday) && minutes < opens) {
    return { open: false, reason: 'hours', opensAt, opensOn: 'today' }
  }
  const next = nextWorkingDay()
  if (!next) return { open: false, reason: 'dayOff', opensAt: null, opensOn: null }
  return {
    open: false,
    reason: works(weekday) ? 'hours' : 'dayOff',
    opensAt,
    opensOn: label(next.inDays, next.day),
  }
}

/** Yopilishga oz qoldimi (60 daqiqadan kam) — ogohlantirish uchun */
export function closesSoon(state: OpenState, now: Date = new Date()): boolean {
  if (!state.open || !state.closesAt) return false
  const { minutes } = tashkentClock(now)
  const closes = toMinutes(state.closesAt)
  const left = (closes - minutes + DAY_MINUTES) % DAY_MINUTES
  return left > 0 && left <= 60
}
