import {
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  CalendarCheck,
  CalendarClock,
  Car,
  Cctv,
  Contact,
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
import { ADMIN_PATH } from '@/app/navigation'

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

export interface AdminNavItem {
  key: AdminPageKey
  /** /admin ichidagi yo'l ('' — bosh sahifa) */
  segment: string
  icon: LucideIcon
  /** Menyuda "YANGI" belgisi */
  isNew?: boolean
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
      { key: 'security', segment: 'security', icon: LockKeyhole, isNew: true },
    ],
  },
  {
    // Mijozlar ko'radigan narsalar: filiallar (manzil, ish vaqti, narx, bosim) va mijozlar ro'yxati
    key: 'clients',
    items: [
      { key: 'branches', segment: 'branches', icon: MapPinned, isNew: true },
      { key: 'customers', segment: 'customers', icon: UserRound, isNew: true },
    ],
  },
  {
    key: 'people',
    items: [
      { key: 'users', segment: 'users', icon: Users },
      { key: 'employees', segment: 'employees', icon: Contact, isNew: true },
      { key: 'shifts', segment: 'shifts', icon: CalendarClock, isNew: true },
      { key: 'roles', segment: 'roles', icon: KeyRound },
      { key: 'activity', segment: 'activity', icon: History },
    ],
  },
  {
    key: 'sales',
    items: [
      { key: 'sales', segment: 'sales', icon: Car, isNew: true },
      { key: 'fuelTypes', segment: 'fuel', icon: Fuel },
      { key: 'deliveries', segment: 'deliveries', icon: Truck },
      { key: 'stock', segment: 'stock', icon: Gauge },
      { key: 'cameras', segment: 'cameras', icon: Cctv, isNew: true },
    ],
  },
  {
    key: 'finance',
    items: [
      { key: 'daily', segment: 'daily', icon: CalendarCheck, isNew: true },
      { key: 'income', segment: 'income', icon: ArrowDownLeft, isNew: true },
      { key: 'expenses', segment: 'expenses', icon: ArrowUpRight, isNew: true },
      { key: 'cash', segment: 'cash', icon: Wallet, isNew: true },
      { key: 'categories', segment: 'categories', icon: Tags, isNew: true },
      { key: 'excel', segment: 'excel', icon: FileSpreadsheet, isNew: true },
    ],
  },
  {
    key: 'settings',
    items: [
      { key: 'settings', segment: 'settings', icon: Settings, isNew: true },
      { key: 'station', segment: 'station', icon: Building2 },
    ],
  },
]

export const ADMIN_ITEMS: readonly AdminNavItem[] = ADMIN_NAV.flatMap((group) => group.items)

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
