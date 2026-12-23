import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCurrentStationId } from '@/components/layout/branch'
import { PANEL_KEYS, refreshPanelData } from '@/features/panels/queries'
import { addDays, dateFromKey, toDateKey } from '@/lib/dates'
import { isDemoMode } from '@/lib/demo'
import { AppError } from '@/lib/errors'
import * as api from './api'
import { copyWeek } from './calc'
import type {
  Account,
  CameraWatch,
  Employee,
  PayAiReport,
  PayChecks,
  PayDetail,
  PayRate,
  Payroll,
  PlanItem,
  RateInput,
  ShiftBoard,
  ShiftEdit,
  ShiftReport,
  ShiftTemplate,
  Tabel,
  WorkLog,
} from './types'

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}
const mode = (demo: boolean) => (demo ? 'demo' : 'live')
const demoModule = () => import('./demo')

/** Kalitlar "panels" ostida — Yangilash tugmasi va avtomatik yangilanish ularni ham qamraydi */
const key = (...parts: string[]) => [...PANEL_KEYS.all, 'jamoa', ...parts]

export function useEmployees(enabled = true) {
  const demo = useDemo()
  return useQuery<Employee[]>({
    queryKey: key('employees', mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoEmployees(new Date()))
        : api.fetchEmployees(),
    enabled,
  })
}

/** Rasmlar og'irroq va kam o'zgaradi — har daqiqada qayta yuklanmaydi */
export function usePhotos(enabled = true) {
  const demo = useDemo()
  return useQuery<Record<string, string>>({
    queryKey: ['jamoa-photos', useCurrentStationId() ?? '', mode(demo)],
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoPhotos())
        : api.fetchPhotos(),
    staleTime: 10 * 60_000,
    enabled,
  })
}

export function useAccounts(enabled = true) {
  const demo = useDemo()
  const station = useCurrentStationId()
  return useQuery<Account[]>({
    queryKey: key('accounts', station ?? '', mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.DEMO_ACCOUNTS)
        : api.fetchAccounts(station),
    enabled,
  })
}

export function usePayroll(month: string, enabled = true) {
  const demo = useDemo()
  return useQuery<Payroll>({
    queryKey: key('payroll', month, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoPayroll(month, new Date()))
        : api.fetchPayroll(month),
    placeholderData: keepPreviousData,
    enabled,
  })
}

/** Bitta xodimning oyi kunma-kun */
export function usePayDetail(employeeId: string, month: string, enabled = true) {
  const demo = useDemo()
  return useQuery<PayDetail>({
    queryKey: key('pay-detail', employeeId, month, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoPayDetail(employeeId, month, new Date()))
        : api.fetchPayDetail(employeeId, month),
    enabled,
  })
}

/** Oy bo'yicha tabel (xodim × kun) */
export function useTabel(month: string, enabled = true) {
  const demo = useDemo()
  return useQuery<Tabel>({
    queryKey: key('tabel', month, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoTabel(month, new Date()))
        : api.fetchTabel(month),
    placeholderData: keepPreviousData,
    enabled,
  })
}

/** Smena va oylik tekshiruvi */
export function usePayChecks(month: string, enabled = true) {
  const demo = useDemo()
  return useQuery<PayChecks>({
    queryKey: key('checks', month, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoChecks(month, new Date()))
        : api.fetchPayChecks(month),
    placeholderData: keepPreviousData,
    enabled,
  })
}

/** Oxirgi AI xulosasi */
export function usePayAi(month: string, enabled = true) {
  const demo = useDemo()
  return useQuery<PayAiReport | null>({
    queryKey: key('pay-ai', month, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoPayAi(month, new Date()))
        : api.fetchPayAi(month),
    enabled,
  })
}

export function useRates(employeeId: string, enabled = true) {
  const demo = useDemo()
  return useQuery<PayRate[]>({
    queryKey: key('rates', employeeId, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoRates(employeeId))
        : api.fetchRates(employeeId),
    enabled,
  })
}

export function useShiftBoard(from: string, to: string, enabled = true) {
  const demo = useDemo()
  return useQuery<ShiftBoard>({
    queryKey: key('board', from, to, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoBoard(from, to, new Date()))
        : api.fetchShiftBoard(from, to),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
    enabled,
  })
}

export function useWorkLogs(
  filter: { shiftId: string } | { start: string; end: string },
  enabled = true,
) {
  const demo = useDemo()
  const parts = 'shiftId' in filter ? ['shift', filter.shiftId] : [filter.start, filter.end]
  return useQuery<WorkLog[]>({
    queryKey: key('logs', ...parts, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoWorkLogs(filter, new Date()))
        : api.fetchWorkLogs(filter),
    enabled,
  })
}

export function useShiftReport(shiftId: string, enabled = true) {
  const demo = useDemo()
  return useQuery<ShiftReport | null>({
    queryKey: key('report', shiftId, mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoShiftReport(shiftId, new Date()))
        : api.fetchShiftReport(shiftId),
    enabled,
  })
}

export function useCameraWatch(enabled = true) {
  const demo = useDemo()
  return useQuery<CameraWatch[]>({
    queryKey: key('cameras', mode(demo)),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.DEMO_WATCH)
        : api.fetchCameraWatch(),
    enabled,
  })
}

/** Namuna rejimida hech narsa saqlanmaydi — xabar ko'rsatiladi */
function useTeamMutation<T, R = void>(fn: (input: T) => Promise<R>) {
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
        queryClient.invalidateQueries({ queryKey: ['jamoa-photos'] }),
      ]),
  })
}

export const useSaveEmployee = () => useTeamMutation(api.saveEmployee)
export const useDeleteEmployee = () => useTeamMutation(api.deleteEmployee)
export const usePaySalary = () => useTeamMutation(api.paySalary)
export const useDeletePayment = () =>
  useTeamMutation(({ id, reason }: { id: string; reason: string }) => api.deletePayment(id, reason))
export const useAddPayItem = () => useTeamMutation(api.addPayItem)
export const useDeletePayItem = () => useTeamMutation(api.deletePayItem)
export const useSaveBudget = () => useTeamMutation(api.saveBudget)
export const useAddRate = () =>
  useTeamMutation(({ employeeId, rate }: { employeeId: string; rate: RateInput }) =>
    api.addRate(employeeId, rate),
  )
export const useDeleteRate = () => useTeamMutation(api.deleteRate)

export const usePlanShifts = () =>
  useTeamMutation((items: readonly PlanItem[]) => api.planShifts(items))
/** O'tgan haftaning jadvali shu haftaga ko'chiriladi; o'tgan haftada reja bo'lmasa — null */
export const useCopyWeek = () =>
  useTeamMutation(async (week: string) => {
    const monday = dateFromKey(week)
    const last = await api.fetchShiftBoard(
      toDateKey(addDays(monday, -7)),
      toDateKey(addDays(monday, -1)),
    )
    const items = copyWeek(last.shifts)
    return items.length > 0 ? api.planShifts(items) : null
  })
export const useStartShift = () => useTeamMutation(api.startShift)
export const useShiftBreak = () => useTeamMutation(api.shiftBreak)
export const useFixAttendance = () => useTeamMutation(api.fixAttendance)
export const useWritePayAi = () => useTeamMutation(api.writePayAi)
export const useFinishShift = () => useTeamMutation(api.finishShift)
export const useUpdateShift = () =>
  useTeamMutation(({ id, input }: { id: string; input: ShiftEdit }) => api.updateShift(id, input))
export const useCancelShift = () => useTeamMutation(api.cancelShift)
export const useDeleteShift = () => useTeamMutation(api.deleteShift)
export const useSaveTemplate = () =>
  useTeamMutation(({ id, input }: { id: string | null; input: Omit<ShiftTemplate, 'id'> }) =>
    api.saveTemplate(id, input),
  )
export const useDeleteTemplate = () => useTeamMutation(api.deleteTemplate)
export const useAddWorkNote = () => useTeamMutation(api.addWorkNote)
export const useDeleteWorkLog = () => useTeamMutation(api.deleteWorkLog)
export const useWriteShiftReport = () => useTeamMutation(api.writeShiftReport)
export const useSaveCameraWatch = () => useTeamMutation(api.saveCameraWatch)
