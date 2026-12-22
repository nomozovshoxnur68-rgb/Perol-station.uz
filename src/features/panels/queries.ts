import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query'
import { useCurrentBranch } from '@/components/layout/branch'
import { fetchFuelCategories } from '@/features/fuel/api'
import type { FuelCategory } from '@/features/fuel/types'
import { canSeeAll } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { AppError } from '@/lib/errors'
import { isDemoMode } from '@/lib/demo'
import {
  addTerminalPayment,
  correctDailySale,
  deleteBankArrival,
  deleteDailySale,
  deletePump,
  deleteTerminalPayment,
  fetchCorrections,
  fetchDailyEntryContext,
  fetchFuelBatches,
  fetchKassaDay,
  fetchKunlikSotuv,
  fetchPumpMeters,
  fetchPumps,
  fetchRahbarDays,
  fetchTerminalPayments,
  lockDailySale,
  openKassaShift,
  recordDailySale,
  removeDailySale,
  saveBankArrival,
  saveDailySale,
  unlockDailySale,
  savePump,
  saveZReport,
  updateTerminalPayment,
} from './api'
import type {
  BankArrivalInput,
  Correction,
  DailyRow,
  DailySaleInput,
  EntryContext,
  FuelBatch,
  KassaDay,
  KunlikDay,
  PaymentInput,
  Pump,
  PumpInput,
  PumpMeter,
  RahbarDay,
  SaleCorrection,
  SaleInput,
  TerminalPayment,
  ZReportInput,
} from './types'

export interface Span {
  from: string
  to: string
}

function useDemo(): boolean {
  // import.meta.env.DEV build paytida "false" ga almashadi va demo kodi tashlab yuboriladi
  return import.meta.env.DEV && isDemoMode()
}

const mode = (demo: boolean) => (demo ? 'demo' : 'live')

export const PANEL_KEYS = {
  all: ['panels'] as const,
  kassa: (day: string | null, demo: boolean) => ['panels', 'kassa', day ?? 'today', mode(demo)],
  kunlik: (day: string | null, demo: boolean) => ['panels', 'kunlik', day ?? 'today', mode(demo)],
  payments: (span: Span, demo: boolean) => ['panels', 'payments', span.from, span.to, mode(demo)],
  batches: (demo: boolean) => ['panels', 'batches', mode(demo)],
  pumps: (demo: boolean) => ['panels', 'pumps', mode(demo)],
  corrections: (demo: boolean) => ['panels', 'corrections', mode(demo)],
  rahbar: (span: Span, demo: boolean) => ['panels', 'rahbar', span.from, span.to, mode(demo)],
  fuels: (demo: boolean) => ['panels', 'fuels', mode(demo)],
}

/** Panel ma'lumoti o'zgargach: panellar, bosh sahifa, hisobotlar va yoqilg'i qoldig'i yangilanadi */
export function refreshPanelData(queryClient: QueryClient): Promise<void> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: PANEL_KEYS.all }),
    queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
    queryClient.invalidateQueries({ queryKey: ['finance'] }),
    queryClient.invalidateQueries({ queryKey: ['fuel'] }),
    queryClient.invalidateQueries({ queryKey: ['report'] }),
  ]).then(() => undefined)
}

const demoModule = () => import('./demo')

export function useKassaDay(day: string | null) {
  const demo = useDemo()
  const profile = useCurrentProfile()
  // Namuna rejimida ham ko'r sanoq: kutilgan naqdni faqat "hammasini ko'radi"gan ko'radi
  const blind = !canSeeAll(profile, 'kassa')
  return useQuery<KassaDay>({
    queryKey: [...PANEL_KEYS.kassa(day, demo), blind ? 'blind' : 'full'],
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => {
            const data = module.demoKassaDay(day, new Date())
            return blind ? { ...data, cashExpected: null } : data
          })
        : fetchKassaDay(day),
    placeholderData: keepPreviousData,
  })
}

export function useTerminalPayments(span: Span) {
  const demo = useDemo()
  const profile = useCurrentProfile()
  return useQuery<TerminalPayment[]>({
    queryKey: PANEL_KEYS.payments(span, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoPayments(span.from, span.to))
        : fetchTerminalPayments(span.from, span.to, profile.id),
    placeholderData: keepPreviousData,
  })
}

export function useFuelBatches(enabled = true) {
  const demo = useDemo()
  return useQuery<FuelBatch[]>({
    queryKey: PANEL_KEYS.batches(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoBatches(new Date()))
        : fetchFuelBatches(null),
    enabled,
  })
}

export function usePumps(enabled = true) {
  const demo = useDemo()
  return useQuery<Pump[]>({
    queryKey: PANEL_KEYS.pumps(demo),
    queryFn: () =>
      import.meta.env.DEV && demo ? demoModule().then((module) => module.DEMO_PUMPS) : fetchPumps(),
    enabled,
  })
}

export function usePumpMeters(enabled = true) {
  const demo = useDemo()
  return useQuery<PumpMeter[]>({
    queryKey: [...PANEL_KEYS.all, 'pump-meters', demo ? 'demo' : 'live'],
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoPumpMeters(new Date()))
        : fetchPumpMeters(),
    enabled,
  })
}

export function useCorrections(enabled = true) {
  const demo = useDemo()
  const branch = useCurrentBranch()
  const branchId = branch?.stationId ? branch.id : null
  return useQuery<Correction[]>({
    queryKey: [...PANEL_KEYS.corrections(demo), branchId],
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoCorrections(new Date()))
        : fetchCorrections(branchId),
    enabled,
  })
}

/** Yoqilg'i turlari (nomi, birligi, rangi) — panellardagi jadvallar uchun */
export function usePanelFuels() {
  const demo = useDemo()
  return useQuery<FuelCategory[]>({
    queryKey: PANEL_KEYS.fuels(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) =>
            module.DEMO_FUEL_NAMES.map((fuel, index) => ({
              id: fuel.id,
              kind: fuel.kind,
              name: fuel.name,
              unit: fuel.unit,
              price: fuel.price,
              capacity: null,
              colorSlot: fuel.colorSlot,
              sortOrder: index,
              isActive: fuel.isActive,
            })),
          )
        : fetchFuelCategories(),
  })
}

export function useRahbarDays(span: Span) {
  const demo = useDemo()
  return useQuery<RahbarDay[]>({
    queryKey: PANEL_KEYS.rahbar(span, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoRahbarDays(span.from, span.to, new Date()))
        : fetchRahbarDays(span.from, span.to),
    placeholderData: keepPreviousData,
  })
}

/** Kunlik sotuv sahifasi: kunlik qatorlar, smena va kassa hisobi (day = null — bugun) */
export function useKunlikSotuv(day: string | null) {
  const demo = useDemo()
  return useQuery<KunlikDay>({
    queryKey: PANEL_KEYS.kunlik(day, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoKunlikDay(day, new Date()))
        : fetchKunlikSotuv(day),
    placeholderData: keepPreviousData,
    // Rahbar narxni o'zgartirsa, kassirning ochiq sahifasida ham bir daqiqada ko'rinadi
    refetchInterval: day === null ? 60_000 : false,
  })
}

type DemoModule = Awaited<ReturnType<typeof demoModule>>

/** Kunlik sotuv o'zgarishlari: namuna rejimida ham ishlaydi (sahifa xotirasida) */
function useKunlikMutation<V, R>(
  live: (variables: V) => Promise<R>,
  fake: (module: DemoModule, variables: V) => R,
) {
  const queryClient = useQueryClient()
  const demo = useDemo()
  return useMutation<R, Error, V>({
    mutationFn: (variables) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => fake(module, variables))
        : live(variables),
    onSuccess: () => refreshPanelData(queryClient),
  })
}

export const useSaveDailySale = () =>
  useKunlikMutation<DailySaleInput, DailyRow>(saveDailySale, (module, input) =>
    module.demoSaveDaily(input, new Date()),
  )
export const useUnlockDailySale = () =>
  useKunlikMutation<{ id: string; reason: string }, void>(
    ({ id, reason }) => unlockDailySale(id, reason),
    (module, { id, reason }) => module.demoUnlockDaily(id, reason, new Date()),
  )
export const useLockDailySale = () =>
  useKunlikMutation<string, void>(lockDailySale, (module, id) =>
    module.demoLockDaily(id, new Date()),
  )
export const useRemoveDailySale = () =>
  useKunlikMutation<{ id: string; reason: string }, void>(
    ({ id, reason }) => removeDailySale(id, reason),
    (module, { id }) => module.demoRemoveDaily(id),
  )

export interface EntryContextInput {
  fuelId: string
  pumpId: string | null
  /** null — bugun */
  day: string | null
  /** null — bugun hozir, o'tgan kunda kun oxiri */
  at: string | null
  /** Tuzatilayotgan (ochilgan) yozuv */
  id: string | null
}

/** Qo'shish oynasi: tanlangan paytdagi oldingi / keyingi ko'rsatkich, narxlar va "Sotuvlar" */
export function useDailyEntryContext(input: EntryContextInput | null) {
  const demo = useDemo()
  return useQuery<EntryContext>({
    queryKey: [
      ...PANEL_KEYS.all,
      'entry-context',
      input?.fuelId,
      input?.pumpId,
      input?.day,
      input?.at,
      input?.id,
      mode(demo),
    ],
    queryFn: () => {
      if (!input) throw new AppError('invalidInput')
      return import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoEntryContext(input, new Date()))
        : fetchDailyEntryContext(input)
    },
    enabled: input !== null,
    placeholderData: keepPreviousData,
  })
}
/** Jadvaldagi smenasi vaqti kelgan kassir: smena boshlanadi */
export const useOpenKassaShift = () =>
  useKunlikMutation<void, string | null>(
    () => openKassaShift(),
    () => 'demo-shift',
  )

/** Namuna rejimida yozish ishlamaydi — tushunarli xato */
function guardDemo(demo: boolean): void {
  if (import.meta.env.DEV && demo) throw new AppError('demo')
}

/** Har qanday o'zgartirish: bajarilgach panellar va bog'liq sahifalar yangilanadi */
function usePanelMutation<V>(run: (variables: V) => Promise<void>) {
  const queryClient = useQueryClient()
  const demo = useDemo()
  return useMutation<void, Error, V>({
    mutationFn: async (variables) => {
      guardDemo(demo)
      await run(variables)
    },
    onSuccess: () => refreshPanelData(queryClient),
  })
}

export const useRecordSale = () => usePanelMutation<SaleInput>(recordDailySale)
export const useCorrectSale = () => usePanelMutation<SaleCorrection>(correctDailySale)
export const useDeleteSale = () =>
  usePanelMutation<{ id: string; reason: string }>(({ id, reason }) => deleteDailySale(id, reason))

export const useAddPayment = () => usePanelMutation<PaymentInput>(addTerminalPayment)
export const useUpdatePayment = () =>
  usePanelMutation<{ id: string; input: PaymentInput; reason: string }>(({ id, input, reason }) =>
    updateTerminalPayment(id, input, reason),
  )
export const useDeletePayment = () =>
  usePanelMutation<{ id: string; reason: string }>(({ id, reason }) =>
    deleteTerminalPayment(id, reason),
  )

export const useSaveZReport = () =>
  usePanelMutation<{ id: string | null; input: ZReportInput; reason: string | null }>(
    ({ id, input, reason }) => saveZReport(id, input, reason),
  )

export const useSaveBankArrival = () =>
  usePanelMutation<{ id: string | null; input: BankArrivalInput }>(({ id, input }) =>
    saveBankArrival(id, input),
  )
export const useDeleteBankArrival = () =>
  usePanelMutation<{ id: string; reason: string }>(({ id, reason }) =>
    deleteBankArrival(id, reason),
  )

export const useSavePump = () =>
  usePanelMutation<{ id: string | null; input: PumpInput; existing: readonly Pump[] }>(
    ({ id, input, existing }) => savePump(id, input, existing),
  )
export const useDeletePump = () => usePanelMutation<string>(deletePump)
