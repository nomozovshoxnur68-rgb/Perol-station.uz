/**
 * Menyu bo'limlari — sidebar, telefon menyusi, qidiruv va sahifalar ro'yxati
 * hammasi shu bitta ro'yxatdan olinadi. Yangi bo'lim qo'shish uchun shu yerga yozing.
 *
 * Menyu rolga qarab tuziladi: birinchi guruh — "Mening ishim" (shu rol kun davomida
 * ishlatadigan sahifalar, ish tartibida), qolganlari mavzu bo'yicha, takrorlanmasdan.
 */
import {
  Banknote,
  BookOpen,
  Bot,
  Calculator,
  CalendarCheck,
  CalendarClock,
  Cctv,
  ChartColumn,
  CircleGauge,
  ClipboardCheck,
  Container,
  CreditCard,
  Crown,
  Droplets,
  FileCheck2,
  FileSpreadsheet,
  HandCoins,
  House,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Truck,
  Users,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import type { AppRole } from '@/types/database'
import { dayLink } from '@/lib/dayParam'

export type NavKey =
  | 'dashboard'
  | 'cash'
  | 'employees'
  | 'shifts'
  | 'oylik'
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
  | 'kunlik'
  | 'hisob'
  | 'kirim'
  | 'chiqim'
  | 'nasiya'
  | 'nosozlik'
  | 'hujjat'
  | 'vazifa'
  | 'avto'
  | 'nazorat'
  | 'yordam'
  | 'settings'

export interface NavItem {
  key: NavKey
  path: string
  icon: LucideIcon
}

export const NAV_ITEMS: readonly NavItem[] = [
  // Bosh sahifa — "Mening ishim": smena, bugungi ishlar, vazifalar, jonli zapravka
  { key: 'dashboard', path: '/', icon: House },
  { key: 'kassa', path: '/kassa', icon: Receipt },
  { key: 'kolonka', path: '/kolonkalar', icon: CircleGauge },
  { key: 'sotuv', path: '/sotuvlar', icon: ShoppingCart },
  { key: 'nasiya', path: '/nasiya', icon: HandCoins },
  { key: 'terminal', path: '/terminal', icon: CreditCard },
  { key: 'rezervuar', path: '/rezervuar', icon: Container },
  { key: 'qabul', path: '/yoqilgi-qabuli', icon: Truck },
  { key: 'yoqilgi', path: '/yoqilgi-turlari', icon: Droplets },
  { key: 'rahbar', path: '/rahbar', icon: Crown },
  { key: 'kunlik', path: '/kunlik-hisobot', icon: CalendarCheck },
  // Hisob markazi: har bir raqam qayerdan olinadi, qanday qo'shiladi, panellar mosmi
  { key: 'hisob', path: '/hisob-markazi', icon: Calculator },
  { key: 'kirim', path: '/kirimlar', icon: TrendingUp },
  { key: 'chiqim', path: '/xarajatlar', icon: TrendingDown },
  { key: 'cash', path: '/naqd-pul', icon: Wallet },
  { key: 'reports', path: '/reports', icon: ChartColumn },
  { key: 'employees', path: '/employees', icon: Users },
  { key: 'shifts', path: '/shifts', icon: CalendarClock },
  // Oylik paneli: hisob-kitob, tabel (kim qancha ishladi), stavkalar, tekshiruv va AI xulosasi
  { key: 'oylik', path: '/oylik', icon: Banknote },
  { key: 'vazifa', path: '/vazifalar', icon: ClipboardCheck },
  { key: 'ai', path: '/ai', icon: Sparkles },
  // Nazorat: muhr (o'zgarishlar zanjiri) va bekor qilingan yozuvlar
  { key: 'nazorat', path: '/nazorat', icon: ShieldCheck },
  { key: 'nosozlik', path: '/nosozliklar', icon: Wrench },
  // Zapravka hujjatlari: litsenziya, sertifikat, muddati va elektron nusxasi
  { key: 'hujjat', path: '/hujjatlar', icon: FileCheck2 },
  { key: 'cameras', path: '/cameras', icon: Cctv },
  { key: 'avto', path: '/avtomatika', icon: Bot },
  // Qo'llanma: har bir panel nima qiladi va qanday ishlatiladi (video bilan) — hamma uchun
  { key: 'yordam', path: '/qollanma', icon: BookOpen },
  { key: 'excel', path: '/excel', icon: FileSpreadsheet },
  { key: 'settings', path: '/settings', icon: Settings },
]

/**
 * Admin panel uslubidagi (.adm) sahifalar — umumiy ko'rinish ichida PanelFrame bilan chiziladi.
 * Bosh sahifa, hisobotlar, Excel, kameralar va sozlamalar o'z uslubida.
 */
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
  'kunlik',
  'hisob',
  'kirim',
  'chiqim',
  'cash',
  'employees',
  'shifts',
  'oylik',
  'nasiya',
  'nosozlik',
  'hujjat',
  'vazifa',
  'avto',
  'nazorat',
  'yordam',
] as const
export type PanelKey = (typeof PANEL_KEYS)[number]

export type NavGroupKey = 'work' | 'sales' | 'fuel' | 'money' | 'team' | 'control' | 'tools'

/** Mavzu bo'yicha guruhlar ("Mening ishim"da bor bo'lim bu yerda takrorlanmaydi) */
export const NAV_GROUPS: readonly {
  key: Exclude<NavGroupKey, 'work'>
  items: readonly NavKey[]
}[] = [
  { key: 'sales', items: ['kassa', 'kolonka', 'sotuv', 'nasiya', 'terminal'] },
  { key: 'fuel', items: ['rezervuar', 'qabul', 'yoqilgi'] },
  { key: 'money', items: ['rahbar', 'kunlik', 'hisob', 'kirim', 'chiqim', 'cash', 'reports'] },
  { key: 'team', items: ['employees', 'shifts', 'oylik', 'vazifa'] },
  { key: 'control', items: ['ai', 'nazorat', 'nosozlik', 'hujjat', 'cameras', 'avto'] },
  { key: 'tools', items: ['yordam', 'excel', 'settings'] },
]

/**
 * Har bir rolning ish joyi — kun davomida shu tartibda ishlatadigan sahifalari.
 * Menyuning birinchi guruhi va telefonning pastki menyusi shundan olinadi.
 * Ruxsati bo'lmagan sahifa (admin olib qo'ygan bo'lsa) avtomatik tushib qoladi.
 */
export const ROLE_WORK: Record<AppRole, readonly NavKey[]> = {
  // Kassir: kunlik sotuv → naqd pul (kupyuralar bo'yicha sanash) → kolonka → sotuvlar → nasiya → terminal
  cashier: ['dashboard', 'kassa', 'cash', 'kolonka', 'sotuv', 'nasiya', 'terminal'],
  // Operator (quyuvchi): kolonkalar, rezervuar o'lchovi, yoqilg'i qabuli, nosozlik, smena
  operator: ['dashboard', 'kolonka', 'rezervuar', 'qabul', 'nosozlik', 'shifts'],
  // Ega: rahbar paneli, kunlik hisobot, nazorat (muhr), AI, vazifalar
  owner: ['dashboard', 'rahbar', 'kunlik', 'hisob', 'nazorat', 'ai', 'vazifa'],
  // Boshqaruvchi: rezervuar, yoqilg'i qabuli, smenalar, vazifalar, nosozliklar (pul bo'limlarisiz)
  manager: ['dashboard', 'rezervuar', 'qabul', 'shifts', 'vazifa', 'nosozlik'],
  // Buxgalter: kunlik hisobot, kirim, xarajat, terminal (banklar), nasiya, hisobotlar
  accountant: [
    'dashboard',
    'kunlik',
    'kirim',
    'chiqim',
    'terminal',
    'nasiya',
    'reports',
    'hisob',
    'oylik',
  ],
  // Admin: tizim holati — nazorat, AI, avtomatika, rahbar paneli
  admin: ['dashboard', 'rahbar', 'nazorat', 'ai', 'avto', 'vazifa', 'hisob'],
}

/** Admin panel manzili (faqat administratorlar uchun, alohida ko'rinish) */
export const ADMIN_PATH = '/admin'

/** Mijoz paneli manzili: oddiy foydalanuvchilar faqat shu yerni ko'radi */
export const CUSTOMER_PATH = '/mijoz'

/** Manzil mijoz paneliga tegishlimi ("/mijoz", "/mijoz/narxlar" ...) */
export function isCustomerPath(pathname: string): boolean {
  return pathname === CUSTOMER_PATH || pathname.startsWith(`${CUSTOMER_PATH}/`)
}

/** Telefonning pastki menyusi: o'rtada "+" tugmasi, chetlarda 3 ta bo'lim va "Menyu" */
export const MOBILE_SLOTS = 3

/** Ruxsat berilgan bo'limlardan pastki menyuga chiqadiganlari — rolning ish tartibida */
export function pickMobilePrimary(role: AppRole, items: readonly NavItem[]): NavItem[] {
  return ROLE_WORK[role]
    .map((key) => items.find((item) => item.key === key))
    .filter((item): item is NavItem => item !== undefined)
    .slice(0, MOBILE_SLOTS)
}

export interface NavGroup {
  key: NavGroupKey
  items: NavItem[]
}

/** Rol uchun menyu guruhlari: avval "Mening ishim", keyin mavzular (bo'sh guruh ko'rinmaydi) */
export function menuGroups(role: AppRole, items: readonly NavItem[]): NavGroup[] {
  const find = (key: NavKey) => items.find((item) => item.key === key)
  const work = ROLE_WORK[role].map(find).filter((item): item is NavItem => item !== undefined)
  const used = new Set(work.map((item) => item.key))
  const topics = NAV_GROUPS.map((group) => ({
    key: group.key,
    items: group.items
      .filter((key) => !used.has(key))
      .map(find)
      .filter((item): item is NavItem => item !== undefined),
  }))
  return [{ key: 'work' as const, items: work }, ...topics].filter(
    (group) => group.items.length > 0,
  )
}

export function getNavItem(key: NavKey): NavItem {
  const item = NAV_ITEMS.find((candidate) => candidate.key === key)
  if (!item) throw new Error(`Menyu bo'limi topilmadi: ${key}`)
  return item
}

/** Kunni manzilidan o'qiydigan panellar (?kun=…) */
const DAY_PANELS: readonly NavKey[] = ['kassa', 'terminal', 'cash', 'kunlik', 'hisob']

/** Panelga havola: kun bilan ishlaydigan panel aynan shu kunda ochiladi */
export function panelPath(key: NavKey, day: string | null): string {
  const { path } = getNavItem(key)
  return DAY_PANELS.includes(key) ? dayLink(path, day) : path
}

/** Ochiq sahifaning menyudagi bandi (eng uzun mos manzil) */
export function navItemFromPath(pathname: string): NavItem | undefined {
  return NAV_ITEMS.filter((item) =>
    item.path === '/'
      ? pathname === '/'
      : pathname === item.path || pathname.startsWith(`${item.path}/`),
  ).sort((a, b) => b.path.length - a.path.length)[0]
}
