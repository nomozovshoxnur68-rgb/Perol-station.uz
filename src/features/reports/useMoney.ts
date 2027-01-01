import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { fetchDailyFinance } from '@/features/finance/api'
import type { FinanceDay } from '@/features/finance/calc'
import { isDemoMode } from '@/lib/demo'
import { getSupabaseClient } from '@/lib/supabase'
import { fetchTerminalKinds } from './api'
import type { DateSpan } from './calc'
import type { KindTotal } from './money'

// import.meta.env.DEV build paytida "false" ga almashadi va demo kodi tashlab yuboriladi
const isDemo = () => import.meta.env.DEV && isDemoMode()

// Kalit "report" bilan boshlanadi: savdo, terminal yoki xarajat o'zgarsa — o'zi yangilanadi
const key = (part: string, span: DateSpan, demo: boolean) =>
  ['report', part, span.from, span.to, demo ? 'demo' : 'live'] as const

/** Kunma-kun to'lov turlari: terminal, naqd, o'tkazma, nasiya va xarajat (daily_finance) */
export function useReportMoney(span: DateSpan, enabled: boolean) {
  const demo = isDemo()
  return useQuery<FinanceDay[]>({
    queryKey: key('money', span, demo),
    queryFn: async () => {
      if (import.meta.env.DEV && demo) {
        const module = await import('./demo-data')
        return module.createDemoMoney(span.from, span.to, new Date())
      }
      return getSupabaseClient() ? fetchDailyFinance(span.from, span.to) : []
    },
    placeholderData: keepPreviousData,
    enabled,
  })
}

/** Terminal puli karta turlari bo'yicha (terminal_days) */
export function useTerminalKinds(span: DateSpan, enabled: boolean) {
  const demo = isDemo()
  return useQuery<KindTotal[]>({
    queryKey: key('kinds', span, demo),
    queryFn: async () => {
      if (import.meta.env.DEV && demo) {
        const module = await import('./demo-data')
        return module.createDemoKinds(span.from, span.to, new Date())
      }
      return getSupabaseClient() ? fetchTerminalKinds(span.from, span.to) : []
    },
    placeholderData: keepPreviousData,
    enabled,
  })
}
