/**
 * Nazorat (M bosqich): yozuvlar muhri va bekor qilingan yozuvlar.
 * Baza: public.seal_check(), public.voided_records() — 20261221120000_nazorat.sql
 */

/** Muhri buzilgan yoki bazada qo'lda tegilgan yozuv */
export interface SealItem {
  /** Jadval nomi (data.<tbl>) */
  table: string
  id: string
  /** Faqat "direct" uchun: insert / update / delete va vaqti */
  op: 'insert' | 'update' | 'delete' | 'init' | null
  at: string | null
}

export interface SealGroup {
  count: number
  /** Birinchi 20 tasi */
  items: SealItem[]
}

export interface SealReport {
  /** Hammasi joyida: zanjir butun, o'zgargan / yo'qolgan / qo'shilgan yozuv yo'q */
  ok: boolean
  /** Muhrlar zanjiri butunmi (birortasi o'chirilmagan yoki almashtirilmagan) */
  chainOk: boolean
  /** Zanjir qaysi muhrdan buzilgan (tartib raqami) */
  brokenAt: number | null
  /** Jami muhrlar soni */
  entries: number
  /** Muhri bor, lekin bazada qiymati o'zgargan yozuvlar */
  changed: SealGroup
  /** Bazada bor, lekin muhri yo'q yozuvlar (trigger chetlab o'tilgan) */
  missing: SealGroup
  /** Muhri bor, lekin bazadan yo'qolgan yozuvlar */
  gone: SealGroup
  /** So'nggi 30 kunda dastur emas, bazaga to'g'ridan-to'g'ri kirib qilingan o'zgarishlar */
  direct: SealGroup
  checkedAt: string
}

/** Bekor qilingan yozuv: kim kiritgan, kim, qachon va nega bekor qilgan */
export interface VoidedRecord {
  table: string
  id: string
  amount: number | null
  quantity: number | null
  /** Yozuvning o'z vaqti (sotilgan, to'langan, o'lchangan) */
  at: string | null
  createdBy: string | null
  createdAt: string | null
  voidedBy: string | null
  voidedAt: string
  reason: string
}
