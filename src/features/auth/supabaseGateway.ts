import { isAuthRetryableFetchError, type AuthError } from '@supabase/supabase-js'
import { toAppError } from '@/lib/errors'
import type { AppSupabaseClient } from '@/lib/supabase'
import type { ProfileRow } from '@/types/database'
import { parsePermissions } from './permissions'
import type { AuthGateway, Profile, SignInErrorCode } from './types'

export const PROFILE_COLUMNS = 'id, email, full_name, phone, role, is_active'

export function mapProfile(
  row: Pick<ProfileRow, 'id' | 'email' | 'full_name' | 'phone' | 'role' | 'is_active'>,
): Profile {
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    phone: row.phone,
    role: row.role,
    isActive: row.is_active,
  }
}

function mapSignInError(error: AuthError): SignInErrorCode {
  if (isAuthRetryableFetchError(error)) return 'network'
  if (error.code === 'invalid_credentials') return 'invalidCredentials'
  if (error.code === 'email_not_confirmed') return 'emailNotConfirmed'
  if (error.status === 429 || error.code === 'over_request_rate_limit') return 'rateLimited'
  return 'unknown'
}

/** Supabase Auth orqali ishlaydigan haqiqiy kirish tizimi */
export function createSupabaseGateway(client: AppSupabaseClient): AuthGateway {
  return {
    async getUserId() {
      const { data } = await client.auth.getSession()
      return data.session?.user.id ?? null
    },

    subscribe(listener) {
      // Diqqat: bu funksiya ichida boshqa Supabase so'rovini chaqirmaymiz (kutib qolishi mumkin)
      const { data } = client.auth.onAuthStateChange((_event, session) => {
        listener(session?.user.id ?? null)
      })
      return () => data.subscription.unsubscribe()
    },

    async signIn(email, password) {
      try {
        const { error } = await client.auth.signInWithPassword({ email, password })
        return error ? mapSignInError(error) : null
      } catch {
        return 'network'
      }
    },

    async signOut() {
      // "local" — faqat shu qurilmadagi sessiya yopiladi
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) throw toAppError(error)
    },

    async fetchProfile(userId) {
      const { data, error } = await client
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .eq('id', userId)
        .maybeSingle()
      if (error) throw toAppError(error)
      if (!data) return null
      const profile = mapProfile(data)
      if (!profile.isActive) return profile
      // Haqiqiy ruxsatlar (admin panelda berilgan). Baza hali yangilanmagan bo'lsa —
      // rolning boshlang'ich ruxsatlari bilan davom etamiz (asosiy himoya baribir RLS'da).
      const permissions = await client.rpc('my_permissions')
      return {
        ...profile,
        permissions: parsePermissions(permissions.error ? null : permissions.data, profile.role),
      }
    },
  }
}
