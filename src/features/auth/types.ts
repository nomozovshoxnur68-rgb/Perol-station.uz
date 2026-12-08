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

/**
 * Boshqa odamga berish mumkin bo'lgan rollar. Admin faqat bitta (super admin) —
 * uni hech kimga berib bo'lmaydi (bazada ham bloklangan).
 */
export const ASSIGNABLE_ROLES: readonly AppRole[] = APP_ROLES.filter((role) => role !== 'admin')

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
 * Ikki bosqichli tasdiq (2FA) holati — faqat admin uchun majburiy:
 *   ok           — kerak emas yoki shu sessiyada kod allaqachon kiritilgan;
 *   needs-code   — telefon ulangan, endi 6 xonali kodni kiritish kerak;
 *   needs-enroll — telefon hali ulanmagan: QR kodni skanerlab ulash kerak.
 */
export type MfaStatus =
  { kind: 'ok' } | { kind: 'needs-code'; factorId: string } | { kind: 'needs-enroll' }

/** Yangi telefonni ulash uchun: QR kod (rasm) va qo'lda kiritish uchun maxfiy kalit */
export interface TotpEnrollment {
  factorId: string
  /** data:image/svg+xml... — <img src> ga qo'yiladi */
  qrCode: string
  secret: string
}

/** Ulangan telefon (autentifikator ilova) */
export interface MfaDevice {
  id: string
  name: string
  createdAt: string
}

/** Kodni tekshirish natijasi */
export type MfaVerifyResult = 'ok' | 'invalid' | 'rateLimited' | 'network'

/** Kirishlar tarixiga yoziladigan hodisalar (bazadagi login_events.kind bilan bir xil) */
export type LoginEventKind =
  'login' | 'mfa_ok' | 'mfa_failed' | 'mfa_enrolled' | 'mfa_removed' | 'logout' | 'idle_logout'

/** 2FA bilan ishlash (Supabase Auth MFA) */
export interface MfaGateway {
  status(): Promise<MfaStatus>
  /** Yangi telefon ulashni boshlaydi (tasdiqlanmagan eski urinishlar tozalanadi) */
  enroll(): Promise<TotpEnrollment>
  /** 6 xonali kodni tekshiradi; to'g'ri bo'lsa sessiya "aal2" ga o'tadi */
  verify(factorId: string, code: string): Promise<MfaVerifyResult>
  /** Ulangan telefonlar */
  listDevices(): Promise<MfaDevice[]>
  /** Telefonni uzish (faqat kod bilan kirilgan sessiyada) */
  removeDevice(factorId: string): Promise<void>
}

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
  /** Ikki bosqichli tasdiq */
  mfa: MfaGateway
  /** Kirishlar tarixiga yozish (xato bo'lsa ham jim o'tadi — kirishga xalaqit bermaydi) */
  recordEvent(kind: LoginEventKind): Promise<void>
}
