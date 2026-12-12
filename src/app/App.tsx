import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router/dom'
import { createAppGateway } from '@/features/auth/appGateway'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { OfflineLayer } from '@/features/offline/OfflineLayer'
import { CACHE_MAX_AGE } from '@/lib/queryPersist'
import { supabaseConfig } from '@/lib/supabase'
import { useApplyTheme } from '@/lib/theme'
import { router } from './router'

/**
 * Serverdan keladigan ma'lumotlar keshi (TanStack Query).
 * Supabase so'rovlari shu orqali ishlaydi.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000, // 30 soniya ichida qayta so'ramaydi
      // Internetsiz ochilganda oxirgi ma'lumotlar ko'rinishi uchun xotirada uzoqroq turadi
      gcTime: CACHE_MAX_AGE,
      retry: 1, // xato bo'lsa 1 marta qayta urinadi
      refetchOnWindowFocus: false,
    },
  },
})

/** Kirish tizimi: Supabase (yoki ishlab chiqishda ?demo=1 bo'lsa — namuna) */
const authGateway = createAppGateway()

export function App() {
  // Yorug' / qorong'i mavzu — butun sayt va admin panel uchun
  useApplyTheme()
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider
        gateway={authGateway}
        configProblem={supabaseConfig.ok ? undefined : supabaseConfig.problem}
      >
        <RouterProvider router={router} />
        <OfflineLayer />
      </AuthProvider>
    </QueryClientProvider>
  )
}
