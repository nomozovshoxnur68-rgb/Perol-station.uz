import { Cylinder, Flame, Fuel, Truck, type LucideIcon } from 'lucide-react'
import type { FuelKind } from '@/features/dashboard/types'

/** Har bir yoqilg'i turining belgisi */
export const FUEL_ICONS: Record<FuelKind, LucideIcon> = {
  petrol: Fuel,
  diesel: Truck,
  methane: Flame,
  propane: Cylinder,
}
