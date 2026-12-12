// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { renderApp } from '@/test/renderApp'
import { AppDownloadOffer } from './AppDownloadOffer'
import { APP_APK_PATH, APP_PAGE_PATH, APP_USER_AGENT } from './download'

const ANDROID =
  'Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36'
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'

function useAgent(userAgent: string) {
  vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(userAgent)
}

function renderOffer(pathname = '/login', navigate = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <AppDownloadOffer pathname={pathname} navigate={navigate} />
    </QueryClientProvider>,
  )
  return { navigate }
}

beforeEach(async () => {
  localStorage.clear()
  await i18n.changeLanguage('uz')
  window.scrollTo = vi.fn()
  window.matchMedia = vi.fn().mockReturnValue({ matches: false }) as unknown as typeof window.matchMedia
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubGlobal(
    'fetch',
    vi.fn(async () =>
      new Response(null, {
        status: 200,
        headers: { 'content-type': 'application/vnd.android.package-archive', 'content-length': '7287840' },
      }),
    ),
  )
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('Telefonda "Ilovani yuklab oling" taklifi', () => {
  it('Android telefonda APK yuklab olish tugmasi va hajmi chiqadi', async () => {
    useAgent(ANDROID)
    renderOffer()
    const link = screen.getByRole('link', { name: 'Yuklab olish' })
    expect(link.getAttribute('href')).toBe(APP_APK_PATH)
    expect(link.hasAttribute('download')).toBe(true)
    expect(await screen.findByText('Android uchun · 7.0 MB · bepul')).toBeTruthy()
  })

  it('yuklab olish bosilgach yo\'riqnoma chiqadi va taklif boshqa ko\'rsatilmaydi', async () => {
    useAgent(ANDROID)
    const { navigate } = renderOffer()
    const link = screen.getByRole('link', { name: 'Yuklab olish' })
    link.addEventListener('click', (event) => event.preventDefault()) // jsdom faylni yuklamaydi
    await userEvent.click(link)
    expect(screen.getByRole('status').textContent).toContain('Fayl yuklanmoqda')
    await userEvent.click(screen.getByRole('link', { name: 'Yoʻriqnoma' }))
    expect(navigate).toHaveBeenCalledWith(APP_PAGE_PATH)
    expect(localStorage.getItem('zapravka.app.dismissed')).not.toBeNull()

    cleanup()
    renderOffer()
    expect(screen.queryByRole('link', { name: 'Yuklab olish' })).toBeNull()
  })

  it('"Yopish" bosilsa yo\'qoladi', async () => {
    useAgent(ANDROID)
    renderOffer()
    await userEvent.click(screen.getByRole('button', { name: 'Yopish' }))
    expect(screen.queryByRole('link', { name: 'Yuklab olish' })).toBeNull()
  })

  it('ilovaning ichida va /ilova sahifasida ko\'rsatilmaydi', () => {
    useAgent(`${ANDROID} ${APP_USER_AGENT}`)
    renderOffer()
    expect(screen.queryByRole('link', { name: 'Yuklab olish' })).toBeNull()
    cleanup()

    useAgent(ANDROID)
    renderOffer(APP_PAGE_PATH)
    expect(screen.queryByRole('link', { name: 'Yuklab olish' })).toBeNull()
  })

  it('iPhone\'da APK emas, bosh ekranga qo\'shish yo\'li taklif qilinadi', async () => {
    useAgent(IPHONE)
    const { navigate } = renderOffer()
    expect(screen.queryByRole('link', { name: 'Yuklab olish' })).toBeNull()
    await userEvent.click(screen.getByRole('link', { name: 'Qanday?' }))
    expect(navigate).toHaveBeenCalledWith(`${APP_PAGE_PATH}#iphone`)
  })
})

describe('/ilova sahifasi', () => {
  it('kirmasdan ham ochiladi: APK tugmasi, o\'rnatish tartibi va kompyuterda QR kod', async () => {
    renderApp(APP_PAGE_PATH, { user: null })
    expect(
      await screen.findByRole('heading', { name: 'Zapravka Manager — telefoningizda' }),
    ).toBeTruthy()
    const download = screen.getByRole('link', { name: 'APK faylni yuklab olish' })
    expect(download.getAttribute('href')).toBe(APP_APK_PATH)
    expect(screen.getByRole('img', { name: 'Telefon bilan skanerlang' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Androidʼda qanday oʻrnatiladi' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'iPhone va iPad' })).toBeTruthy()
    expect(await screen.findByText('7.0 MB')).toBeTruthy()
  })

  it('ilovaning ichida yuklab olish o\'rniga "Siz ilovadasiz" yoziladi', async () => {
    useAgent(`${ANDROID} ${APP_USER_AGENT}`)
    renderApp(APP_PAGE_PATH, { user: null })
    expect(await screen.findByText(/Siz hozir ilovaning ichidasiz/)).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'APK faylni yuklab olish' })).toBeNull()
  })

  it('kirish sahifasida "Telefon ilovasi" havolasi bor', async () => {
    renderApp('/login', { user: null })
    const link = await screen.findByRole('link', { name: 'Telefon ilovasi' })
    expect(link.getAttribute('href')).toBe(APP_PAGE_PATH)
  })
})
