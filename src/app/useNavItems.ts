import { useMemo } from 'react'
import { canOpenAdmin } from '@/features/admin/admin-nav'
import { canAccess } from '@/features/auth/permissions'
import { useAuth } from '@/features/auth/useAuth'
import {
  NAV_GROUPS,
  NAV_ITEMS,
  pickMobilePrimary,
  type NavGroupKey,
  type NavItem,
} from './navigation'

export interface NavGroup {
  key: NavGroupKey
  items: NavItem[]
}

/**
 * Joriy foydalanuvchiga (rol + alohida ruxsatlar) ochiq menyu bo'limlari.
 * Sidebar, pastki menyu va qidiruv shu ro'yxatdan foydalanadi.
 */
export function useNavItems() {
  const { state } = useAuth()
  const profile = state.status === 'signed-in' ? state.profile : null
  return useMemo(() => {
    const items = profile ? NAV_ITEMS.filter((item) => canAccess(profile, item.key)) : []
    const primary = pickMobilePrimary(items)
    // Guruhlar: bo'sh qolgan guruh (masalan, kassirda "Jamoa") ko'rsatilmaydi
    const groups: NavGroup[] = NAV_GROUPS.map((group) => ({
      key: group.key,
      items: group.items
        .map((key) => items.find((item) => item.key === key))
        .filter((item): item is NavItem => item !== undefined),
    })).filter((group) => group.items.length > 0)
    return {
      items,
      groups,
      primary,
      more: items.filter((item) => !primary.includes(item)),
      // Admin panelga havola: admin yoki admin bo'lim bergan xodim
      showAdmin: profile ? canOpenAdmin(profile) : false,
    }
    // Rol yoki alohida ruxsatlar o'zgarsa (profil qayta o'qilganda) — menyu ham yangilanadi
  }, [profile])
}
