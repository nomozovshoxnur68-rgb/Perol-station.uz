import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { closeDay } from '@/features/finance/api'
import type { Span } from '@/features/finance/queries'
import { PANEL_KEYS, refreshPanelData } from '@/features/panels/queries'
import { addDays, dateFromKey, toDateKey } from '@/lib/dates'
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

export function useMoney(kind: MoneyKind, span: Span, enabled = true) {
  const demo = useDemo()
  return useQuery<MoneyEntry[]>({
    enabled,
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
/**
 * Xarajat oynasi uchun "Kimga" takliflari: oxirgi 60 kunda kimlarga pul berilgan
 * (ko'p berilgani birinchi). Kassir faqat o'zi yozganlarini ko'radi.
 */
export function useRecipients(enabled: boolean, today: string): string[] {
  const from = toDateKey(addDays(dateFromKey(today), -60))
  const entries = useMoney('expense', { from, to: today }, enabled)
  const counts = new Map<string, number>()
  for (const entry of entries.data ?? []) {
    for (const name of [entry.recipient, entry.employee]) {
      if (name) counts.set(name, (counts.get(name) ?? 0) + 1)
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 40)
    .map(([name]) => name)
}

/** Bitta xarajatning chek rasmi (oyna ochilganda yuklanadi) */
export function useExpenseReceipt(id: string | null) {
  const demo = useDemo()
  return useQuery<string | null>({
    queryKey: key('receipt', id ?? '', mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoReceiptImage())
        : api.fetchExpenseReceipt(id ?? ''),
    enabled: id !== null,
    staleTime: 5 * 60_000,
  })
}

export function useReadReceipt(kind: MoneyKind) {
  const demo = useDemo()
  return useMutation({
    // Namuna rejimida AI chaqirilmaydi: oyna qanday to'lishini ko'rsatish uchun namuna javob
    mutationFn: (image: string) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoReceipt(kind))
        : api.readReceipt(kind, image),
  })
}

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
