import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isDemoMode } from '@/lib/demo'
import {
  closeDay,
  deleteRecord,
  fetchClosings,
  fetchDailyFinance,
  fetchFinanceCategories,
  fetchRecords,
  saveRecord,
  type DayClosing,
  type FinanceCategory,
  type MoneyRecord,
  type RecordInput,
  type RecordKind,
} from './api'
import type { FinanceDay } from './calc'

export interface Span {
  from: string
  to: string
}

const mode = (demo: boolean) => (demo ? 'demo' : 'live')

export const FINANCE_KEYS = {
  all: ['finance'] as const,
  days: (span: Span, demo: boolean) => ['finance', 'days', span.from, span.to, mode(demo)] as const,
  closings: (span: Span, demo: boolean) =>
    ['finance', 'closings', span.from, span.to, mode(demo)] as const,
  records: (kind: RecordKind, span: Span, demo: boolean) =>
    ['finance', 'records', kind, span.from, span.to, mode(demo)] as const,
  categories: (demo: boolean) => ['finance', 'categories', mode(demo)] as const,
}

function useDemo(): boolean {
  // import.meta.env.DEV build paytida "false" ga almashadi va demo kodi tashlab yuboriladi
  return import.meta.env.DEV && isDemoMode()
}

/** Kunlar bo'yicha avtomatik hisob (daily_finance) */
export function useDailyFinance(span: Span) {
  const demo = useDemo()
  return useQuery<FinanceDay[]>({
    queryKey: FINANCE_KEYS.days(span, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? import('./demo').then((module) => module.demoDailyFinance(span.from, span.to, new Date()))
        : fetchDailyFinance(span.from, span.to),
    placeholderData: keepPreviousData,
  })
}

/** Yopilgan kunlar (faqat moliyani tuzata oladiganlar va ega ko'radi) */
export function useClosings(span: Span, enabled = true) {
  const demo = useDemo()
  return useQuery<DayClosing[]>({
    queryKey: FINANCE_KEYS.closings(span, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? import('./demo').then((module) => module.demoClosings(span.from, span.to, new Date()))
        : fetchClosings(span.from, span.to),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useRecords(kind: RecordKind, span: Span, enabled = true) {
  const demo = useDemo()
  return useQuery<MoneyRecord[]>({
    queryKey: FINANCE_KEYS.records(kind, span, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? import('./demo').then((module) =>
            module.demoRecords(kind, span.from, span.to, new Date()),
          )
        : fetchRecords(kind, span.from, span.to),
    placeholderData: keepPreviousData,
    enabled,
  })
}

export function useFinanceCategories() {
  const demo = useDemo()
  return useQuery<FinanceCategory[]>({
    queryKey: FINANCE_KEYS.categories(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? import('./demo').then((module) => module.DEMO_CATEGORIES)
        : fetchFinanceCategories(),
    staleTime: 5 * 60_000,
  })
}

/** Yozuv o'zgarsa — kunlik hisob, hisobotlar va bosh sahifa ham yangilanadi */
function useRefreshAfterChange() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: FINANCE_KEYS.all }),
      queryClient.invalidateQueries({ queryKey: ['report'] }),
      queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      queryClient.invalidateQueries({ queryKey: ['admin'] }),
    ])
}

export function useSaveRecord() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  const refresh = useRefreshAfterChange()
  return useMutation({
    mutationFn: async ({ id, input }: { id: string | null; input: RecordInput }) => {
      if (import.meta.env.DEV && demo) {
        // Namuna rejimi: faqat ekrandagi ro'yxat o'zgaradi
        const record: MoneyRecord = {
          id: id ?? `demo-new-${Date.now()}`,
          employeeId: null,
          createdBy: null,
          ...input,
        }
        queryClient.setQueriesData<MoneyRecord[]>(
          { queryKey: ['finance', 'records', input.kind] },
          (list) =>
            list && (id ? list.map((item) => (item.id === id ? record : item)) : [record, ...list]),
        )
        return
      }
      await saveRecord(id, input)
    },
    onSuccess: () => {
      if (!demo) void refresh()
    },
  })
}

export function useDeleteRecord() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  const refresh = useRefreshAfterChange()
  return useMutation({
    mutationFn: async ({ record, reason }: { record: MoneyRecord; reason: string }) => {
      if (import.meta.env.DEV && demo) {
        queryClient.setQueriesData<MoneyRecord[]>(
          { queryKey: ['finance', 'records', record.kind] },
          (list) => list?.filter((item) => item.id !== record.id),
        )
        return
      }
      await deleteRecord(record.kind, record.id, reason)
    },
    onSuccess: () => {
      if (!demo) void refresh()
    },
  })
}

/** Kunni yopish yoki qayta yopish (admin va ega) */
export function useCloseDay() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ day, data }: { day: string; data: FinanceDay }) => {
      if (import.meta.env.DEV && demo) {
        queryClient.setQueriesData<DayClosing[]>({ queryKey: ['finance', 'closings'] }, (list) => {
          if (!list) return list
          const closing: DayClosing = {
            key: day,
            data,
            closedBy: 'demo',
            closedAt: new Date().toISOString(),
          }
          return [...list.filter((item) => item.key !== day), closing].sort((a, b) =>
            a.key.localeCompare(b.key),
          )
        })
        return
      }
      await closeDay(day)
    },
    onSuccess: () => {
      if (!demo) void queryClient.invalidateQueries({ queryKey: ['finance', 'closings'] })
    },
  })
}
