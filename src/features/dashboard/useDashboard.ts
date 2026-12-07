import { useQuery } from '@tanstack/react-query'
import { isDemoMode } from '@/lib/demo'
import { fetchDashboard } from './api'
import type { DashboardData } from './types'

export function useDashboard() {
  // import.meta.env.DEV build paytida "false" ga almashadi va demo kodi tashlab yuboriladi
  const demo = import.meta.env.DEV && isDemoMode()

  return useQuery<DashboardData>({
    queryKey: ['dashboard', demo ? 'demo' : 'live'],
    queryFn: () =>
      import.meta.env.DEV && demo
        ? import('./demo-data').then((module) => module.createDemoDashboard(new Date()))
        : fetchDashboard(),
  })
}
