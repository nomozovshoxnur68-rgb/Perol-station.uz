/**
 * Ilova xatolari: server, tarmoq yoki baza xatosini foydalanuvchiga tushunarli
 * bitta kodga keltiramiz. Matni tarjima faylida: errors.<kod>.
 */

export type AppErrorCode =
  | 'notConfigured' // Supabase sozlanmagan (.env.local yo'q)
  | 'demo' // namuna rejimida bu amal ishlamaydi
  | 'network' // internet yo'q yoki server javob bermadi
  | 'forbidden' // ruxsat yo'q (RLS yoki rol)
  | 'lastAdmin' // oxirgi administratorni o'chirib bo'lmaydi
  | 'invalidInput' // bazadagi tekshiruvdan o'tmadi
  | 'weakPassword'
  | 'samePassword'
  | 'reauthenticate' // xavfsizlik uchun qayta kirish kerak
  | 'inUse' // yozuvga boshqa yozuvlar bog'langan, o'chirib bo'lmaydi
  | 'duplicate' // shunday nomli yozuv allaqachon bor
  | 'timeInFuture' // kelajakdagi vaqt kiritilgan
  | 'fuelUnavailable' // yoqilg'i turi topilmadi yoki faol emas
  | 'multiLineSale' // bir nechta yoqilg'i qatori bor sotuvni oddiy forma bilan o'zgartirib bo'lmaydi
  | 'migrationMissing' // bazaga yangi SQL migratsiya hali qo'shilmagan (funksiya yoki jadval yo'q)
  | 'serverMissing' // server funksiyasi (Edge Function) hali o'rnatilmagan yoki sozlanmagan
  | 'emailTaken' // bu email bilan akkaunt allaqachon bor
  | 'adminUnique' // admin faqat bitta bo'ladi — boshqa odamni admin qilib bo'lmaydi
  | 'mfaRequired' // bu amal uchun 2FA kodi bilan kirish kerak
  | 'unknown'

export class AppError extends Error {
  readonly code: AppErrorCode

  constructor(code: AppErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'AppError'
    this.code = code
  }
}

function readField(error: unknown, field: string): string {
  if (typeof error !== 'object' || error === null || !(field in error)) return ''
  const value = (error as Record<string, unknown>)[field]
  return typeof value === 'string' || typeof value === 'number' ? String(value) : ''
}

/** Har qanday xatoni AppError ga aylantiradi */
export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error

  const message = readField(error, 'message')
  const code = readField(error, 'code')
  const name = readField(error, 'name')
  const status = readField(error, 'status')

  if (message.includes('LAST_ADMIN')) return new AppError('lastAdmin', message)
  if (message.includes('ADMIN_IS_UNIQUE') || message.includes('profiles_single_admin_idx')) {
    return new AppError('adminUnique', message)
  }
  if (message.includes('MFA_REQUIRED')) return new AppError('mfaRequired', message)
  if (message.includes('TIME_IN_FUTURE')) return new AppError('timeInFuture', message)
  if (message.includes('FUEL_CATEGORY_')) return new AppError('fuelUnavailable', message)
  if (message.includes('MULTI_LINE_SALE')) return new AppError('multiLineSale', message)
  // PostgREST: funksiya (PGRST202) yoki jadval (PGRST205) topilmadi — migratsiya ishga tushirilmagan
  if (code === 'PGRST202' || code === 'PGRST205') return new AppError('migrationMissing', message)
  if (code === '23503') return new AppError('inUse', message)
  if (code === '23505') return new AppError('duplicate', message)
  if (code === 'weak_password') return new AppError('weakPassword', message)
  if (code === 'same_password') return new AppError('samePassword', message)
  if (code === 'reauthentication_needed' || code === 'session_not_found') {
    return new AppError('reauthenticate', message)
  }
  if (
    code === '42501' ||
    message.includes('row-level security') ||
    message.includes('ONLY_ADMIN') ||
    message.includes('permission denied')
  ) {
    return new AppError('forbidden', message)
  }
  if (code === '23514' || code === '23502' || code === '22P02' || code === '22001') {
    return new AppError('invalidInput', message)
  }
  if (
    name === 'AuthRetryableFetchError' ||
    status === '0' ||
    /failed to fetch|networkerror|fetch failed|load failed/i.test(message)
  ) {
    return new AppError('network', message)
  }
  return new AppError('unknown', message || String(error))
}

/** Qayta urinish foyda beradimi? Namuna rejimi yoki sozlanmagan ulanishda — yo'q. */
export function canRetry(error: AppError): boolean {
  return error.code !== 'demo' && error.code !== 'notConfigured'
}
