import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PANEL_KEYS, refreshPanelData } from '@/features/panels/queries'
import { isDemoMode } from '@/lib/demo'
import { editNaqdPul, fetchNaqdPul, saveNaqdPul } from './api'
import type { CashCount, NaqdDay, NaqdEditInput, NaqdSaveInput } from './types'

function useDemo(): boolean {
  // import.meta.env.DEV build paytida "false" ga almashadi va demo kodi tashlab yuboriladi
  return import.meta.env.DEV && isDemoMode()
}

const demoModule = () => import('./demo')

/** Kalitlar "panels" ostida — umumiy "Yangilash" va qulflashdan keyingi yangilanish ularni ham qamraydi */
export const NAQD_KEYS = {
  all: [...PANEL_KEYS.all, 'naqd'] as const,
  day: (day: string | null, demo: boolean) => [
    ...PANEL_KEYS.all,
    'naqd',
    day ?? 'today',
    demo ? 'demo' : 'live',
  ],
}

/** Bir kunning naqd pul sanog'i (day = null — bugun) */
export function useNaqdPul(day: string | null) {
  const demo = useDemo()
  return useQuery<NaqdDay>({
    queryKey: NAQD_KEYS.day(day, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoNaqdDay(day, new Date()))
        : fetchNaqdPul(day),
    placeholderData: keepPreviousData,
  })
}

/**
 * Saqlash. Qoralama (avtomatik saqlash) sahifadagi kiritishni buzmasligi uchun keshni o'zi
 * yangilaydi; qulflanganda esa hamma bog'liq sahifalar (Kunlik hisobot, bosh sahifa) yangilanadi.
 */
export function useSaveNaqd() {
  const queryClient = useQueryClient()
  const demo = useDemo()
  return useMutation<CashCount, Error, NaqdSaveInput>({
    mutationFn: (input) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoNaqdSave(input, new Date()))
        : saveNaqdPul(input),
    onSuccess: (count, input) => {
      queryClient.setQueryData<NaqdDay>(NAQD_KEYS.day(input.day, demo), (current) =>
        current ? { ...current, count, canEnter: count.status === 'draft' } : current,
      )
      if (input.lock) {
        void refreshPanelData(queryClient)
      }
    },
  })
}

/** Administrator: qulflangan sanoqni sabab bilan o'zgartirish */
export function useEditNaqd() {
  const queryClient = useQueryClient()
  const demo = useDemo()
  return useMutation<CashCount, Error, NaqdEditInput>({
    mutationFn: (input) =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoNaqdEdit(input, new Date()))
        : editNaqdPul(input),
    onSuccess: () => refreshPanelData(queryClient),
  })
}
