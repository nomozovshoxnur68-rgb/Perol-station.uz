import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { LoginEventKind } from '@/features/auth/types'
import { ensureAffected, requireClient } from '@/lib/api-client'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import { DEFAULT_IDLE_MINUTES, type IdleSettings } from '@/features/auth/idle'

/**
 * Xavfsizlik sahifasi (faqat admin): kirishlar tarixi va avtomatik chiqish sozlamalari.
 * Himoya bazada: login_events ni admin (2FA bilan) hammasini, boshqalar faqat o'zinikini
 * ko'radi; security_settings ni faqat admin o'zgartiradi.
 */

export const LOGIN_EVENT_KINDS: readonly LoginEventKind[] = [
  'login',
  'mfa_ok',
  'mfa_failed',
  'mfa_enrolled',
  'mfa_removed',
  'logout',
  'idle_logout',
]

export interface LoginEvent {
  id: number
  userId: string
  kind: LoginEventKind
  ip: string | null
  userAgent: string | null
  createdAt: string
}

export interface LoginEventFilters {
  userId: string | null
  kind: LoginEventKind | null
}

/** Bir martada ko'rsatiladigan oxirgi hodisalar soni */
export const LOGIN_EVENTS_LIMIT = 200

const SECURITY_KEYS = {
  events: (filters: LoginEventFilters, demo: boolean) =>
    ['admin', 'security', 'events', filters, demo ? 'demo' : 'live'] as const,
  settings: (demo: boolean) => ['admin', 'security', 'settings', demo ? 'demo' : 'live'] as const,
  devices: (demo: boolean) => ['admin', 'security', 'devices', demo ? 'demo' : 'live'] as const,
}

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}

// ─── Qurilma nomi (brauzer + tizim) ───────────────────────────────────────────

/** "Mozilla/5.0 (Windows NT 10.0...) Chrome/131..." → "Chrome · Windows" */
export function describeAgent(agent: string | null): string {
  if (!agent) return '—'
  const browser = /Edg\//.test(agent)
    ? 'Edge'
    : /OPR\/|Opera/.test(agent)
      ? 'Opera'
      : /YaBrowser/.test(agent)
        ? 'Yandex'
        : /Firefox\//.test(agent)
          ? 'Firefox'
          : /Chrome\/|CriOS/.test(agent)
            ? 'Chrome'
            : /Safari\//.test(agent)
              ? 'Safari'
              : null
  const system = /Android/.test(agent)
    ? 'Android'
    : /iPhone|iPad|iOS/.test(agent)
      ? 'iOS'
      : /Windows/.test(agent)
        ? 'Windows'
        : /Mac OS X|Macintosh/.test(agent)
          ? 'macOS'
          : /Linux/.test(agent)
            ? 'Linux'
            : null
  const parts = [browser, system].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : agent.slice(0, 40)
}

// ─── Namuna rejimi uchun ma'lumot ────────────────────────────────────────────

function demoEvents(now: Date): LoginEvent[] {
  const agentPc =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
  const agentPhone =
    'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
  const rows: [number, LoginEventKind, string, string][] = [
    [5, 'mfa_ok', '213.230.64.10', agentPc],
    [6, 'login', '213.230.64.10', agentPc],
    [95, 'mfa_failed', '185.139.137.4', agentPhone],
    [96, 'login', '185.139.137.4', agentPhone],
    [180, 'idle_logout', '213.230.64.10', agentPc],
    [600, 'logout', '213.230.64.10', agentPc],
  ]
  return rows.map(([minutesAgo, kind, ip, agent], index) => ({
    id: index + 1,
    userId: 'demo-user',
    kind,
    ip,
    userAgent: agent,
    createdAt: new Date(now.getTime() - minutesAgo * 60_000).toISOString(),
  }))
}

// ─── Kirishlar tarixi ────────────────────────────────────────────────────────

export async function fetchLoginEvents({ userId, kind }: LoginEventFilters): Promise<LoginEvent[]> {
  let query = requireClient()
    .from('login_events')
    .select('id, user_id, kind, ip, user_agent, created_at')
    .order('created_at', { ascending: false })
    .limit(LOGIN_EVENTS_LIMIT)
  if (userId) query = query.eq('user_id', userId)
  if (kind) query = query.eq('kind', kind)
  const { data, error } = await query
  if (error) throw toAppError(error)
  return data.map((row) => ({
    id: row.id,
    userId: row.user_id,
    kind: row.kind,
    ip: row.ip,
    userAgent: row.user_agent,
    createdAt: row.created_at,
  }))
}

export function useLoginEvents(filters: LoginEventFilters) {
  const demo = useDemo()
  return useQuery({
    queryKey: SECURITY_KEYS.events(filters, demo),
    queryFn: async () => {
      if (import.meta.env.DEV && demo) {
        return demoEvents(new Date()).filter(
          (event) =>
            (!filters.kind || event.kind === filters.kind) &&
            (!filters.userId || event.userId === filters.userId),
        )
      }
      return fetchLoginEvents(filters)
    },
  })
}

/** So'nggi 24 soatdagi noto'g'ri 2FA kodlari (ogohlantirish uchun) */
export function countRecentFailures(events: LoginEvent[], now: Date): number {
  const since = now.getTime() - 24 * 60 * 60_000
  return events.filter(
    (event) => event.kind === 'mfa_failed' && new Date(event.createdAt).getTime() >= since,
  ).length
}

// ─── Avtomatik chiqish sozlamalari ───────────────────────────────────────────

export const IDLE_LIMITS = {
  admin: { min: 5, max: 240 },
  staff: { min: 5, max: 720 },
} as const

export async function fetchSecuritySettings(): Promise<IdleSettings> {
  const { data, error } = await requireClient()
    .from('security_settings')
    .select('admin_idle_minutes, staff_idle_minutes')
    .maybeSingle()
  if (error) throw toAppError(error)
  return data
    ? { adminMinutes: data.admin_idle_minutes, staffMinutes: data.staff_idle_minutes }
    : { adminMinutes: DEFAULT_IDLE_MINUTES.admin, staffMinutes: DEFAULT_IDLE_MINUTES.staff }
}

export async function updateSecuritySettings(values: IdleSettings): Promise<void> {
  const { data, error } = await requireClient()
    .from('security_settings')
    .update({
      admin_idle_minutes: values.adminMinutes,
      staff_idle_minutes: values.staffMinutes,
    })
    .eq('id', 1)
    .select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export function useSecuritySettings() {
  const demo = useDemo()
  return useQuery({
    queryKey: SECURITY_KEYS.settings(demo),
    queryFn: async (): Promise<IdleSettings> =>
      import.meta.env.DEV && demo
        ? { adminMinutes: DEFAULT_IDLE_MINUTES.admin, staffMinutes: DEFAULT_IDLE_MINUTES.staff }
        : fetchSecuritySettings(),
  })
}

export function useSaveSecuritySettings() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (values: IdleSettings) => {
      if (import.meta.env.DEV && demo) {
        queryClient.setQueryData(SECURITY_KEYS.settings(demo), values)
        return
      }
      await updateSecuritySettings(values)
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'security', 'settings'] })
      // Ilovaning o'zidagi taymer ham yangi qiymatni olsin
      void queryClient.invalidateQueries({ queryKey: ['auth', 'idle-settings'] })
    },
  })
}

export { SECURITY_KEYS }
