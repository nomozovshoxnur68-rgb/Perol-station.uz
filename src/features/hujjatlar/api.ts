import type { SupabaseClient } from '@supabase/supabase-js'
import { requireClient, toNumber } from '@/lib/api-client'
import { AppError, toAppError } from '@/lib/errors'
import { openStored } from '@/lib/fayl-ombori'
import { toDocumentImage } from '@/lib/image'
import {
  DOC_KINDS,
  FILE_TYPES,
  MAX_FILE_BYTES,
  type DocInput,
  type DocsPanel,
  type DocUpload,
  type FileType,
  type StationDoc,
} from './types'

/**
 * Zapravka hujjatlari — server bilan ishlash. Asl nusxa ro'yxat bilan birga kelmaydi: uni
 * faqat document_open() qaytaradi, u esa admin va egadan boshqaga ruxsat bermaydi va har
 * bir ochishni yozib qo'yadi.
 */
function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}
async function rpc(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const { data, error } = await untyped().rpc(name, args)
  if (error) throw toAppError(error)
  return data
}

type Raw = Record<string, unknown>
const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const fileType = (value: unknown): FileType =>
  FILE_TYPES.find((type) => type === value) ?? 'application/pdf'

function mapDoc(row: Raw): StationDoc {
  return {
    id: str(row.id),
    kind: DOC_KINDS.find((kind) => kind === row.kind) ?? 'other',
    title: str(row.title),
    number: strOrNull(row.number),
    issuedBy: strOrNull(row.issued_by),
    issuedOn: strOrNull(row.issued_on),
    expiresOn: strOrNull(row.expires_on),
    remindDays: toNumber(row.remind_days),
    note: strOrNull(row.note),
    archivedAt: strOrNull(row.archived_at),
    archiveReason: strOrNull(row.archive_reason),
    createdBy: strOrNull(row.created_by),
    files: list(row.files).map((file) => ({
      id: str(file.id),
      name: str(file.name),
      mime: fileType(file.mime),
      size: toNumber(file.size),
      issuedOn: strOrNull(file.issued_on),
      expiresOn: strOrNull(file.expires_on),
      uploadedAt: str(file.uploaded_at),
      uploadedBy: strOrNull(file.uploaded_by),
    })),
    views: list(row.views).map((view) => ({ at: str(view.at), name: strOrNull(view.name) })),
  }
}

export async function fetchDocuments(): Promise<DocsPanel> {
  const data = (await rpc('documents_panel')) as Raw
  return {
    today: str(data.today),
    canOpen: data.can_open === true,
    documents: list(data.documents).map(mapDoc),
  }
}

export async function saveDocument(input: DocInput): Promise<void> {
  await rpc('document_save', {
    p_id: input.id,
    p_data: {
      kind: input.kind,
      title: input.title,
      number: input.number,
      issued_by: input.issuedBy,
      issued_on: input.issuedOn,
      expires_on: input.expiresOn,
      remind_days: input.remindDays,
      note: input.note,
    },
    p_file: input.file,
  })
}

export async function openDocument(fileId: string): Promise<DocUpload> {
  // UzCloud'ga ko'chirilgan bo'lsa — o'sha yerdan; aks holda (yoki u javob bermasa) bazadan
  const stored = await openStored('document', fileId)
  if (stored) {
    return {
      name: stored.name,
      mime: fileType(stored.mime),
      data: stored.dataUrl.split(',', 2)[1] ?? '',
    }
  }
  const data = (await rpc('document_open', { p_file: fileId })) as Raw
  return { name: str(data.name), mime: fileType(data.mime), data: str(data.data) }
}

/** reason = null — arxivdan qaytarish */
export async function archiveDocument(id: string, reason: string | null): Promise<void> {
  await rpc('document_archive', { p_id: id, p_reason: reason })
}

// ── Fayl ────────────────────────────────────────────────────────────────────

function readBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',', 2)[1] ?? '')
    reader.onerror = () => reject(new AppError('documentFile'))
    reader.readAsDataURL(blob)
  })
}

/**
 * Tanlangan fayl → yuborishga tayyor nusxa. PDF va oddiy surat o'zgarishsiz ketadi; juda katta
 * yoki boshqa turdagi surat (telefonning HEIC surati) JPEG'ga aylantiriladi.
 */
export async function readUpload(file: File): Promise<DocUpload> {
  const type = FILE_TYPES.find((item) => item === file.type)
  if (type && file.size > 0 && file.size <= MAX_FILE_BYTES) {
    return { name: file.name, mime: type, data: await readBase64(file) }
  }
  if (type === 'application/pdf' || !/^image\/|^$/.test(file.type)) {
    throw new AppError('documentFile')
  }
  const image = await toDocumentImage(file, 2400)
  return {
    name: `${file.name.replace(/\.[^.]+$/, '')}.jpg`,
    mime: 'image/jpeg',
    data: image.split(',', 2)[1] ?? '',
  }
}
