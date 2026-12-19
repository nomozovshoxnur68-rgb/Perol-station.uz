import { describe, expect, it, vi } from 'vitest'
import type { AppSupabaseClient } from '@/lib/supabase'
import { createSupabaseGateway } from './supabaseGateway'

/**
 * Adminda bir nechta autentifikator ulangan bo'lsa, ISTALGAN birining kodi bilan kirish mumkin.
 * (2026-12-19: kod faqat ro'yxatdagi birinchi yozuv bilan solishtirilar edi — to'rt marta ulangan
 * telefonning to'g'ri kodi ham "noto'g'ri" bo'lib chiqqan.)
 */

/** Soxta Supabase: har bir faktorning o'z to'g'ri kodi (yoki xatosi) bor */
function setup(factors: { id: string; created: string; code?: string; error?: object }[]) {
  const challengeAndVerify = vi.fn(async (params: { factorId: string; code: string }) => {
    const factor = factors.find((item) => item.id === params.factorId)
    if (factor?.error) return { data: null, error: factor.error }
    return factor?.code === params.code
      ? { data: {}, error: null }
      : { data: null, error: { status: 422, code: 'mfa_verification_failed' } }
  })
  const totp = factors.map((item) => ({
    id: item.id,
    created_at: item.created,
    status: 'verified',
  }))
  const client = {
    auth: {
      mfa: {
        challengeAndVerify,
        listFactors: async () => ({ data: { all: totp, totp }, error: null }),
      },
    },
  } as unknown as AppSupabaseClient
  const tried = () => challengeAndVerify.mock.calls.map(([params]) => params.factorId)
  return { mfa: createSupabaseGateway(client).mfa, tried }
}

const FOUR = [
  { id: 'b', created: '2026-12-19T17:22:00Z', code: '222222' },
  { id: 'd', created: '2026-12-19T17:27:00Z', code: '444444' },
  { id: 'a', created: '2026-12-19T17:20:00Z', code: '111111' },
  { id: 'c', created: '2026-12-19T17:25:00Z', code: '333333' },
]

describe('kirish kodi bir nechta autentifikator bilan', () => {
  it('istalgan ulangan telefonning kodi qabul qilinadi', async () => {
    for (const { code } of FOUR) {
      expect(await setup(FOUR).mfa?.verifyCode(code)).toBe('ok')
    }
  })

  it('avval eng oxirgi ulangani tekshiriladi va topilgach to‘xtaydi', async () => {
    const { mfa, tried } = setup(FOUR)
    expect(await mfa?.verifyCode('333333')).toBe('ok')
    expect(tried()).toEqual(['d', 'c'])
  })

  it('hech biriga to‘g‘ri kelmasa — noto‘g‘ri', async () => {
    const { mfa, tried } = setup(FOUR)
    expect(await mfa?.verifyCode('999999')).toBe('invalid')
    expect(tried()).toEqual(['d', 'c', 'b', 'a'])
  })

  it('juda ko‘p urinish bo‘lsa, qolganlarini sinab o‘tirmaydi', async () => {
    const { mfa, tried } = setup([
      { id: 'a', created: '2026-12-01T00:00:00Z', code: '111111' },
      { id: 'b', created: '2026-12-02T00:00:00Z', error: { status: 429 } },
    ])
    expect(await mfa?.verifyCode('111111')).toBe('rateLimited')
    expect(tried()).toEqual(['b'])
  })
})
