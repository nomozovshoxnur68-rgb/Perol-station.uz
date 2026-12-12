import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { isDemoMode } from '@/lib/demo'
import type { Span } from '../queries'
import { fetchProfitReport, type ProfitReport } from './profit'

/** Foyda-zarar hisobi (tanlangan davr + oldingi teng davr). Namuna rejimida — namuna raqamlar */
export function useProfitReport(span: Span) {
  // import.meta.env.DEV build paytida "false" bo'ladi va namuna kodi tashlab yuboriladi
  const demo = import.meta.env.DEV && isDemoMode()
  return useQuery<ProfitReport>({
    queryKey: ['panels', 'profit', span.from, span.to, demo ? 'demo' : 'live'],
    queryFn: () =>
      import.meta.env.DEV && demo
        ? import('./demo').then((module) => module.demoProfitReport(span.from, span.to, new Date()))
        : fetchProfitReport(span.from, span.to),
    placeholderData: keepPreviousData,
  })
}
