import {
  isAuthRetryableFetchError,
  type AuthError,
  type SupabaseClient,
} from '@supabase/supabase-js'
import { toAppError } from '@/lib/errors'
import type { AppSupabaseClient } from '@/lib/supabase'
import type { BranchJson, ProfileRow, StationJson } from '@/types/database'
import { parsePermissions } from './permissions'
import { createSupabaseQr } from './supabaseQr'
import { forgetStation, hasEnteredStation, rememberStation } from './stationEntry'
import type {
  AuthGateway,
  AuthSettings,
  BranchRef,
  Customer,
  MfaGateway,
  MfaVerifyResult,
  Profile,
  SignInErrorCode,
  SignUpErrorCode,
  StationRef,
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

/** Bazadagi shoxobcha (my_branches) → ilovadagi ko'rinish */
export function mapBranch(row: BranchJson): BranchRef {
  return {
    id: row.id,
    nameUz: row.name_uz,
    nameRu: row.name_ru || row.name_uz,
    isMain: row.is_main,
    stationId: row.station_id,
    stationName: row.station_name,
  }
}

function mapStation(row: StationJson): StationRef {
  return { id: row.id, name: row.name, needsTaxId: row.needs_tax_id }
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
  /** Kodni bitta telefon (faktor) bilan solishtiradi */
  async function check(factorId: string, code: string): Promise<MfaVerifyResult> {
    try {
      const { error } = await client.auth.mfa.challengeAndVerify({ factorId, code })
      if (!error) return 'ok'
      if (isAuthRetryableFetchError(error)) return 'network'
      if (error.status === 429 || error.code === 'over_request_rate_limit') return 'rateLimited'
      return 'invalid'
    } catch {
      return 'network'
    }
  }

  return {
    async status() {
      const { data, error } = await client.auth.mfa.getAuthenticatorAssuranceLevel()
      if (error) throw toAppError(error)
      if (data.currentLevel === 'aal2') return { kind: 'ok' }
      // Kod kiritilmagan — balki bu sessiyani telefon QR orqali tasdiqlagandir
      const { data: qr, error: qrError } = await client.rpc('qr_login_state')
      // Baza yangilanmagan bo'lsa (funksiya yo'q) — avvalgidek faqat kod so'raladi
      if (qrError && qrError.code !== 'PGRST202') throw toAppError(qrError)
      if (qr?.verified) return { kind: 'ok' }
      if (data.nextLevel === 'aal2') {
        const factors = await client.auth.mfa.listFactors()
        if (factors.error) throw toAppError(factors.error)
        if (factors.data.totp.length > 0) return { kind: 'needs-code', qr: qr?.qr === true }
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

    verify: check,

    // Supabase kodni faqat bitta ko'rsatilgan faktor bilan solishtiradi, faktorlar tartibi esa
    // har safar boshqacha kelishi mumkin. Shuning uchun ulangan hamma telefonlar sinab chiqiladi:
    // avval eng oxirgi ulangani (kod ko'pincha o'shaniki).
    async verifyCode(code) {
      const { data, error } = await client.auth.mfa.listFactors()
      if (error) return isAuthRetryableFetchError(error) ? 'network' : 'invalid'
      const factors = data.totp.toSorted((a, b) => b.created_at.localeCompare(a.created_at))
      for (const factor of factors) {
        const result = await check(factor.id, code)
        if (result !== 'invalid') return result
      }
      return 'invalid'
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

    async codeEntered() {
      const { data, error } = await client.auth.mfa.getAuthenticatorAssuranceLevel()
      if (error) throw toAppError(error)
      return data.currentLevel === 'aal2'
    },

    qr: createSupabaseQr(client),
  }
}

/** Supabase Auth orqali ishlaydigan haqiqiy kirish tizimi */
export function createSupabaseGateway(
  client: AppSupabaseClient,
  config?: SupabasePublicConfig,
): AuthGateway {
  // Auth sozlamalari bir marta o'qiladi (xato bo'lsa — keyingi safar qayta)
  let settings: Promise<AuthSettings> | null = null
  // Kirishda yozilgan STIR tekshirilguncha profil (va ma'lumotlar) yuklanmaydi —
  // aks holda noto'g'ri STIR bilan ham sahifa bir lahza ochilib qolardi
  let stationReady: Promise<void> = Promise.resolve()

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

    async signIn(email, password, taxId) {
      // Har yangi kirishda STIR qaytadan tekshiriladi
      forgetStation()
      let markReady: (() => void) | undefined
      if (taxId) {
        stationReady = new Promise<void>((resolve) => {
          markReady = resolve
        })
      }
      try {
        const { data, error } = await client.auth.signInWithPassword({ email, password })
        if (error) return mapSignInError(error)
        if (taxId) {
          const entered = await client.rpc('enter_station', { p_tax_id: taxId })
          if (entered.error && /STATION_TAX_ID_WRONG/.test(entered.error.message)) {
            await client.auth.signOut({ scope: 'local' })
            return 'taxIdWrong'
          }
          if (!entered.error && entered.data) rememberStation(data.user.id, entered.data.id)
          // Boshqa xato (internet uzildi, zapravkaga biriktirilmagan, baza yangilanmagan):
          // STIR "kiritilmagan" bo'lib qoladi — keyingi ekran uni qayta so'raydi yoki tushuntiradi
        }
        return null
      } catch {
        return 'network'
      } finally {
        markReady?.()
      }
    },

    async enterStation(taxId) {
      try {
        const { data: session } = await client.auth.getSession()
        const userId = session.session?.user.id
        if (!userId) return 'unknown'
        const { data, error } = await client.rpc('enter_station', { p_tax_id: taxId })
        if (error) {
          const { code } = toAppError(error)
          return code === 'taxIdWrong' || code === 'network' ? code : 'unknown'
        }
        if (data) rememberStation(userId, data.id)
        return null
      } catch {
        return 'network'
      }
    },

    async selectBranch(branchId) {
      const { error } = await client.rpc('select_branch', { p_branch: branchId })
      if (error) throw toAppError(error)
    },

    async signOut() {
      forgetStation()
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
      // Google'dan qaytgan xodimdan STIR alohida ekranda so'raladi
      forgetStation()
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
      await stationReady
      // Hammasi bir vaqtda so'raladi: ketma-ket so'ralsa, sayt ochilishi ikki baravar uzayadi.
      // Profil yo'q yoki to'xtatilgan bo'lsa, qolgan javoblar ishlatilmaydi.
      const [{ data, error }, permissions, branches, ownStation] = await Promise.all([
        client.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle(),
        client.rpc('my_permissions'),
        client.rpc('my_branches'),
        client.rpc('my_station'),
      ])
      if (error) throw toAppError(error)
      if (!data) return null
      const profile = mapProfile(data)
      if (!profile.isActive) return profile
      // Haqiqiy ruxsatlar (admin panelda berilgan). Baza hali yangilanmagan bo'lsa —
      // rolning boshlang'ich ruxsatlari bilan davom etamiz (asosiy himoya baribir RLS'da).
      const station = profile.role === 'admin' ? null : ownStation
      // Vaqtinchalik xato (internet) "zapravka yo'q" deb tushunilmasin. Funksiyaning o'zi
      // yo'q bo'lsa (baza yangilanmagan) — zapravkalarsiz, avvalgidek ishlaydi.
      if (station?.error && station.error.code !== 'PGRST202') throw toAppError(station.error)
      const myStation = station && !station.error ? station.data : undefined
      // STIRi hali yozilmagan zapravka: hozir kirgan xodim keyin STIR qo'shilganda
      // ish o'rtasida to'xtab qolmaydi — STIR keyingi kirishdan boshlab so'raladi
      if (myStation && !myStation.needs_tax_id) rememberStation(profile.id, myStation.id)
      const branchRows = !branches.error && Array.isArray(branches.data) ? branches.data : []
      return {
        ...profile,
        permissions: parsePermissions(permissions.error ? null : permissions.data, profile.role),
        branches: branchRows.map(mapBranch),
        branchId: branchRows.find((row) => row.current)?.id ?? null,
        station: myStation ? mapStation(myStation) : myStation,
        stationEntered: myStation ? hasEnteredStation(profile.id, myStation.id) : undefined,
      }
    },
  }
}
