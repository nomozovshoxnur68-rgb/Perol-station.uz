import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/types/database'
import { readSupabaseConfig } from './supabase-config'

/**
 * Supabase'ga ulanish. Qiymatlar .env.local faylidan olinadi:
 *   VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY (ochiq kalit).
 * Maxfiy kalit bo'lsa yoki qiymat yo'q bo'lsa, ulanish yaratilmaydi.
 */
export const supabaseConfig = readSupabaseConfig(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
)

export type AppSupabaseClient = SupabaseClient<Database>

let client: AppSupabaseClient | null = null

/** Supabase mijozini qaytaradi (birinchi chaqirilganda yaratiladi); sozlanmagan bo'lsa — null */
export function getSupabaseClient(): AppSupabaseClient | null {
  if (!supabaseConfig.ok) return null
  client ??= createClient<Database>(supabaseConfig.url, supabaseConfig.key, {
    auth: {
      persistSession: true, // sahifa yangilansa ham tizimda qoladi
      autoRefreshToken: true, // sessiya muddati avtomatik uzaytiriladi
    },
  })
  return client
}
