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
import { createMemoryQr, type MemorySession } from './memoryQr'

/** Xotiradagi zapravka (STIRi bilan) */
export interface MemoryStation {
  id: string
  name: string
  /** null — STIRi hali kiritilmagan */
  taxId: string | null
}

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
   * enrolled — telefon allaqachon ulangan; code — to'g'ri 6 xonali kod;
   * phoneKeys — QR kodni tasdiqlay oladigan telefonlarning kalitlari.
   */
  mfa?: { enrolled: boolean; code: string; phoneKeys?: string[] }
  /** Kirishlar tarixiga yozilgan hodisalar shu ro'yxatga qo'shiladi (testlar tekshiradi) */
  events?: LoginEventKind[]
  /** Shoxobchalar (berilmasa — yo'q) */
  branches?: BranchRef[]
  /** Xodim → kira oladigan shoxobchalari (berilmagan xodim — zapravkasidagi hammasi) */
  branchAccess?: Record<string, string[]>
  /** Zapravkalar (berilmasa — STIR so'ralmaydi) */
  stations?: MemoryStation[]
  /** Xodim → ishlaydigan zapravkasi */
  stationOf?: Record<string, string>
}

const MEMORY_FACTOR = 'memory-factor'

/** Xotiradagi 2FA: kod to'g'ri bo'lsa, shu sessiya "tasdiqlangan" bo'ladi */
function createMemoryMfa(
  options: MemoryGatewayOptions['mfa'],
  session: MemorySession,
  events: LoginEventKind[] | undefined,
) {
  let enrolled = options?.enrolled ?? false
  const qr = createMemoryQr(options?.phoneKeys ?? [], session, events)
  const mfa: MfaGateway = {
    qr,
    async codeEntered() {
      return !options || session.verified === 'code'
    },
    async status() {
      if (!options || session.verified) return { kind: 'ok' }
      if (!enrolled) return { kind: 'needs-enroll' }
      const phones = await qr.phones()
      return { kind: 'needs-code', qr: phones.length > 0 }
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
      session.verified = 'code'
      return 'ok'
    },
    async verifyCode(code) {
      return enrolled ? mfa.verify(MEMORY_FACTOR, code) : 'invalid'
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
  stations = [],
  stationOf = {},
}: MemoryGatewayOptions): AuthGateway {
  const customers = [...initialCustomers]
  const allPasswords = passwords ? { ...passwords } : undefined
  let currentUserId = initialUserId
  const session: MemorySession = { verified: null }
  const listeners = new Set<(userId: string | null) => void>()
  const emit = () => listeners.forEach((listener) => listener(currentUserId))
  const chosenBranch = new Map<string, string>()
  // Shu sessiyada STIRi kiritilgan zapravka
  let enteredStation: string | null = null

  /** STIRni tekshiradi (bazadagi enter_station() bilan bir xil qoida) */
  function checkTaxId(userId: string, taxId: string): 'taxIdWrong' | null {
    const profile = profiles.find((candidate) => candidate.id === userId && candidate.isActive)
    // Mijozga STIR kerak emas
    if (!profile || stations.length === 0) return null
    if (profile.role === 'admin') {
      const target = stations.find((station) => station.taxId === taxId)
      if (!target) return 'taxIdWrong'
      const first = branches.find((branch) => branch.stationId === target.id)
      if (first) chosenBranch.set(userId, first.id)
      return null
    }
    const own = stations.find((station) => station.id === stationOf[userId])
    if (!own) return null
    if (own.taxId !== null && own.taxId !== taxId) return 'taxIdWrong'
    enteredStation = own.id
    return null
  }

  /** Bu xodim kira oladigan shoxobchalar */
  function allowedBranches(userId: string): BranchRef[] {
    const profile = profiles.find((candidate) => candidate.id === userId)
    if (!profile || !profile.isActive) return []
    if (profile.role === 'admin') return branches
    // Xodim (ega ham) faqat o'z zapravkasining shoxobchalarini ko'radi
    const own =
      stations.length > 0
        ? branches.filter((branch) => branch.stationId === stationOf[userId])
        : branches
    const access = branchAccess[userId]
    if (profile.role === 'owner' || !access) return own
    return own.filter((branch) => access.includes(branch.id))
  }

  return {
    mfa: createMemoryMfa(mfaOptions, session, events),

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

    async signIn(email, password, taxId) {
      const normalized = email.trim().toLowerCase()
      const account = allPasswords
        ? [...profiles, ...customers].find((candidate) => candidate.email === normalized)
        : (profiles[0] ?? customers[0])
      if (!account) return 'invalidCredentials'
      if (allPasswords && allPasswords[account.email ?? ''] !== password) {
        return 'invalidCredentials'
      }
      enteredStation = null
      if (taxId) {
        const wrong = checkTaxId(account.id, taxId)
        if (wrong) return wrong
      }
      currentUserId = account.id
      session.verified = null
      emit()
      return null
    },

    async enterStation(taxId) {
      return currentUserId ? checkTaxId(currentUserId, taxId) : 'unknown'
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
      enteredStation = null
      session.verified = null
      emit()
    },

    async fetchProfile(userId) {
      const found = profiles.find((candidate) => candidate.id === userId)
      if (!found) return null
      let profile = found
      if (stations.length > 0 && found.role !== 'admin' && found.isActive) {
        const own = stations.find((station) => station.id === stationOf[userId])
        profile = {
          ...found,
          station: own ? { id: own.id, name: own.name, needsTaxId: own.taxId !== null } : null,
          stationEntered: own ? enteredStation === own.id : undefined,
        }
      }
      if (branches.length === 0) return profile
      const allowed = allowedBranches(userId)
      const chosen = chosenBranch.get(userId)
      const current = allowed.find((branch) => branch.id === chosen) ?? allowed[0]
      return { ...profile, branches: allowed, branchId: current?.id ?? null }
    },
  }
}
