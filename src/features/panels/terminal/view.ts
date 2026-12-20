import { addDays, dateFromKey, isDateKey, monthStartKey, toDateKey } from '@/lib/dates'
import type { Span } from '../queries'
import { isTerminalKind, type TerminalKind } from '../types'

/**
 * Terminal panelida nima ochiqligi manzil (URL) da turadi: karta × davr (yoki kun) × bo'lim.
 * Shunda boshqa panellar kerakli kun va kartani to'g'ridan-to'g'ri ochadi, brauzerning "orqaga"
 * tugmasi esa kundan ro'yxatga qaytaradi.
 *   /terminal?karta=humo&kun=2026-12-05&bolim=bank
 */

export type Section = 'days' | 'entry' | 'receipts' | 'bank'
const SECTIONS: Record<Section, string> = {
  days: 'kunlar',
  entry: 'kiritish',
  receipts: 'cheklar',
  bank: 'bank',
}

export type Period = 'month' | 'week' | 'last30' | 'previous' | 'custom'
const PERIODS: Record<Period, string> = {
  month: 'oy',
  week: 'hafta',
  last30: '30kun',
  previous: 'otgan-oy',
  custom: 'oraliq',
}

/** Bazadagi chegara: 92 kun */
export const MAX_SPAN_DAYS = 92

export interface TerminalView {
  kind: TerminalKind | null
  section: Section
  period: Period
  /** Bitta kun tanlangan bo'lsa — davr emas, shu kun */
  day: string | null
  span: Span
}

function byValue<K extends string>(map: Record<K, string>, value: string | null): K | null {
  return (Object.keys(map) as K[]).find((key) => map[key] === value) ?? null
}

export function periodSpan(period: Exclude<Period, 'custom'>, today: string): Span {
  const now = dateFromKey(today)
  switch (period) {
    case 'week':
      return { from: toDateKey(addDays(now, -6)), to: today }
    case 'last30':
      return { from: toDateKey(addDays(now, -29)), to: today }
    case 'previous':
      return {
        from: monthStartKey(now, 1),
        to: toDateKey(addDays(dateFromKey(monthStartKey(now)), -1)),
      }
    default:
      return { from: monthStartKey(now), to: today }
  }
}

/** Qo'lda tanlangan oraliq: teskari bo'lsa almashtiriladi, bugundan va 92 kundan oshmaydi */
function customSpan(from: string | null, to: string | null, today: string): Span {
  const valid = (value: string | null) =>
    value && isDateKey(value) && value <= today ? value : null
  const a = valid(from) ?? valid(to) ?? today
  const b = valid(to) ?? today
  const [first, last] = a <= b ? [a, b] : [b, a]
  const earliest = toDateKey(addDays(dateFromKey(last), -MAX_SPAN_DAYS))
  return { from: first < earliest ? earliest : first, to: last }
}

/** seesAll — butun shoxobchani ko'radimi: kunma-kun hisob faqat ularga ochiq */
export function readView(params: URLSearchParams, today: string, seesAll: boolean): TerminalView {
  const kind = params.get('karta')
  const asked = byValue(SECTIONS, params.get('bolim'))
  const section: Section =
    asked && (asked !== 'days' || seesAll) ? asked : seesAll ? 'days' : 'entry'
  const period = byValue(PERIODS, params.get('davr')) ?? 'month'
  const picked = params.get('kun')
  // To'lov doim aniq bir kunga kiritiladi
  const day =
    picked && isDateKey(picked) && picked <= today ? picked : section === 'entry' ? today : null
  return {
    kind: isTerminalKind(kind) ? kind : null,
    section,
    period,
    day,
    span: day
      ? { from: day, to: day }
      : period === 'custom'
        ? customSpan(params.get('dan'), params.get('gacha'), today)
        : periodSpan(period, today),
  }
}

export interface ViewPatch {
  kind?: TerminalKind | null
  section?: Section
  period?: Period
  day?: string | null
  span?: Span
}

/** Manzilga faqat o'zgargani yoziladi; boshqa parametrlar joyida qoladi */
export function writeView(current: URLSearchParams, patch: ViewPatch): URLSearchParams {
  const next = new URLSearchParams(current)
  const put = (key: string, value: string | null) => {
    if (value === null) next.delete(key)
    else next.set(key, value)
  }
  if (patch.kind !== undefined) put('karta', patch.kind)
  if (patch.section !== undefined) put('bolim', SECTIONS[patch.section])
  if (patch.period !== undefined) {
    put('davr', patch.period === 'month' ? null : PERIODS[patch.period])
    // Davr tanlansa — kun yopiladi
    next.delete('kun')
    if (patch.period !== 'custom') {
      next.delete('dan')
      next.delete('gacha')
    }
  }
  if (patch.span !== undefined) {
    put('dan', patch.span.from)
    put('gacha', patch.span.to)
  }
  if (patch.day !== undefined) put('kun', patch.day)
  return next
}

/** Boshqa paneldan Terminalning aniq kuni (va kartasi) ga havola */
export function terminalLink(day: string | null, kind: TerminalKind | null = null): string {
  const query = writeView(new URLSearchParams(), { day, kind }).toString()
  return query ? `/terminal?${query}` : '/terminal'
}
