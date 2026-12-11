import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FunctionsHttpError } from '@supabase/supabase-js'
import {
  PERMISSION_ACTIONS,
  PERMISSION_MODULES,
  ROLE_DEFAULTS,
  type ConfigurableRole,
  type PermAction,
  type PermFlags,
  type PermModule,
  type PermOverride,
  type PermissionSet,
} from '@/features/auth/permissions'
import type { AppRole } from '@/features/auth/types'
import { requireClient } from '@/lib/api-client'
import { isDemoMode } from '@/lib/demo'
import { AppError, toAppError } from '@/lib/errors'
import { ADMIN_KEYS } from './queries'
import type { AdminUser } from './types'

/**
 * Ruxsatlar va foydalanuvchi akkauntlari (super admin uchun):
 *   - rollar jadvali (role_permissions) va alohida istisnolar (user_permissions);
 *   - server funksiyasi "admin-users": yangi akkaunt, parolni tiklash, o'chirish.
 * Namuna rejimida hammasi faqat ekranda (serverga hech narsa yuborilmaydi).
 */

export type RoleMatrix = Record<ConfigurableRole, PermissionSet>
export type UserOverrides = Partial<Record<PermModule, PermOverride>>

export const CONFIGURABLE_ROLES: readonly ConfigurableRole[] = [
  'owner',
  'manager',
  'cashier',
  'operator',
  'accountant',
]

function emptySet(): PermissionSet {
  return Object.fromEntries(
    PERMISSION_MODULES.map((module) => [
      module,
      { view: false, create: false, edit: false, delete: false, admin: false, all: false },
    ]),
  ) as PermissionSet
}

function isModule(value: string): value is PermModule {
  return (PERMISSION_MODULES as readonly string[]).includes(value)
}

const ACCESS_KEYS = {
  matrix: (demo: boolean) => ['admin', 'access', 'matrix', demo ? 'demo' : 'live'] as const,
  overrides: (userId: string, demo: boolean) =>
    ['admin', 'access', 'user', userId, demo ? 'demo' : 'live'] as const,
}

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}

// ─── Rollar jadvali ──────────────────────────────────────────────────────────

async function fetchRoleMatrix(): Promise<RoleMatrix> {
  const { data, error } = await requireClient()
    .from('role_permissions')
    .select('role, module, can_view, can_create, can_edit, can_delete, can_admin, can_all')
  if (error) throw toAppError(error)
  const matrix = Object.fromEntries(
    CONFIGURABLE_ROLES.map((role) => [role, emptySet()]),
  ) as RoleMatrix
  for (const row of data) {
    if (!isModule(row.module) || !(row.role in matrix)) continue
    matrix[row.role][row.module] = {
      view: row.can_view,
      create: row.can_create,
      edit: row.can_edit,
      delete: row.can_delete,
      // Bazada hali yo'q bo'lsa (yangi migratsiya qo'llanmagan) — yo'q deb olamiz
      admin: row.can_admin === true,
      all: row.can_all === true,
    }
  }
  return matrix
}

export function useRoleMatrix() {
  const demo = useDemo()
  return useQuery<RoleMatrix>({
    queryKey: ACCESS_KEYS.matrix(demo),
    queryFn: () =>
      import.meta.env.DEV && demo ? structuredClone(ROLE_DEFAULTS) : fetchRoleMatrix(),
    staleTime: 30_000,
  })
}

export interface RoleCellChange {
  role: ConfigurableRole
  module: PermModule
  flags: PermFlags
}

/** Ko'rishsiz boshqa amal bo'lmaydi; ko'rish olib tashlansa — hammasi olib tashlanadi */
export function normalizeFlags(flags: PermFlags, changed: PermAction): PermFlags {
  if (changed === 'view' && !flags.view) {
    return { view: false, create: false, edit: false, delete: false, admin: false, all: false }
  }
  if (changed !== 'view' && flags[changed]) return { ...flags, view: true }
  return flags
}

export function useSaveRoleCell() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ role, module, flags }: RoleCellChange) => {
      if (import.meta.env.DEV && demo) return
      const { error } = await requireClient().from('role_permissions').upsert(
        {
          role,
          module,
          can_view: flags.view,
          can_create: flags.create,
          can_edit: flags.edit,
          can_delete: flags.delete,
          can_admin: flags.admin,
          can_all: flags.all,
        },
        { onConflict: 'role,module' },
      )
      if (error) throw toAppError(error)
    },
    // Ekranda darhol o'zgaradi; xato bo'lsa — serverdagi holat qayta o'qiladi
    onMutate: ({ role, module, flags }) => {
      queryClient.setQueryData<RoleMatrix>(ACCESS_KEYS.matrix(demo), (matrix) =>
        matrix ? { ...matrix, [role]: { ...matrix[role], [module]: flags } } : matrix,
      )
    },
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: ACCESS_KEYS.matrix(demo) })
    },
  })
}

// ─── Alohida odam uchun istisnolar ───────────────────────────────────────────

async function fetchUserOverrides(userId: string): Promise<UserOverrides> {
  const { data, error } = await requireClient()
    .from('user_permissions')
    .select('module, can_view, can_create, can_edit, can_delete, can_admin, can_all')
    .eq('user_id', userId)
  if (error) throw toAppError(error)
  const result: UserOverrides = {}
  for (const row of data) {
    if (!isModule(row.module)) continue
    result[row.module] = {
      view: row.can_view,
      create: row.can_create,
      edit: row.can_edit,
      delete: row.can_delete,
      admin: row.can_admin ?? null,
      all: row.can_all ?? null,
    }
  }
  return result
}

export function useUserOverrides(userId: string | null) {
  const demo = useDemo()
  return useQuery<UserOverrides>({
    queryKey: ACCESS_KEYS.overrides(userId ?? '', demo),
    queryFn: () => (import.meta.env.DEV && demo ? {} : fetchUserOverrides(userId ?? '')),
    enabled: userId !== null,
  })
}

export function isEmptyOverride(override: PermOverride | undefined): boolean {
  return !override || PERMISSION_ACTIONS.every((action) => override[action] === null)
}

export interface OverrideChange {
  userId: string
  module: PermModule
  override: PermOverride
}

export function useSaveUserOverride() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, module, override }: OverrideChange) => {
      if (import.meta.env.DEV && demo) return
      const client = requireClient()
      // Hammasi "rol bo'yicha" bo'lsa — istisno kerak emas, qatorni o'chiramiz
      if (isEmptyOverride(override)) {
        const { error } = await client
          .from('user_permissions')
          .delete()
          .eq('user_id', userId)
          .eq('module', module)
        if (error) throw toAppError(error)
        return
      }
      const { error } = await client.from('user_permissions').upsert(
        {
          user_id: userId,
          module,
          can_view: override.view,
          can_create: override.create,
          can_edit: override.edit,
          can_delete: override.delete,
          can_admin: override.admin,
          can_all: override.all,
        },
        { onConflict: 'user_id,module' },
      )
      if (error) throw toAppError(error)
    },
    onMutate: ({ userId, module, override }) => {
      queryClient.setQueryData<UserOverrides>(ACCESS_KEYS.overrides(userId, demo), (current) => {
        const next = { ...current }
        if (isEmptyOverride(override)) delete next[module]
        else next[module] = override
        return next
      })
    },
    onError: (_error, { userId }) => {
      void queryClient.invalidateQueries({ queryKey: ACCESS_KEYS.overrides(userId, demo) })
    },
  })
}

// ─── Server funksiyasi: akkauntlar ───────────────────────────────────────────

type ServerAction =
  | {
      action: 'create'
      email: string
      password: string
      fullName: string
      phone: string | null
      role: AppRole
      isActive: boolean
    }
  | { action: 'resetPassword'; userId: string; password: string }
  | { action: 'delete'; userId: string }

const SERVER_ERRORS: Record<string, AppError['code']> = {
  ONLY_ADMIN: 'forbidden',
  UNAUTHORIZED: 'reauthenticate',
  WEAK_PASSWORD: 'weakPassword',
  INVALID_EMAIL: 'invalidInput',
  EMAIL_TAKEN: 'emailTaken',
  LAST_ADMIN: 'lastAdmin',
  CANNOT_DELETE_SELF: 'forbidden',
  SERVER_NOT_CONFIGURED: 'serverMissing',
  ADMIN_IS_UNIQUE: 'adminUnique',
  MFA_REQUIRED: 'mfaRequired',
}

async function callServer(body: ServerAction): Promise<{ userId?: string }> {
  const { data, error } = await requireClient().functions.invoke<{
    ok?: boolean
    userId?: string
  }>('admin-users', { body })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const response = error.context as Response
      // 404 — funksiya hali o'rnatilmagan
      if (response.status === 404) throw new AppError('serverMissing')
      const payload = (await response.json().catch(() => null)) as { error?: string } | null
      const code = payload?.error ? SERVER_ERRORS[payload.error] : undefined
      throw new AppError(code ?? 'unknown', payload?.error ?? error.message)
    }
    // Tarmoq yoki funksiyaga umuman ulanib bo'lmadi
    throw new AppError('serverMissing', error.message)
  }
  return { userId: data?.userId }
}

export interface NewUser {
  email: string
  password: string
  fullName: string
  phone: string | null
  role: AppRole
  isActive: boolean
}

export function useCreateUser() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (user: NewUser) => {
      if (import.meta.env.DEV && demo) {
        const created: AdminUser = {
          id: `demo-${Date.now()}`,
          email: user.email,
          fullName: user.fullName,
          phone: user.phone,
          role: user.role,
          isActive: user.isActive,
          stationId: null,
          createdAt: new Date().toISOString(),
        }
        queryClient.setQueryData<AdminUser[]>(ADMIN_KEYS.users(true), (users) => [
          created,
          ...(users ?? []),
        ])
        return created.id
      }
      const result = await callServer({ action: 'create', ...user })
      return result.userId ?? null
    },
    onSettled: () => {
      if (demo) return
      void queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.all })
    },
  })
}

export function useResetPassword() {
  const demo = useDemo()
  return useMutation({
    mutationFn: async ({ userId, password }: { userId: string; password: string }) => {
      if (import.meta.env.DEV && demo) return
      await callServer({ action: 'resetPassword', userId, password })
    },
  })
}

export function useDeleteUser() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (userId: string) => {
      if (import.meta.env.DEV && demo) {
        queryClient.setQueryData<AdminUser[]>(ADMIN_KEYS.users(true), (users) =>
          users?.filter((user) => user.id !== userId),
        )
        return
      }
      await callServer({ action: 'delete', userId })
    },
    onSettled: () => {
      if (demo) return
      void queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.all })
    },
  })
}
