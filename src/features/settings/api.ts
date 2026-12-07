import { mapProfile, PROFILE_COLUMNS } from '@/features/auth/supabaseGateway'
import type { AppRole, Profile } from '@/features/auth/types'
import { ensureAffected as ensureUpdated, requireClient } from '@/lib/api-client'
import { toAppError } from '@/lib/errors'

/**
 * Sozlamalar bo'limining server bilan ishlashi (Supabase).
 * Ruxsatlarni ma'lumotlar bazasidagi RLS qoidalari tekshiradi: masalan, admin
 * bo'lmagan foydalanuvchi boshqa birovning rolini o'zgartirmoqchi bo'lsa, baza rad etadi.
 */

export interface StationSettings {
  stationName: string
  address: string | null
  phone: string | null
  taxId: string | null
  currencyCode: string
}

export type StationSettingsInput = Omit<StationSettings, 'currencyCode'>

export async function fetchStationSettings(): Promise<StationSettings> {
  const { data, error } = await requireClient()
    .from('station_settings')
    .select('station_name, address, phone, tax_id, currency_code')
    .eq('id', 1)
    .single()
  if (error) throw toAppError(error)
  return {
    stationName: data.station_name,
    address: data.address,
    phone: data.phone,
    taxId: data.tax_id,
    currencyCode: data.currency_code,
  }
}

export async function updateStationSettings(values: StationSettingsInput): Promise<void> {
  const { data, error } = await requireClient()
    .from('station_settings')
    .update({
      station_name: values.stationName,
      address: values.address,
      phone: values.phone,
      tax_id: values.taxId,
    })
    .eq('id', 1)
    .select('id')
  if (error) throw toAppError(error)
  ensureUpdated(data)
}

export async function updateOwnProfile(
  userId: string,
  values: { fullName: string; phone: string | null },
): Promise<void> {
  const { data, error } = await requireClient()
    .from('profiles')
    .update({ full_name: values.fullName, phone: values.phone })
    .eq('id', userId)
    .select('id')
  if (error) throw toAppError(error)
  ensureUpdated(data)
}

export async function changePassword(newPassword: string): Promise<void> {
  const { error } = await requireClient().auth.updateUser({ password: newPassword })
  if (error) throw toAppError(error)
}

export async function fetchProfiles(): Promise<Profile[]> {
  const { data, error } = await requireClient()
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .order('created_at', { ascending: true })
  if (error) throw toAppError(error)
  return data.map(mapProfile)
}

export async function updateUserAccess(
  userId: string,
  values: { role?: AppRole; isActive?: boolean },
): Promise<void> {
  const { data, error } = await requireClient()
    .from('profiles')
    .update({ role: values.role, is_active: values.isActive })
    .eq('id', userId)
    .select('id')
  if (error) throw toAppError(error)
  ensureUpdated(data)
}
