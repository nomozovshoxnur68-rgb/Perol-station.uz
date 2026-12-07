import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { isDemoMode } from '@/lib/demo'
import { fetchReport } from './api'
import type { DateSpan } from './calc'
import type { ReportData } from './types'

export const REPORT_KEYS = {
  all: ['report'] as const,
  span: (span: DateSpan, demo: boolean) =>
    ['report', span.from, span.to, demo ? 'demo' : 'live'] as const,
}

/**
 * Berilgan sanalar oralig'i bo'yicha hisobot (report_summary).
 * Namuna rejimida (?demo=1) — namuna raqamlar.
 */
export function useReport(span: DateSpan, { enabled = true }: { enabled?: boolean } = {}) {
  // import.meta.env.DEV build paytida "false" ga almashadi va demo kodi tashlab yuboriladi
  const demo = import.meta.env.DEV && isDemoMode()

  return useQuery<ReportData>({
    queryKey: REPORT_KEYS.span(span, demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? import('./demo-data').then((module) =>
            module.createDemoReport(span.from, span.to, new Date()),
          )
        : fetchReport(span.from, span.to),
    placeholderData: keepPreviousData,
    enabled,
  })
}
