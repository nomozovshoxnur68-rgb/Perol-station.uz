import { menuGroups, NAV_ITEMS, type NavGroupKey, type NavKey } from '@/app/navigation'
import {
  can,
  canAccess,
  canManageUsers,
  canSeeAll,
  type PermissionSubject,
} from '@/features/auth/permissions'
import type { AppRole } from '@/types/database'
import steps from './steps.json'

/**
 * Qo'llanma tarkibi. Matnlar tarjima fayllarida (guide.*), videolar public/guide/<key>.webm,
 * ular ichidagi gaplar va vaqtlar steps.json da — ikkalasini ham docs/guide-video/record.mjs yozadi.
 * Har bir odam faqat o'z ishiga tegishli videoni, bo'limni va savolni ko'radi.
 */

const roleOf = (who: PermissionSubject): AppRole => (typeof who === 'string' ? who : who.role)
const isAdmin = (who: PermissionSubject) => canManageUsers(roleOf(who))
const seesKassa = (who: PermissionSubject) => canSeeAll(who, 'kassa') || can(who, 'kassa', 'edit')
const seesCash = (who: PermissionSubject) => canSeeAll(who, 'cash') || can(who, 'cash', 'edit')

type Rule = (who: PermissionSubject) => boolean

interface VideoRow {
  key: string
  /** Video qaysi bo'limni ko'rsatadi; 'start' — kirish videosi, 'admin' — admin panel */
  nav: NavKey | 'start' | 'admin'
  /** Bo'limga kira olishdan tashqari shart (masalan, faqat yozuv kirita oladiganlarga) */
  only?: Rule
}

const VIDEOS = [
  { key: 'startCashier', nav: 'start', only: (who) => roleOf(who) === 'cashier' },
  { key: 'startOperator', nav: 'start', only: (who) => roleOf(who) === 'operator' },
  { key: 'startManager', nav: 'start', only: (who) => roleOf(who) === 'manager' },
  { key: 'startAccountant', nav: 'start', only: (who) => roleOf(who) === 'accountant' },
  { key: 'startOwner', nav: 'start', only: (who) => roleOf(who) === 'owner' },
  { key: 'startAdmin', nav: 'start', only: isAdmin },
  { key: 'kassa', nav: 'kassa', only: (who) => can(who, 'kassa', 'create') },
  { key: 'kassaRahbar', nav: 'kassa', only: seesKassa },
  // Kassir summani ko'rmasdan sanaydi, rahbar farqni tekshiradi
  { key: 'cash', nav: 'cash', only: (who) => !seesCash(who) },
  { key: 'cashRahbar', nav: 'cash', only: seesCash },
  { key: 'kolonka', nav: 'kolonka' },
  { key: 'sotuv', nav: 'sotuv', only: (who) => can(who, 'vehicles', 'create') },
  { key: 'nasiya', nav: 'nasiya', only: (who) => can(who, 'credit', 'create') },
  { key: 'terminal', nav: 'terminal', only: (who) => can(who, 'terminal', 'create') },
  { key: 'terminalBank', nav: 'terminal', only: (who) => can(who, 'terminal', 'edit') },
  { key: 'rezervuar', nav: 'rezervuar' },
  { key: 'qabul', nav: 'qabul', only: (who) => can(who, 'fuel', 'create') },
  { key: 'yoqilgi', nav: 'yoqilgi', only: (who) => can(who, 'fuel', 'edit') },
  { key: 'rahbar', nav: 'rahbar' },
  { key: 'kunlik', nav: 'kunlik' },
  { key: 'hisob', nav: 'hisob' },
  { key: 'kirim', nav: 'kirim', only: (who) => can(who, 'finance', 'create') },
  { key: 'chiqim', nav: 'chiqim', only: (who) => can(who, 'finance', 'create') },
  { key: 'reports', nav: 'reports' },
  { key: 'employees', nav: 'employees', only: (who) => can(who, 'employees', 'create') },
  { key: 'shifts', nav: 'shifts', only: (who) => can(who, 'shifts', 'create') },
  { key: 'myShift', nav: 'shifts', only: (who) => !can(who, 'shifts', 'create') },
  { key: 'oylik', nav: 'oylik', only: (who) => can(who, 'payroll', 'view') },
  { key: 'myPay', nav: 'oylik', only: (who) => !can(who, 'payroll', 'view') },
  { key: 'vazifa', nav: 'vazifa', only: (who) => can(who, 'tasks', 'create') },
  { key: 'ai', nav: 'ai' },
  { key: 'nazorat', nav: 'nazorat' },
  { key: 'nosozlik', nav: 'nosozlik', only: (who) => can(who, 'faults', 'create') },
  { key: 'hujjat', nav: 'hujjat' },
  { key: 'cameras', nav: 'cameras' },
  { key: 'avto', nav: 'avto' },
  { key: 'excel', nav: 'excel' },
  { key: 'settings', nav: 'settings' },
  { key: 'adminUsers', nav: 'admin', only: isAdmin },
  { key: 'adminBranches', nav: 'admin', only: isAdmin },
  { key: 'adminDevices', nav: 'admin', only: isAdmin },
  { key: 'adminSecurity', nav: 'admin', only: isAdmin },
] as const satisfies readonly VideoRow[]

export type GuideChapter = (typeof VIDEOS)[number]['key']

export interface GuideStep {
  /** Video boshidan soniya */
  t: number
  text: string
}

export interface GuideVideo {
  /** Matn kaliti: guide.video.chapters.<key>; fayl: public/guide/<key>.webm */
  key: GuideChapter
  nav: VideoRow['nav']
  seconds: number
  steps: readonly GuideStep[]
}

export type GuideGroupKey = NavGroupKey | 'start' | 'admin'

export interface GuideGroup {
  key: GuideGroupKey
  videos: GuideVideo[]
}

const STEPS: Partial<Record<string, { seconds: number; steps: readonly GuideStep[] }>> = steps

export const GUIDE_VIDEOS: readonly GuideVideo[] = VIDEOS.map(({ key, nav }) => ({
  key,
  nav,
  seconds: STEPS[key]?.seconds ?? 0,
  steps: STEPS[key]?.steps ?? [],
}))

/** Shu odamga tegishli videomi */
function concerns(row: VideoRow, who: PermissionSubject): boolean {
  if (row.nav !== 'start' && row.nav !== 'admin' && !canAccess(who, row.nav)) return false
  return row.only?.(who) ?? true
}

/** Odamga tegishli bo'limlar: menyudagi tartib va guruhlar bilan */
export function guideSections(who: PermissionSubject) {
  return menuGroups(
    roleOf(who),
    NAV_ITEMS.filter((item) => item.key !== 'yordam' && canAccess(who, item.key)),
  )
}

/** Odamga tegishli videolar: avval kirish videosi, keyin menyu tartibida */
export function guideVideos(who: PermissionSubject): GuideGroup[] {
  const mine = GUIDE_VIDEOS.filter((_, index) => concerns(VIDEOS[index] as VideoRow, who))
  const of = (nav: GuideVideo['nav']) => mine.filter((video) => video.nav === nav)
  return [
    { key: 'start' as const, videos: of('start') },
    ...guideSections(who).map((group) => ({
      key: group.key,
      videos: group.items.flatMap((item) => of(item.key)),
    })),
    { key: 'admin' as const, videos: of('admin') },
  ].filter((group) => group.videos.length > 0)
}

/** Ega va admin boshqa xodimning qo'llanmasini ham ochib ko'rsata oladi (o'rgatish uchun) */
export function guideRoles(role: AppRole): readonly AppRole[] {
  const staff: readonly AppRole[] = ['cashier', 'operator', 'manager', 'accountant']
  if (role === 'admin') return ['admin', 'owner', ...staff]
  if (role === 'owner') return ['owner', ...staff]
  return []
}

/** Har bir bo'lim uchun 3 ta qadam (guide.panels.<key>.s1..s3) */
export const GUIDE_STEPS = ['s1', 's2', 's3'] as const

/** Ko'p beriladigan savollar (guide.faq.<key>.q / .a) va ular kimga tegishli */
const FAQ = [
  { key: 'login' },
  { key: 'qrLogin', only: isAdmin },
  { key: 'price', only: (who) => canAccess(who, 'kassa') || can(who, 'fuel', 'edit') },
  { key: 'customerPrice', only: (who) => can(who, 'fuel', 'edit') },
  { key: 'slip', only: (who) => can(who, 'terminal', 'create') },
  { key: 'device', only: isAdmin },
  { key: 'tank', only: (who) => canAccess(who, 'rezervuar') },
  { key: 'cash', only: (who) => canAccess(who, 'cash') },
  { key: 'profit', only: (who) => canAccess(who, 'rahbar') || canAccess(who, 'hisob') },
  { key: 'mistake' },
  { key: 'pastDate', only: (who) => can(who, 'kassa', 'edit') },
  { key: 'offline' },
] as const satisfies readonly { key: string; only?: Rule }[]

export type GuideFaqKey = (typeof FAQ)[number]['key']

export function guideFaq(who: PermissionSubject): GuideFaqKey[] {
  return FAQ.filter((row) => !('only' in row) || row.only(who)).map((row) => row.key)
}

/** 95 → "1:35" */
export function clock(seconds: number): string {
  const whole = Math.floor(seconds)
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}
