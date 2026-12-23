import { addDays, toDateKey } from '@/lib/dates'
import { demoRole } from '@/lib/demo'
import type { DocsPanel, DocUpload, StationDoc } from './types'

/** Namuna hujjatlar: haqiqiy emas, faqat ko'rinishni ko'rsatadi */
export function demoDocuments(now: Date): DocsPanel {
  const at = (days: number) => toDateKey(addDays(now, days))
  const role = demoRole()
  const canOpen = role === 'admin' || role === 'owner'
  const file = (id: string, from: number, to: number | null, name = 'nusxa.pdf') => ({
    id,
    name,
    mime: 'application/pdf' as const,
    size: 842_000,
    issuedOn: at(from),
    expiresOn: to === null ? null : at(to),
    uploadedAt: addDays(now, from + 2).toISOString(),
    uploadedBy: 'Namuna rahbar',
  })
  const doc = (
    id: string,
    kind: StationDoc['kind'],
    title: string,
    from: number,
    to: number | null,
    patch: Partial<StationDoc> = {},
  ): StationDoc => ({
    id,
    kind,
    title,
    number: `NAMUNA-${id}`,
    issuedBy: 'Namuna idora',
    issuedOn: at(from),
    expiresOn: to === null ? null : at(to),
    remindDays: 30,
    note: null,
    archivedAt: null,
    archiveReason: null,
    createdBy: 'Namuna rahbar',
    files: [file(`f-${id}`, from, to)],
    views: canOpen ? [{ at: addDays(now, -3).toISOString(), name: 'Namuna rahbar' }] : [],
    ...patch,
  })
  return {
    today: toDateKey(now),
    canOpen,
    documents: [
      doc('1', 'fire', 'Yongʻin xavfsizligi xulosasi', -370, -5),
      doc('2', 'metrology', 'Kolonkalarni qiyoslash guvohnomasi', -345, 20, {
        files: [
          file('f-2', -345, 20, 'qiyoslash-yangi.pdf'),
          file('f-2-old', -712, -347, 'qiyoslash-eski.pdf'),
        ],
      }),
      doc('3', 'license', 'Yoqilgʻi sotish litsenziyasi', -400, 1425),
      doc('4', 'insurance', 'Fuqarolik javobgarligi sugʻurtasi', -90, 275),
      doc('5', 'land', 'Yer uchastkasi guvohnomasi', -1500, null),
      doc('6', 'contract', 'Yoqilgʻi yetkazib berish shartnomasi', -40, 325, { files: [] }),
      doc('7', 'certificate', 'Propan sifat sertifikati', -800, -430, {
        archivedAt: addDays(now, -420).toISOString(),
        archiveReason: 'Yangi sertifikat olindi',
      }),
    ],
  }
}

/** Namuna "asl nusxa": oddiy rasm */
export async function demoOpen(): Promise<DocUpload> {
  const canvas = document.createElement('canvas')
  canvas.width = 700
  canvas.height = 990
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = '#fff'
    context.fillRect(0, 0, 700, 990)
    context.strokeStyle = '#888'
    context.strokeRect(30, 30, 640, 930)
    context.fillStyle = '#222'
    context.font = '700 34px sans-serif'
    context.textAlign = 'center'
    context.fillText('NAMUNA HUJJAT', 350, 160)
    context.font = '20px sans-serif'
    context.fillText('Bu haqiqiy hujjat emas', 350, 210)
  }
  return {
    name: 'namuna.png',
    mime: 'image/png',
    data: canvas.toDataURL('image/png').split(',', 2)[1] ?? '',
  }
}
