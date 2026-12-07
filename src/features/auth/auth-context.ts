import { createContext } from 'react'
import type { SupabaseConfigProblem } from '@/lib/supabase-config'
import type { Profile, SignInErrorCode } from './types'

/** Kirish holati */
export type AuthState =
  | { status: 'loading' } // sessiya yoki profil yuklanmoqda
  | { status: 'not-configured'; problem: SupabaseConfigProblem } // Supabase sozlanmagan
  | { status: 'signed-out' }
  | { status: 'signed-in'; profile: Profile } // faol foydalanuvchi
  | { status: 'inactive'; profile: Profile } // admin hali yoqmagan yoki o'chirgan
  | { status: 'no-profile' } // akkaunt bor, lekin profil topilmadi
  | { status: 'error' } // profilni yuklab bo'lmadi (masalan, internet yo'q)

export interface AuthContextValue {
  state: AuthState
  signIn(email: string, password: string): Promise<SignInErrorCode | null>
  signOut(): Promise<void>
  /** Profilni serverdan qayta yuklash (masalan, ism o'zgartirilgandan keyin) */
  refreshProfile(): Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

/** Profil so'rovining kesh kaliti: [...PROFILE_QUERY_KEY, userId] */
export const PROFILE_QUERY_KEY = ['auth', 'profile'] as const
