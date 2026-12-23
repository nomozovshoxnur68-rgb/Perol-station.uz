import { CHECKLIST, type DocKind, type StationDoc } from './types'

export type DocStatus = 'expired' | 'soon' | 'valid' | 'forever'

const DAY = 86_400_000
const days = (key: string) => Date.parse(`${key}T00:00:00Z`) / DAY

/** Muddatigacha necha kun qoldi (manfiy — o'tib ketgan). Tugash kunining o'zida hujjat hali amalda */
export function daysLeft(doc: Pick<StationDoc, 'expiresOn'>, today: string): number | null {
  return doc.expiresOn === null ? null : days(doc.expiresOn) - days(today)
}

export function docStatus(
  doc: Pick<StationDoc, 'expiresOn' | 'remindDays'>,
  today: string,
): DocStatus {
  const left = daysLeft(doc, today)
  if (left === null) return 'forever'
  if (left < 0) return 'expired'
  return left <= doc.remindDays ? 'soon' : 'valid'
}

/** Muddatning qancha qismi o'tgan (0…1); sanalari to'liq bo'lmasa — null */
export function termShare(
  doc: Pick<StationDoc, 'issuedOn' | 'expiresOn'>,
  today: string,
): number | null {
  if (!doc.issuedOn || !doc.expiresOn) return null
  const total = days(doc.expiresOn) - days(doc.issuedOn)
  if (total <= 0) return 1
  return Math.min(1, Math.max(0, (days(today) - days(doc.issuedOn)) / total))
}

export interface DocCounts {
  expired: number
  soon: number
  /** Amalda: muddati bor va muddatsiz */
  valid: number
  noFile: number
}

/** Arxivdagilar hisobga kirmaydi */
export function countDocs(docs: readonly StationDoc[], today: string): DocCounts {
  const counts: DocCounts = { expired: 0, soon: 0, valid: 0, noFile: 0 }
  for (const doc of docs) {
    if (doc.archivedAt) continue
    const status = docStatus(doc, today)
    counts[status === 'forever' ? 'valid' : status] += 1
    if (doc.files.length === 0) counts.noFile += 1
  }
  return counts
}

/** Ro'yxatda umuman yo'q turlar */
export function missingKinds(docs: readonly StationDoc[]): DocKind[] {
  const have = new Set(docs.filter((doc) => !doc.archivedAt).map((doc) => doc.kind))
  return CHECKLIST.filter((kind) => !have.has(kind))
}
