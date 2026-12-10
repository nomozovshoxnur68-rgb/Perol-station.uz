import {
  demoAddStationBranch,
  demoRemoveStation,
  demoRenameStation,
} from '@/features/customer/demo'
import { AppError } from '@/lib/errors'
import type { Station, StationFuelInput, StationInput } from './stations'

/**
 * NAMUNA MA'LUMOT — faqat ishlab chiqishda (?demo=1). Haqiqiy zapravka, odam yoki STIR emas.
 * Tayyor ilovaga (npm run build) bu fayl kirmaydi.
 */
let stations: Station[] = [
  {
    id: 'demo-station-1',
    name: 'Chilonzor Gaz',
    taxId: '300000001',
    address: 'Toshkent, Chilonzor tumani, Bunyodkor shoh ko‘chasi',
    ownerFirstName: 'Alisher',
    ownerLastName: 'Namunayev',
    ownerPhone: '+998 90 000 00 01',
    staffCount: 12,
  },
  {
    id: 'demo-station-2',
    name: 'Yunusobod Metan',
    taxId: '300000002',
    address: 'Toshkent, Yunusobod tumani, Amir Temur shoh ko‘chasi',
    ownerFirstName: 'Nodira',
    ownerLastName: 'Misolova',
    ownerPhone: '+998 90 000 00 02',
    staffCount: 5,
  },
]

function checkTaxId(id: string | null, taxId: string | null) {
  if (taxId && stations.some((station) => station.id !== id && station.taxId === taxId)) {
    throw new AppError('taxIdTaken')
  }
}

export async function demoStations(): Promise<Station[]> {
  return structuredClone(stations)
}

export async function demoCreateStation(
  input: StationInput,
  fuels: StationFuelInput[],
): Promise<string> {
  checkTaxId(null, input.taxId)
  const id = `demo-station-${Date.now()}`
  stations = [...stations, { id, ...input }]
  demoAddStationBranch({ id, name: input.name, address: input.address ?? '' }, fuels)
  return id
}

export async function demoUpdateStation(id: string, input: StationInput): Promise<void> {
  checkTaxId(id, input.taxId)
  stations = stations.map((station) => (station.id === id ? { id, ...input } : station))
  demoRenameStation(id, input.name)
}

export async function demoDeleteStation(id: string): Promise<void> {
  // Namunadagi ikkita zapravkada xodimlar bor — haqiqiy bazadagidek o'chmaydi
  if (id === 'demo-station-1' || id === 'demo-station-2') throw new AppError('inUse')
  stations = stations.filter((station) => station.id !== id)
  demoRemoveStation(id)
}
