import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { configure, render } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { routes } from '@/app/router'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { createMemoryGateway } from '@/features/auth/memoryGateway'
import type { AppRole, AuthGateway, Profile } from '@/features/auth/types'

// Dashboard sahifasi grafik kutubxonasi bilan "lazy" yuklanadi. Test muhitida birinchi
// yuklash 5–20 soniya olishi mumkin (kompyuter band bo'lsa), shuning uchun findBy* kutish vaqtini oshiramiz.
configure({ asyncUtilTimeout: 30_000 })

/** Test foydalanuvchisi (haqiqiy odam emas) */
export function testProfile(role: AppRole = 'admin', overrides: Partial<Profile> = {}): Profile {
  return {
    id: `user-${role}`,
    email: `${role}@example.com`,
    fullName: `Test ${role}`,
    phone: null,
    role,
    isActive: true,
    ...overrides,
  }
}

/** Test paroli — faqat xotiradagi soxta kirish tizimi uchun */
export const TEST_PASSWORD = 'test-parol-123'

interface RenderAppOptions {
  /** Kim tizimda: rol, to'liq profil yoki null (hech kim) */
  user?: AppRole | Profile | null
  /** O'z kirish tizimingiz (berilmasa — xotiradagi soxta tizim; null — Supabase sozlanmagan) */
  gateway?: AuthGateway | null
}

/**
 * Testlarda butun ilovani berilgan manzilda ochadi
 * (haqiqiy brauzer manzili o'rniga xotiradagi router bilan).
 * Standart holatda "admin" roli bilan tizimga kirilgan bo'ladi.
 */
export function renderApp(path = '/', { user = 'admin', gateway }: RenderAppOptions = {}) {
  const profile = user === null ? null : typeof user === 'string' ? testProfile(user) : user
  const authGateway =
    gateway !== undefined
      ? gateway
      : createMemoryGateway({
          profiles: profile ? [profile] : [testProfile('admin')],
          passwords: profile
            ? { [profile.email ?? '']: TEST_PASSWORD }
            : { 'admin@example.com': TEST_PASSWORD },
          initialUserId: profile?.id ?? null,
        })

  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  const router = createMemoryRouter(routes, { initialEntries: [path] })
  render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider gateway={authGateway}>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  )
  return { router, gateway: authGateway, queryClient }
}
