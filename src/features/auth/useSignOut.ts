import { useState } from 'react'
import { toAppError, type AppErrorCode } from '@/lib/errors'
import { useAuth } from './useAuth'

/**
 * "Chiqish" tugmasi uchun. Internet yo'q bo'lsa Supabase sessiyani yopa olmaydi —
 * bunda foydalanuvchiga aytamiz (u chiqdim deb o'ylab, kompyuterni ochiq qoldirmasin).
 */
export function useSignOut() {
  const { signOut } = useAuth()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<AppErrorCode | null>(null)

  async function run() {
    setPending(true)
    setError(null)
    try {
      await signOut()
    } catch (caught) {
      setError(toAppError(caught).code)
    } finally {
      setPending(false)
    }
  }

  return { signOut: run, pending, error }
}
