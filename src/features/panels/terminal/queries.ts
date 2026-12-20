import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { canSeeAll } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import type { AiTaskResult } from '@/lib/ai-task'
import { isDemoMode } from '@/lib/demo'
import { AppError } from '@/lib/errors'
import { PANEL_KEYS, refreshPanelData, type Span } from '../queries'
import {
  deleteTerminalSource,
  fetchReconcile,
  fetchTerminalSources,
  importStatement,
  issueTerminalKey,
  revokeTerminalKey,
  saveTerminalSource,
  type ReconcileRow,
  type TerminalSource,
  type TerminalSourceInput,
} from './api'
import type { StatementItem } from './bankStatement'
import {
  deleteBank,
  fetchTerminalBanks,
  saveBank,
  type BankInput,
  type TerminalBanks,
} from './banks'
import { fetchFlow, fetchFlowDay, moveFlow, type FlowDay, type FlowItem } from './flow'
import {
  addReceipt,
  attachReceipt,
  fetchReceiptHeader,
  fetchReceiptImage,
  fetchReceipts,
  readSlip,
  type AddReceiptInput,
  type AddReceiptResult,
  type ReceiptHeader,
  type ReceiptInfo,
  type Slip,
} from './receipts'

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}

const mode = (demo: boolean) => (demo ? 'demo' : 'live')
const demoModule = () => import('./demo')

export const TERMINAL_AUTO_KEYS = {
  flow: (span: Span, demo: boolean) => [
    ...PANEL_KEYS.all,
    'terminal-flow',
    span.from,
    span.to,
    mode(demo),
  ],
  flowDay: (day: string, demo: boolean) => [
    ...PANEL_KEYS.all,
    'terminal-flow-day',
    day,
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

/** Kunma-kun karta tushumi */
export function useTerminalFlow(span: Span) {
  const demo = useDemo()
  return useQuery<FlowDay[]>({
    queryKey: TERMINAL_AUTO_KEYS.flow(span, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoFlow(span.from, span.to, new Date()))
        : fetchFlow(span.from, span.to),
    placeholderData: keepPreviousData,
  })
}

/** Bir kunning har bir to'lovi */
export function useTerminalFlowDay(day: string) {
  const demo = useDemo()
  return useQuery<FlowItem[]>({
    queryKey: TERMINAL_AUTO_KEYS.flowDay(day, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoFlowDay(day, new Date()))
        : fetchFlowDay(day),
  })
}

export function useMoveFlow() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation<number, Error, { ids: string[]; day: string | null; reason: string }>({
    mutationFn: (input) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoMoveFlow(input))
        : moveFlow(input),
    onSuccess: () => refreshPanelData(queryClient),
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

/** poll — terminal birinchi to'lovini yuborishini kutayotganda tez-tez so'raladi (ms) */
export function useTerminalSources(enabled = true, poll: number | false = false) {
  const demo = useDemo()
  const profile = useCurrentProfile()
  return useQuery<TerminalSource[]>({
    queryKey: TERMINAL_AUTO_KEYS.sources(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoSources(new Date(), profile.role === 'admin'))
        : fetchTerminalSources(),
    enabled,
    refetchInterval: poll,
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
/** Terminalni saqlaydi va id sini qaytaradi (namunada — faqat shu oynada ko'rinadi) */
export function useSaveTerminalSource() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation<string, Error, { id: string | null; input: TerminalSourceInput }>({
    mutationFn: ({ id, input }) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoSaveSource(id, input))
        : saveTerminalSource(id, input),
    onSuccess: () => refreshPanelData(queryClient),
  })
}
export const useDeleteTerminalSource = () => useAutoMutation<string>(deleteTerminalSource)
export function useIssueTerminalKey() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation<string, Error, string>({
    mutationFn: (id) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoTerminalKey(id))
        : issueTerminalKey(id),
    onSuccess: () => refreshPanelData(queryClient),
  })
}
export const useRevokeTerminalKey = () => useAutoMutation<string>(revokeTerminalKey)

// ── Banklar (M bosqich) ─────────────────────────────────────────────────────

export function useTerminalBanks(span: Span) {
  const demo = useDemo()
  const profile = useCurrentProfile()
  // Namuna rejimida ham: "hammasini ko'radi"ganlar butun shoxobchani, boshqalar — o'zinikini
  const all = canSeeAll(profile, 'terminal')
  return useQuery<TerminalBanks>({
    queryKey: [
      ...PANEL_KEYS.all,
      'terminal-banks',
      span.from,
      span.to,
      all ? 'all' : 'own',
      mode(demo),
    ],
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoBanks(span.from, span.to, new Date(), all))
        : fetchTerminalBanks(span.from, span.to),
    placeholderData: keepPreviousData,
  })
}

export const useSaveBank = () =>
  useAutoMutation<{ id: string | null; input: BankInput }, string>(({ id, input }) =>
    saveBank(id, input),
  )
export const useDeleteBank = () => useAutoMutation<string>(deleteBank)

// ── Cheklar (X bosqich) ─────────────────────────────────────────────────────

/** Davrdagi cheklarning raqamlari: to'lov id → chek */
export function useReceipts(span: Span) {
  const demo = useDemo()
  return useQuery<Map<string, ReceiptInfo>>({
    queryKey: [...PANEL_KEYS.all, 'terminal-receipts', span.from, span.to, mode(demo)],
    queryFn: async () => {
      const rows =
        import.meta.env.DEV && demo
          ? await demoModule().then((module) => module.demoReceipts(span.from, span.to))
          : await fetchReceipts(span.from, span.to)
      return new Map(rows.map((row) => [row.paymentId, row]))
    },
    placeholderData: keepPreviousData,
  })
}

/** Bitta chekning surati (faqat chek ochilganda yuklanadi) */
export function useReceiptImage(paymentId: string | null) {
  const demo = useDemo()
  return useQuery<string | null>({
    queryKey: [...PANEL_KEYS.all, 'terminal-receipt-image', paymentId, mode(demo)],
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoReceiptImage(paymentId ?? ''))
        : fetchReceiptImage(paymentId ?? ''),
    enabled: paymentId !== null,
  })
}

export function useReceiptHeader() {
  const demo = useDemo()
  return useQuery<ReceiptHeader>({
    queryKey: [...PANEL_KEYS.all, 'terminal-receipt-header', mode(demo)],
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.DEMO_RECEIPT_HEADER)
        : fetchReceiptHeader(),
    staleTime: 10 * 60_000,
  })
}

/** AI chekni o'qiydi; namuna rejimida — tayyor javob */
export function useReadSlip(): (image: string) => Promise<AiTaskResult<Slip>> {
  const demo = useDemo()
  return (image) =>
    import.meta.env.DEV && demo
      ? demoModule().then((module) => module.demoReadSlip(new Date()))
      : readSlip(image)
}

export function useAddReceipt() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation<AddReceiptResult, Error, AddReceiptInput>({
    mutationFn: (input) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoAddReceipt(input))
        : addReceipt(input),
    onSuccess: () => refreshPanelData(queryClient),
  })
}

export const useAttachReceipt = () =>
  useAutoMutation<{ paymentId: string; image: string; slip: Slip | null }>(
    ({ paymentId, image, slip }) => attachReceipt(paymentId, image, slip),
  )
