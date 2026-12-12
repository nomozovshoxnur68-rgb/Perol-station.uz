import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { PANEL_KEYS, refreshPanelData } from '@/features/panels/queries'
import { isDemoMode } from '@/lib/demo'
import { AppError } from '@/lib/errors'
import * as api from './api'
import type {
  CreditEntry,
  CreditPanel,
  FaultsPanel,
  ModesPanel,
  MyWork,
  StationLive,
  TasksPanel,
} from './types'

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}
const mode = (demo: boolean) => (demo ? 'demo' : 'live')
const demoModule = () => import('./demo')

/** Kalitlar "panels" ostida — "Yangilash" tugmasi va har daqiqalik yangilanish ularni ham qamraydi */
const key = (...parts: string[]) => [...PANEL_KEYS.all, 'ish', ...parts]

/**
 * Bugungi ishlar va tekshiruvlar. poll = true — har daqiqada yangilanadi (sahifa orqada bo'lsa ham):
 * bildirishnomalar (qo'ng'iroqcha) yangi nosozlik yoki ogohlantirishni o'zi ko'rsatishi uchun.
 */
export function useMyWork({ poll = false }: { poll?: boolean } = {}) {
  const demo = useDemo()
  const { role } = useCurrentProfile()
  return useQuery<MyWork>({
    queryKey: key('my', role, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoMyWork(role, new Date()))
        : api.fetchMyWork(),
    refetchInterval: poll ? 60_000 : false,
    refetchIntervalInBackground: poll,
  })
}

export function useStationLive() {
  const demo = useDemo()
  return useQuery<StationLive>({
    queryKey: key('live', mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoStationLive(new Date()))
        : api.fetchStationLive(),
    // Kolonka holati tez o'zgaradi
    refetchInterval: 30_000,
  })
}

export function useTasksPanel() {
  const demo = useDemo()
  return useQuery<TasksPanel>({
    queryKey: key('tasks', mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoTasksPanel(new Date()))
        : api.fetchTasksPanel(),
  })
}

export function useModesPanel() {
  const demo = useDemo()
  const { role } = useCurrentProfile()
  return useQuery<ModesPanel>({
    queryKey: key('modes', mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoModesPanel(role, new Date()))
        : api.fetchModesPanel(),
  })
}

export function useCreditPanel() {
  const demo = useDemo()
  return useQuery<CreditPanel>({
    queryKey: key('credit', mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoCreditPanel(new Date()))
        : api.fetchCreditPanel(),
  })
}

export function useCreditHistory(clientId: string | null) {
  const demo = useDemo()
  return useQuery<CreditEntry[]>({
    queryKey: key('credit-history', clientId ?? '', mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoCreditHistory(new Date()))
        : api.fetchCreditHistory(clientId ?? ''),
    enabled: clientId !== null,
  })
}

export function useFaults() {
  const demo = useDemo()
  return useQuery<FaultsPanel>({
    queryKey: key('faults', mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoFaults(new Date()))
        : api.fetchFaults(),
  })
}

/** Namuna rejimida hech narsa saqlanmaydi — xabar ko'rsatiladi */
function useWorkMutation<T>(fn: (input: T) => Promise<void>) {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation<void, Error, T>({
    mutationFn: (input) => {
      if (import.meta.env.DEV && demo) return Promise.reject(new AppError('demo'))
      return fn(input)
    },
    onSuccess: () =>
      Promise.all([
        refreshPanelData(queryClient),
        queryClient.invalidateQueries({ queryKey: ['report'] }),
      ]).then(() => undefined),
  })
}

export const useMarkTask = () => useWorkMutation(api.markTask)
export const useSaveTask = () => useWorkMutation(api.saveTask)
export const useDeleteTask = () => useWorkMutation(api.deleteTask)
export const useSetWorkMode = () => useWorkMutation(api.setWorkMode)
export const useSaveCreditClient = () => useWorkMutation(api.saveCreditClient)
export const useDeleteCreditClient = () => useWorkMutation(api.deleteCreditClient)
export const useCreditSell = () => useWorkMutation(api.creditSell)
export const useCreditPay = () => useWorkMutation(api.creditPay)
export const useCreditCancel = () => useWorkMutation(api.creditCancel)
export const useSaveFault = () => useWorkMutation(api.saveFault)
export const useDeleteFault = () => useWorkMutation(api.deleteFault)
export const useMoveFault = () => useWorkMutation(api.moveFault)
