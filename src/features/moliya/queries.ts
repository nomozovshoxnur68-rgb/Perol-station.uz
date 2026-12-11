import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { closeDay } from '@/features/finance/api'
import type { Span } from '@/features/finance/queries'
import { PANEL_KEYS, refreshPanelData } from '@/features/panels/queries'
import { isDemoMode } from '@/lib/demo'
import { AppError } from '@/lib/errors'
import * as api from './api'
import type {
  DayReport,
  MoneyEntry,
  MoneyInput,
  MoneyKind,
  MoneyPanel,
  RuleInput,
  ServiceInput,
} from './types'

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}
const mode = (demo: boolean) => (demo ? 'demo' : 'live')
const demoModule = () => import('./demo')

/** Kalitlar "panels" ostida — Yangilash tugmasi va avtomatik yangilanish ularni ham qamraydi */
const key = (...parts: string[]) => [...PANEL_KEYS.all, 'moliya', ...parts]

export function useMoney(kind: MoneyKind, span: Span) {
  const demo = useDemo()
  return useQuery<MoneyEntry[]>({
    queryKey: key('entries', kind, span.from, span.to, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoMoney(kind, span.from, span.to, new Date()))
        : api.fetchMoney(kind, span.from, span.to),
    placeholderData: keepPreviousData,
  })
}

export function useMoneyPanel(enabled = true) {
  const demo = useDemo()
  return useQuery<MoneyPanel>({
    queryKey: key('panel', mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoMoneyPanel(new Date()))
        : api.fetchMoneyPanel(),
    enabled,
  })
}

export function useDayReport(day: string) {
  const demo = useDemo()
  return useQuery<DayReport>({
    queryKey: key('day', day, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoDayReport(day, new Date()))
        : api.fetchDayReport(day),
    placeholderData: keepPreviousData,
  })
}

/** Namuna rejimida hech narsa saqlanmaydi — xabar ko'rsatiladi */
function useMoneyMutation<T, R = void>(fn: (input: T) => Promise<R>, refresh = true) {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation<R, Error, T>({
    mutationFn: (input) => {
      if (import.meta.env.DEV && demo) return Promise.reject(new AppError('demo'))
      return fn(input)
    },
    onSuccess: () =>
      refresh
        ? Promise.all([
            refreshPanelData(queryClient),
            queryClient.invalidateQueries({ queryKey: ['admin'] }),
            queryClient.invalidateQueries({ queryKey: ['report'] }),
          ])
        : undefined,
  })
}

export const useSaveMoney = (kind: MoneyKind) =>
  useMoneyMutation(({ id, input }: { id: string | null; input: MoneyInput }) =>
    api.saveMoney(kind, id, input),
  )
export const useDeleteMoney = (kind: MoneyKind) =>
  useMoneyMutation(({ id, reason }: { id: string; reason: string }) =>
    api.deleteMoney(kind, id, reason),
  )
export const useReadReceipt = (kind: MoneyKind) =>
  useMoneyMutation((image: string) => api.readReceipt(kind, image), false)

export const useSellService = () => useMoneyMutation(api.sellService)
export const useSaveService = () =>
  useMoneyMutation(({ id, input }: { id: string | null; input: ServiceInput }) =>
    api.saveService(id, input),
  )
export const useDeleteService = () => useMoneyMutation(api.deleteService)
export const useSaveRule = () =>
  useMoneyMutation(({ id, input }: { id: string | null; input: RuleInput }) =>
    api.saveRule(id, input),
  )
export const useDeleteRule = () => useMoneyMutation(api.deleteRule)
export const useResolveDraft = () => useMoneyMutation(api.resolveDraft)
export const useSaveSourceCategory = () => useMoneyMutation(api.saveSourceCategory)

export const useAddCash = () => useMoneyMutation(api.addCash)
export const useDeleteCash = () =>
  useMoneyMutation(({ id, reason }: { id: string; reason: string }) => api.deleteCash(id, reason))
export const useCloseReport = () =>
  useMoneyMutation(({ day, note }: { day: string; note: string }) => closeDay(day, note))
