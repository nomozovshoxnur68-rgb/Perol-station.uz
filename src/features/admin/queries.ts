import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { AppRole } from '@/features/auth/types'
import { updateOwnProfile, updateUserAccess } from '@/features/settings/api'
import { isDemoMode } from '@/lib/demo'
import { fetchAdminOverview, fetchAdminUsers, fetchAuditLogs } from './api'
import type { AdminOverview, AdminUser, AuditFilters, AuditPage } from './types'

export const ADMIN_KEYS = {
  all: ['admin'] as const,
  overview: (demo: boolean) => ['admin', 'overview', demo ? 'demo' : 'live'] as const,
  users: (demo: boolean) => ['admin', 'users', demo ? 'demo' : 'live'] as const,
  audit: (filters: AuditFilters, demo: boolean) =>
    ['admin', 'audit', filters, demo ? 'demo' : 'live'] as const,
}

// import.meta.env.DEV build paytida "false" ga almashadi va demo kodi tashlab yuboriladi
function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}

export function useAdminOverview() {
  const demo = useDemo()
  return useQuery<AdminOverview>({
    queryKey: ADMIN_KEYS.overview(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? import('./demo-data').then((module) => module.createDemoOverview(new Date()))
        : fetchAdminOverview(),
  })
}

export function useAdminUsers() {
  const demo = useDemo()
  return useQuery<AdminUser[]>({
    queryKey: ADMIN_KEYS.users(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? import('./demo-data').then((module) => module.createDemoUsers(new Date()))
        : fetchAdminUsers(),
  })
}

export function useAuditLogs(filters: AuditFilters) {
  const demo = useDemo()
  return useQuery<AuditPage>({
    queryKey: ADMIN_KEYS.audit(filters, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? import('./demo-data').then((module) => module.createDemoAuditPage(new Date(), filters))
        : fetchAuditLogs(filters),
    placeholderData: keepPreviousData,
  })
}

export interface AccessChange {
  userId: string
  role?: AppRole
  isActive?: boolean
}

/**
 * Rol yoki faollikni o'zgartirish. Namuna rejimida — faqat ekrandagi ro'yxat o'zgaradi
 * (serverga hech narsa yuborilmaydi).
 */
export function useUpdateUserAccess() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, role, isActive }: AccessChange) => {
      if (import.meta.env.DEV && demo) {
        queryClient.setQueryData<AdminUser[]>(ADMIN_KEYS.users(true), (users) =>
          users?.map((user) =>
            user.id === userId
              ? { ...user, role: role ?? user.role, isActive: isActive ?? user.isActive }
              : user,
          ),
        )
        return
      }
      await updateUserAccess(userId, { role, isActive })
    },
    onSettled: () => {
      if (demo) return
      void queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.all })
      void queryClient.invalidateQueries({ queryKey: ['settings', 'profiles'] })
    },
  })
}

export interface ProfileChange {
  userId: string
  fullName: string
  phone: string | null
}

/** Foydalanuvchi ismi va telefonini o'zgartirish (admin). Namuna rejimida — faqat ekranda. */
export function useUpdateUserProfile() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, fullName, phone }: ProfileChange) => {
      if (import.meta.env.DEV && demo) {
        queryClient.setQueryData<AdminUser[]>(ADMIN_KEYS.users(true), (users) =>
          users?.map((user) => (user.id === userId ? { ...user, fullName, phone } : user)),
        )
        return
      }
      await updateOwnProfile(userId, { fullName, phone })
    },
    onSettled: () => {
      if (demo) return
      void queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.all })
      void queryClient.invalidateQueries({ queryKey: ['settings', 'profiles'] })
    },
  })
}
