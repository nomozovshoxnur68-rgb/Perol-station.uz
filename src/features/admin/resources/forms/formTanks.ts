import { can } from '@/features/auth/permissions'
import { useCurrentProfile } from '@/features/auth/useAuth'
import { useTankOverview } from '@/features/rezervuar/queries'
import type { TankFuel } from '@/features/rezervuar/types'

/** Rezervuarlar holati — uni ko'rishga ruxsati bor odamga (aks holda forma oddiy ishlayveradi) */
export function useFormTanks() {
  const profile = useCurrentProfile()
  return useTankOverview(can(profile, 'fuel', 'view') || can(profile, 'kassa', 'view')).data
}

/** Hozirgi qoldiq: hisobdagi, u bo'lmasa — o'lchangan */
export const fuelLeft = (fuel: TankFuel | undefined): number | null =>
  fuel?.book ?? fuel?.measured ?? null
