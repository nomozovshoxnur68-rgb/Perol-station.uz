import { createContext } from 'react'
import type { SupabaseConfigProblem } from '@/lib/supabase-config'
import type {
  AuthSettings,
  Customer,
  MfaGateway,
  MfaStatus,
  Profile,
  RecordedEventKind,
  SignInErrorCode,
  SignUpInput,
  SignUpResult,
  StationRef,
} from './types'

/** Kirish holati */
export type AuthState =
  | { status: 'loading' } // sessiya yoki profil yuklanmoqda
  | { status: 'not-configured'; problem: SupabaseConfigProblem } // Supabase sozlanmagan
  | { status: 'signed-out' }
  | { status: 'signed-in'; profile: Profile } // faol xodim
  | { status: 'customer'; customer: Customer } // mijoz (oddiy foydalanuvchi) — faqat /mijoz
  | { status: 'inactive'; profile: Profile } // admin hali yoqmagan yoki o'chirgan
  // admin: parol to'g'ri, endi 2FA kodi (yoki telefonni ulash) kerak
  | { status: 'mfa-required'; profile: Profile; mfa: Exclude<MfaStatus, { kind: 'ok' }> }
  // xodim: parol to'g'ri, lekin zapravkasining STIRi hali kiritilmagan
  | { status: 'station-required'; profile: Profile; station: StationRef }
  | { status: 'no-station'; profile: Profile } // xodim hech qaysi zapravkaga biriktirilmagan
  | { status: 'no-profile' } // akkaunt bor, lekin profil ham, mijoz yozuvi ham topilmadi
  | { status: 'error' } // profilni yuklab bo'lmadi (masalan, internet yo'q)

export interface AuthContextValue {
  state: AuthState
  /** taxId — xodim ishlaydigan zapravkaning STIRi (mijoz va admin yozmasa ham bo'ladi) */
  signIn(email: string, password: string, taxId?: string | null): Promise<SignInErrorCode | null>
  /** STIRni keyin kiritish ("station-required" holatida) */
  enterStation(taxId: string): Promise<SignInErrorCode | null>
  /** Boshqa shoxobchaga o'tish: keshdagi hamma ma'lumot tozalanib, yangisi yuklanadi */
  switchBranch(branchId: string): Promise<void>
  /** Saytda yangi (mijoz) akkaunt ochish */
  signUp(input: SignUpInput): Promise<SignUpResult>
  /** Google orqali kirish (brauzer Google sahifasiga o'tadi) */
  signInWithGoogle(): Promise<SignInErrorCode | null>
  /** Qaysi kirish usullari yoqilgan (Supabase sozlanmagan bo'lsa — hammasi o'chiq) */
  authSettings(): Promise<AuthSettings>
  /** reason: 'idle' — uzoq vaqt faol bo'lmagani uchun avtomatik chiqish (tarixga shunday yoziladi) */
  signOut(reason?: 'user' | 'idle'): Promise<void>
  /** Profilni serverdan qayta yuklash (masalan, ism o'zgartirilgandan keyin) */
  refreshProfile(): Promise<void>
  /** 2FA (Supabase sozlanmagan bo'lsa — null) */
  mfa: MfaGateway | null
  /** 2FA kodi to'g'ri kiritilgandan keyin: holat va ruxsatlarni qayta yuklaydi */
  completeMfa(): Promise<void>
  /** Kirishlar tarixiga yozish (jim, xato bermaydi) */
  recordEvent(kind: RecordedEventKind): Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

/** Profil so'rovining kesh kaliti: [...PROFILE_QUERY_KEY, userId] */
export const PROFILE_QUERY_KEY = ['auth', 'profile'] as const

/** Mijoz yozuvi so'rovining kesh kaliti: [...CUSTOMER_QUERY_KEY, userId] */
export const CUSTOMER_QUERY_KEY = ['auth', 'customer'] as const

/** 2FA holati so'rovining kesh kaliti: [...MFA_QUERY_KEY, userId] */
export const MFA_QUERY_KEY = ['auth', 'mfa'] as const
