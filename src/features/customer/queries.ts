import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isDemoMode } from '@/lib/demo'
import {
  addMyPlate,
  customerToStaff,
  deleteBranch,
  deleteBranchFuel,
  fetchAdminCustomers,
  fetchBranches,
  fetchCustomerStats,
  fetchFuelSources,
  fetchMyPlates,
  importBranchFuels,
  quickUpdateFuel,
  removePlate,
  saveBranch,
  saveBranchFuel,
  setBranchStatus,
  updateMyProfile,
} from './api'
import type {
  AdminCustomer,
  Branch,
  BranchFuelInput,
  BranchInput,
  BranchStatusMode,
  CustomerPlate,
  CustomerStats,
  FuelSource,
} from './types'

/**
 * Mijoz paneli va admin "Filiallar"/"Mijozlar" bo'limlari uchun so'rovlar.
 * Namuna rejimida (?demo=1, ?demo=mijoz) — xotiradagi ma'lumotlar (./demo).
 */

function useDemo(): boolean {
  // import.meta.env.DEV build paytida "false" ga almashadi va demo kodi tashlab yuboriladi
  return import.meta.env.DEV && isDemoMode()
}

const mode = (demo: boolean) => (demo ? 'demo' : 'live')

export const CUSTOMER_KEYS = {
  all: ['customer'] as const,
  branches: (demo: boolean) => ['customer', 'branches', mode(demo)],
  sources: (demo: boolean, branchId: string) => ['customer', 'sources', mode(demo), branchId],
  stats: (demo: boolean) => ['customer', 'stats', mode(demo)],
  plates: (demo: boolean) => ['customer', 'plates', mode(demo)],
  adminCustomers: (demo: boolean) => ['customer', 'admin-customers', mode(demo)],
}

const demoModule = () => import('./demo')

/** Filiallar, narxlar, bosim — har daqiqada yangilanadi (admin o'zgartirsa, mijoz tez ko'radi) */
export function useBranches() {
  const demo = useDemo()
  return useQuery<Branch[]>({
    queryKey: CUSTOMER_KEYS.branches(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoBranches())
        : fetchBranches(),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  })
}

/** Admin: shoxobchaning yoqilg'i turlari — mijozlar ro'yxatidagi narxni bog'lash uchun */
export function useFuelSources(branchId: string) {
  const demo = useDemo()
  return useQuery<FuelSource[]>({
    queryKey: CUSTOMER_KEYS.sources(demo, branchId),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoFuelSources(branchId))
        : fetchFuelSources(branchId),
    // Oyna ochilganda narx eskirgan bo'lmasin
    staleTime: 0,
  })
}

export function useCustomerStats(enabled: boolean) {
  const demo = useDemo()
  return useQuery<CustomerStats>({
    queryKey: CUSTOMER_KEYS.stats(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoCustomerStats())
        : fetchCustomerStats(),
    enabled,
    staleTime: 60_000,
  })
}

export function useMyPlates(enabled: boolean) {
  const demo = useDemo()
  return useQuery<CustomerPlate[]>({
    queryKey: CUSTOMER_KEYS.plates(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoPlates())
        : fetchMyPlates(),
    enabled,
  })
}

/** O'zgarishdan keyin mijoz va admin ma'lumotlarini yangilaydi */
function useRefresh() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: CUSTOMER_KEYS.all })
}

export function useAddPlate(customerId: string) {
  const demo = useDemo()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ plate, label }: { plate: string; label: string | null }) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoAddPlate(plate, label))
        : addMyPlate(customerId, plate, label),
    onSuccess: refresh,
  })
}

export function useRemovePlate() {
  const demo = useDemo()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (id: string) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoRemoveCustomerPlate(id))
        : removePlate(id),
    onSuccess: refresh,
  })
}

export function useUpdateMyProfile(customerId: string) {
  const demo = useDemo()
  return useMutation({
    mutationFn: (values: { fullName: string; phone: string | null }) =>
      import.meta.env.DEV && demo ? Promise.resolve() : updateMyProfile(customerId, values),
  })
}

// ── Admin ──

export function useSaveBranch() {
  const demo = useDemo()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: BranchInput }) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoSaveBranch(id, input))
        : saveBranch(id, input),
    onSuccess: refresh,
  })
}

export function useSetBranchStatus() {
  const demo = useDemo()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({
      id,
      mode,
      note,
    }: {
      id: string
      mode: BranchStatusMode
      note: string | null
    }) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoSetBranchStatus(id, mode, note))
        : setBranchStatus(id, mode, note),
    onSuccess: refresh,
  })
}

export function useDeleteBranch() {
  const demo = useDemo()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (id: string) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoDeleteBranch(id))
        : deleteBranch(id),
    onSuccess: refresh,
  })
}

export function useSaveBranchFuel() {
  const demo = useDemo()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({ id, input }: { id: string | null; input: BranchFuelInput }) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoSaveFuel(id, input))
        : saveBranchFuel(id, input),
    onSuccess: refresh,
  })
}

export function useQuickUpdateFuel() {
  const demo = useDemo()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: ({
      id,
      values,
    }: {
      id: string
      values: { price: number | null; pressure: number | null; isAvailable: boolean }
    }) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoQuickFuel(id, values))
        : quickUpdateFuel(id, values),
    onSuccess: refresh,
  })
}

export function useDeleteBranchFuel() {
  const demo = useDemo()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (id: string) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoDeleteFuel(id))
        : deleteBranchFuel(id),
    onSuccess: refresh,
  })
}

export function useImportBranchFuels() {
  const demo = useDemo()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: (branchId: string) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoImportFuels(branchId))
        : importBranchFuels(branchId),
    onSuccess: refresh,
  })
}

export function useAdminCustomers() {
  const demo = useDemo()
  return useQuery<AdminCustomer[]>({
    queryKey: CUSTOMER_KEYS.adminCustomers(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoAdminCustomers())
        : fetchAdminCustomers(),
  })
}

export function useCustomerToStaff() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (id: string) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoCustomerToStaff(id))
        : customerToStaff(id),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: CUSTOMER_KEYS.all }),
        queryClient.invalidateQueries({ queryKey: ['admin'] }),
      ]),
  })
}
