import { useQuery } from '@tanstack/react-query'
import { PANEL_KEYS } from '@/features/panels/queries'
import { isDemoMode } from '@/lib/demo'
import * as api from './api'
import type { SealReport, VoidedRecord } from './types'

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}
const mode = (demo: boolean) => (demo ? 'demo' : 'live')
const demoModule = () => import('./demo')

/** Kalitlar "panels" ostida — "Yangilash" tugmasi ularni ham qamraydi */
const key = (...parts: string[]) => [...PANEL_KEYS.all, 'nazorat', ...parts]

export function useSealCheck() {
  const demo = useDemo()
  return useQuery<SealReport>({
    queryKey: key('seal', mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoSeal(new Date()))
        : api.fetchSealCheck(),
    // Tekshiruv butun jurnalni o'qiydi — tez-tez emas
    staleTime: 60_000,
  })
}

export function useVoidedRecords(from: string, to: string) {
  const demo = useDemo()
  return useQuery<VoidedRecord[]>({
    queryKey: key('voided', from, to, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoVoided(new Date()))
        : api.fetchVoidedRecords(from, to),
  })
}
