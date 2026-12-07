import { describe, expect, it } from 'vitest'
import { isSecretKey, readSupabaseConfig } from './supabase-config'

/** Test uchun soxta JWT (imzosi tekshirilmaydi — faqat "role" maydoni muhim) */
function fakeJwt(role: string): string {
  const encode = (value: object) =>
    btoa(JSON.stringify(value)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ role, iss: 'supabase' })}.signature`
}

describe('isSecretKey', () => {
  it('yangi maxfiy kalitni taniydi', () => {
    expect(isSecretKey('sb_secret_abc123')).toBe(true)
    expect(isSecretKey('  sb_secret_abc123  ')).toBe(true)
  })

  it('eski service_role JWT kalitini taniydi', () => {
    expect(isSecretKey(fakeJwt('service_role'))).toBe(true)
  })

  it('ochiq kalitlarni maxfiy demaydi', () => {
    expect(isSecretKey('sb_publishable_abc123')).toBe(false)
    expect(isSecretKey(fakeJwt('anon'))).toBe(false)
    expect(isSecretKey('not.a.jwt')).toBe(false)
  })
})

describe('readSupabaseConfig', () => {
  it('toʻgʻri qiymatlarni qabul qiladi va URL oxiridagi "/" ni olib tashlaydi', () => {
    expect(readSupabaseConfig(' https://abc.supabase.co/ ', 'sb_publishable_x')).toEqual({
      ok: true,
      url: 'https://abc.supabase.co',
      key: 'sb_publishable_x',
    })
  })

  it('boʻsh qiymatlar — "missing"', () => {
    expect(readSupabaseConfig(undefined, undefined)).toEqual({ ok: false, problem: 'missing' })
    expect(readSupabaseConfig('https://abc.supabase.co', '  ')).toEqual({
      ok: false,
      problem: 'missing',
    })
  })

  it('maxfiy kalit bilan ishlamaydi', () => {
    expect(readSupabaseConfig('https://abc.supabase.co', 'sb_secret_x')).toEqual({
      ok: false,
      problem: 'secret-key',
    })
  })

  it('notoʻgʻri yoki himoyalanmagan (http) manzilni rad etadi', () => {
    expect(readSupabaseConfig('abc.supabase.co', 'sb_publishable_x')).toEqual({
      ok: false,
      problem: 'invalid-url',
    })
    expect(readSupabaseConfig('http://abc.supabase.co', 'sb_publishable_x')).toEqual({
      ok: false,
      problem: 'invalid-url',
    })
  })

  it('kompyuterdagi (localhost) Supabase uchun http ruxsat etiladi', () => {
    expect(readSupabaseConfig('http://127.0.0.1:54321', 'sb_publishable_x')).toMatchObject({
      ok: true,
    })
  })
})
