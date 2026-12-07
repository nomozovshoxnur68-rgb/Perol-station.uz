import { isDemoMode } from '@/lib/demo'
import { getSupabaseClient } from '@/lib/supabase'
import { createMemoryGateway } from './memoryGateway'
import { createSupabaseGateway } from './supabaseGateway'
import type { AuthGateway } from './types'

/**
 * Ilova qaysi kirish tizimi bilan ishlaydi:
 *  - namuna rejimi (faqat npm run dev, ?demo=1) — serversiz, avtomatik "admin";
 *  - Supabase sozlangan bo'lsa — haqiqiy kirish;
 *  - aks holda null (login sahifasi sozlash kerakligini aytadi).
 */
export function createAppGateway(): AuthGateway | null {
  if (import.meta.env.DEV && isDemoMode()) {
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
      initialUserId: 'demo-user',
    })
  }
  const client = getSupabaseClient()
  return client ? createSupabaseGateway(client) : null
}
