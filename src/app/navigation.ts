/**
 * Menyu bo'limlari — sidebar, telefon menyusi, qidiruv va sahifalar ro'yxati
 * hammasi shu bitta ro'yxatdan olinadi. Yangi bo'lim qo'shish uchun shu yerga yozing.
 */
import {
  ArrowLeftRight,
  CalendarClock,
  Car,
  CircleGauge,
  Cctv,
  ChartColumn,
  Container,
  CreditCard,
  Crown,
  Droplets,
  FileSpreadsheet,
  Fuel,
  LayoutDashboard,
  Receipt,
  Settings,
  ShoppingCart,
  Sparkles,
  Truck,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

export type NavKey =
  | 'dashboard'
  | 'vehicles'
  | 'fuel'
  | 'finance'
  | 'cash'
  | 'employees'
  | 'shifts'
  | 'reports'
  | 'excel'
  | 'cameras'
  | 'kassa'
  | 'terminal'
  | 'rahbar'
  | 'kolonka'
  | 'ai'
  | 'rezervuar'
  | 'sotuv'
  | 'qabul'
  | 'yoqilgi'
  | 'settings'

export interface NavItem {
  key: NavKey
  path: string
  icon: LucideIcon
  /** Qaysi bosqichda to'liq ishlaydigan bo'ladi */
  stage: number
}

export const NAV_ITEMS: readonly NavItem[] = [
  { key: 'dashboard', path: '/', icon: LayoutDashboard, stage: 2 },
  { key: 'vehicles', path: '/vehicles', icon: Car, stage: 4 },
  { key: 'fuel', path: '/fuel', icon: Fuel, stage: 4 },
  { key: 'finance', path: '/finance', icon: ArrowLeftRight, stage: 5 },
  { key: 'cash', path: '/cash', icon: Wallet, stage: 5 },
  { key: 'employees', path: '/employees', icon: Users, stage: 5 },
  { key: 'shifts', path: '/shifts', icon: CalendarClock, stage: 5 },
  { key: 'reports', path: '/reports', icon: ChartColumn, stage: 6 },
  { key: 'excel', path: '/excel', icon: FileSpreadsheet, stage: 7 },
  { key: 'cameras', path: '/cameras', icon: Cctv, stage: 8 },
  // Panellar — alohida ko'rinishda ochiladi (PanelLayout), faqat kassir, ega va admin uchun
  { key: 'kassa', path: '/kassa', icon: Receipt, stage: 11 },
  { key: 'terminal', path: '/terminal', icon: CreditCard, stage: 11 },
  { key: 'rahbar', path: '/rahbar', icon: Crown, stage: 11 },
  // Kolonkalar — kassir, ega va operator (ma'lumot kiritish — admin biriktirgan odamlarga)
  { key: 'kolonka', path: '/kolonkalar', icon: CircleGauge, stage: 12 },
  // AI nazorat — ogohlantirishlar, foyda, bosim, ob-havo, kamera tashriflari (ega va admin)
  { key: 'ai', path: '/ai', icon: Sparkles, stage: 13 },
  // Savdo va yoqilg'i — kassir, ega va boshqa xodimlar uchun (tugmalar ruxsatga qarab)
  { key: 'rezervuar', path: '/rezervuar', icon: Container, stage: 14 },
  { key: 'sotuv', path: '/sotuvlar', icon: ShoppingCart, stage: 14 },
  { key: 'qabul', path: '/yoqilgi-qabuli', icon: Truck, stage: 14 },
  { key: 'yoqilgi', path: '/yoqilgi-turlari', icon: Droplets, stage: 14 },
  { key: 'settings', path: '/settings', icon: Settings, stage: 3 },
]

/** Alohida panel ko'rinishida ochiladigan bo'limlar (asosiy sayt menyusidan havola) */
export const PANEL_KEYS = [
  'kassa',
  'terminal',
  'rahbar',
  'kolonka',
  'ai',
  'rezervuar',
  'sotuv',
  'qabul',
  'yoqilgi',
] as const
export type PanelKey = (typeof PANEL_KEYS)[number]

/** Panel ichidagi chap menyu guruhlari */
export const PANEL_GROUPS: readonly { key: 'work' | 'fuel'; items: readonly PanelKey[] }[] = [
  { key: 'work', items: ['kassa', 'terminal', 'rahbar', 'kolonka', 'ai'] },
  { key: 'fuel', items: ['rezervuar', 'sotuv', 'qabul', 'yoqilgi'] },
]

export function isPanelKey(key: NavKey): key is PanelKey {
  return (PANEL_KEYS as readonly string[]).includes(key)
}

export type NavGroupKey = 'main' | 'panels' | 'sales' | 'finance' | 'team' | 'tools'

/** Menyu guruhlari (admin paneldagidek): chap menyu va telefondagi "Menyu" oynasi shu tartibda */
export const NAV_GROUPS: readonly { key: NavGroupKey; items: readonly NavKey[] }[] = [
  { key: 'main', items: ['dashboard', 'reports'] },
  // Sotuv, qabul va yoqilg'i turlari sayt menyusida ham bor (Mashinalar, Yoqilg'i) — takrorlanmaydi
  { key: 'panels', items: ['kassa', 'terminal', 'rahbar', 'kolonka', 'rezervuar', 'ai'] },
  { key: 'sales', items: ['vehicles', 'fuel', 'cameras'] },
  { key: 'finance', items: ['finance', 'cash'] },
  { key: 'team', items: ['employees', 'shifts'] },
  { key: 'tools', items: ['excel', 'settings'] },
]

/** Admin panel manzili (faqat administratorlar uchun, alohida ko'rinish) */
export const ADMIN_PATH = '/admin'

/** Mijoz paneli manzili: oddiy foydalanuvchilar faqat shu yerni ko'radi */
export const CUSTOMER_PATH = '/mijoz'

/** Manzil mijoz paneliga tegishlimi ("/mijoz", "/mijoz/narxlar" ...) */
export function isCustomerPath(pathname: string): boolean {
  return pathname === CUSTOMER_PATH || pathname.startsWith(`${CUSTOMER_PATH}/`)
}

/**
 * Telefonning pastki menyusi: o'rtada "+" tugmasi, chetlarda 3 ta bo'lim va "Menyu".
 * Bo'limlar shu tartibda tanlanadi — foydalanuvchi roliga ruxsat berilganlaridan birinchi 3 tasi
 * (masalan, kassir hisobot va kamerani ko'rmaydi — unga mashinalar va kirim-chiqim chiqadi).
 */
export const MOBILE_PRIORITY: readonly NavKey[] = [
  'dashboard',
  'reports',
  'cameras',
  'kassa',
  'vehicles',
  'fuel',
  'finance',
  'cash',
]
export const MOBILE_SLOTS = 3

/** Ruxsat berilgan bo'limlardan pastki menyuga chiqadiganlari */
export function pickMobilePrimary(items: readonly NavItem[]): NavItem[] {
  return MOBILE_PRIORITY.map((key) => items.find((item) => item.key === key))
    .filter((item): item is NavItem => item !== undefined)
    .slice(0, MOBILE_SLOTS)
}

export function getNavItem(key: NavKey): NavItem {
  const item = NAV_ITEMS.find((candidate) => candidate.key === key)
  if (!item) throw new Error(`Menyu bo'limi topilmadi: ${key}`)
  return item
}
