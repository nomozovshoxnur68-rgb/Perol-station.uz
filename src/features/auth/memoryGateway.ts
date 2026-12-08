import type { AuthGateway, LoginEventKind, MfaGateway, Profile } from './types'

interface MemoryGatewayOptions {
  profiles: Profile[]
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
  passwords,
  initialUserId = null,
  mfa: mfaOptions,
  events,
}: MemoryGatewayOptions): AuthGateway {
  let currentUserId = initialUserId
  const session = { verified: false }
  const listeners = new Set<(userId: string | null) => void>()
  const emit = () => listeners.forEach((listener) => listener(currentUserId))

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

    async signIn(email, password) {
      const profile = passwords
        ? profiles.find((candidate) => candidate.email === email.trim().toLowerCase())
        : profiles[0]
      if (!profile) return 'invalidCredentials'
      if (passwords && passwords[profile.email ?? ''] !== password) return 'invalidCredentials'
      currentUserId = profile.id
      session.verified = false
      emit()
      return null
    },

    async signOut() {
      currentUserId = null
      session.verified = false
      emit()
    },

    async fetchProfile(userId) {
      return profiles.find((profile) => profile.id === userId) ?? null
    },
  }
}
