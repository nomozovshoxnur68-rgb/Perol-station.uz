import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { SupabaseConfigProblem } from '@/lib/supabase-config'
import {
  AuthContext,
  PROFILE_QUERY_KEY,
  type AuthContextValue,
  type AuthState,
} from './auth-context'
import type { AuthGateway } from './types'

interface AuthProviderProps {
  /** null — Supabase sozlanmagan */
  gateway: AuthGateway | null
  configProblem?: SupabaseConfigProblem
  children: ReactNode
}

/**
 * Kim tizimda ekanini kuzatadi va butun ilovaga yetkazadi.
 * Foydalanuvchi chiqqanda keshdagi barcha ma'lumotlar o'chiriladi —
 * keyingi kirgan odam oldingisining ma'lumotini ko'rmasligi uchun.
 */
export function AuthProvider({ gateway, configProblem = 'missing', children }: AuthProviderProps) {
  const queryClient = useQueryClient()
  // undefined — hali bilmaymiz (yuklanmoqda), null — hech kim kirmagan
  const [userId, setUserId] = useState<string | null | undefined>(gateway ? undefined : null)

  useEffect(() => {
    if (!gateway) return
    let active = true
    gateway
      .getUserId()
      .then((id) => {
        if (active) setUserId(id)
      })
      .catch(() => {
        if (active) setUserId(null)
      })
    const unsubscribe = gateway.subscribe((id) => setUserId(id))
    return () => {
      active = false
      unsubscribe()
    }
  }, [gateway])

  // Foydalanuvchi chiqsa yoki boshqasi kirsa — oldingi foydalanuvchining keshini tozalaymiz
  const previousUserId = useRef<string | null | undefined>(undefined)
  useEffect(() => {
    const previous = previousUserId.current
    previousUserId.current = userId
    if (previous && previous !== userId) {
      queryClient.removeQueries({
        predicate: (query) =>
          !(
            query.queryKey[0] === PROFILE_QUERY_KEY[0] &&
            query.queryKey[1] === PROFILE_QUERY_KEY[1] &&
            query.queryKey[2] === userId
          ),
      })
    }
  }, [userId, queryClient])

  const profileQuery = useQuery({
    queryKey: [...PROFILE_QUERY_KEY, userId],
    queryFn: () => {
      if (!gateway || !userId) throw new Error('profile query without user')
      return gateway.fetchProfile(userId)
    },
    enabled: Boolean(gateway && userId),
    staleTime: 60_000,
  })

  const state = useMemo<AuthState>(() => {
    if (!gateway) return { status: 'not-configured', problem: configProblem }
    if (userId === undefined) return { status: 'loading' }
    if (userId === null) return { status: 'signed-out' }
    const profile = profileQuery.data
    // Profil hali kelmagan bo'lsa: xato yoki yuklanmoqda. Oldin yuklangan bo'lsa,
    // keyingi yangilashdagi vaqtinchalik xato foydalanuvchini tizimdan chiqarib yubormaydi.
    if (profile === undefined)
      return profileQuery.isError ? { status: 'error' } : { status: 'loading' }
    if (profile === null) return { status: 'no-profile' }
    if (!profile.isActive) return { status: 'inactive', profile }
    return { status: 'signed-in', profile }
  }, [gateway, configProblem, userId, profileQuery.isError, profileQuery.data])

  const refetchProfile = profileQuery.refetch

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      async signIn(email, password) {
        if (!gateway) return 'unknown'
        const error = await gateway.signIn(email, password)
        if (!error) setUserId(await gateway.getUserId())
        return error
      },
      async signOut() {
        if (!gateway) return
        await gateway.signOut()
        setUserId(null)
      },
      async refreshProfile() {
        await refetchProfile()
      },
    }),
    [state, gateway, refetchProfile],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
