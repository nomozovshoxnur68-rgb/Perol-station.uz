import { addDays, dateFromKey, fromTashkentInputValue, isDateKey, toDateKey } from '@/lib/dates'
import type { Activity, Employee, PlanItem, Post, Shift, ShiftTemplate } from './types'

/** Jamoa hisob-kitoblari (sof funksiyalar — testlanadi). Sanalar "2026-12-19" ko'rinishida. */

/** Ikki sana orasidagi to'liq yil va oylar */
export function spanBetween(from: string, to: string): { years: number; months: number } {
  const [y1 = 0, m1 = 1, d1 = 1] = from.split('-').map(Number)
  const [y2 = 0, m2 = 1, d2 = 1] = to.split('-').map(Number)
  // 31-yanvarda kirgan odam 28-fevralda "1 oy" bo'ladi: oyning oxirgi kuni — to'liq oy
  const lastDay = new Date(Date.UTC(y2, m2, 0)).getUTCDate()
  const months = (y2 - y1) * 12 + (m2 - m1) - (d2 < d1 && d2 !== lastDay ? 1 : 0)
  const whole = Math.max(0, months)
  return { years: Math.floor(whole / 12), months: whole % 12 }
}

export function ageOn(birthDate: string, today: string): number {
  const [y1 = 0, m1 = 1, d1 = 1] = birthDate.split('-').map(Number)
  const [y2 = 0, m2 = 1, d2 = 1] = today.split('-').map(Number)
  return y2 - y1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0)
}

export function daysBetween(from: string, to: string): number {
  return Math.round((dateFromKey(to).getTime() - dateFromKey(from).getTime()) / 86_400_000)
}

/** Tug'ilgan kungacha necha kun (0 — bugun) */
export function daysToBirthday(birthDate: string, today: string): number {
  const monthDay = birthDate.slice(5)
  const year = Number(today.slice(0, 4))
  const on = (value: number) => {
    const key = `${value}-${monthDay}`
    // 29-fevral oddiy yilda — 1-mart
    return isDateKey(key) ? key : `${value}-03-01`
  }
  const next = on(year) >= today ? on(year) : on(year + 1)
  return daysBetween(today, next)
}

export type EmployeeWarning =
  | { code: 'docMissing' }
  | { code: 'docExpired'; days: number }
  | { code: 'docExpiring'; days: number }
  | { code: 'birthday'; days: number }
  | { code: 'phoneMissing' }

/** Kartada ko'rsatiladigan eslatmalar. Hujjatni ko'rishga ruxsat bo'lmasa, hujjat haqida yozilmaydi */
export function employeeWarnings(
  employee: Employee,
  today: string,
  seesDocs: boolean,
): EmployeeWarning[] {
  if (!employee.isActive) return []
  const list: EmployeeWarning[] = []
  const { personal } = employee
  if (seesDocs) {
    if (!personal?.docNumber) list.push({ code: 'docMissing' })
    else if (personal.docExpiresOn) {
      const days = daysBetween(today, personal.docExpiresOn)
      if (days < 0) list.push({ code: 'docExpired', days: -days })
      else if (days <= 30) list.push({ code: 'docExpiring', days })
    }
  }
  if (personal?.birthDate) {
    const days = daysToBirthday(personal.birthDate, today)
    if (days <= 7) list.push({ code: 'birthday', days })
  }
  if (!employee.phone) list.push({ code: 'phoneMissing' })
  return list
}

// ── Smena jadvali ───────────────────────────────────────────────────────────

/** Smena turi shu kuni qachon boshlanadi va tugaydi (tungi smena ertasiga tugaydi) */
export function templateSpan(
  day: string,
  template: Pick<ShiftTemplate, 'startsAt' | 'endsAt'>,
): { start: string; end: string } {
  const endDay = template.endsAt > template.startsAt ? day : toDateKey(addDays(dateFromKey(day), 1))
  const at = (key: string, time: string) => {
    const date = fromTashkentInputValue(`${key}T${time}`)
    if (!date) throw new Error(`Noto'g'ri vaqt: ${key}T${time}`)
    return date.toISOString()
  }
  return { start: at(day, template.startsAt), end: at(endDay, template.endsAt) }
}

export function dayKeys(from: string, count: number): string[] {
  const start = dateFromKey(from)
  return Array.from({ length: count }, (_, index) => toDateKey(addDays(start, index)))
}

export type PlanPattern =
  /** Hafta kunlari: 1 — dushanba … 7 — yakshanba */
  | { mode: 'weekdays'; days: readonly number[] }
  /** on kun ishlaydi, off kun dam oladi; stagger — odamlar navbatma-navbat */
  | { mode: 'rotation'; on: number; off: number; stagger: boolean }

const isoWeekday = (key: string) => {
  const day = dateFromKey(key).getUTCDay()
  return day === 0 ? 7 : day
}

/** Tanlangan odamlar uchun oraliqdagi hamma smenalar */
export function buildPlan(input: {
  employees: readonly string[]
  template: ShiftTemplate
  post: Post | null
  from: string
  to: string
  pattern: PlanPattern
}): PlanItem[] {
  const count = daysBetween(input.from, input.to) + 1
  if (count < 1) return []
  const days = dayKeys(input.from, count)
  const { pattern } = input
  return input.employees.flatMap((employeeId, person) =>
    days
      .filter((day, index) => {
        if (pattern.mode === 'weekdays') return pattern.days.includes(isoWeekday(day))
        const cycle = pattern.on + pattern.off
        const shift = pattern.stagger ? person * pattern.on : 0
        // Ikkinchi odam birinchisi dam olayotganda boshlaydi
        return (((index - shift) % cycle) + cycle) % cycle < pattern.on
      })
      .map((day) => ({
        employeeId,
        templateId: input.template.id,
        post: input.post,
        ...templateSpan(day, input.template),
      })),
  )
}

/** O'tgan haftaning jadvalini shu haftaga ko'chirish (bekor qilinganlarsiz) */
export function copyWeek(shifts: readonly Shift[], days = 7): PlanItem[] {
  const move = (iso: string) => new Date(new Date(iso).getTime() + days * 86_400_000).toISOString()
  return shifts.flatMap((shift) =>
    shift.state === 'cancelled' || !shift.scheduledStart || !shift.scheduledEnd
      ? []
      : [
          {
            employeeId: shift.employeeId,
            templateId: shift.templateId,
            post: shift.post,
            start: move(shift.scheduledStart),
            end: move(shift.scheduledEnd),
          },
        ],
  )
}

/** Smena qaysi kunga tegishli (jadvalda qaysi ustunda turadi) */
export function shiftDay(shift: Pick<Shift, 'scheduledStart' | 'openedAt'>): string | null {
  const at = shift.scheduledStart ?? shift.openedAt
  return at ? toDateKey(new Date(at)) : null
}

/** Ish jurnali: ish turi bo'yicha daqiqalar, kattasi birinchi */
export function sumActivities(
  logs: readonly { activity: Activity; startedAt: string; endedAt: string }[],
): { activity: Activity; minutes: number; count: number }[] {
  const map = new Map<Activity, { minutes: number; count: number }>()
  for (const log of logs) {
    const entry = map.get(log.activity) ?? { minutes: 0, count: 0 }
    entry.minutes += (new Date(log.endedAt).getTime() - new Date(log.startedAt).getTime()) / 60_000
    entry.count += 1
    map.set(log.activity, entry)
  }
  return [...map.entries()]
    .map(([activity, entry]) => ({
      activity,
      count: entry.count,
      minutes: Math.round(entry.minutes),
    }))
    .sort((a, b) => b.minutes - a.minutes || b.count - a.count)
}

/** "+998 90 123 45 67" ko'rinishiga keltiradi; boshqa shakldagi raqam o'zgarmaydi */
export function formatPhone(value: string): string {
  const digits = value.replace(/\D/g, '')
  const local = digits.length === 9 ? `998${digits}` : digits
  const match = /^998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(local)
  return match ? `+998 ${match[1]} ${match[2]} ${match[3]} ${match[4]}` : value.trim()
}

/** Hujjat raqami: "ad 1234567" → "AD1234567" */
export function cleanDocNumber(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

/** JSHSHIR ichida tug'ilgan sana bor: 1-raqam — asr va jins, keyin KKOOYY. Noto'g'ri bo'lsa — null */
export function birthDateFromPinfl(pinfl: string): string | null {
  const match = /^([3-6])(\d{2})(\d{2})(\d{2})\d{7}$/.exec(pinfl)
  if (!match) return null
  const [, century, day, month, year] = match
  const key = `${Number(century) <= 4 ? '19' : '20'}${year}-${month}-${day}`
  return isDateKey(key) ? key : null
}

/** Kelish-ketish vaqtini tuzatish mumkinmi: boshlangan, kelmagan yoki kechikayotgan smena */
export const canFixTimes = (shift: Pick<Shift, 'openedAt' | 'state'>) =>
  shift.openedAt !== null || shift.state === 'absent' || shift.state === 'late'

/** Tanaffus daqiqalari: hozir tanaffusda bo'lsa — boshlangandan beri o'tgani ham qo'shiladi */
export function breakNow(shift: Pick<Shift, 'breakMinutes' | 'breakStartedAt'>, now: Date) {
  if (!shift.breakStartedAt) return shift.breakMinutes
  return (
    shift.breakMinutes + Math.max(0, (now.getTime() - Date.parse(shift.breakStartedAt)) / 60_000)
  )
}
