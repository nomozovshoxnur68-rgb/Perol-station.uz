import { MutationCache, QueryCache, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useSyncExternalStore } from 'react'
import { RouterProvider } from 'react-router/dom'
import { AppDownloadOffer } from '@/features/app-download/AppDownloadOffer'
import { createAppGateway } from '@/features/auth/appGateway'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { reportNetworkFailure } from '@/features/network/connection'
import { NetworkGuard } from '@/features/network/NetworkGuard'
import { toAppError } from '@/lib/errors'
import { supabaseConfig } from '@/lib/supabase'
import { useApplyTheme } from '@/lib/theme'
import { router } from './router'

/** So'rov internet xatosi bilan tugasa — aloqani tekshiramiz (uzilgan bo'lsa sahifa yopiladi) */
function onRequestError(error: unknown) {
  if (toAppError(error).code === 'network') reportNetworkFailure()
}

/**
 * Serverdan keladigan ma'lumotlar keshi (TanStack Query).
 * Supabase so'rovlari shu orqali ishlaydi. Tizim faqat internet bilan ishlaydi:
 * maʼlumotlar brauzer xotirasiga yozib qo'yilmaydi, har doim serverdan o'qiladi.
 */
const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: onRequestError }),
  mutationCache: new MutationCache({ onError: onRequestError }),
  defaultOptions: {
    queries: {
      staleTime: 30_000, // 30 soniya ichida qayta so'ramaydi
      // Yopilgan sahifa raqamlari 30 daqiqa xotirada turadi: qaytilganda darhol ko'rinadi va
      // orqada yangilanadi (brauzer yopilsa yoki odam chiqsa — o'chadi)
      gcTime: 30 * 60_000,
      retry: 1, // xato bo'lsa 1 marta qayta urinadi
      refetchOnWindowFocus: false,
    },
    mutations: {
      // Saqlash internet yo'q paytda "kutib turmaydi" (keyin o'z-o'zidan yuborilib, eski yoki
      // ikki marta yozilmasin) — darhol xato beradi va xodim buni ko'radi
      networkMode: 'always',
      retry: 0,
    },
  },
})

/** Kirish tizimi: Supabase (yoki ishlab chiqishda ?demo=1 bo'lsa — namuna) */
const authGateway = createAppGateway()

/** Hozirgi sahifa manzili (NetworkGuard marshrutlardan tashqarida turadi) */
function useRouterPath(): string {
  return useSyncExternalStore(
    (listener) => router.subscribe(() => listener()),
    () => router.state.location.pathname,
    () => '/',
  )
}

/** "Telefon ilovasini yuklab oling" taklifi — hamma sahifalarda (kirmasdan ham) */
function AppOffer() {
  const pathname = useRouterPath()
  return <AppDownloadOffer pathname={pathname} navigate={(to) => void router.navigate(to)} />
}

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
        <NetworkGuard>
          <AppOffer />
        </NetworkGuard>
      </AuthProvider>
    </QueryClientProvider>
  )
}
