import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { PANEL_KEYS } from '@/features/panels/queries'
import { isDemoMode } from '@/lib/demo'
import * as api from './api'
import type { CalcAudit } from './types'

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}

/** Kalit "panels" ostida — Yangilash tugmasi va avtomatik yangilanish uni ham qamraydi */
export function useCalcAudit(day: string) {
  const demo = useDemo()
  return useQuery<CalcAudit>({
    queryKey: [...PANEL_KEYS.all, 'hisob', day, demo ? 'demo' : 'live'],
    queryFn: () =>
      import.meta.env.DEV && demo
        ? import('./demo').then((module) => module.demoCalcAudit(day, new Date()))
        : api.fetchCalcAudit(day),
    placeholderData: keepPreviousData,
  })
}
