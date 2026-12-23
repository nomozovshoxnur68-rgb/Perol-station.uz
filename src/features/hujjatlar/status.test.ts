import { describe, expect, it } from 'vitest'
import { countDocs, daysLeft, docStatus, missingKinds, termShare } from './status'
import type { StationDoc } from './types'

const doc = (patch: Partial<StationDoc>): StationDoc => ({
  id: 'd',
  kind: 'license',
  title: 'Litsenziya',
  number: null,
  issuedBy: null,
  issuedOn: '2026-01-01',
  expiresOn: '2026-12-31',
  remindDays: 30,
  note: null,
  archivedAt: null,
  archiveReason: null,
  createdBy: null,
  files: [],
  views: [],
  ...patch,
})

describe('hujjat muddati', () => {
  it('chegara kunlari', () => {
    const status = (today: string) => docStatus(doc({}), today)
    expect(status('2026-11-30')).toBe('valid')
    expect(status('2026-12-01')).toBe('soon')
    // Tugash kunining o'zida hali amalda
    expect(status('2026-12-31')).toBe('soon')
    expect(status('2027-01-01')).toBe('expired')
    expect(docStatus(doc({ expiresOn: null }), '2030-01-01')).toBe('forever')
  })

  it('qolgan kun va muddat ulushi', () => {
    expect(daysLeft(doc({}), '2026-12-23')).toBe(8)
    expect(daysLeft(doc({}), '2027-01-03')).toBe(-3)
    expect(termShare(doc({ issuedOn: '2026-01-01', expiresOn: '2026-01-11' }), '2026-01-06')).toBe(
      0.5,
    )
    expect(termShare(doc({}), '2028-01-01')).toBe(1)
    expect(termShare(doc({ issuedOn: null }), '2026-06-01')).toBeNull()
  })

  it('sanoqda arxiv yo‘q, muddatsiz — amalda', () => {
    const docs = [
      doc({}),
      doc({ expiresOn: null }),
      doc({ expiresOn: '2025-01-01', archivedAt: '2025-02-01T00:00:00Z', kind: 'fire' }),
    ]
    expect(countDocs(docs, '2026-12-23')).toEqual({ expired: 0, soon: 1, valid: 1, noFile: 2 })
    expect(missingKinds(docs)).toContain('fire')
    expect(missingKinds(docs)).not.toContain('license')
  })
})
