import { demoRole, isCustomerDemo, isDemoMode } from '@/lib/demo'
import { getSupabaseClient, supabaseConfig } from '@/lib/supabase'
import { createMemoryGateway } from './memoryGateway'
import { createSupabaseGateway } from './supabaseGateway'
import type { AuthGateway } from './types'

/**
 * Ilova qaysi kirish tizimi bilan ishlaydi:
 *  - namuna rejimi (faqat npm run dev, ?demo=1) — serversiz, avtomatik "admin";
 *    ?demo=mijoz — oddiy foydalanuvchi (mijoz) sifatida; ?demo=kassir, ega, menejer,
 *    operator, buxgalter — shu roldagi xodim sifatida;
 *  - Supabase sozlangan bo'lsa — haqiqiy kirish;
 *  - aks holda null (login sahifasi sozlash kerakligini aytadi).
 */
/** Namunadagi xodimning ismi (rolga qarab) */
const DEMO_NAMES = {
  admin: 'Namuna foydalanuvchi',
  owner: 'Rustam Karimov',
  manager: 'Dilshod Yusupov',
  accountant: 'Malika Rahimova',
  cashier: 'Nodira Aliyeva',
  operator: 'Olim Tursunov',
} as const

export function createAppGateway(): AuthGateway | null {
  if (import.meta.env.DEV && isDemoMode()) {
    const customer = isCustomerDemo()
    const role = demoRole()
    return createMemoryGateway({
      profiles: [
        {
          id: 'demo-user',
          email: 'demo@example.com',
          fullName: DEMO_NAMES[role],
          phone: null,
          role,
          isActive: true,
        },
      ],
      customers: [
        {
          id: 'demo-customer',
          email: 'mijoz@example.com',
          fullName: 'Namuna mijoz',
          phone: null,
        },
      ],
      // Namunada ikkita zapravka: birinchisida ikkita shoxobcha, ikkinchisida bitta
      // (admin hammasiga kiradi; raqamlari namunada bir xil)
      branches: [
        {
          id: 'demo-branch-1',
          nameUz: 'Markaziy shoxobcha',
          nameRu: 'Центральная заправка',
          isMain: true,
          stationId: 'demo-station-1',
          stationName: 'Chilonzor Gaz',
        },
        {
          id: 'demo-branch-2',
          nameUz: 'Sergeli filiali',
          nameRu: 'Филиал Сергели',
          isMain: false,
          stationId: 'demo-station-1',
          stationName: 'Chilonzor Gaz',
        },
        {
          id: 'demo-branch-3',
          nameUz: 'Yunusobod Metan',
          nameRu: 'Юнусабад Метан',
          isMain: true,
          stationId: 'demo-station-2',
          stationName: 'Yunusobod Metan',
        },
      ],
      initialUserId: customer ? 'demo-customer' : 'demo-user',
    })
  }
  const client = getSupabaseClient()
  return client && supabaseConfig.ok
    ? createSupabaseGateway(client, { url: supabaseConfig.url, key: supabaseConfig.key })
    : null
}
