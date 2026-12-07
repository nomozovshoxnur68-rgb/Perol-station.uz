import { useQuery, type QueryClient } from '@tanstack/react-query'
import { fetchFuelCategories, fetchFuelStock } from './api'

/** So'rov kalitlari: bitta joyda, shunda o'zgarishdan keyin to'g'ri ma'lumot yangilanadi */
export const FUEL_KEYS = {
  all: ['fuel'] as const,
  categories: ['fuel', 'categories'] as const,
  stock: ['fuel', 'stock'] as const,
  counts: ['fuel', 'counts'] as const,
  deliveries: ['fuel', 'deliveries'] as const,
}

/** Yoqilg'i turlari (mashinalar sahifasi ham ishlatadi) */
export function useFuelCategories() {
  return useQuery({ queryKey: FUEL_KEYS.categories, queryFn: fetchFuelCategories })
}

export function useFuelStock() {
  return useQuery({ queryKey: FUEL_KEYS.stock, queryFn: fetchFuelStock })
}

/**
 * Yoqilg'i, sotuv yoki qabul o'zgargandan keyin: qoldiq, ro'yxatlar va bosh sahifa
 * raqamlari serverdan qayta olinadi.
 */
export function refreshFuelData(queryClient: QueryClient): Promise<void> {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: FUEL_KEYS.all }),
    queryClient.invalidateQueries({ queryKey: ['vehicles'] }),
    queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
  ]).then(() => undefined)
}
