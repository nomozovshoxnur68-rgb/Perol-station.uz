import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister'
import type { QueryClient } from '@tanstack/react-query'
import {
  persistQueryClientRestore,
  persistQueryClientSubscribe,
  removeOldestQuery,
} from '@tanstack/react-query-persist-client'
import { useEffect } from 'react'

/**
 * Internetsiz ochilish: oxirgi yuklangan ma'lumotlar (sotuvlar, narxlar, profil...) brauzer
 * xotirasida saqlanadi. Internet yo'q paytda ilova ochilsa — shular ko'rsatiladi.
 *
 * - Har foydalanuvchiniki alohida: boshqa odam kirsa, oldingisiniki o'qilmaydi va o'chadi.
 * - Chiqishda o'chiriladi (AuthProvider keshni tozalaydi — xotira ham bo'shaydi).
 * - Yangi versiya chiqsa — eski saqlangan ma'lumot ishlatilmaydi (tuzilishi o'zgargan bo'lishi mumkin).
 */

export const CACHE_MAX_AGE = 24 * 60 * 60 * 1000
const STORAGE_KEY = 'zapravka.cache.v1'
// Har yangi versiyada asosiy skript nomi (xeshi) o'zgaradi
const BUILD = new URL(import.meta.url).pathname

const persister =
  typeof window !== 'undefined' && window.localStorage
    ? createAsyncStoragePersister({
        storage: window.localStorage,
        key: STORAGE_KEY,
        throttleTime: 2000,
        // Xotira to'lsa — eng eski so'rov chiqarib tashlanadi
        retry: removeOldestQuery,
      })
    : null

/** userId: undefined — hali aniqlanmagan, null — hech kim kirmagan */
export function useQueryPersistence(queryClient: QueryClient, userId: string | null | undefined) {
  useEffect(() => {
    if (!persister || userId === undefined || import.meta.env.MODE === 'test') return
    if (userId === null) {
      void persister.removeClient()
      return
    }
    const options = { queryClient, persister, maxAge: CACHE_MAX_AGE, buster: `${BUILD}|${userId}` }
    let cancelled = false
    let unsubscribe: (() => void) | undefined
    void persistQueryClientRestore(options).finally(() => {
      if (!cancelled) unsubscribe = persistQueryClientSubscribe(options)
    })
    return () => {
      cancelled = true
      unsubscribe?.()
    }
  }, [queryClient, userId])
}
