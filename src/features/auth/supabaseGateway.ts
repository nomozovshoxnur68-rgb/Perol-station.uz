import { isAuthRetryableFetchError, type AuthError } from '@supabase/supabase-js'
import { toAppError } from '@/lib/errors'
import type { AppSupabaseClient } from '@/lib/supabase'
import type { ProfileRow } from '@/types/database'
import { parsePermissions } from './permissions'
import type { AuthGateway, MfaGateway, Profile, SignInErrorCode } from './types'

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

/** Uzoq kutib qolmaslik uchun: ms ichida javob kelmasa — xato */
function withTimeout<T>(promise: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms)
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        clearTimeout(timer)
        reject(error instanceof Error ? error : new Error(String(error)))
      },
    )
  })
}

/** Ikki bosqichli tasdiq: Supabase Auth MFA (TOTP — Google Authenticator va shu kabilar) */
function createSupabaseMfa(client: AppSupabaseClient): MfaGateway {
  return {
    async status() {
      const { data, error } = await client.auth.mfa.getAuthenticatorAssuranceLevel()
      if (error) throw toAppError(error)
      if (data.currentLevel === 'aal2') return { kind: 'ok' }
      if (data.nextLevel === 'aal2') {
        const factors = await client.auth.mfa.listFactors()
        if (factors.error) throw toAppError(factors.error)
        const verified = factors.data.totp[0]
        if (verified) return { kind: 'needs-code', factorId: verified.id }
      }
      return { kind: 'needs-enroll' }
    },

    async enroll() {
      // Oldingi tugallanmagan urinishlar (QR ko'rsatilgan, lekin kod kiritilmagan) — tozalanadi
      const factors = await client.auth.mfa.listFactors()
      if (factors.error) throw toAppError(factors.error)
      for (const factor of factors.data.all) {
        if (factor.factor_type === 'totp' && factor.status === 'unverified') {
          await client.auth.mfa.unenroll({ factorId: factor.id })
        }
      }
      const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ')
      const { data, error } = await client.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: `Telefon ${stamp}`,
        issuer: 'Zapravka Manager',
      })
      if (error) throw toAppError(error)
      return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret }
    },

    async verify(factorId, code) {
      try {
        const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code })
        if (!error) return 'ok'
        if (isAuthRetryableFetchError(error)) return 'network'
        if (error.status === 429 || error.code === 'over_request_rate_limit') return 'rateLimited'
        return 'invalid'
      } catch {
        return 'network'
      }
    },

    async listDevices() {
      const { data, error } = await client.auth.mfa.listFactors()
      if (error) throw toAppError(error)
      return data.totp.map((factor) => ({
        id: factor.id,
        name: factor.friendly_name ?? 'Telefon',
        createdAt: factor.created_at,
      }))
    },

    async removeDevice(factorId) {
      const { error } = await client.auth.mfa.unenroll({ factorId })
      if (error) throw toAppError(error)
    },
  }
}

/** Supabase Auth orqali ishlaydigan haqiqiy kirish tizimi */
export function createSupabaseGateway(client: AppSupabaseClient): AuthGateway {
  return {
    mfa: createSupabaseMfa(client),

    async recordEvent(kind) {
      try {
        const agent = typeof navigator === 'undefined' ? null : navigator.userAgent.slice(0, 400)
        await withTimeout(client.rpc('record_login', { p_kind: kind, p_user_agent: agent }), 4000)
      } catch {
        // Tarixga yozilmasa ham kirish/chiqish to'xtamasligi kerak
      }
    },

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
