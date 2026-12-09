import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { isDemoMode } from '@/lib/demo'
import { AppError } from '@/lib/errors'
import { PANEL_KEYS, refreshPanelData, type Span } from '../queries'
import {
  deleteTerminalSource,
  fetchReconcile,
  fetchTerminalSources,
  fetchTerminalTransactions,
  importStatement,
  issueTerminalKey,
  revokeTerminalKey,
  saveTerminalSource,
  type ReconcileRow,
  type TerminalSource,
  type TerminalSourceInput,
  type TerminalTransaction,
} from './api'
import type { StatementItem } from './bankStatement'

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}

const mode = (demo: boolean) => (demo ? 'demo' : 'live')
const demoModule = () => import('./demo')

export const TERMINAL_AUTO_KEYS = {
  transactions: (span: Span, demo: boolean) => [
    ...PANEL_KEYS.all,
    'terminal-auto',
    span.from,
    span.to,
    mode(demo),
  ],
  reconcile: (span: Span, demo: boolean) => [
    ...PANEL_KEYS.all,
    'terminal-reconcile',
    span.from,
    span.to,
    mode(demo),
  ],
  sources: (demo: boolean) => [...PANEL_KEYS.all, 'terminal-sources', mode(demo)],
}

export function useTerminalTransactions(span: Span) {
  const demo = useDemo()
  return useQuery<TerminalTransaction[]>({
    queryKey: TERMINAL_AUTO_KEYS.transactions(span, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoTransactions(span.from, span.to, new Date()))
        : fetchTerminalTransactions(span.from, span.to),
    placeholderData: keepPreviousData,
  })
}

export function useReconcile(span: Span) {
  const demo = useDemo()
  return useQuery<ReconcileRow[]>({
    queryKey: TERMINAL_AUTO_KEYS.reconcile(span, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoReconcile(span.from, span.to, new Date()))
        : fetchReconcile(span.from, span.to),
    placeholderData: keepPreviousData,
  })
}

export function useTerminalSources(enabled = true) {
  const demo = useDemo()
  const profile = useCurrentProfile()
  return useQuery<TerminalSource[]>({
    queryKey: TERMINAL_AUTO_KEYS.sources(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoSources(new Date(), profile.role === 'admin'))
        : fetchTerminalSources(),
    enabled,
  })
}

function useAutoMutation<T, R = void>(fn: (input: T) => Promise<R>) {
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

export const useImportStatement = () =>
  useAutoMutation<
    { items: StatementItem[]; file: string },
    Awaited<ReturnType<typeof importStatement>>
  >(({ items, file }) => importStatement(items, file))
export const useSaveTerminalSource = () =>
  useAutoMutation<{ id: string | null; input: TerminalSourceInput }>(({ id, input }) =>
    saveTerminalSource(id, input),
  )
export const useDeleteTerminalSource = () => useAutoMutation<string>(deleteTerminalSource)
export const useIssueTerminalKey = () => useAutoMutation<string, string>(issueTerminalKey)
export const useRevokeTerminalKey = () => useAutoMutation<string>(revokeTerminalKey)
