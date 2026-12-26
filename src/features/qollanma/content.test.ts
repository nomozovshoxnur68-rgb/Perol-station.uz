import { existsSync, readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { canAccess, defaultPermissions } from '@/features/auth/permissions'
import type { AppRole } from '@/types/database'
import { clock, guideFaq, guideRoles, GUIDE_VIDEOS, guideSections, guideVideos } from './content'

const keys = (who: Parameters<typeof guideVideos>[0]) =>
  guideVideos(who).flatMap((group) => group.videos.map((video) => video.key))

const ROLES: readonly AppRole[] = ['cashier', 'operator', 'manager', 'accountant', 'owner', 'admin']

describe("qo'llanma videolari", () => {
  it('har bir videoning fayli, matni va davomiyligi bor, ortiqcha fayl yoʻq', () => {
    for (const video of GUIDE_VIDEOS) {
      expect(existsSync(`public/guide/${video.key}.webm`), video.key).toBe(true)
      expect(video.steps.length, video.key).toBeGreaterThan(3)
      expect(video.seconds, video.key).toBeGreaterThan(video.steps.at(-1)?.t ?? 0)
    }
    expect(readdirSync('public/guide').sort()).toEqual(
      GUIDE_VIDEOS.map((video) => `${video.key}.webm`).sort(),
    )
  })

  it('kassir faqat oʻz ishiga tegishli videolarni koʻradi', () => {
    expect(keys('cashier')).toEqual([
      'startCashier',
      'kassa',
      'cash',
      'kolonka',
      'sotuv',
      'nasiya',
      'terminal',
      'rezervuar',
      'qabul',
      'kirim',
      'chiqim',
      'myShift',
      'myPay',
      'nosozlik',
      'settings',
    ])
  })

  it('operator pul boʻlimlari videosini koʻrmaydi', () => {
    expect(keys('operator')).toEqual([
      'startOperator',
      'kolonka',
      'rezervuar',
      'qabul',
      'nosozlik',
      'myShift',
      'sotuv',
      'myPay',
      'cameras',
      'settings',
    ])
  })

  it('har bir rolda bitta kirish videosi, admin videolari faqat adminda', () => {
    for (const role of ROLES) {
      const mine = keys(role)
      expect(
        mine.filter((key) => key.startsWith('start')),
        role,
      ).toHaveLength(1)
      expect(new Set(mine).size, role).toBe(mine.length)
      expect(
        mine.some((key) => /^admin[A-Z]/.test(key)),
        role,
      ).toBe(role === 'admin')
      for (const { items } of guideSections(role))
        for (const item of items)
          expect(canAccess(role, item.key), `${role} ${item.key}`).toBe(true)
    }
  })

  it('har bir video kamida bitta rolga koʻrinadi', () => {
    const seen = new Set(ROLES.flatMap(keys))
    expect(GUIDE_VIDEOS.map((video) => video.key).filter((key) => !seen.has(key))).toEqual([])
  })

  it('ruxsat olib qoʻyilsa, videosi ham yoʻqoladi', () => {
    const permissions = defaultPermissions('cashier')
    const closed = { ...permissions.terminal, view: false }
    const who = { role: 'cashier' as const, permissions: { ...permissions, terminal: closed } }
    expect(keys(who)).not.toContain('terminal')
    expect(keys(who)).toContain('kassa')
  })

  it('savollar ham rolga qarab', () => {
    expect(guideFaq('operator')).not.toContain('qrLogin')
    expect(guideFaq('operator')).not.toContain('cash')
    expect(guideFaq('admin')).toContain('qrLogin')
  })

  it('boshqa rolning qoʻllanmasini faqat ega va admin ochadi', () => {
    expect(guideRoles('cashier')).toEqual([])
    expect(guideRoles('owner')).not.toContain('admin')
    expect(guideRoles('admin')).toHaveLength(6)
  })

  it('vaqt yozuvi', () => {
    expect(clock(95)).toBe('1:35')
    expect(clock(8.7)).toBe('0:08')
  })
})
