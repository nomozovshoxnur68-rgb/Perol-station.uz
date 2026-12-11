import { useMemo } from 'react'
import { canOpenAdmin } from '@/features/admin/admin-nav'
import { canAccess } from '@/features/auth/permissions'
import { useAuth } from '@/features/auth/useAuth'
import { menuGroups, NAV_ITEMS, pickMobilePrimary, type NavGroup } from './navigation'

export type { NavGroup } from './navigation'

/**
 * Joriy foydalanuvchiga (rol + alohida ruxsatlar) ochiq menyu bo'limlari.
 * Sidebar, pastki menyu va qidiruv shu ro'yxatdan foydalanadi.
 * Guruhlar rolga qarab: avval "Mening ishim", keyin mavzular.
 */
export function useNavItems() {
  const { state } = useAuth()
  const profile = state.status === 'signed-in' ? state.profile : null
  return useMemo(() => {
    const items = profile ? NAV_ITEMS.filter((item) => canAccess(profile, item.key)) : []
    const primary = profile ? pickMobilePrimary(profile.role, items) : []
    const groups: NavGroup[] = profile ? menuGroups(profile.role, items) : []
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
