import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { PROFILE_QUERY_KEY } from '@/features/auth/auth-context'
import { CUSTOMER_KEYS } from '@/features/customer/queries'
import type { FuelKind } from '@/features/dashboard/types'
import { ensureAffected, requireClient } from '@/lib/api-client'
import { isDemoMode } from '@/lib/demo'
import { toAppError } from '@/lib/errors'
import type { FuelUnit } from '@/lib/format'
import type { StationRow } from '@/types/database'
import { ADMIN_KEYS } from './queries'

/**
 * Zapravkalar — har biri alohida korxona: o'z STIRi, egasi, shoxobchalari, xodimlari va
 * ma'lumotlari. Ajratish bazada (supabase/migrations/20261217120000_zapravkalar.sql):
 * admin hammasini ko'radi, xodim (ega ham) — faqat o'zi ishlaydigan zapravkani.
 */
export interface Station {
  id: string
  name: string
  /** STIR; null — hali kiritilmagan (faqat eng birinchi zapravkada bo'lishi mumkin) */
  taxId: string | null
  address: string | null
  ownerFirstName: string
  ownerLastName: string
  ownerPhone: string | null
  /** Admin yozgan ishchilar soni (saytdagi akkauntlar soni emas) */
  staffCount: number | null
}

export type StationInput = Omit<Station, 'id'>

/** Yangi zapravkada sotiladigan yoqilg'i; price: 0 — narxi keyin kiritiladi */
export interface StationFuelInput {
  kind: FuelKind
  nameUz: string
  nameRu: string
  unit: FuelUnit
  price: number
}

const STATIONS_KEY = (demo: boolean) => ['admin', 'stations', demo ? 'demo' : 'live'] as const

function useDemo(): boolean {
  // import.meta.env.DEV build paytida "false" ga almashadi va demo kodi tashlab yuboriladi
  return import.meta.env.DEV && isDemoMode()
}

const demoModule = () => import('./stations-demo')

const STATION_COLUMNS =
  'id, name, tax_id, address, owner_first_name, owner_last_name, owner_phone, staff_count'

type StationColumns = Pick<
  StationRow,
  | 'id'
  | 'name'
  | 'tax_id'
  | 'address'
  | 'owner_first_name'
  | 'owner_last_name'
  | 'owner_phone'
  | 'staff_count'
>

function mapStation(row: StationColumns): Station {
  return {
    id: row.id,
    name: row.name,
    taxId: row.tax_id,
    address: row.address,
    ownerFirstName: row.owner_first_name,
    ownerLastName: row.owner_last_name,
    ownerPhone: row.owner_phone,
    staffCount: row.staff_count,
  }
}

function stationPayload(input: StationInput) {
  return {
    name: input.name,
    tax_id: input.taxId,
    address: input.address,
    owner_first_name: input.ownerFirstName,
    owner_last_name: input.ownerLastName,
    owner_phone: input.ownerPhone,
    staff_count: input.staffCount,
  }
}

async function fetchStations(): Promise<Station[]> {
  const { data, error } = await requireClient()
    .from('stations')
    .select(STATION_COLUMNS)
    .order('created_at')
  if (error) throw toAppError(error)
  return data.map(mapStation)
}

/** Admin — hamma zapravkalar; boshqa xodim — faqat o'ziniki */
export function useStations(enabled = true) {
  const demo = useDemo()
  return useQuery<Station[]>({
    queryKey: STATIONS_KEY(demo),
    queryFn: () =>
      import.meta.env.DEV && demo
        ? demoModule().then((module) => module.demoStations())
        : fetchStations(),
    enabled,
  })
}

/** Zapravka o'zgarsa: ro'yxatlar, shoxobchalar va yuqoridagi tanlash tugmasi yangilanadi */
function useRefresh() {
  const queryClient = useQueryClient()
  return () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ADMIN_KEYS.all }),
      queryClient.invalidateQueries({ queryKey: CUSTOMER_KEYS.all }),
      queryClient.invalidateQueries({ queryKey: ['settings', 'station'] }),
      queryClient.invalidateQueries({ queryKey: PROFILE_QUERY_KEY }),
    ])
}

/** Zapravka, uning birinchi shoxobchasi va yoqilg'ilari bitta amalda yaratiladi */
export function useCreateStation() {
  const demo = useDemo()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async ({
      input,
      fuels,
    }: {
      input: StationInput
      fuels: StationFuelInput[]
    }): Promise<string> => {
      if (import.meta.env.DEV && demo) {
        return demoModule().then((module) => module.demoCreateStation(input, fuels))
      }
      const { data, error } = await requireClient().rpc('admin_create_station', {
        p_data: stationPayload(input),
        p_fuels: fuels.map((fuel) => ({
          kind: fuel.kind,
          name_uz: fuel.nameUz,
          name_ru: fuel.nameRu,
          unit: fuel.unit,
          price: fuel.price,
        })),
      })
      if (error) throw toAppError(error)
      return data.station_id
    },
    onSuccess: refresh,
  })
}

export function useUpdateStation() {
  const demo = useDemo()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: StationInput }) => {
      if (import.meta.env.DEV && demo) {
        return demoModule().then((module) => module.demoUpdateStation(id, input))
      }
      const { data, error } = await requireClient()
        .from('stations')
        .update(stationPayload(input))
        .eq('id', id)
        .select('id')
      if (error) throw toAppError(error)
      ensureAffected(data)
    },
    onSuccess: refresh,
  })
}

/** Xodimi yoki ma'lumoti bor zapravkani baza o'chirtirmaydi ("inUse") */
export function useDeleteStation() {
  const demo = useDemo()
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (id: string) => {
      if (import.meta.env.DEV && demo) {
        return demoModule().then((module) => module.demoDeleteStation(id))
      }
      const { data, error } = await requireClient()
        .from('stations')
        .delete()
        .eq('id', id)
        .select('id')
      if (error) throw toAppError(error)
      ensureAffected(data)
    },
    onSuccess: refresh,
  })
}

/** "Alisher Karimov" (kiritilmagan bo'lsa — null) */
export function ownerName(station: Station): string | null {
  return `${station.ownerFirstName} ${station.ownerLastName}`.trim() || null
}
