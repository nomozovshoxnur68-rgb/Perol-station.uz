import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PROFILE_QUERY_KEY } from '@/features/auth/auth-context'
import type { AppRole } from '@/features/auth/types'
import { useCurrentProfile } from '@/features/auth/useAuth'
import type { Branch } from '@/features/customer/types'
import { requireClient } from '@/lib/api-client'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import { ADMIN_KEYS } from './queries'
import type { AdminUser } from './types'

/**
 * Xodimlarni zapravkaga va uning shoxobchalariga biriktirish.
 * Admin hammasiga kiradi. Boshqa har bir xodim bitta zapravkada ishlaydi: ega — uning hamma
 * shoxobchasiga, qolganlar — faqat biriktirilgan shoxobchasiga kiradi. Zapravkani faqat admin
 * belgilaydi; ega o'z zapravkasi ichida shoxobchalarni belgilaydi. Mijozlar bog'lanmaydi.
 */

/** user_id → shoxobcha id'lari */
export type StaffBranches = Record<string, string[]>

const STAFF_KEY = (demo: boolean) => ['admin', 'branch-staff', demo ? 'demo' : 'live'] as const

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}

/** Bu rol shoxobchaga biriktiriladimi (admin va ega — yo'q, ular zapravkadagi hammasiga kiradi) */
export function needsBranch(role: AppRole): boolean {
  return role !== 'admin' && role !== 'owner'
}

/** Admin/ega boshqa xodimlarni shoxobchaga biriktira oladi (bazada ham shunday) */
export function useCanAssignBranches(): boolean {
  const profile = useCurrentProfile()
  return profile.role === 'admin' || profile.role === 'owner'
}

async function fetchStaffBranches(): Promise<StaffBranches> {
  const { data, error } = await requireClient().from('branch_staff').select('branch_id, user_id')
  if (error) throw toAppError(error)
  const result: StaffBranches = {}
  for (const row of data) (result[row.user_id] ??= []).push(row.branch_id)
  return result
}

/** Namuna: xodimlar uchta shoxobchaga bo'lingan (zapravkasi: demo-data.ts; 8-xodimda hali yo'q) */
function demoStaffBranches(): StaffBranches {
  return {
    'demo-1': ['demo-branch-1', 'demo-branch-2'],
    'demo-2': ['demo-branch-1'],
    'demo-3': ['demo-branch-1'],
    'demo-4': ['demo-branch-1'],
    'demo-5': ['demo-branch-2'],
    'demo-6': ['demo-branch-2'],
    'demo-7': ['demo-branch-3'],
  }
}

export function useStaffBranches(enabled = true) {
  const demo = useDemo()
  return useQuery<StaffBranches>({
    queryKey: STAFF_KEY(demo),
    queryFn: () =>
      import.meta.env.DEV && demo ? Promise.resolve(demoStaffBranches()) : fetchStaffBranches(),
    enabled,
  })
}

export function useSetUserBranches() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, branchIds }: { userId: string; branchIds: string[] }) => {
      if (import.meta.env.DEV && demo) {
        queryClient.setQueryData<StaffBranches>(STAFF_KEY(true), (current) => ({
          ...current,
          [userId]: branchIds,
        }))
        return
      }
      const { error } = await requireClient().rpc('admin_set_user_branches', {
        p_user: userId,
        p_branches: branchIds,
      })
      if (error) throw toAppError(error)
    },
    onSettled: () => {
      if (demo) return
      void queryClient.invalidateQueries({ queryKey: STAFF_KEY(false) })
      void queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.all })
      // O'zining shoxobchalari o'zgargan bo'lishi mumkin (yuqoridagi tugma)
      void queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_KEY })
    },
  })
}

/** Admin: xodim qaysi zapravkada va uning qaysi shoxobchalarida ishlaydi */
export function useSetUserStation() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({
      userId,
      stationId,
      branchIds,
    }: {
      userId: string
      stationId: string
      branchIds: string[]
    }) => {
      if (import.meta.env.DEV && demo) {
        queryClient.setQueryData<StaffBranches>(STAFF_KEY(true), (current) => ({
          ...(current ?? demoStaffBranches()),
          [userId]: branchIds,
        }))
        queryClient.setQueryData<AdminUser[]>(ADMIN_KEYS.users(true), (users) =>
          users?.map((user) => (user.id === userId ? { ...user, stationId } : user)),
        )
        return
      }
      const { error } = await requireClient().rpc('admin_set_user_station', {
        p_user: userId,
        p_station: stationId,
        p_branches: branchIds,
      })
      if (error) throw toAppError(error)
    },
    onSettled: () => {
      if (demo) return
      void queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.all })
    },
  })
}

/** Zapravkada bitta shoxobcha bo'lsa — o'zi belgilanadi */
export function defaultBranches(branches: Branch[], stationId: string): string[] {
  const own = branches.filter((branch) => branch.stationId === stationId)
  return own.length === 1 && own[0] ? [own[0].id] : []
}

export function branchName(branch: Pick<Branch, 'name'>, language: 'uz' | 'ru'): string {
  return branch.name[language] || branch.name.uz
}
