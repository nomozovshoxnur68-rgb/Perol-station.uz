import { useMemo } from 'react'
import { canAccess } from '@/features/auth/permissions'
import { useAuth } from '@/features/auth/useAuth'
import { NAV_ITEMS, pickMobilePrimary } from './navigation'

/**
 * Joriy foydalanuvchi roliga ruxsat berilgan menyu bo'limlari.
 * Sidebar, pastki menyu va qidiruv shu ro'yxatdan foydalanadi.
 */
export function useNavItems() {
  const { state } = useAuth()
  const role = state.status === 'signed-in' ? state.profile.role : null

  return useMemo(() => {
    const items = role ? NAV_ITEMS.filter((item) => canAccess(role, item.key)) : []
    const primary = pickMobilePrimary(items)
    return {
      items,
      primary,
      more: items.filter((item) => !primary.includes(item)),
      isAdmin: role === 'admin',
    }
  }, [role])
}
