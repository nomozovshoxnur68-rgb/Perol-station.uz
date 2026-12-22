import type { LucideIcon } from 'lucide-react'
import type { ComponentType, ReactNode } from 'react'
import type { PermAction } from '@/features/auth/permissions'
import type { ResourceCtx } from './ResourcePage'

/**
 * Admin paneldagi "yozuvlar" sahifalari (xodimlar, smenalar, sotuvlar, kirim, chiqim, kassa ...)
 * bitta umumiy sahifa (ResourcePage) orqali ishlaydi. Har bir bo'lim faqat o'z tavsifini beradi:
 * ustunlar, forma maydonlari, server bilan ishlash va namuna ma'lumotlari.
 */

export type FieldType = 'text' | 'textarea' | 'number' | 'date' | 'datetime' | 'select' | 'switch'

/** Forma qiymatlari: matn maydonlari — satr, belgilash — true/false */
export type FormValues = Record<string, string | boolean>

export interface SelectOption {
  value: string
  label: string
}

export interface FieldDef {
  name: string
  label: string
  type: FieldType
  required?: boolean
  options?: readonly SelectOption[]
  placeholder?: string
  hint?: string
  /** Ikki ustunni egallaydi */
  span?: boolean
  maxLength?: number
  /** Son: 0 dan katta bo'lishi shart (aks holda — manfiy bo'lmasin) */
  positive?: boolean
  /** Son: verguldan keyingi raqamlar soni */
  decimals?: number
  /** Faqat shu shart bajarilsa ko'rinadi */
  visible?: (values: FormValues) => boolean
  /**
   * Sana-vaqt: tez tanlash tugmalari ("Hozir", "Kecha", "O'tgan oy oxiri"); o'tgan kunni
   * faqat Administrator / Rahbar tanlaydi (server ham shunday tekshiradi)
   */
  when?: boolean
}

export interface ColumnDef<R> {
  key: string
  label: string
  render: (row: R) => ReactNode
  align?: 'right'
  nowrap?: boolean
}

export interface ResourceTab<R> {
  value: string
  label: string
  test: (row: R) => boolean
}

export interface ResourceStat {
  label: string
  value: ReactNode
  sub?: string
}

/** Server bilan ishlash. Yo'q amal — tugmasi ham ko'rinmaydi */
export interface ResourceApi<R> {
  list: () => Promise<R[]>
  create?: (payload: Record<string, unknown>) => Promise<void>
  update?: (id: string, payload: Record<string, unknown>, row: R) => Promise<void>
  /** reason — bekor qilish sababi (voids bo'lsa so'raladi) */
  remove?: (id: string, row: R, reason: string) => Promise<void>
  /** Yozuv o'chirilmaydi, sabab bilan bekor qilinadi (pul, sotuv, o'lchov) */
  voids?: boolean
}

/** Bo'limning o'z formasi: qiymatlar umumiy (values), tekshiruv va saqlash — ResourcePage'da */
export interface ResourceFormProps<R> {
  /** null — yangi yozuv */
  row: R | null
  /** Ro'yxatdagi boshqa yozuvlar (taklif uchun: yetkazib beruvchilar, band ranglar) */
  rows: readonly R[]
  values: FormValues
  set: (patch: FormValues) => void
  errors: Record<string, string>
  /** Tavsifdagi maydonni odatiy ko'rinishda chizadi */
  field: (name: string, options?: { label?: string; autoFocus?: boolean }) => ReactNode
  ctx: ResourceCtx
}

export interface ResourceDef<R extends { id: string }> {
  /** So'rov kaliti va namuna ma'lumotlari uchun */
  key: string
  icon: LucideIcon
  /** CSS rang: var(--c1) ... var(--c5) */
  color: string
  title: string
  subtitle: string
  addLabel: string
  newTitle: string
  editTitle: string
  emptyText: string
  columns: readonly ColumnDef<R>[]
  fields: readonly FieldDef[]
  /** Oddiy maydonlar ro'yxati o'rniga o'z formasi */
  Form?: ComponentType<ResourceFormProps<R>>
  /** Qo'shish qaysi ruxsatga bog'liq (bazadagi qoida bilan bir xil); odatda — "qo'shish" */
  createAction?: PermAction
  tabs?: readonly ResourceTab<R>[]
  /** Qidiruv qaysi matnlar bo'yicha ishlaydi */
  searchText: (row: R) => string
  stats?: (rows: readonly R[]) => ResourceStat[]
  toForm: (row: R | null) => FormValues
  toPayload: (values: FormValues) => Record<string, unknown>
  /** Butun forma bo'yicha qo'shimcha tekshiruv (xato matni yoki null) */
  validate?: (values: FormValues) => string | null
  /** Namuna rejimida: yuborilgan ma'lumotdan ro'yxat qatorini yasaydi */
  fromPayload: (payload: Record<string, unknown>, previous: R | null, id: string) => R
  /** O'chirishni tasdiqlash oynasidagi nom */
  rowName: (row: R) => string
  isInactive?: (row: R) => boolean
  api: ResourceApi<R>
  demo: () => Promise<R[]>
  /** CSV eksport ustunlari */
  csv?: (row: R) => Record<string, string | number>
}
