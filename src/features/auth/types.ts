import type { AppRole } from '@/types/database'
import type { PermissionSet } from './permissions'

export type { AppRole }

/** Rollar — ekranda shu tartibda ko'rsatiladi */
export const APP_ROLES: readonly AppRole[] = [
  'admin',
  'owner',
  'manager',
  'cashier',
  'operator',
  'accountant',
]

/** Tizimga kirgan foydalanuvchi profili */
export interface Profile {
  id: string
  email: string | null
  fullName: string
  phone: string | null
  role: AppRole
  isActive: boolean
  /**
   * Haqiqiy ruxsatlar (rol + alohida istisnolar), bazadagi my_permissions() dan.
   * Bo'lmasa — rolning boshlang'ich ruxsatlari ishlatiladi.
   */
  permissions?: PermissionSet
}

/** Kirishda bo'lishi mumkin bo'lgan xatolar (matni: auth.errors.<kod>) */
export type SignInErrorCode =
  'invalidCredentials' | 'emailNotConfirmed' | 'rateLimited' | 'network' | 'unknown'

/**
 * Kirish tizimi bilan ishlash "ko'prigi".
 * Haqiqiy ilovada — Supabase; testlarda va namuna rejimida — xotiradagi soddalashtirilgan nusxa.
 */
export interface AuthGateway {
  /** Brauzerda saqlangan sessiya bo'lsa — foydalanuvchi id si, aks holda null */
  getUserId(): Promise<string | null>
  /** Sessiya o'zgarganda chaqiriladi (kirish, chiqish, muddati tugashi). Qaytgan funksiya obunani bekor qiladi. */
  subscribe(listener: (userId: string | null) => void): () => void
  /** Muvaffaqiyatli bo'lsa null, aks holda xato kodi */
  signIn(email: string, password: string): Promise<SignInErrorCode | null>
  signOut(): Promise<void>
  fetchProfile(userId: string): Promise<Profile | null>
}
