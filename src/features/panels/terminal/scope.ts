import { formatNumber, type FuelUnit } from '@/lib/format'
import { TERMINAL_KINDS, type TerminalKind } from '../types'
import type { BankLine } from './banks'
import { dayNet, FLOW_TOLERANCE, toVolume, type FlowDay, type KindSum } from './flow'

/**
 * Terminal panelidagi hamma raqam shu yerda hisoblanadi: «Umumiy» yoki bitta karta turi bo'yicha.
 *
 * Ikki xil summa bor va ular aralashmaydi:
 *   entered — kassaga kiritilgan pul. Boshqa panellar (Kunlik sotuv, Naqd pul, Rahbar paneli)
 *             aynan shuni hisoblaydi;
 *   bank    — bank ko'chirmasidagi to'lovlar. Faqat tekshirish uchun.
 */

/** null — hamma kartalar birga («Umumiy») */
export type Scope = TerminalKind | null

/**
 * match — bankka mos; gap — summasi farqli; kinds — jami mos, lekin karta turlari chalkashgan;
 * missing — kiritilgan, shu kungi bank faylida bu karta yo'q; notEntered — bankda bor, kassaga
 * kiritilmagan; noBank — shu kunga bank fayli umuman yuklanmagan
 */
export type ScopeState = 'match' | 'gap' | 'kinds' | 'missing' | 'notEntered' | 'noBank'

/** Tekshirish kerak bo'lgan holatlar */
export const PROBLEM_STATES: readonly ScopeState[] = ['gap', 'kinds', 'missing', 'notEntered']
export const isProblem = (state: ScopeState): boolean => PROBLEM_STATES.includes(state)

export interface ScopeDay {
  day: string
  entered: number | null
  enteredCount: number
  bank: number | null
  bankCount: number
  /** Bankdagi − kiritilgan; null — solishtirib bo'lmaydi */
  diff: number | null
  state: ScopeState
  /** Taxminiy hajm (litr, m³) — shu kungi narx bo'yicha */
  volume: number | null
}

const differs = (a: number, b: number) => Math.abs(a - b) >= FLOW_TOLERANCE
const hasBankFile = (day: FlowDay) => day.count > 0 || day.refunds > 0

const netOf = (list: readonly KindSum[], kind: TerminalKind): KindSum | undefined =>
  list.find((item) => item.kind === kind)

/** Bitta karta turining bankdagi va kiritilgan summasi boshqacha bo'lgan turlar */
export function wrongKinds(day: FlowDay): TerminalKind[] {
  if (!hasBankFile(day) || day.entered === null) return []
  return TERMINAL_KINDS.filter((kind) =>
    differs(netOf(day.kinds, kind)?.net ?? 0, netOf(day.enteredKinds, kind)?.net ?? 0),
  )
}

/** Kunning shu ko'rinishdagi hisobi; null — bu karta o'sha kuni umuman ishlatilmagan */
export function scopeDay(day: FlowDay, scope: Scope): ScopeDay | null {
  const file = hasBankFile(day)
  const bankKind = scope ? netOf(day.kinds, scope) : undefined
  const enteredKind = scope ? netOf(day.enteredKinds, scope) : undefined
  const bank = scope ? (bankKind?.net ?? null) : file ? dayNet(day) : null
  const entered = scope ? (enteredKind?.net ?? null) : day.entered
  if (bank === null && entered === null) return null

  const state: ScopeState =
    bank === null
      ? file
        ? 'missing'
        : 'noBank'
      : entered === null
        ? 'notEntered'
        : differs(bank, entered)
          ? 'gap'
          : scope === null && wrongKinds(day).length > 0
            ? 'kinds'
            : 'match'
  return {
    day: day.day,
    entered,
    enteredCount: scope ? (enteredKind?.count ?? 0) : day.enteredCount,
    bank,
    bankCount: scope ? (bankKind?.count ?? 0) : day.count,
    diff: state === 'noBank' ? null : (bank ?? 0) - (entered ?? 0),
    state,
    volume: toVolume(entered ?? bank ?? 0, day.fuel),
  }
}

export function scopeDays(days: readonly FlowDay[], scope: Scope): ScopeDay[] {
  return days.flatMap((day) => scopeDay(day, scope) ?? [])
}

/** Ko'rsatiladigan summa: kiritilgan bo'lsa — o'sha, bo'lmasa bankdagi */
export const shownAmount = (day: ScopeDay): number => day.entered ?? day.bank ?? 0

export interface ScopeTotals {
  /** Kassaga kiritilgan (boshqa panellarda ham shu summa) */
  entered: number
  /** Bank ko'chirmasida */
  bank: number
  /** Bankdagi − kiritilgan, faqat bank fayli bor kunlar bo'yicha */
  diff: number
  /** To'lovlar soni: bank fayli bor kunlarda — bankdagi, yo'q kunlarda — kiritilgani */
  count: number
  /** O'rtacha to'lov — faqat bankdagi to'lovlar bo'yicha */
  average: number | null
  volume: number | null
  days: number
  /** Tekshirish kerak bo'lgan kunlar */
  problems: number
  /** Bank fayli yuklanmagan kunlar */
  noBank: number
  /** Solishtirilgan kun bormi */
  compared: boolean
}

export function scopeTotals(days: readonly ScopeDay[]): ScopeTotals {
  const sum = (pick: (day: ScopeDay) => number) => days.reduce((all, day) => all + pick(day), 0)
  const bank = sum((day) => day.bank ?? 0)
  const bankCount = sum((day) => day.bankCount)
  const noBank = days.filter((day) => day.state === 'noBank').length
  return {
    entered: sum((day) => day.entered ?? 0),
    bank,
    diff: sum((day) => day.diff ?? 0),
    count: sum((day) => day.bankCount || day.enteredCount),
    average: bankCount > 0 ? bank / bankCount : null,
    // Bitta kunning hajmi noma'lum bo'lsa ham, jami noto'g'ri chiqardi
    volume:
      days.length > 0 && days.every((day) => day.volume !== null)
        ? sum((day) => day.volume ?? 0)
        : null,
    days: days.length,
    problems: days.filter((day) => isProblem(day.state)).length,
    noBank,
    compared: days.length > noBank,
  }
}

/**
 * Terminalga kiritilgan pul boshqa paneldagi karta tushumi bilan kun-ma-kun tengmi. Qaytaradi:
 * teng bo'lmagan kunlar va farqi (u yerda − bu yerda).
 */
export function compareDays(
  days: readonly Pick<FlowDay, 'day' | 'entered'>[],
  other: readonly { day: string; terminalNet: number }[],
): { day: string; diff: number }[] {
  const here = new Map(days.map((day) => [day.day, day.entered ?? 0]))
  const there = new Map(other.map((day) => [day.day, day.terminalNet]))
  return [...new Set([...here.keys(), ...there.keys()])]
    .sort()
    .map((day) => ({ day, diff: (there.get(day) ?? 0) - (here.get(day) ?? 0) }))
    .filter((item) => Math.abs(item.diff) >= 1)
}

/** Kunlardagi yoqilg'i birligi bitta bo'lsagina hajm ko'rsatiladi (litr va m³ qo'shilmaydi) */
export function commonUnit(days: readonly FlowDay[]): FuelUnit | null {
  const units = new Set(days.flatMap((day) => day.fuel?.unit ?? []))
  const [unit] = units
  return units.size === 1 ? (unit ?? null) : null
}

/** Davrda puli bor karta turlari (doim bir xil tartibda) */
export function usedKinds(days: readonly FlowDay[]): TerminalKind[] {
  return TERMINAL_KINDS.filter((kind) =>
    days.some((day) => netOf(day.kinds, kind) ?? netOf(day.enteredKinds, kind)),
  )
}

export interface RailCard {
  scope: Scope
  totals: ScopeTotals
  /** Jami kiritilgan puldagi ulushi, foiz */
  share: number | null
}

/**
 * Tepadagi kartalar: birinchi «Umumiy», keyin har bir karta turi. Puli yo'q bo'lsa ham, bank
 * terminali qabul qiladigan karta (accepted) ko'rinadi — joyi har doim bir xil tursin.
 */
export function railCards(
  days: readonly FlowDay[],
  accepted: readonly TerminalKind[],
  picked: Scope,
): RailCard[] {
  const used = usedKinds(days)
  const kinds = TERMINAL_KINDS.filter(
    (kind) => used.includes(kind) || accepted.includes(kind) || kind === picked,
  )
  const all = scopeTotals(scopeDays(days, null))
  const amount = (totals: ScopeTotals) => totals.entered || totals.bank
  return [
    { scope: null, totals: all, share: null },
    ...kinds.map((kind) => {
      const totals = scopeTotals(scopeDays(days, kind))
      const whole = all.entered > 0 ? all.entered : all.bank
      const part = all.entered > 0 ? totals.entered : amount(totals)
      return { scope: kind, totals, share: whole > 0 ? (Math.max(part, 0) / whole) * 100 : null }
    }),
  ]
}

/**
 * Kassir (hammani ko'rmaydigan xodim) uchun: banklar hisobidagi o'z qatorlaridan xuddi shunday
 * kunlar yasaladi — panelning qolgan qismi bir xil ishlaydi.
 */
export function linesToFlow(lines: readonly BankLine[]): FlowDay[] {
  const days = new Map<string, FlowDay>()
  const add = (list: KindSum[], kind: TerminalKind, count: number, net: number) => {
    const own = netOf(list, kind)
    if (own) {
      own.count += count
      own.net += net
    } else list.push({ kind, count, net })
  }
  for (const line of lines) {
    const day = days.get(line.day) ?? {
      day: line.day,
      count: 0,
      paid: 0,
      refunds: 0,
      refunded: 0,
      moved: 0,
      kinds: [],
      terminals: [],
      entered: null,
      enteredCount: 0,
      enteredKinds: [],
      sale: null,
      fuel: null,
    }
    if (line.payCount > 0 || line.paid !== 0 || line.refunded !== 0) {
      day.entered = (day.entered ?? 0) + line.net
      day.enteredCount += line.payCount
      add(day.enteredKinds, line.kind, line.payCount, line.net)
    }
    if (line.autoNet !== null) {
      // Bu yerda qaytarish alohida kelmaydi: sof summa "to'langan" deb olinadi
      day.count += line.autoCount
      day.paid += line.autoNet
      add(day.kinds, line.kind, line.autoCount, line.autoNet)
    }
    days.set(line.day, day)
  }
  return [...days.values()]
    .filter((day) => day.entered !== null || day.count > 0)
    .sort((a, b) => b.day.localeCompare(a.day))
}

/** "+120 000" yoki "−340 000" */
export function signedNumber(value: number): string {
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatNumber(Math.abs(value))}`
}
