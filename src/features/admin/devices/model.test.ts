import { describe, expect, it } from 'vitest'
import type { CameraDevice } from '@/features/ai/types'
import type { PumpOverview } from '@/features/kolonka/types'
import type { TerminalSource } from '@/features/panels/terminal/api'
import {
  attentionList,
  cameraItems,
  countHealth,
  laneState,
  pumpItems,
  terminalItems,
  workingCount,
  type DeviceItem,
} from './model'

const NOW = new Date('2026-12-12T10:00:00Z')
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000).toISOString()

function pump(patch: Partial<PumpOverview>): PumpOverview {
  return {
    id: 'p',
    name: 'Kolonka',
    fuelId: 'f',
    hasMeter: true,
    initialMeter: 0,
    tankId: null,
    sortOrder: 0,
    isActive: true,
    deviceKeyHint: null,
    deviceLastSeenAt: null,
    hasKey: false,
    last: null,
    lastPressure: null,
    today: { count: 0, volume: 0, amount: 0, pressureMin: null, pressureMax: null },
    kassaToday: { quantity: 0, amount: 0 },
    editors: [],
    canEdit: false,
    ...patch,
  }
}

describe('qurilma holati', () => {
  it('kolonka: yaqinda maʼlumot — ishlayapti, eski — jim, kalit bor lekin maʼlumot yoʻq — kutilmoqda', () => {
    const items = pumpItems(
      [
        pump({ id: 'a', deviceLastSeenAt: minutesAgo(5), hasKey: true }),
        pump({ id: 'b', deviceLastSeenAt: minutesAgo(60), hasKey: true }),
        pump({ id: 'c', hasKey: true }),
        pump({ id: 'd', hasKey: false }),
        // admin boʻlmaganga kalit maʼlum emas (null) — "ulanmagan"
        pump({ id: 'e', hasKey: null }),
        pump({ id: 'f', isActive: false, deviceLastSeenAt: minutesAgo(1) }),
      ],
      NOW,
    )
    expect(items.map((item) => item.health)).toEqual([
      'online',
      'stale',
      'waiting',
      'none',
      'none',
      'off',
    ])
  })

  it('kamera va terminal 3 soat ichida maʼlumot yuborsa — ishlayapti', () => {
    const camera: CameraDevice = {
      id: 'k',
      name: 'Kirish',
      place: 'entrance',
      link: 'ip',
      pumpId: null,
      watchPost: null,
      watchEvery: 5,
      isActive: true,
      hasKey: true,
      keyHint: null,
      lastSeenAt: minutesAgo(170),
    }
    const source: TerminalSource = {
      id: 't',
      name: 'Uzcard',
      defaultKind: 'uzcard',
      bankId: null,
      terminalNo: null,
      intake: 'api',
      isActive: true,
      hasKey: true,
      keyHint: null,
      lastSeenAt: minutesAgo(200),
    }
    expect(cameraItems([camera], NOW)[0]?.health).toBe('online')
    expect(terminalItems([source], NOW)[0]?.health).toBe('stale')
  })

  it('terminal puli chek yoki koʻchirma bilan kiritilsa — "ulanmagan" emas, eʼtibor ham soʻramaydi', () => {
    const base: TerminalSource = {
      id: 't',
      name: 'Kassa',
      defaultKind: 'uzcard',
      bankId: 'b',
      terminalNo: '92001234',
      intake: 'cheque',
      isActive: true,
      hasKey: false,
      keyHint: null,
      lastSeenAt: null,
    }
    const items = terminalItems(
      [
        base,
        { ...base, id: 's', intake: 'statement' },
        { ...base, id: 'off', isActive: false },
        { ...base, id: 'api', intake: 'api' },
      ],
      NOW,
    )
    expect(items.map((item) => item.health)).toEqual(['manual', 'manual', 'off', 'none'])
    expect(attentionList(items).map((item) => item.id)).toEqual(['api'])
    expect(workingCount(countHealth(items))).toBe(2)
    expect(laneState(countHealth(items))).toBe('warn')
    expect(laneState(countHealth(items.slice(0, 3)))).toBe('ok')
  })

  it('chiziq rangi: hammasi ishlasa ok, bir qismi jim — warn, hech biri ulanmagan — idle', () => {
    const make = (health: DeviceItem['health']): DeviceItem => ({
      kind: 'pumps',
      id: health,
      name: health,
      health,
      lastSeenAt: null,
      fuelId: null,
      pumpId: null,
      place: null,
      percent: null,
    })
    expect(laneState(countHealth([make('online'), make('off')]))).toBe('ok')
    expect(laneState(countHealth([make('online'), make('stale')]))).toBe('warn')
    expect(laneState(countHealth([make('none'), make('off')]))).toBe('idle')
    expect(laneState(countHealth([]))).toBe('idle')
  })

  it('eʼtibor roʻyxati: avval jimlar (eng uzoq jim turgani birinchi), keyin kutilayotgan, keyin ulanmagan', () => {
    const items = pumpItems(
      [
        pump({ id: 'none', name: 'D', hasKey: false }),
        pump({ id: 'stale-new', name: 'B', deviceLastSeenAt: minutesAgo(30), hasKey: true }),
        pump({ id: 'ok', name: 'A', deviceLastSeenAt: minutesAgo(1), hasKey: true }),
        pump({ id: 'waiting', name: 'C', hasKey: true }),
        pump({ id: 'stale-old', name: 'E', deviceLastSeenAt: minutesAgo(600), hasKey: true }),
      ],
      NOW,
    )
    expect(attentionList(items).map((item) => item.id)).toEqual([
      'stale-old',
      'stale-new',
      'waiting',
      'none',
    ])
  })
})
