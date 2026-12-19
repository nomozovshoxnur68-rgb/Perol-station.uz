import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { PANEL_KEYS, refreshPanelData } from '@/features/panels/queries'
import { isDemoMode } from '@/lib/demo'
import { AppError } from '@/lib/errors'
import {
  acknowledgeAlert,
  analyzeNow,
  askAi,
  chatAi,
  deleteCamera,
  deleteQuestion,
  fetchAiEngines,
  fetchAlerts,
  fetchCameras,
  fetchCameraVisits,
  fetchLatestSummary,
  fetchQuestions,
  fetchSnapshot,
  issueCameraKey,
  revokeCameraKey,
  runChecks,
  saveCamera,
} from './api'
import type {
  AiAlert,
  AiEngineInfo,
  AiQuestion,
  AiSnapshot,
  AiSummary,
  AnalyzeResult,
  AskResult,
  CameraDevice,
  CameraInput,
  ChatResult,
  CameraVisit,
} from './types'

function useDemo(): boolean {
  return import.meta.env.DEV && isDemoMode()
}

const mode = (demo: boolean) => (demo ? 'demo' : 'live')
const demoModule = () => import('./demo')

/** "panels" ostida: Yangilash tugmasi va har daqiqalik yangilanish ularni ham qamraydi */
export const AI_KEYS = {
  all: [...PANEL_KEYS.all, 'ai'] as const,
  alerts: (demo: boolean) => [...PANEL_KEYS.all, 'ai', 'alerts', mode(demo)],
  summary: (demo: boolean) => [...PANEL_KEYS.all, 'ai', 'summary', mode(demo)],
  snapshot: (demo: boolean) => [...PANEL_KEYS.all, 'ai', 'snapshot', mode(demo)],
  visits: (start: string, end: string, plate: string, demo: boolean) => [
    ...PANEL_KEYS.all,
    'ai',
    'visits',
    start,
    end,
    plate,
    mode(demo),
  ],
  cameras: (demo: boolean) => [...PANEL_KEYS.all, 'ai', 'cameras', mode(demo)],
  questions: (demo: boolean) => [...PANEL_KEYS.all, 'ai', 'questions', mode(demo)],
  engines: (demo: boolean) => ['ai', 'engines', mode(demo)],
}

/** Ulangan AI'lar (holat). Server chaqiruvi bepul: kalitning oʻzi qaytmaydi */
export function useAiEngines(enabled: boolean) {
  const demo = useDemo()
  return useQuery<AiEngineInfo[]>({
    queryKey: AI_KEYS.engines(demo),
    enabled,
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoEngines(false))
        : fetchAiEngines(false),
  })
}

/** Har bir AI'ga kichik soʻrov yuborib tekshiradi (kalit, pul, model) */
export function useTestAiEngines() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation<AiEngineInfo[], Error, void>({
    mutationFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoEngines(true))
        : fetchAiEngines(true),
    onSuccess: (list) => queryClient.setQueryData(AI_KEYS.engines(demo), list),
  })
}

export function useAiQuestions() {
  const demo = useDemo()
  return useQuery<AiQuestion[]>({
    queryKey: AI_KEYS.questions(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoQuestions(new Date()))
        : fetchQuestions(),
  })
}

/** AI ga savol: namuna rejimida tayyor javob qaytadi (server chaqirilmaydi) */
export function useAskAi() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation<AskResult, Error, { question: string; lang: 'uz' | 'ru' }>({
    mutationFn: ({ question, lang }) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoAnswer(question, lang))
        : askAi(question, lang),
    onSuccess: (result, { question, lang }) => {
      if (!result.ok) return
      if (import.meta.env.DEV && demo) {
        queryClient.setQueryData<AiQuestion[]>(AI_KEYS.questions(true), (list) => [
          {
            id: `demo-q-${Date.now()}`,
            userId: 'demo-user',
            question,
            answer: result.answer,
            lang,
            model: result.ai ?? 'demo',
            createdAt: new Date().toISOString(),
          },
          ...(list ?? []),
        ])
        return
      }
      void queryClient.invalidateQueries({ queryKey: AI_KEYS.questions(false) })
    },
  })
}

/** AI bilan suhbat: xabar saqlanadi (savollar ro'yxatiga), takliflar javobda qaytadi */
export function useChatAi() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation<ChatResult, Error, { message: string; lang: 'uz' | 'ru' }>({
    mutationFn: ({ message, lang }) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoChat(message, lang))
        : chatAi(message, lang),
    onSuccess: (result, { message, lang }) => {
      if (!result.ok) return
      if (import.meta.env.DEV && demo) {
        queryClient.setQueryData<AiQuestion[]>(AI_KEYS.questions(true), (list) => [
          {
            id: result.id ?? `demo-q-${Date.now()}`,
            userId: 'demo-user',
            question: message,
            answer: result.reply,
            lang,
            model: 'demo',
            createdAt: new Date().toISOString(),
          },
          ...(list ?? []),
        ])
        return
      }
      void queryClient.invalidateQueries({ queryKey: AI_KEYS.questions(false) })
    },
  })
}

export function useDeleteQuestion() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation<void, Error, string>({
    mutationFn: async (id) => {
      if (import.meta.env.DEV && demo) {
        queryClient.setQueryData<AiQuestion[]>(AI_KEYS.questions(true), (list) =>
          (list ?? []).filter((item) => item.id !== id),
        )
        return
      }
      await deleteQuestion(id)
    },
    onSettled: () => {
      if (!demo) void queryClient.invalidateQueries({ queryKey: AI_KEYS.questions(false) })
    },
  })
}

export function useAiAlerts() {
  const demo = useDemo()
  return useQuery<AiAlert[]>({
    queryKey: AI_KEYS.alerts(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoAlerts(new Date()))
        : fetchAlerts(),
    refetchInterval: 60_000,
  })
}

export function useAiSummary() {
  const demo = useDemo()
  return useQuery<AiSummary | null>({
    queryKey: AI_KEYS.summary(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoSummary(new Date()))
        : fetchLatestSummary(),
  })
}

export function useAiSnapshot() {
  const demo = useDemo()
  return useQuery<AiSnapshot>({
    queryKey: AI_KEYS.snapshot(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoSnapshot(new Date()))
        : fetchSnapshot(),
    refetchInterval: 60_000,
  })
}

export function useCameraVisits(range: { start: string; end: string }, plate: string) {
  const demo = useDemo()
  return useQuery<CameraVisit[]>({
    queryKey: AI_KEYS.visits(range.start, range.end, plate, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) =>
            module
              .demoVisits(new Date())
              .filter((visit) => !plate || visit.plate.includes(plate.toUpperCase())),
          )
        : fetchCameraVisits(range, plate || null),
    placeholderData: keepPreviousData,
    refetchInterval: 60_000,
  })
}

/** poll — kamera birinchi marta ulanishini kutayotganda tez-tez so'raladi (ms) */
export function useCameraDevices(enabled = true, poll: number | false = false) {
  const demo = useDemo()
  const profile = useCurrentProfile()
  return useQuery<CameraDevice[]>({
    queryKey: AI_KEYS.cameras(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoCameras(new Date(), profile.role === 'admin'))
        : fetchCameras(),
    enabled,
    refetchInterval: poll,
  })
}

/** Namuna rejimida hech narsa saqlanmaydi — xabar ko'rsatiladi */
function useAiMutation<T, R = void>(fn: (input: T) => Promise<R>) {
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

export const useRunChecks = () =>
  useAiMutation<void, Awaited<ReturnType<typeof runChecks>>>(runChecks)
export const useAnalyzeNow = () => useAiMutation<void, AnalyzeResult>(analyzeNow)
export const useAcknowledgeAlert = () => useAiMutation<string>(acknowledgeAlert)
export function useSaveCamera() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation<string, Error, { id: string | null; input: CameraInput }>({
    mutationFn: ({ id, input }) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoSaveCamera(id, input))
        : saveCamera(id, input),
    onSuccess: () => refreshPanelData(queryClient),
  })
}
export const useDeleteCamera = () => useAiMutation<string>(deleteCamera)
export function useIssueCameraKey() {
  const demo = useDemo()
  const queryClient = useQueryClient()
  return useMutation<string, Error, string>({
    mutationFn: (id) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoCameraKey(id))
        : issueCameraKey(id),
    onSuccess: () => refreshPanelData(queryClient),
  })
}
export const useRevokeCameraKey = () => useAiMutation<string>(revokeCameraKey)
