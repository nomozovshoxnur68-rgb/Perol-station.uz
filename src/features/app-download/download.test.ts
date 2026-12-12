// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  APP_APK_PATH,
  APP_USER_AGENT,
  DISMISS_FOR,
  detectPlatform,
  dismissOffer,
  fetchApkSize,
  formatMegabytes,
  isInsideApp,
  offerDismissed,
} from './download'

const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15'
const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

describe('detectPlatform', () => {
  it('Android, iPhone va kompyuterni ajratadi', () => {
    expect(detectPlatform({ userAgent: ANDROID })).toBe('android')
    expect(detectPlatform({ userAgent: IPHONE })).toBe('ios')
    expect(detectPlatform({ userAgent: WINDOWS })).toBe('desktop')
    expect(detectPlatform({ userAgent: MAC, maxTouchPoints: 0 })).toBe('desktop')
  })

  it('iPadOS (o\'zini Mac deb ko\'rsatadi) sensorli ekrandan taniladi', () => {
    expect(detectPlatform({ userAgent: MAC, maxTouchPoints: 5 })).toBe('ios')
  })
})

describe('isInsideApp', () => {
  function fakeWindow(userAgent: string, native?: () => boolean) {
    return {
      navigator: { userAgent },
      Capacitor: native ? { isNativePlatform: native } : undefined,
    } as unknown as Window & { Capacitor?: { isNativePlatform?: () => boolean } }
  }

  it('oddiy brauzer — ilova emas', () => {
    expect(isInsideApp(fakeWindow(ANDROID))).toBe(false)
  })

  it('Capacitor belgisi yoki brauzer nomidagi belgi — ilova ichida', () => {
    expect(isInsideApp(fakeWindow(ANDROID, () => true))).toBe(true)
    expect(isInsideApp(fakeWindow(`${ANDROID} ${APP_USER_AGENT}`))).toBe(true)
    expect(isInsideApp(fakeWindow(ANDROID, () => false))).toBe(false)
  })

  it('Capacitor xato bersa — brauzer nomiga qaraydi', () => {
    const broken = () => {
      throw new Error('bridge')
    }
    expect(isInsideApp(fakeWindow(ANDROID, broken))).toBe(false)
    expect(isInsideApp(fakeWindow(`${ANDROID} ${APP_USER_AGENT}`, broken))).toBe(true)
  })
})

describe('taklifni yopish', () => {
  afterEach(() => {
    localStorage.clear()
    vi.useRealTimers()
  })

  it('yopilgach 14 kun ko\'rsatilmaydi, keyin yana chiqadi', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-12T10:00:00Z'))
    expect(offerDismissed()).toBe(false)
    dismissOffer()
    expect(offerDismissed()).toBe(true)
    expect(offerDismissed(Date.now() + DISMISS_FOR - 1)).toBe(true)
    expect(offerDismissed(Date.now() + DISMISS_FOR + 1)).toBe(false)
  })
})

describe('APK hajmi', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('MB ni bir xona aniqlikda yozadi', () => {
    expect(formatMegabytes(7_287_840)).toBe('7.0')
    expect(formatMegabytes(12_900_000)).toBe('12.3')
  })

  it('serverdan faqat sarlavhani so\'raydi va hajmni qaytaradi', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(null, {
        status: 200,
        headers: { 'content-type': 'application/vnd.android.package-archive', 'content-length': '7287840' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)
    await expect(fetchApkSize()).resolves.toBe(7_287_840)
    expect(fetchMock).toHaveBeenCalledWith(APP_APK_PATH, { method: 'HEAD', cache: 'no-store' })
  })

  it('fayl yo\'q bo\'lsa (sahifa qaytsa yoki 404) — null', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(null, { status: 200, headers: { 'content-type': 'text/html', 'content-length': '900' } }),
      ),
    )
    await expect(fetchApkSize()).resolves.toBeNull()
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })))
    await expect(fetchApkSize()).resolves.toBeNull()
  })
})
