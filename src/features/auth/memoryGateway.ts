import type { AuthGateway, Profile } from './types'

interface MemoryGatewayOptions {
  profiles: Profile[]
  /** email → parol. Berilmasa, istalgan parol qabul qilinadi (namuna rejimi). */
  passwords?: Record<string, string>
  /** Boshida kim tizimda (null — hech kim) */
  initialUserId?: string | null
}

/**
 * Xotirada ishlaydigan kirish tizimi — serverga ulanmaydi.
 * Avtomatik testlarda va namuna (demo) rejimida ishlatiladi.
 */
export function createMemoryGateway({
  profiles,
  passwords,
  initialUserId = null,
}: MemoryGatewayOptions): AuthGateway {
  let currentUserId = initialUserId
  const listeners = new Set<(userId: string | null) => void>()
  const emit = () => listeners.forEach((listener) => listener(currentUserId))

  return {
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
      emit()
      return null
    },

    async signOut() {
      currentUserId = null
      emit()
    },

    async fetchProfile(userId) {
      return profiles.find((profile) => profile.id === userId) ?? null
    },
  }
}
