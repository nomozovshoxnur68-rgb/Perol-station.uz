import type { BranchRef } from '@/features/auth/types'
import { useAuth } from '@/features/auth/useAuth'

/** Shoxobcha nomi tanlangan tilda */
export function branchLabel(branch: BranchRef, language: string): string {
  return language.startsWith('ru') ? branch.nameRu || branch.nameUz : branch.nameUz
}

/** Hozir tanlangan shoxobcha (profil yuklanmagan yoki baza yangilanmagan bo'lsa — null) */
export function useCurrentBranch(): BranchRef | null {
  const { state } = useAuth()
  if (state.status !== 'signed-in') return null
  const { branches = [], branchId } = state.profile
  return branches.find((branch) => branch.id === branchId) ?? null
}
