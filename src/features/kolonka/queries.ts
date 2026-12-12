import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PANEL_KEYS, refreshPanelData } from '@/features/panels/queries'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { isDemoMode } from '@/lib/demo'
import { AppError } from '@/lib/errors'
import {
  addPumpEditor,
  deleteReading,
  fetchPumpOverview,
  fetchPumpReadings,
  fetchPumpSales,
  issuePumpKey,
  removePumpEditor,
  revokePumpKey,
  saveReading,
} from './api'
import type { PumpOverview, PumpReading, PumpReadingInput, PumpSale } from './types'

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}

const mode = (demo: boolean) => (demo ? 'demo' : 'live')
const demoModule = () => import('./demo')

/** Kalitlar "panels" ostida — Yangilash tugmasi va avtomatik yangilanish ularni ham qamraydi */
export const KOLONKA_KEYS = {
  all: [...PANEL_KEYS.all, 'kolonka'] as const,
  overview: (demo: boolean) => [...PANEL_KEYS.all, 'kolonka', 'overview', mode(demo)],
  readings: (pumpId: string, start: string, end: string, demo: boolean) => [
    ...PANEL_KEYS.all,
    'kolonka',
    'readings',
    pumpId,
    start,
    end,
    mode(demo),
  ],
  sales: (pumpId: string, start: string, end: string, demo: boolean) => [
    ...PANEL_KEYS.all,
    'kolonka',
    'sales',
    pumpId,
    start,
    end,
    mode(demo),
  ],
}

export function usePumpOverview(enabled = true) {
  const demo = useDemo()
  const profile = useCurrentProfile()
  return useQuery<PumpOverview[]>({
    enabled,
    queryKey: KOLONKA_KEYS.overview(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) =>
            module.demoPumpOverview(new Date(), profile.role === 'admin'),
          )
        : fetchPumpOverview(),
    // Qurilma ma'lumoti yangilanib turadi — sahifa ochiq turganda har daqiqada qayta o'qiladi
    refetchInterval: 60_000,
  })
}

export function usePumpReadings(pumpId: string | null, range: { start: string; end: string }) {
  const demo = useDemo()
  return useQuery<PumpReading[]>({
    queryKey: KOLONKA_KEYS.readings(pumpId ?? '', range.start, range.end, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoPumpReadings(pumpId ?? '', range, new Date()))
        : fetchPumpReadings(pumpId ?? '', range),
    enabled: pumpId !== null,
    placeholderData: keepPreviousData,
  })
}

export function usePumpSales(pumpId: string | null, range: { start: string; end: string }) {
  const demo = useDemo()
  return useQuery<PumpSale[]>({
    queryKey: KOLONKA_KEYS.sales(pumpId ?? '', range.start, range.end, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoPumpSales(pumpId ?? '', new Date()))
        : fetchPumpSales(pumpId ?? '', range),
    enabled: pumpId !== null,
    placeholderData: keepPreviousData,
  })
}

/** Namuna rejimida hech narsa saqlanmaydi — xabar ko'rsatiladi */
function useKolonkaMutation<T, R = void>(fn: (input: T) => Promise<R>) {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation<R, Error, T>({
    mutationFn: (input) => {
      if (import.meta.env.DEV && demo) return Promise.reject(new AppError('demo'))
      return fn(input)
    },
    onSuccess: () => refreshPanelData(queryClient),
  })
}

export const useSaveReading = () =>
  useKolonkaMutation<{ id: string | null; input: PumpReadingInput }>(({ id, input }) =>
    saveReading(id, input),
  )
export const useDeleteReading = () =>
  useKolonkaMutation<{ id: string; reason: string }>(({ id, reason }) => deleteReading(id, reason))
export const useAddPumpEditor = () =>
  useKolonkaMutation<{ pumpId: string; userId: string }>(({ pumpId, userId }) =>
    addPumpEditor(pumpId, userId),
  )
export const useRemovePumpEditor = () =>
  useKolonkaMutation<{ pumpId: string; userId: string }>(({ pumpId, userId }) =>
    removePumpEditor(pumpId, userId),
  )
export const useIssuePumpKey = () => useKolonkaMutation<string, string>(issuePumpKey)
export const useRevokePumpKey = () => useKolonkaMutation<string>(revokePumpKey)
