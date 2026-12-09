import { AppError } from '@/lib/errors'
import type {
  AuthGateway,
  AuthSettings,
  BranchRef,
  Customer,
  LoginEventKind,
  MfaGateway,
  Profile,
} from './types'

interface MemoryGatewayOptions {
  profiles: Profile[]
  /** Mijozlar (xodim bo'lmagan akkauntlar) */
  customers?: Customer[]
  /** Qaysi kirish usullari yoqilgan (berilmasa — ro'yxatdan o'tish bor, Google yo'q) */
  settings?: AuthSettings
  /** Ro'yxatdan o'tgach email tasdiqlash kerakmi (Supabase'dagi "Confirm email") */
  confirmEmail?: boolean
  /** email → parol. Berilmasa, istalgan parol qabul qilinadi (namuna rejimi). */
  passwords?: Record<string, string>
  /** Boshida kim tizimda (null — hech kim) */
  initialUserId?: string | null
  /**
   * 2FA namunasi (testlar uchun). Berilmasa — 2FA so'ralmaydi.
   * enrolled — telefon allaqachon ulangan; code — to'g'ri 6 xonali kod.
   */
  mfa?: { enrolled: boolean; code: string }
  /** Kirishlar tarixiga yozilgan hodisalar shu ro'yxatga qo'shiladi (testlar tekshiradi) */
  events?: LoginEventKind[]
  /** Shoxobchalar (berilmasa — yo'q: kirish sahifasida tanlash ko'rinmaydi) */
  branches?: BranchRef[]
  /** Xodim → kira oladigan shoxobchalari (admin va ega — hammasi; berilmagan xodim — hammasi) */
  branchAccess?: Record<string, string[]>
}

const MEMORY_FACTOR = 'memory-factor'

/** Xotiradagi 2FA: kod to'g'ri bo'lsa, shu sessiya "tasdiqlangan" bo'ladi */
function createMemoryMfa(options: MemoryGatewayOptions['mfa'], session: { verified: boolean }) {
  let enrolled = options?.enrolled ?? false
  const mfa: MfaGateway = {
    async status() {
      if (!options || session.verified) return { kind: 'ok' }
      return enrolled ? { kind: 'needs-code', factorId: MEMORY_FACTOR } : { kind: 'needs-enroll' }
    },
    async enroll() {
      return {
        factorId: MEMORY_FACTOR,
        qrCode:
          'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>',
        secret: 'JBSWY3DPEHPK3PXP',
      }
    },
    async verify(_factorId, code) {
      if (!options || code !== options.code) return 'invalid'
      enrolled = true
      session.verified = true
      return 'ok'
    },
    async listDevices() {
      return enrolled
        ? [{ id: MEMORY_FACTOR, name: 'Telefon', createdAt: '2026-12-01T09:00:00Z' }]
        : []
    },
    async removeDevice() {
      enrolled = false
    },
  }
  return mfa
}

/**
 * Xotirada ishlaydigan kirish tizimi — serverga ulanmaydi.
 * Avtomatik testlarda va namuna (demo) rejimida ishlatiladi.
 */
export function createMemoryGateway({
  profiles,
  customers: initialCustomers = [],
  settings = { google: false, signup: true },
  confirmEmail = false,
  passwords,
  initialUserId = null,
  mfa: mfaOptions,
  events,
  branches = [],
  branchAccess = {},
}: MemoryGatewayOptions): AuthGateway {
  const customers = [...initialCustomers]
  const allPasswords = passwords ? { ...passwords } : undefined
  let currentUserId = initialUserId
  const session = { verified: false }
  const listeners = new Set<(userId: string | null) => void>()
  const emit = () => listeners.forEach((listener) => listener(currentUserId))
  const chosenBranch = new Map<string, string>()

  /** Bu xodim kira oladigan shoxobchalar */
  function allowedBranches(userId: string): BranchRef[] {
    const profile = profiles.find((candidate) => candidate.id === userId)
    if (!profile || !profile.isActive) return []
    const access = branchAccess[userId]
    if (profile.role === 'admin' || profile.role === 'owner' || !access) return branches
    return branches.filter((branch) => access.includes(branch.id))
  }

  return {
    mfa: createMemoryMfa(mfaOptions, session),

    async recordEvent(kind) {
      events?.push(kind)
    },

    async getUserId() {
      return currentUserId
    },

    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },

    async signIn(email, password, branchId) {
      const normalized = email.trim().toLowerCase()
      const account = allPasswords
        ? [...profiles, ...customers].find((candidate) => candidate.email === normalized)
        : (profiles[0] ?? customers[0])
      if (!account) return 'invalidCredentials'
      if (allPasswords && allPasswords[account.email ?? ''] !== password) {
        return 'invalidCredentials'
      }
      if (branchId) {
        const isStaff = profiles.some((profile) => profile.id === account.id && profile.isActive)
        if (isStaff) {
          if (!allowedBranches(account.id).some((branch) => branch.id === branchId)) {
            return 'branchForbidden'
          }
          chosenBranch.set(account.id, branchId)
        }
      }
      currentUserId = account.id
      session.verified = false
      emit()
      return null
    },

    async loginBranches() {
      return branches
    },

    async selectBranch(branchId) {
      if (!currentUserId || !allowedBranches(currentUserId).some((item) => item.id === branchId)) {
        throw new AppError('branchForbidden')
      }
      chosenBranch.set(currentUserId, branchId)
    },

    async signUp({ email, password, fullName }) {
      if (!settings.signup) return { kind: 'error', code: 'signupDisabled' }
      const normalized = email.trim().toLowerCase()
      if ([...profiles, ...customers].some((account) => account.email === normalized)) {
        return { kind: 'error', code: 'emailTaken' }
      }
      const customer: Customer = {
        id: `customer-${customers.length + 1}`,
        email: normalized,
        fullName: fullName.trim() || normalized.split('@')[0],
        phone: null,
      }
      customers.push(customer)
      if (allPasswords) allPasswords[normalized] = password
      if (confirmEmail) return { kind: 'confirm-email' }
      currentUserId = customer.id
      emit()
      return { kind: 'signed-in' }
    },

    async signInWithGoogle() {
      return settings.google ? null : 'unknown'
    },

    async authSettings() {
      return settings
    },

    async fetchCustomer(userId) {
      return customers.find((customer) => customer.id === userId) ?? null
    },

    async signOut() {
      currentUserId = null
      session.verified = false
      emit()
    },

    async fetchProfile(userId) {
      const profile = profiles.find((candidate) => candidate.id === userId)
      if (!profile) return null
      if (branches.length === 0) return profile
      const allowed = allowedBranches(userId)
      const chosen = chosenBranch.get(userId)
      const current = allowed.find((branch) => branch.id === chosen) ?? allowed[0]
      return { ...profile, branches: allowed, branchId: current?.id ?? null }
    },
  }
}
