import type { CameraDevice, CameraPlace } from '@/features/ai/types'
import type { PumpOverview } from '@/features/kolonka/types'
import { DEVICE_ONLINE_MS } from '@/features/kolonka/types'
import type { TerminalSource } from '@/features/panels/terminal/api'
import type { Tank } from '@/features/rezervuar/types'
import { SENSOR_ONLINE_MINUTES } from '@/features/rezervuar/types'

/**
 * Qurilmalar → Umumiy ko'rinish: har bir qurilmaning holatini bitta tilga keltiradi.
 * Sof funksiyalar — sahifa ham, testlar ham shu yerdan foydalanadi.
 */

export type DeviceKind = 'pumps' | 'tanks' | 'cameras' | 'terminals'

/**
 * online  — maʼlumot yaqinda kelgan (ishlayapti)
 * stale   — avval kelgan, lekin ancha vaqtdan beri jim
 * waiting — kalit berilgan, birinchi maʼlumot hali kelmagan
 * none    — qurilma ulanmagan (kalit yo'q)
 * manual  — ulash shart emas: puli chek yoki bank ko'chirmasi bilan kiritiladi (terminal)
 * off     — qurilma (kolonka, kamera...) o'chirib qo'yilgan
 */
export type DeviceHealth = 'online' | 'manual' | 'stale' | 'waiting' | 'none' | 'off'

export const HEALTH_ORDER: readonly DeviceHealth[] = [
  'online',
  'manual',
  'stale',
  'waiting',
  'none',
  'off',
]

/** Qancha vaqt ichida maʼlumot kelsa — "ishlayapti" (har tur uchun o'z qurilmasi bo'yicha) */
export const ONLINE_MS: Record<DeviceKind, number> = {
  pumps: DEVICE_ONLINE_MS,
  tanks: SENSOR_ONLINE_MINUTES * 60_000,
  cameras: 180 * 60_000,
  terminals: 180 * 60_000,
}

/** Qurilma maʼlumotni qayerga yuboradi (sayt manzili) va kaliti qanday boshlanadi */
export const ENDPOINTS: Record<DeviceKind, { path: string; key: string }> = {
  pumps: { path: '/api/kolonka', key: 'zk_' },
  tanks: { path: '/api/rezervuar', key: 'zr_' },
  cameras: { path: '/api/kamera', key: 'kz_' },
  terminals: { path: '/api/terminal', key: 'zt_' },
}

export interface DeviceItem {
  kind: DeviceKind
  id: string
  name: string
  health: DeviceHealth
  lastSeenAt: string | null
  /** Yoqilg'i (kolonka va rezervuar) */
  fuelId: string | null
  /** Kamera qaysi kolonkaga qaragan */
  pumpId: string | null
  place: CameraPlace | null
  /** Rezervuar to'lganligi, % */
  percent: number | null
}

function healthOf(
  kind: DeviceKind,
  active: boolean,
  connected: boolean | null,
  lastSeenAt: string | null,
  now: Date,
): DeviceHealth {
  if (!active) return 'off'
  if (lastSeenAt) {
    const age = now.getTime() - new Date(lastSeenAt).getTime()
    return age <= ONLINE_MS[kind] ? 'online' : 'stale'
  }
  return connected ? 'waiting' : 'none'
}

export function pumpItems(list: readonly PumpOverview[], now: Date): DeviceItem[] {
  return list.map((pump) => ({
    kind: 'pumps',
    id: pump.id,
    name: pump.name,
    // hasKey faqat adminga maʼlum; boshqalar uchun null — "ulanmagan" deb ko'rsatamiz
    health: healthOf('pumps', pump.isActive, pump.hasKey, pump.deviceLastSeenAt, now),
    lastSeenAt: pump.deviceLastSeenAt,
    fuelId: pump.fuelId,
    pumpId: null,
    place: null,
    percent: null,
  }))
}

export function tankItems(list: readonly Tank[], now: Date): DeviceItem[] {
  return list.map((tank) => ({
    kind: 'tanks',
    id: tank.id,
    name: tank.name,
    health: healthOf(
      'tanks',
      tank.isActive,
      tank.state.hasDevice,
      tank.state.deviceLastSeenAt,
      now,
    ),
    lastSeenAt: tank.state.deviceLastSeenAt,
    fuelId: tank.fuelId,
    pumpId: null,
    place: null,
    percent: tank.state.percent,
  }))
}

export function cameraItems(list: readonly CameraDevice[], now: Date): DeviceItem[] {
  return list.map((camera) => ({
    kind: 'cameras',
    id: camera.id,
    name: camera.name,
    health: healthOf('cameras', camera.isActive, camera.hasKey, camera.lastSeenAt, now),
    lastSeenAt: camera.lastSeenAt,
    fuelId: null,
    pumpId: camera.pumpId,
    place: camera.place,
    percent: null,
  }))
}

export function terminalItems(list: readonly TerminalSource[], now: Date): DeviceItem[] {
  return list.map((source) => ({
    kind: 'terminals',
    id: source.id,
    name: source.name,
    health:
      source.isActive && source.intake !== 'api'
        ? 'manual'
        : healthOf('terminals', source.isActive, source.hasKey, source.lastSeenAt, now),
    lastSeenAt: source.lastSeenAt,
    fuelId: null,
    pumpId: null,
    place: null,
    percent: null,
  }))
}

export type HealthCounts = Record<DeviceHealth, number> & { total: number }

export function countHealth(items: readonly DeviceItem[]): HealthCounts {
  const counts: HealthCounts = {
    online: 0,
    manual: 0,
    stale: 0,
    waiting: 0,
    none: 0,
    off: 0,
    total: 0,
  }
  for (const item of items) {
    counts[item.health] += 1
    counts.total += 1
  }
  return counts
}

/** Ishlayotganlar: o'zi ma'lumot yuborayotgan yoki ulash shart bo'lmagan */
export const workingCount = (counts: HealthCounts) => counts.online + counts.manual

/**
 * Bir turdagi qurilmalarning umumiy holati (sxemadagi chiziq rangi):
 * ok — hammasi ishlayapti; warn — bir qismi jim yoki kutilmoqda; idle — hech biri ulanmagan.
 */
export function laneState(counts: HealthCounts): 'ok' | 'warn' | 'idle' {
  const working = counts.total - counts.off
  if (working === 0 || workingCount(counts) + counts.stale + counts.waiting === 0) return 'idle'
  if (workingCount(counts) === working) return 'ok'
  return 'warn'
}

/** E'tibor talab qiladiganlar: avval jim qolganlar, keyin kutilayotganlar, keyin ulanmaganlar */
export function attentionList(items: readonly DeviceItem[]): DeviceItem[] {
  const rank: Partial<Record<DeviceHealth, number>> = { stale: 0, waiting: 1, none: 2 }
  return items
    .filter((item) => rank[item.health] !== undefined)
    .sort(
      (a, b) =>
        (rank[a.health] ?? 9) - (rank[b.health] ?? 9) ||
        // jimlar orasida — eng uzoq jim turgani birinchi
        (a.lastSeenAt ?? '').localeCompare(b.lastSeenAt ?? '') ||
        a.name.localeCompare(b.name),
    )
}
