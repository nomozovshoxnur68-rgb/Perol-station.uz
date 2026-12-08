import { isCustomerDemo, isDemoMode } from '@/lib/demo'
import { getSupabaseClient, supabaseConfig } from '@/lib/supabase'
import { createMemoryGateway } from './memoryGateway'
import { createSupabaseGateway } from './supabaseGateway'
import type { AuthGateway } from './types'

/**
 * Ilova qaysi kirish tizimi bilan ishlaydi:
 *  - namuna rejimi (faqat npm run dev, ?demo=1) — serversiz, avtomatik "admin";
 *    ?demo=mijoz — oddiy foydalanuvchi (mijoz) sifatida;
 *  - Supabase sozlangan bo'lsa — haqiqiy kirish;
 *  - aks holda null (login sahifasi sozlash kerakligini aytadi).
 */
export function createAppGateway(): AuthGateway | null {
  if (import.meta.env.DEV && isDemoMode()) {
    const customer = isCustomerDemo()
    return createMemoryGateway({
      profiles: [
        {
          id: 'demo-user',
          email: 'demo@example.com',
          fullName: 'Namuna foydalanuvchi',
          phone: null,
          role: 'admin',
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
      initialUserId: customer ? 'demo-customer' : 'demo-user',
    })
  }
  const client = getSupabaseClient()
  return client && supabaseConfig.ok
    ? createSupabaseGateway(client, { url: supabaseConfig.url, key: supabaseConfig.key })
    : null
}
