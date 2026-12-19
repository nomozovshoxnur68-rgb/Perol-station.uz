import { afterEach, describe, expect, it, vi } from 'vitest'
import { KEY_PATTERN, pingCamera, readReply, sendPhoto } from './cameraClient'
import { PHONE_CAMERA_PATH, phoneCameraUrl } from './setup'

const KEY = `kz_${'0123456789abcdef'.repeat(4)}`

describe('Kamera javobini oʻqish', () => {
  it('muvaffaqiyatli javob: nomi, raqami va ishonchi', () => {
    expect(
      readReply(200, {
        ok: true,
        camera: 'Kirish',
        plates: true,
        watch_every: null,
        plate: '01A123BC',
        confidence: 93,
      }),
    ).toEqual({
      ok: true,
      camera: 'Kirish',
      plates: true,
      watchEvery: null,
      plate: '01A123BC',
      confidence: 93,
    })
  })

  it('boʻsh raqam — null, notoʻgʻri turdagi qiymatlar tashlanadi', () => {
    expect(readReply(200, { ok: true, plate: '', watch_every: '5', camera: 7 })).toEqual({
      ok: true,
      camera: null,
      plates: true,
      watchEvery: null,
      plate: null,
      confidence: null,
    })
  })

  it('maʼlum xato kodi oʻzi, nomaʼlumi OTHER, 401 — kalit yaroqsiz', () => {
    expect(readReply(503, { ok: false, error: 'AI_NOT_CONFIGURED' })).toEqual({
      ok: false,
      error: 'AI_NOT_CONFIGURED',
    })
    expect(readReply(500, { error: 'boom' })).toEqual({ ok: false, error: 'OTHER' })
    expect(readReply(401, null)).toEqual({ ok: false, error: 'CAMERA_KEY_INVALID' })
    // 200 kelsa ham "ok" boʻlmasa, muvaffaqiyat emas (masalan, HTML sahifa qaytgan)
    expect(readReply(200, null)).toEqual({ ok: false, error: 'OTHER' })
  })
})

describe('Kameraga soʻrov', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('kalit manzilda emas, sarlavhada ketadi; sinov surati alohida belgilanadi', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
      calls.push({ url, init })
      return Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 }))
    })
    await pingCamera(KEY)
    await sendPhoto(KEY, new Blob(['x']), true)
    await sendPhoto(KEY, new Blob(['x']))
    expect(calls.map((call) => call.url)).toEqual([
      '/api/kamera',
      '/api/kamera?test=1',
      '/api/kamera',
    ])
    for (const { init } of calls) {
      expect(new Headers(init.headers).get('Authorization')).toBe(`Bearer ${KEY}`)
    }
    expect(calls[0].init.body).toBe('{"ping":true}')
  })

  it('internet boʻlmasa — NETWORK', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('failed')))
    expect(await pingCamera(KEY)).toEqual({ ok: false, error: 'NETWORK' })
  })
})

describe('Telefon-kamera havolasi', () => {
  it('kalit # dan keyin turadi: server jurnaliga tushmaydi', () => {
    const url = new URL(phoneCameraUrl('https://example.test', KEY))
    expect(url.pathname).toBe(PHONE_CAMERA_PATH)
    expect(url.search).toBe('')
    expect(url.hash.slice(1)).toBe(KEY)
    expect(KEY_PATTERN.test(url.hash.slice(1))).toBe(true)
  })
})
