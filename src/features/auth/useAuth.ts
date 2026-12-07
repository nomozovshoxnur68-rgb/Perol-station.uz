import { useContext } from 'react'
import { AuthContext, type AuthContextValue } from './auth-context'
import type { Profile } from './types'

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth() faqat <AuthProvider> ichida ishlaydi')
  return value
}

/**
 * Tizimga kirgan faol foydalanuvchi profili.
 * Faqat himoyalangan sahifalar ichida chaqiring (RequireAuth ostida).
 */
export function useCurrentProfile(): Profile {
  const { state } = useAuth()
  if (state.status !== 'signed-in') {
    throw new Error('useCurrentProfile() faqat tizimga kirilgandan keyin ishlaydi')
  }
  return state.profile
}
