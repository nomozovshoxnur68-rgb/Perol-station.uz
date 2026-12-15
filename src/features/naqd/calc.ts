import type { Counts } from './types'

/**
 * Naqd pul sanog'ining hisob-kitobi (bazadagi private.cash_clean / cash_sum bilan bir xil):
 *   jami = Σ (kupyura × soni) + Σ (tanga × soni)
 * Bitta kupyuradan 0..100 000 dona, faqat butun son.
 */

/** O'zbekiston so'mi: muomaladagi banknotalar va tangalar (bazadagi ro'yxat bilan bir xil) */
export const NOTES = [200_000, 100_000, 50_000, 20_000, 10_000, 5_000, 2_000, 1_000] as const
export const COINS = [1_000, 500, 200, 100, 50] as const

export const MAX_PIECES = 100_000

/** Kiritish maydonlaridagi matn: kupyura → yozilgan son ("" — bo'sh) */
export type CountDraft = Record<string, string>

/** "12" → 12; "" → 0; noto'g'ri (harf, manfiy, kasr, juda katta) → null */
export function parsePieces(text: string): number | null {
  const value = text.trim().replace(/\s+/g, '')
  if (value === '') return 0
  if (!/^\d{1,6}$/.test(value)) return null
  const pieces = Number(value)
  return pieces <= MAX_PIECES ? pieces : null
}

/** Maydonlardan → bazaga yuboriladigan sonlar (0 lar tashlanadi) va noto'g'ri maydonlar */
export function draftToCounts(
  draft: CountDraft,
  list: readonly number[],
): { counts: Counts; invalid: string[] } {
  const counts: Counts = {}
  const invalid: string[] = []
  for (const note of list) {
    const key = String(note)
    const pieces = parsePieces(draft[key] ?? '')
    if (pieces === null) invalid.push(key)
    else if (pieces > 0) counts[key] = pieces
  }
  return { counts, invalid }
}

/** Saqlangan sonlar → maydonlar matni */
export function countsToDraft(counts: Counts): CountDraft {
  return Object.fromEntries(
    Object.entries(counts)
      .filter(([, pieces]) => pieces > 0)
      .map(([note, pieces]) => [note, String(pieces)]),
  )
}

/** Σ (kupyura × soni) */
export function sumCounts(counts: Counts): number {
  return Object.entries(counts).reduce((total, [note, pieces]) => total + Number(note) * pieces, 0)
}

/** Jami dona */
export function pieceCount(counts: Counts): number {
  return Object.values(counts).reduce((total, pieces) => total + pieces, 0)
}

/** Ikki sanoq bir xilmi (0 lar hisobga olinmaydi) */
export function sameCounts(a: Counts, b: Counts): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const key of keys) {
    if ((a[key] ?? 0) !== (b[key] ?? 0)) return false
  }
  return true
}

/** Kupyura soniga ± qo'shish (0 dan pastga va chegaradan tushmaydi) */
export function stepPieces(text: string, delta: number): string {
  const current = parsePieces(text) ?? 0
  const next = Math.min(MAX_PIECES, Math.max(0, current + delta))
  return next === 0 ? '' : String(next)
}

export type GapTone = 'ok' | 'short' | 'over'

/** Farq: 0 — mos; manfiy — kamomad; musbat — ortiqcha (1 so'mdan kami — mos) */
export function gapTone(gap: number): GapTone {
  if (Math.abs(gap) < 1) return 'ok'
  return gap < 0 ? 'short' : 'over'
}
