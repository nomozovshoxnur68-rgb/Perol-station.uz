import {
  Cctv,
  FilePlus2,
  FileSpreadsheet,
  FileText,
  HandCoins,
  Receipt,
  Truck,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { useMemo } from 'react'
import { getNavItem, type NavKey } from '@/app/navigation'
import {
  can,
  canAccess,
  canReceiveFuel,
  canRecordSales,
  type PermissionSubject,
} from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'

export type QuickActionKey =
  'sale' | 'credit' | 'delivery' | 'expense' | 'fault' | 'report' | 'excel' | 'camera'

export interface QuickAction {
  key: QuickActionKey
  /** Qaysi sahifaga olib boradi (manzil + "?new=1" — forma ochiq holda) */
  to: string
  target: NavKey
  icon: LucideIcon
  /** Belgi ostidagi yumshoq rangli fon va belgi rangi */
  tint: string
}

const ACTIONS: readonly (Omit<QuickAction, 'to'> & { opensForm?: boolean })[] = [
  {
    key: 'sale',
    target: 'sotuv',
    icon: FilePlus2,
    opensForm: true,
    tint: 'bg-blue-500/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400',
  },
  {
    key: 'credit',
    target: 'nasiya',
    icon: HandCoins,
    opensForm: true,
    tint: 'bg-amber-500/10 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  },
  {
    key: 'delivery',
    target: 'qabul',
    icon: Truck,
    opensForm: true,
    tint: 'bg-orange-500/10 text-orange-600 dark:bg-orange-500/15 dark:text-orange-400',
  },
  {
    key: 'expense',
    target: 'chiqim',
    icon: Receipt,
    opensForm: true,
    tint: 'bg-rose-500/10 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400',
  },
  {
    key: 'fault',
    target: 'nosozlik',
    icon: Wrench,
    opensForm: true,
    tint: 'bg-slate-500/10 text-slate-700 dark:bg-slate-400/15 dark:text-slate-300',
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
]

/** Yozish ruxsati kerak bo'lgan amallar (ko'rish ruxsati sahifaning o'zida tekshiriladi) */
const ACTION_ALLOWED: Partial<Record<QuickActionKey, (subject: PermissionSubject) => boolean>> = {
  sale: canRecordSales,
  delivery: canReceiveFuel,
  credit: (subject) => can(subject, 'credit', 'create'),
  expense: (subject) => can(subject, 'finance', 'create'),
  fault: (subject) => can(subject, 'faults', 'create'),
}

/** Joriy foydalanuvchiga ruxsat berilgan tezkor amallar ("+" tugmasi va bosh sahifa) */
export function useQuickActions(): QuickAction[] {
  const profile = useCurrentProfile()
  return useMemo(
    () =>
      ACTIONS.filter(
        (action) =>
          canAccess(profile, action.target) && (ACTION_ALLOWED[action.key]?.(profile) ?? true),
      ).map(({ opensForm, ...action }) => ({
        ...action,
        to: `${getNavItem(action.target).path}${opensForm ? '?new=1' : ''}`,
      })),
    [profile],
  )
}
