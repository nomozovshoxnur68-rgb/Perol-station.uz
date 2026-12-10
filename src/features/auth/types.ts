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

/** Shoxobcha (filial): har birining ma'lumoti va xodimlari alohida */
export interface BranchRef {
  id: string
  nameUz: string
  nameRu: string
  isMain: boolean
  /** Qaysi zapravkaniki (baza yangilanmagan bo'lsa — yo'q) */
  stationId?: string
  stationName?: string
}

/** Zapravka — alohida korxona (o'z STIRi, egasi, shoxobchalari). Xodim faqat bittasida ishlaydi. */
export interface StationRef {
  id: string
  name: string
  /** STIRi kiritilgan — kirishda so'raladi */
  needsTaxId: boolean
}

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
  /** Hozir tanlangan shoxobcha (bazadagi my_branches); baza yangilanmagan bo'lsa — yo'q */
  branchId?: string | null
  /** Kira oladigan shoxobchalari (admin — hammasi, ega — o'z zapravkasidagi hammasi) */
  branches?: BranchRef[]
  /** Ishlaydigan zapravkasi: null — biriktirilmagan; undefined — admin yoki baza yangilanmagan */
  station?: StationRef | null
  /**
   * Shu qurilmada zapravkaning STIRi kiritilganmi. Bu faqat ekran uchun belgi: begona
   * zapravka ma'lumotini STIRdan qat'i nazar baza bermaydi (profiles.station_id va RLS).
   */
  stationEntered?: boolean
}

/**
 * Mijoz — saytda o'zi ro'yxatdan o'tgan yoki Google orqali kirgan oddiy foydalanuvchi.
 * Xodim emas: profili (roli) yo'q, faqat mijoz panelini (/mijoz) ko'radi.
 */
export interface Customer {
  id: string
  email: string | null
  fullName: string
  phone: string | null
}

/** Ro'yxatdan o'tishdagi xatolar (matni: auth.signup.errors.<kod>) */
export type SignUpErrorCode =
  | 'emailTaken'
  | 'weakPassword'
  | 'signupDisabled'
  | 'invalidEmail'
  | 'rateLimited'
  | 'network'
  | 'unknown'

/**
 * Ro'yxatdan o'tish natijasi:
 *   signed-in     — akkaunt yaratildi va darhol kirildi;
 *   confirm-email — emailga tasdiqlash xati yuborildi (havolani bosgach kiradi);
 *   error         — xato.
 */
export type SignUpResult =
  { kind: 'signed-in' } | { kind: 'confirm-email' } | { kind: 'error'; code: SignUpErrorCode }

export interface SignUpInput {
  email: string
  password: string
  fullName: string
}

/** Supabase Auth'ning ochiq sozlamalari: qaysi kirish usullari yoqilgan */
export interface AuthSettings {
  /** "Google bilan kirish" yoqilganmi */
  google: boolean
  /** Saytda yangi akkaunt ochish mumkinmi */
  signup: boolean
}

/** Kirishda bo'lishi mumkin bo'lgan xatolar (matni: auth.errors.<kod>) */
export type SignInErrorCode =
  'invalidCredentials' | 'emailNotConfirmed' | 'rateLimited' | 'network' | 'taxIdWrong' | 'unknown'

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
  /**
   * Muvaffaqiyatli bo'lsa null, aks holda xato kodi. taxId (STIR) berilsa — paroldan keyin
   * tekshiriladi: xodimning o'z zapravkasiniki bo'lmasa, sessiya yopiladi ('taxIdWrong').
   * Admin STIR yozsa — o'sha zapravkaga o'tadi; mijozga STIR kerak emas.
   */
  signIn(email: string, password: string, taxId?: string | null): Promise<SignInErrorCode | null>
  /** STIRni keyin kiritish (Google orqali kirgan yoki STIRni bo'sh qoldirgan xodim uchun) */
  enterStation(taxId: string): Promise<SignInErrorCode | null>
  /** Boshqa shoxobchaga o'tish (ruxsat bo'lmasa — xato) */
  selectBranch(branchId: string): Promise<void>
  signOut(): Promise<void>
  fetchProfile(userId: string): Promise<Profile | null>
  /** Mijoz yozuvi (xodim bo'lmagan akkaunt uchun); yo'q bo'lsa — null */
  fetchCustomer(userId: string): Promise<Customer | null>
  /** Saytda yangi (mijoz) akkaunt ochish */
  signUp(input: SignUpInput): Promise<SignUpResult>
  /** Google orqali kirish: brauzer Google sahifasiga o'tadi, keyin /login ga qaytadi */
  signInWithGoogle(): Promise<SignInErrorCode | null>
  /** Qaysi kirish usullari yoqilgan (Google, ro'yxatdan o'tish) */
  authSettings(): Promise<AuthSettings>
  /** Ikki bosqichli tasdiq */
  mfa: MfaGateway
  /** Kirishlar tarixiga yozish (xato bo'lsa ham jim o'tadi — kirishga xalaqit bermaydi) */
  recordEvent(kind: LoginEventKind): Promise<void>
}
