import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CalendarCheck,
  CalendarClock,
  Car,
  Cctv,
  Contact,
  Cpu,
  FileSpreadsheet,
  Fuel,
  Gauge,
  History,
  KeyRound,
  LayoutDashboard,
  LockKeyhole,
  MapPinned,
  Settings,
  ShieldCheck,
  Tags,
  Truck,
  UserRound,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { ADMIN_PATH, type PanelKey } from '@/app/navigation'
import { can, type PermissionSubject, type PermModule } from '@/features/auth/permissions'

export type AdminPageKey =
  | 'overview'
  | 'system'
  | 'security'
  | 'users'
  | 'employees'
  | 'shifts'
  | 'roles'
  | 'activity'
  | 'sales'
  | 'fuelTypes'
  | 'deliveries'
  | 'stock'
  | 'cameras'
  | 'income'
  | 'expenses'
  | 'cash'
  | 'categories'
  | 'daily'
  | 'excel'
  | 'settings'
  | 'station'
  | 'branches'
  | 'customers'
  | 'devices'

export interface AdminNavItem {
  key: AdminPageKey
  /** /admin ichidagi yo'l ('' — bosh sahifa) */
  segment: string
  icon: LucideIcon
  /**
   * Shu sahifa qaysi ruxsat bo'limiga tayanadi. Bo'lsa — admin uni boshqa xodimga
   * "Admin panelda" belgisi bilan bera oladi. Yo'q bo'lsa — faqat admin uchun.
   */
  module?: PermModule
}

export type AdminGroupKey = 'overview' | 'clients' | 'people' | 'sales' | 'finance' | 'settings'

export interface AdminNavGroup {
  key: AdminGroupKey
  items: AdminNavItem[]
}

/** Admin panel menyusi — guruhlarga bo'lingan (ielts-x.uz/admin bilan bir xil tuzilish) */
export const ADMIN_NAV: readonly AdminNavGroup[] = [
  {
    key: 'overview',
    items: [
      { key: 'overview', segment: '', icon: LayoutDashboard },
      { key: 'system', segment: 'system', icon: ShieldCheck },
      { key: 'security', segment: 'security', icon: LockKeyhole },
    ],
  },
  {
    // Mijozlar ko'radigan narsalar: filiallar (manzil, ish vaqti, narx, bosim) va mijozlar ro'yxati
    key: 'clients',
    items: [
      { key: 'branches', segment: 'branches', icon: MapPinned, module: 'branches' },
      { key: 'customers', segment: 'customers', icon: UserRound, module: 'customers' },
    ],
  },
  {
    key: 'people',
    items: [
      { key: 'users', segment: 'users', icon: Users },
      { key: 'employees', segment: 'employees', icon: Contact, module: 'employees' },
      { key: 'shifts', segment: 'shifts', icon: CalendarClock, module: 'shifts' },
      { key: 'roles', segment: 'roles', icon: KeyRound },
      { key: 'activity', segment: 'activity', icon: History, module: 'audit' },
    ],
  },
  {
    key: 'sales',
    items: [
      { key: 'sales', segment: 'sales', icon: Car, module: 'vehicles' },
      { key: 'fuelTypes', segment: 'fuel', icon: Fuel, module: 'fuel' },
      { key: 'deliveries', segment: 'deliveries', icon: Truck, module: 'fuel' },
      { key: 'stock', segment: 'stock', icon: Gauge, module: 'fuel' },
      { key: 'cameras', segment: 'cameras', icon: Cctv, module: 'cameras' },
      // Kolonka, kamera va terminal qurilmalarini ulash (kalitlar) va sozlash
      { key: 'devices', segment: 'devices', icon: Cpu, module: 'kolonka' },
    ],
  },
  {
    key: 'finance',
    items: [
      { key: 'daily', segment: 'daily', icon: CalendarCheck, module: 'finance' },
      { key: 'income', segment: 'income', icon: ArrowDownLeft, module: 'finance' },
      { key: 'expenses', segment: 'expenses', icon: ArrowUpRight, module: 'finance' },
      { key: 'cash', segment: 'cash', icon: Wallet, module: 'cash' },
      { key: 'categories', segment: 'categories', icon: Tags, module: 'finance' },
      { key: 'excel', segment: 'excel', icon: FileSpreadsheet, module: 'excel' },
    ],
  },
  {
    key: 'settings',
    items: [
      { key: 'settings', segment: 'settings', icon: Settings },
      { key: 'station', segment: 'station', icon: Building2 },
    ],
  },
]

/** Panel sahifasi → admin paneldagi xuddi shunday sahifa */
export const ADMIN_TWINS: Partial<Record<PanelKey, AdminPageKey>> = {
  rezervuar: 'stock',
  sotuv: 'sales',
  qabul: 'deliveries',
  yoqilgi: 'fuelTypes',
  kunlik: 'daily',
  kirim: 'income',
  chiqim: 'expenses',
  cash: 'cash',
  employees: 'employees',
  shifts: 'shifts',
}

export const ADMIN_ITEMS: readonly AdminNavItem[] = ADMIN_NAV.flatMap((group) => group.items)

/**
 * Shu odam admin panelda qaysi sahifalarni ko'radi: admin — hammasini; boshqa xodim —
 * faqat admin "Admin panelda" belgisini bergan bo'limlarning sahifalarini.
 */
export function adminItemsFor(subject: PermissionSubject): AdminNavItem[] {
  const role = typeof subject === 'string' ? subject : subject.role
  if (role === 'admin') return [...ADMIN_ITEMS]
  return ADMIN_ITEMS.filter(
    (item) => item.module !== undefined && can(subject, item.module, 'admin'),
  )
}

/** Admin panelga kira oladimi (kamida bitta bo'lim berilgan) */
export function canOpenAdmin(subject: PermissionSubject): boolean {
  return adminItemsFor(subject).length > 0
}

/** Bo'lim → admin paneldagi sahifalari (Rollar sahifasida "nimalar ochiladi" deb ko'rsatiladi) */
export function adminPagesOf(module: PermModule): AdminNavItem[] {
  return ADMIN_ITEMS.filter((item) => item.module === module)
}

export function adminPath(segment: string): string {
  return segment ? `${ADMIN_PATH}/${segment}` : ADMIN_PATH
}

/** Manzildan joriy admin sahifasini topadi */
export function adminPageFromPath(pathname: string): AdminNavItem {
  const segment = pathname
    .replace(/\/+$/, '')
    .slice(ADMIN_PATH.length)
    .replace(/^\//, '')
    .split('/')[0]
  return ADMIN_ITEMS.find((item) => item.segment === segment) ?? ADMIN_ITEMS[0]
}
