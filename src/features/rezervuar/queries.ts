import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { PANEL_KEYS, refreshPanelData } from '@/features/panels/queries'
import { isDemoMode } from '@/lib/demo'
import { AppError } from '@/lib/errors'
import {
  addTankReading,
  deleteTank,
  deleteTankReading,
  dismissRefill,
  fetchTankHistory,
  fetchTankOverview,
  fetchTankReadings,
  fetchTankVolumeAt,
  issueTankKey,
  revokeTankKey,
  runTankAi,
  runTankChecks,
  saveTank,
} from './api'
import type {
  TankAiResult,
  TankHistoryPoint,
  TankInput,
  TankOverview,
  TankReading,
  TankReadingInput,
  TankVolumeAt,
} from './types'

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}

const mode = (demo: boolean) => (demo ? 'demo' : 'live')
const demoModule = () => import('./demo')

/** Kalitlar "panels" ostida — Yangilash tugmasi va avtomatik yangilanish ularni ham qamraydi */
const key = (...parts: string[]) => [...PANEL_KEYS.all, 'rezervuar', ...parts]

export function useTankOverview(enabled = true) {
  const demo = useDemo()
  const admin = useCurrentProfile().role === 'admin'
  return useQuery<TankOverview>({
    queryKey: key('overview', mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoTankOverview(new Date(), admin))
        : fetchTankOverview(),
    enabled,
    refetchInterval: 60_000,
  })
}

export function useTankHistory(tankId: string, range: { start: string; end: string }) {
  const demo = useDemo()
  return useQuery<TankHistoryPoint[]>({
    queryKey: key('history', tankId, range.start, range.end, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoTankHistory(tankId, range))
        : fetchTankHistory(tankId, range),
    // Boshqa rezervuar tanlansa, oldingisining grafigi ko'rinib qolmasin
    placeholderData: (previous, query) =>
      query?.queryKey[3] === tankId ? keepPreviousData(previous) : undefined,
  })
}

/**
 * Rezervuarda o'tgan paytda qancha bo'lgani — faqat eski sana tanlanganda so'raladi
 * (hozirgi payt uchun rezervuarning joriy holati ishlatiladi).
 */
export function useTankVolumeAt(tankId: string | null, at: string | null) {
  const demo = useDemo()
  return useQuery<TankVolumeAt | null>({
    queryKey: key('volume-at', tankId ?? '', at ?? '', mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoTankVolumeAt(tankId ?? '', at ?? '', new Date()))
        : fetchTankVolumeAt(tankId ?? '', at ?? ''),
    enabled: tankId !== null && at !== null,
    staleTime: 60_000,
  })
}

export function useTankReadings(tankId: string, source: 'manual' | 'device') {
  const demo = useDemo()
  return useQuery<TankReading[]>({
    queryKey: key('readings', tankId, source, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoTankReadings(tankId, source, new Date()))
        : fetchTankReadings(tankId, source),
  })
}

/** Namuna rejimida hech narsa saqlanmaydi — xabar ko'rsatiladi */
function useTankMutation<T, R = void>(fn: (input: T) => Promise<R>) {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation<R, Error, T>({
    mutationFn: (input) => {
      if (import.meta.env.DEV && demo) return Promise.reject(new AppError('demo'))
      return fn(input)
    },
    onSuccess: () =>
      Promise.all([
        refreshPanelData(queryClient),
        queryClient.invalidateQueries({ queryKey: ['admin'] }),
      ]),
  })
}

export const useSaveTank = () =>
  useTankMutation<{ id: string | null; input: TankInput }>(({ id, input }) => saveTank(id, input))
export const useDeleteTank = () => useTankMutation<string>(deleteTank)
export const useAddTankReading = () => useTankMutation<TankReadingInput>(addTankReading)
export const useDeleteTankReading = () =>
  useTankMutation<{ id: string; reason: string }>(({ id, reason }) => deleteTankReading(id, reason))
export const useDismissRefill = () => useTankMutation<string>(dismissRefill)
export const useIssueTankKey = () => useTankMutation<string, string>(issueTankKey)
export const useRevokeTankKey = () => useTankMutation<string>(revokeTankKey)
export const useRunTankChecks = () => useTankMutation<void>(() => runTankChecks())
export const useRunTankAi = () => useTankMutation<void, TankAiResult>(() => runTankAi())
