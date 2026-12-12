import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useQueryPersistence } from '@/lib/queryPersist'
import type { SupabaseConfigProblem } from '@/lib/supabase-config'
import {
  AuthContext,
  CUSTOMER_QUERY_KEY,
  MFA_QUERY_KEY,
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

  // Internetsiz ochilish uchun oxirgi ma'lumotlar xotirada (har foydalanuvchiniki alohida)
  useQueryPersistence(queryClient, userId)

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
            (query.queryKey[1] === PROFILE_QUERY_KEY[1] ||
              query.queryKey[1] === CUSTOMER_QUERY_KEY[1] ||
              query.queryKey[1] === MFA_QUERY_KEY[1]) &&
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
    // Admin akkauntni to'xtatsa yoki ruxsatni o'zgartirsa — ochiq turgan ilova ham
    // ko'pi bilan 5 daqiqada (yoki oynaga qaytilganda) buni biladi
    refetchInterval: 5 * 60_000,
    refetchOnWindowFocus: true,
  })

  // Xodim profili yo'q — balki bu mijoz (saytda o'zi ro'yxatdan o'tgan yoki Google orqali kirgan)
  const customerQuery = useQuery({
    queryKey: [...CUSTOMER_QUERY_KEY, userId],
    queryFn: () => {
      if (!gateway || !userId) throw new Error('customer query without user')
      return gateway.fetchCustomer(userId)
    },
    enabled: Boolean(gateway && userId && profileQuery.data === null),
    staleTime: 5 * 60_000,
  })

  // Admin uchun 2FA majburiy: parol to'g'ri bo'lsa ham, kod kiritilmaguncha ilova ochilmaydi
  // (baza ham kodsiz admin huquqlarini bermaydi — supabase/migrations/20261211120000_security.sql)
  const loadedProfile = profileQuery.data
  const needsMfa = Boolean(
    gateway && loadedProfile && loadedProfile.isActive && loadedProfile.role === 'admin',
  )
  const mfaQuery = useQuery({
    queryKey: [...MFA_QUERY_KEY, userId],
    queryFn: () => {
      if (!gateway) throw new Error('mfa query without gateway')
      return gateway.mfa.status()
    },
    enabled: needsMfa,
    staleTime: Infinity,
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
    if (profile === null) {
      const customer = customerQuery.data
      if (customer === undefined) {
        return customerQuery.isError ? { status: 'error' } : { status: 'loading' }
      }
      return customer ? { status: 'customer', customer } : { status: 'no-profile' }
    }
    if (!profile.isActive) return { status: 'inactive', profile }
    if (profile.role === 'admin') {
      const mfa = mfaQuery.data
      if (mfa === undefined) return mfaQuery.isError ? { status: 'error' } : { status: 'loading' }
      if (mfa.kind !== 'ok') return { status: 'mfa-required', profile, mfa }
    } else if (profile.station === null) {
      return { status: 'no-station', profile }
    } else if (profile.station?.needsTaxId && !profile.stationEntered) {
      return { status: 'station-required', profile, station: profile.station }
    }
    return { status: 'signed-in', profile }
  }, [
    gateway,
    configProblem,
    userId,
    profileQuery.isError,
    profileQuery.data,
    customerQuery.isError,
    customerQuery.data,
    mfaQuery.isError,
    mfaQuery.data,
  ])

  const refetchProfile = profileQuery.refetch
  const refetchCustomer = customerQuery.refetch
  const isCustomer = state.status === 'customer'
  const refetchMfa = mfaQuery.refetch

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      async signIn(email, password, taxId) {
        if (!gateway) return 'unknown'
        const error = await gateway.signIn(email, password, taxId)
        if (!error) {
          // Kirishlar tarixiga (kutmaymiz — kirish sekinlashmasin)
          void gateway.recordEvent('login')
          setUserId(await gateway.getUserId())
        }
        return error
      },
      async signUp(input) {
        if (!gateway) return { kind: 'error', code: 'unknown' }
        const result = await gateway.signUp(input)
        if (result.kind === 'signed-in') setUserId(await gateway.getUserId())
        return result
      },
      async signInWithGoogle() {
        if (!gateway) return 'unknown'
        return gateway.signInWithGoogle()
      },
      async enterStation(taxId) {
        if (!gateway) return 'unknown'
        const error = await gateway.enterStation(taxId)
        if (!error) await refetchProfile()
        return error
      },
      async switchBranch(branchId) {
        if (!gateway) return
        await gateway.selectBranch(branchId)
        // Oldingi shoxobchaning raqamlari bir lahza ham ko'rinmasin
        queryClient.removeQueries({
          predicate: (query) => query.queryKey[0] !== PROFILE_QUERY_KEY[0],
        })
        await refetchProfile()
      },
      async authSettings() {
        if (!gateway) return { google: false, signup: false }
        return gateway.authSettings()
      },
      async signOut(reason = 'user') {
        if (!gateway) return
        // Sessiya yopilishidan oldin yozamiz (keyin bazaga yozish huquqi qolmaydi)
        await gateway.recordEvent(reason === 'idle' ? 'idle_logout' : 'logout')
        await gateway.signOut()
        setUserId(null)
      },
      async refreshProfile() {
        await refetchProfile()
        if (isCustomer) await refetchCustomer()
        if (needsMfa) await refetchMfa()
      },
      mfa: gateway?.mfa ?? null,
      async completeMfa() {
        // Kod bilan kirgandan keyin baza haqiqiy ruxsatlarni beradi — profilni ham yangilaymiz
        await Promise.all([refetchMfa(), refetchProfile()])
      },
      async recordEvent(kind) {
        await gateway?.recordEvent(kind)
      },
    }),
    [
      state,
      gateway,
      queryClient,
      refetchProfile,
      refetchCustomer,
      isCustomer,
      refetchMfa,
      needsMfa,
    ],
  )

  return <AuthContext value={value}>{children}</AuthContext>
}
