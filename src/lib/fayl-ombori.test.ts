import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { checkStore, forgetStore, openStored } from './fayl-ombori'

/**
 * Brauzer tomoni: UzCloud'dan ochish. Asosiy qoida — ombor bilan nima bo'lsa ham, odam faylini
 * ko'radi: null qaytsa, chaqirgan kod uni bazadan ochadi.
 */

const rpc = vi.fn<(name: string) => Promise<{ data: unknown; error: { message: string } | null }>>()
vi.mock('./api-client', async (original) => ({
  ...(await original<object>()),
  requireClient: () => ({
    rpc,
    auth: {
      getSession: () => Promise.resolve({ data: { session: { access_token: 'token-123' } } }),
    },
  }),
}))

const ID = '11111111-2222-3333-4444-555555555555'
const LINK = 'https://s3.uzcstorage.uz/zapravka-1/expense/2027/a.jpg?X-Amz-Signature=1'
const answer = (file: unknown) => Response.json({ ok: true, file })
const FILE = { url: LINK, name: null, mime: 'image/jpeg', size: 3 }
const server = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>()
/** Navbatdagi javoblar: avval /api/fayl, keyin UzCloud */
const reply = (...responses: (Response | Error)[]) => {
  for (const item of responses) {
    if (item instanceof Error) server.mockRejectedValueOnce(item)
    else server.mockResolvedValueOnce(item)
  }
}

beforeEach(() => {
  forgetStore()
  vi.stubGlobal('fetch', server)
  rpc.mockResolvedValue({ data: true, error: null })
})
afterEach(() => {
  vi.unstubAllGlobals()
  server.mockReset()
  rpc.mockReset()
})

describe('openStored', () => {
  it('ombor oʻchiq yoki migratsiya qoʻshilmagan boʻlsa — serverga soʻrov ketmaydi', async () => {
    rpc.mockResolvedValueOnce({ data: false, error: null })
    expect(await openStored('expense', ID)).toBeNull()
    forgetStore()
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'PGRST202' } })
    expect(await openStored('expense', ID)).toBeNull()
    // Eslab qolinadi: keyingi rasm uchun qayta so'ralmaydi
    expect(await openStored('expense', ID)).toBeNull()
    expect(rpc).toHaveBeenCalledTimes(2)
    expect(server).not.toHaveBeenCalled()
  })

  it('havolani olib, faylni UzCloud’dan oʻqiydi; token UzCloud’ga yuborilmaydi', async () => {
    // Ombor boshqa tur desa ham, bazadagi tur ishlatiladi
    reply(answer(FILE), new Response('abc', { headers: { 'Content-Type': 'text/html' } }))
    expect(await openStored('expense', ID)).toEqual({
      name: '',
      mime: 'image/jpeg',
      dataUrl: `data:image/jpeg;base64,${btoa('abc')}`,
    })
    const [link, init] = server.mock.calls[1] ?? []
    expect(link).toBe(LINK)
    expect(init).toMatchObject({ cache: 'no-store', credentials: 'omit' })
    expect(init?.headers).toBeUndefined()
  })

  it('hali koʻchirilmagan fayl — null, lekin ombor ishlayveradi', async () => {
    reply(answer(null), answer(FILE), new Response('abc'))
    expect(await openStored('document', ID)).toBeNull()
    expect(await openStored('document', ID)).not.toBeNull()
  })

  it('UzCloud birinchi marta uzilsa — qayta uriniladi', async () => {
    reply(answer(FILE), new TypeError('network'), new Response('abc'))
    expect(await openStored('terminal', ID)).not.toBeNull()
  })

  it('UzCloud ishlamasa yoki chala kelsa — bazaga qaytadi va 5 daqiqa bezovta qilmaydi', async () => {
    reply(answer(FILE), new Response('a'), new Response('a'))
    expect(await openStored('terminal', ID)).toBeNull()
    expect(await openStored('terminal', ID)).toBeNull()
    expect(server).toHaveBeenCalledTimes(3)
  })
})

describe('checkStore', () => {
  it('xato kodini qaytaradi; notanish yoki server yoʻq boʻlsa — SERVER', async () => {
    reply(Response.json({ ok: true }))
    expect(await checkStore()).toBeNull()
    reply(Response.json({ ok: false, error: 'S3_PUBLIC' }, { status: 502 }))
    expect(await checkStore()).toBe('S3_PUBLIC')
    reply(new Response('<html>', { status: 404 }))
    expect(await checkStore()).toBe('SERVER')
    reply(Response.json({ ok: false, error: 'FORBIDDEN' }, { status: 403 }))
    await expect(checkStore()).rejects.toMatchObject({ code: 'forbidden' })
  })
})
