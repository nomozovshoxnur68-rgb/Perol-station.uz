/** Zapravka hujjatlari (baza: 20270106120000_hujjatlar_oylik.sql, data.documents) */

export const DOC_KINDS = [
  'license',
  'certificate',
  'permit',
  'fire',
  'metrology',
  'inspection',
  'land',
  'tax',
  'insurance',
  'contract',
  'other',
] as const
export type DocKind = (typeof DOC_KINDS)[number]

/** Zapravkada odatda bo'ladigan turlar — "nima yetishmayapti" ro'yxati uchun ("other" kirmaydi) */
export const CHECKLIST = DOC_KINDS.filter((kind) => kind !== 'other')

export const FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'] as const
export type FileType = (typeof FILE_TYPES)[number]
/** Bazadagi chegara bilan bir xil */
export const MAX_FILE_BYTES = 8 * 1024 * 1024

export interface DocFile {
  id: string
  name: string
  mime: FileType
  size: number
  issuedOn: string | null
  expiresOn: string | null
  uploadedAt: string
  uploadedBy: string | null
}

export interface StationDoc {
  id: string
  kind: DocKind
  title: string
  number: string | null
  issuedBy: string | null
  /** "2026-12-23" */
  issuedOn: string | null
  /** null — muddatsiz */
  expiresOn: string | null
  remindDays: number
  note: string | null
  archivedAt: string | null
  archiveReason: string | null
  createdBy: string | null
  /** Birinchisi — hozirgi nusxa, qolganlari — eskilari */
  files: DocFile[]
  /** Asl nusxani oxirgi ochganlar (faqat admin va egaga keladi) */
  views: { at: string; name: string | null }[]
}

export interface DocsPanel {
  today: string
  /** Asl nusxani ocha oladimi (admin va ega) */
  canOpen: boolean
  documents: StationDoc[]
}

export interface DocUpload {
  name: string
  mime: FileType
  /** base64, "data:" siz */
  data: string
}

export interface DocInput {
  id: string | null
  kind: DocKind
  title: string
  number: string
  issuedBy: string
  issuedOn: string | null
  expiresOn: string | null
  remindDays: number
  note: string
  file: DocUpload | null
}
