import type { NavKey } from '@/app/navigation'

/**
 * Qo'llanma tarkibi. Matnlar tarjima fayllarida (guide.*), videolar public/guide/ papkasida
 * (namuna ma'lumot bilan yozib olingan; qayta yozish: docs/guide-video.md).
 */

export type GuideChapter =
  | 'start'
  | 'kassa'
  | 'kolonka'
  | 'rezervuar'
  | 'qabul'
  | 'nasiya'
  | 'terminal'
  | 'rahbar'
  | 'kunlik'
  | 'hisob'
  | 'reports'

export interface GuideVideo {
  /** Matn kaliti: guide.video.chapters.<key> */
  key: GuideChapter
  /** Video qaysi bo'limni ko'rsatadi */
  nav: NavKey
  /** public/guide/<file> */
  file: string
}

/** Video bo'limlari — ketma-ket o'ynaydi (bittasi tugasa, keyingisi boshlanadi) */
export const GUIDE_VIDEOS: readonly GuideVideo[] = [
  { key: 'start', nav: 'dashboard', file: '01-boshlash.webm' },
  { key: 'kassa', nav: 'kassa', file: '02-kassa.webm' },
  { key: 'kolonka', nav: 'kolonka', file: '03-kolonkalar.webm' },
  { key: 'rezervuar', nav: 'rezervuar', file: '04-rezervuar.webm' },
  { key: 'qabul', nav: 'qabul', file: '05-qabul.webm' },
  { key: 'nasiya', nav: 'nasiya', file: '06-nasiya.webm' },
  { key: 'terminal', nav: 'terminal', file: '07-terminal.webm' },
  { key: 'rahbar', nav: 'rahbar', file: '08-rahbar.webm' },
  { key: 'kunlik', nav: 'kunlik', file: '09-kunlik.webm' },
  { key: 'hisob', nav: 'hisob', file: '10-hisob-markazi.webm' },
  { key: 'reports', nav: 'reports', file: '11-hisobotlar.webm' },
]

/** Har bir bo'lim uchun 3 ta qadam (guide.panels.<key>.s1..s3) */
export const GUIDE_STEPS = ['s1', 's2', 's3'] as const

/** Ko'p beriladigan savollar (guide.faq.<key>.q / .a) */
export const GUIDE_FAQ = [
  'login',
  'qrLogin',
  'price',
  'customerPrice',
  'slip',
  'device',
  'tank',
  'cash',
  'profit',
  'mistake',
  'pastDate',
  'offline',
] as const
