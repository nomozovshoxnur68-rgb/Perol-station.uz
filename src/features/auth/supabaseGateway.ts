import {
  isAuthRetryableFetchError,
  type AuthError,
  type SupabaseClient,
} from '@supabase/supabase-js'
import { toAppError } from '@/lib/errors'
import type { AppSupabaseClient } from '@/lib/supabase'
import type { BranchJson, ProfileRow } from '@/types/database'
import { parsePermissions } from './permissions'
import type {
  AuthGateway,
  AuthSettings,
  BranchRef,
  Customer,
  MfaGateway,
  Profile,
  SignInErrorCode,
  SignUpErrorCode,
} from './types'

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

function mapSignUpError(error: AuthError): SignUpErrorCode {
  if (isAuthRetryableFetchError(error)) return 'network'
  if (error.code === 'user_already_exists' || error.code === 'email_exists') return 'emailTaken'
  if (error.code === 'weak_password') return 'weakPassword'
  if (error.code === 'signup_disabled' || error.code === 'email_provider_disabled') {
    return 'signupDisabled'
  }
  if (error.code === 'email_address_invalid' || error.code === 'validation_failed') {
    return 'invalidEmail'
  }
  if (
    error.status === 429 ||
    error.code === 'over_request_rate_limit' ||
    error.code === 'over_email_send_rate_limit'
  ) {
    return 'rateLimited'
  }
  return 'unknown'
}

/** Bazadagi shoxobcha (login_branches / my_branches) → ilovadagi ko'rinish */
export function mapBranch(row: BranchJson): BranchRef {
  return {
    id: row.id,
    nameUz: row.name_uz,
    nameRu: row.name_ru || row.name_uz,
    isMain: row.is_main,
  }
}

export const CUSTOMER_COLUMNS = 'id, email, full_name, phone'

interface CustomerRowLike {
  id: string
  email: string | null
  full_name: string | null
  phone: string | null
}

export function mapCustomer(row: CustomerRowLike): Customer {
  return { id: row.id, email: row.email, fullName: row.full_name ?? '', phone: row.phone }
}

/**
 * Kirish yoki email tasdig'idan keyin brauzer qaytadigan sahifa.
 * Supabase → Authentication → URL Configuration → Redirect URLs ro'yxatida bo'lishi kerak.
 */
function authRedirectUrl(): string {
  return `${window.location.origin}/login`
}

/** Supabase ochiq manzili va kaliti: Auth sozlamalarini (Google yoqilganmi va h.k.) o'qish uchun */
export interface SupabasePublicConfig {
  url: string
  key: string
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
export function createSupabaseGateway(
  client: AppSupabaseClient,
  config?: SupabasePublicConfig,
): AuthGateway {
  // Auth sozlamalari bir marta o'qiladi (xato bo'lsa — keyingi safar qayta)
  let settings: Promise<AuthSettings> | null = null
  // Kirishda tanlangan shoxobcha saqlanguncha profil (va ma'lumotlar) yuklanmaydi —
  // aks holda sahifa bir lahza oldingi shoxobchani ko'rsatib qo'yardi
  let branchReady: Promise<void> = Promise.resolve()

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

    async signIn(email, password, branchId) {
      let markReady: (() => void) | undefined
      if (branchId) {
        branchReady = new Promise<void>((resolve) => {
          markReady = resolve
        })
      }
      try {
        const { error } = await client.auth.signInWithPassword({ email, password })
        if (error) return mapSignInError(error)
        if (branchId) {
          const selected = await client.rpc('select_branch', { p_branch: branchId })
          if (selected.error && /BRANCH_FORBIDDEN/.test(selected.error.message)) {
            await client.auth.signOut({ scope: 'local' })
            return 'branchForbidden'
          }
          // Boshqa xato (masalan, baza hali yangilanmagan) — kirishni to'xtatmaymiz
        }
        return null
      } catch {
        return 'network'
      } finally {
        markReady?.()
      }
    },

    async loginBranches() {
      try {
        const { data, error } = await client.rpc('login_branches')
        if (error || !Array.isArray(data)) return []
        return data.map(mapBranch)
      } catch {
        return []
      }
    },

    async selectBranch(branchId) {
      const { error } = await client.rpc('select_branch', { p_branch: branchId })
      if (error) throw toAppError(error)
    },

    async signOut() {
      // "local" — faqat shu qurilmadagi sessiya yopiladi
      const { error } = await client.auth.signOut({ scope: 'local' })
      if (error) throw toAppError(error)
    },

    async signUp({ email, password, fullName }) {
      try {
        const { data, error } = await client.auth.signUp({
          email,
          password,
          options: { data: { full_name: fullName }, emailRedirectTo: authRedirectUrl() },
        })
        if (error) return { kind: 'error', code: mapSignUpError(error) }
        // Email tasdiqlash yoqilgan bo'lsa, sessiya darhol berilmaydi
        return data.session ? { kind: 'signed-in' } : { kind: 'confirm-email' }
      } catch {
        return { kind: 'error', code: 'network' }
      }
    },

    async signInWithGoogle() {
      try {
        const { error } = await client.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: authRedirectUrl(), queryParams: { prompt: 'select_account' } },
        })
        return error ? mapSignInError(error) : null
      } catch {
        return 'network'
      }
    },

    authSettings() {
      settings ??= (async (): Promise<AuthSettings> => {
        if (!config) return { google: false, signup: false }
        try {
          const response = await withTimeout(
            fetch(`${config.url}/auth/v1/settings`, { headers: { apikey: config.key } }),
            8000,
          )
          if (!response.ok) throw new Error(`settings ${response.status}`)
          const json = (await response.json()) as {
            external?: Record<string, unknown>
            disable_signup?: unknown
          }
          return { google: json.external?.google === true, signup: json.disable_signup !== true }
        } catch {
          // O'qib bo'lmadi — tugmalarni ko'rsatamiz (o'chiq bo'lsa, Supabase o'zi xato qaytaradi)
          settings = null
          return { google: true, signup: true }
        }
      })()
      return settings
    },

    async fetchCustomer(userId) {
      // customers jadvali turlar faylida yo'q — turlanmagan mijoz orqali
      const { data, error } = await (client as unknown as SupabaseClient)
        .from('customers')
        .select(CUSTOMER_COLUMNS)
        .eq('id', userId)
        .maybeSingle()
      if (error) {
        // Baza hali yangilanmagan (customers jadvali yo'q) — mijoz emas deb hisoblaymiz
        if (error.code === 'PGRST205' || error.code === '42P01') return null
        throw toAppError(error)
      }
      return data ? mapCustomer(data as CustomerRowLike) : null
    },

    async fetchProfile(userId) {
      await branchReady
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
      const [permissions, branches] = await Promise.all([
        client.rpc('my_permissions'),
        client.rpc('my_branches'),
      ])
      const branchRows = !branches.error && Array.isArray(branches.data) ? branches.data : []
      return {
        ...profile,
        permissions: parsePermissions(permissions.error ? null : permissions.data, profile.role),
        branches: branchRows.map(mapBranch),
        branchId: branchRows.find((row) => row.current)?.id ?? null,
      }
    },
  }
}
