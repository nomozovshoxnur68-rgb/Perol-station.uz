import { useQuery } from '@tanstack/react-query'
import { listVehicleSales, type VehicleSalesPage } from '@/features/vehicles/api'
import { getTashkentDayRange } from '@/lib/dates'
import { isDemoMode } from '@/lib/demo'
import { getSupabaseClient } from '@/lib/supabase'

const EMPTY_SALES: VehicleSalesPage = {
  totalRows: 0,
  vehicleCount: 0,
  totalAmount: 0,
  byFuel: [],
  rows: [],
}

/**
 * Bugungi sotuvlar: yoqilg'i turlari bo'yicha jami va so'nggi mashinalar
 * (dashboard va kamera sahifasi uchun). Baza ulanmagan bo'lsa — bo'sh.
 */
export function useTodaySales(limit = 6) {
  // import.meta.env.DEV build paytida "false" ga almashadi va demo kodi tashlab yuboriladi
  const demo = import.meta.env.DEV && isDemoMode()

  return useQuery<VehicleSalesPage>({
    queryKey: ['vehicles', 'today', limit, demo ? 'demo' : 'live'],
    queryFn: async () => {
      if (import.meta.env.DEV && demo) {
        const module = await import('./demo-data')
        return module.createDemoTodaySales(new Date(), limit)
      }
      if (!getSupabaseClient()) return EMPTY_SALES
      return listVehicleSales({
        range: getTashkentDayRange(),
        categoryId: null,
        paymentMethod: null,
        vehicleType: null,
        plate: null,
        page: 0,
        pageSize: limit,
      })
    },
    // Yangi mashina kelganini tez ko'rsatish uchun har daqiqada yangilanadi
    refetchInterval: 60_000,
  })
}
