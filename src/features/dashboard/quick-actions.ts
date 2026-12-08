import {
  Cctv,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  Receipt,
  Truck,
  type LucideIcon,
} from 'lucide-react'
import { useMemo } from 'react'
import { getNavItem, type NavKey } from '@/app/navigation'
import {
  canAccess,
  canReceiveFuel,
  canRecordSales,
  type PermissionSubject,
} from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'

export type QuickActionKey = 'sale' | 'report' | 'excel' | 'camera' | 'delivery' | 'expense'

export interface QuickAction {
  key: QuickActionKey
  /** Qaysi sahifaga olib boradi (manzil + qo'shimcha buyruq) */
  to: string
  target: NavKey
  icon: LucideIcon
  /** Belgi ostidagi yumshoq rangli fon va belgi rangi */
  tint: string
}

const ACTIONS: readonly Omit<QuickAction, 'to'>[] = [
  {
    key: 'sale',
    target: 'vehicles',
    icon: FilePlus2,
    tint: 'bg-blue-500/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400',
  },
  {
    key: 'report',
    target: 'reports',
    icon: FileText,
    tint: 'bg-sky-500/10 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400',
  },
  {
    key: 'excel',
    target: 'excel',
    icon: FileSpreadsheet,
    tint: 'bg-emerald-500/10 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400',
  },
  {
    key: 'camera',
    target: 'cameras',
    icon: Cctv,
    tint: 'bg-violet-500/10 text-violet-600 dark:bg-violet-500/15 dark:text-violet-400',
  },
  {
    key: 'delivery',
    target: 'fuel',
    icon: Truck,
    tint: 'bg-orange-500/10 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400',
  },
  {
    key: 'expense',
    target: 'finance',
    icon: Receipt,
    tint: 'bg-rose-500/10 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400',
  },
]

/** Sahifaga qo'shimcha buyruq: masalan, yangi yozuv oynasini darhol ochish */
const SEARCH: Partial<Record<QuickActionKey, string>> = {
  sale: '?new=1',
  delivery: '?new=delivery',
  expense: '?new=expense',
}

const ACTION_ALLOWED: Partial<Record<QuickActionKey, (subject: PermissionSubject) => boolean>> = {
  sale: canRecordSales,
  delivery: canReceiveFuel,
}

/**
 * Foydalanuvchi bajara oladigan tezkor amallar. Ochib bo'lmaydigan bo'limga yoki
 * bajarib bo'lmaydigan amalga olib boradigan tugma ko'rsatilmaydi
 * (masalan, buxgalter mashinalarni ko'radi, lekin sotuv kiritmaydi).
 */
export function useQuickActions(): QuickAction[] {
  const profile = useCurrentProfile()
  return useMemo(
    () =>
      ACTIONS.filter(
        (action) =>
          canAccess(profile, action.target) && (ACTION_ALLOWED[action.key]?.(profile) ?? true),
      ).map((action) => ({
        ...action,
        to: `${getNavItem(action.target).path}${SEARCH[action.key] ?? ''}`,
      })),
    [profile],
  )
}
