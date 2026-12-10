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

/** Hozir tanlangan zapravka id si (baza yangilanmagan bo'lsa — null) */
export function useCurrentStationId(): string | null {
  return useCurrentBranch()?.stationId ?? null
}

/** Shoxobchalarni zapravkalar bo'yicha guruhlaydi (tartibi saqlanadi) */
export function groupByStation(
  branches: BranchRef[],
): { id: string; name: string; branches: BranchRef[] }[] {
  const groups = new Map<string, { id: string; name: string; branches: BranchRef[] }>()
  for (const branch of branches) {
    const id = branch.stationId ?? ''
    const group = groups.get(id)
    if (group) group.branches.push(branch)
    else groups.set(id, { id, name: branch.stationName ?? '', branches: [branch] })
  }
  return [...groups.values()]
}
