import { createContext } from 'react'
import type { SupabaseConfigProblem } from '@/lib/supabase-config'
import type { LoginEventKind, MfaGateway, MfaStatus, Profile, SignInErrorCode } from './types'

/** Kirish holati */
export type AuthState =
  | { status: 'loading' } // sessiya yoki profil yuklanmoqda
  | { status: 'not-configured'; problem: SupabaseConfigProblem } // Supabase sozlanmagan
  | { status: 'signed-out' }
  | { status: 'signed-in'; profile: Profile } // faol foydalanuvchi
  | { status: 'inactive'; profile: Profile } // admin hali yoqmagan yoki o'chirgan
  // admin: parol to'g'ri, endi 2FA kodi (yoki telefonni ulash) kerak
  | { status: 'mfa-required'; profile: Profile; mfa: Exclude<MfaStatus, { kind: 'ok' }> }
  | { status: 'no-profile' } // akkaunt bor, lekin profil topilmadi
  | { status: 'error' } // profilni yuklab bo'lmadi (masalan, internet yo'q)

export interface AuthContextValue {
  state: AuthState
  signIn(email: string, password: string): Promise<SignInErrorCode | null>
  /** reason: 'idle' — uzoq vaqt faol bo'lmagani uchun avtomatik chiqish (tarixga shunday yoziladi) */
  signOut(reason?: 'user' | 'idle'): Promise<void>
  /** Profilni serverdan qayta yuklash (masalan, ism o'zgartirilgandan keyin) */
  refreshProfile(): Promise<void>
  /** 2FA (Supabase sozlanmagan bo'lsa — null) */
  mfa: MfaGateway | null
  /** 2FA kodi to'g'ri kiritilgandan keyin: holat va ruxsatlarni qayta yuklaydi */
  completeMfa(): Promise<void>
  /** Kirishlar tarixiga yozish (jim, xato bermaydi) */
  recordEvent(kind: LoginEventKind): Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

/** Profil so'rovining kesh kaliti: [...PROFILE_QUERY_KEY, userId] */
export const PROFILE_QUERY_KEY = ['auth', 'profile'] as const

/** 2FA holati so'rovining kesh kaliti: [...MFA_QUERY_KEY, userId] */
export const MFA_QUERY_KEY = ['auth', 'mfa'] as const
