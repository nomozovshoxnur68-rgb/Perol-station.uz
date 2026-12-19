import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CUSTOMER_KEYS } from '@/features/customer/queries'
import { refreshPanelData } from '@/features/panels/queries'
import { isDemoMode } from '@/lib/demo'
import { cancelFuelPrice, fetchPriceHistory, savePriceMark, setFuelPrice } from './api'
import type { PriceHistory, SaveMarkInput, SetPriceInput, SetPriceResult } from './types'

const HISTORY_LIMIT = 300

// import.meta.env.DEV build paytida "false" ga almashadi va demo kodi tashlab yuboriladi
const useDemo = (): boolean => import.meta.env.DEV && isDemoMode()

const demoModule = () => import('@/features/panels/demo')
type DemoModule = Awaited<ReturnType<typeof demoModule>>

/** Narxlar tarixi va kolonkalarning oxirgi ko'rsatkichi (panel ma'lumoti bilan birga yangilanadi) */
export function useFuelPrices(enabled = true) {
  const demo = useDemo()
  return useQuery<PriceHistory>({
    queryKey: ['panels', 'narx', demo ? 'demo' : 'live'],
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoPriceHistory(new Date()))
        : fetchPriceHistory(HISTORY_LIMIT),
    enabled,
  })
}

function usePriceMutation<V, R>(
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
    // Narx boshqa bo'limlarda ham ko'rinadi (yoqilg'i turlari, sotuv formasi, qoldiq bahosi,
    // mijozlar sahifasi)
    onSuccess: () =>
      Promise.all([
        refreshPanelData(queryClient),
        queryClient.invalidateQueries({ queryKey: CUSTOMER_KEYS.all }),
        demo ? undefined : queryClient.invalidateQueries({ queryKey: ['admin'] }),
      ]).then(() => undefined),
  })
}

export const useSetFuelPrice = () =>
  usePriceMutation<SetPriceInput, SetPriceResult>(setFuelPrice, (module, input) =>
    module.demoSetPrice(input, new Date()),
  )
export const useCancelFuelPrice = () =>
  usePriceMutation<{ id: string; reason: string }, void>(
    ({ id, reason }) => cancelFuelPrice(id, reason),
    (module, { id, reason }) => module.demoCancelPrice(id, reason, new Date()),
  )
export const useSavePriceMark = () =>
  usePriceMutation<SaveMarkInput, void>(savePriceMark, (module, input) =>
    module.demoSaveMark(input, new Date()),
  )
