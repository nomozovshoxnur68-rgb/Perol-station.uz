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
import { canAccess, canReceiveFuel, canRecordSales } from '@/features/auth/permissions'
import type { AppRole } from '@/features/auth/types'
import { useCurrentProfile } from '@/features/auth/useAuth'

export type QuickActionKey = 'sale' | 'report' | 'excel' | 'camera' | 'delivery' | 'expense'

export interface QuickAction {
  key: QuickActionKey
  /** Qaysi sahifaga olib boradi (manzil + qo'shimcha buyruq) */
  to: string
  target: NavKey
  icon: LucideIcon
  /** Rang: tugma foni va belgi */
  tint: string
}

const ACTIONS: readonly Omit<QuickAction, 'to'>[] = [
  {
    key: 'sale',
    target: 'vehicles',
    icon: FilePlus2,
    tint: 'from-blue-500 to-blue-700 shadow-[0_10px_30px_-10px_rgba(59,130,246,0.9)]',
  },
  {
    key: 'report',
    target: 'reports',
    icon: FileText,
    tint: 'from-sky-500 to-indigo-600 shadow-[0_10px_30px_-10px_rgba(14,165,233,0.8)]',
  },
  {
    key: 'excel',
    target: 'excel',
    icon: FileSpreadsheet,
    tint: 'from-emerald-500 to-emerald-700 shadow-[0_10px_30px_-10px_rgba(16,185,129,0.8)]',
  },
  {
    key: 'camera',
    target: 'cameras',
    icon: Cctv,
    tint: 'from-violet-500 to-indigo-700 shadow-[0_10px_30px_-10px_rgba(139,92,246,0.85)]',
  },
  {
    key: 'delivery',
    target: 'fuel',
    icon: Truck,
    tint: 'from-orange-500 to-orange-700 shadow-[0_10px_30px_-10px_rgba(249,115,22,0.8)]',
  },
  {
    key: 'expense',
    target: 'finance',
    icon: Receipt,
    tint: 'from-rose-500 to-rose-700 shadow-[0_10px_30px_-10px_rgba(244,63,94,0.8)]',
  },
]

/** Sahifaga qo'shimcha buyruq: masalan, yangi yozuv oynasini darhol ochish */
const SEARCH: Partial<Record<QuickActionKey, string>> = {
  sale: '?new=1',
  delivery: '?new=delivery',
  expense: '?new=expense',
}

const ACTION_ALLOWED: Partial<Record<QuickActionKey, (role: AppRole) => boolean>> = {
  sale: canRecordSales,
  delivery: canReceiveFuel,
}

/**
 * Foydalanuvchi bajara oladigan tezkor amallar. Ochib bo'lmaydigan bo'limga yoki
 * bajarib bo'lmaydigan amalga olib boradigan tugma ko'rsatilmaydi
 * (masalan, buxgalter mashinalarni ko'radi, lekin sotuv kiritmaydi).
 */
export function useQuickActions(): QuickAction[] {
  const { role } = useCurrentProfile()
  return useMemo(
    () =>
      ACTIONS.filter(
        (action) => canAccess(role, action.target) && (ACTION_ALLOWED[action.key]?.(role) ?? true),
      ).map((action) => ({
        ...action,
        to: `${getNavItem(action.target).path}${SEARCH[action.key] ?? ''}`,
      })),
    [role],
  )
}
