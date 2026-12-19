// @vitest-environment jsdom
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryGateway } from '@/features/auth/memoryGateway'
import i18n from '@/i18n'
import { renderApp, TEST_PASSWORD, testProfile } from '@/test/renderApp'
import { QR_LOGIN_PATH, qrLoginUrl, readPhoneKey, storePhoneKey } from './qrLogin'
import type { AuthGateway, LoginEventKind } from './types'

/**
 * Admin uchun QR kod bilan kirish: paroldan keyin kod yozilmaydi — kompyuterdagi QR kodni
 * ulangan telefon tasdiqlaydi. Bazadagi qoidalar: supabase/tests/qrKirish.test.ts.
 */

const CODE = '246810'
const KEY = `zq_${'a'.repeat(64)}`

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  await i18n.changeLanguage('uz')
  window.scrollTo = vi.fn()
})

afterEach(() => cleanup())

function setup(phoneKeys: string[] = [KEY]) {
  const profile = testProfile('admin')
  const events: LoginEventKind[] = []
  const gateway = createMemoryGateway({
    profiles: [profile],
    passwords: { [profile.email ?? '']: TEST_PASSWORD },
    mfa: { enrolled: true, code: CODE, phoneKeys },
    events,
  })
  const start = vi.spyOn(gateway.mfa.qr, 'start')
  /** Ekrandagi oxirgi QR kodning tokeni */
  const token = async () => (await start.mock.results.at(-1)?.value) as string
  return { profile, events, gateway, start, token }
}

async function signIn(email: string) {
  const user = userEvent.setup()
  await screen.findByRole('heading', { name: 'Tizimga kirish' })
  await user.type(screen.getByLabelText('Email'), email)
  await user.click(screen.getByRole('button', { name: 'Davom etish' }))
  await user.type(screen.getByLabelText('Parol'), TEST_PASSWORD)
  await user.click(screen.getByRole('button', { name: 'Kirish' }))
  return user
}

const openPhone = (gateway: AuthGateway, code: string) =>
  renderApp(`${QR_LOGIN_PATH}#${code}`, { user: null, gateway })

describe('kompyuterda', () => {
  it('telefon tasdiqlasa — kodsiz, oʻzi ichkariga kiradi', async () => {
    const { profile, events, gateway, token } = setup()
    renderApp('/', { user: null, gateway })
    await signIn(profile.email ?? '')

    expect(await screen.findByRole('heading', { name: 'Telefoningiz bilan kiring' })).toBeTruthy()
    expect(await screen.findByRole('img', { name: 'Kirish uchun QR kod' })).toBeTruthy()
    expect(screen.queryByLabelText('6 xonali kod')).toBeNull()

    await gateway.mfa.qr.answer(await token(), KEY, true)
    expect(await screen.findByRole('heading', { name: /Assalomu alaykum/ })).toBeTruthy()
    expect(events).toEqual(['login', 'qr_ok'])
  })

  it('telefonda rad etilsa — kirmaydi, yangi QR kod soʻrash mumkin', async () => {
    const { profile, gateway, start, token } = setup()
    renderApp('/', { user: null, gateway })
    const user = await signIn(profile.email ?? '')
    await screen.findByRole('img', { name: 'Kirish uchun QR kod' })

    await gateway.mfa.qr.answer(await token(), KEY, false)
    expect(await screen.findByText(/“Bu men emas” bosildi/)).toBeTruthy()
    expect(screen.queryByRole('img', { name: 'Kirish uchun QR kod' })).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Yangi QR kod' }))
    expect(await screen.findByRole('img', { name: 'Kirish uchun QR kod' })).toBeTruthy()
    expect(start).toHaveBeenCalledTimes(2)
  })

  it('6 xonali kod zaxira yoʻl boʻlib qoladi', async () => {
    const { profile, events, gateway } = setup()
    renderApp('/', { user: null, gateway })
    const user = await signIn(profile.email ?? '')
    await user.click(await screen.findByRole('button', { name: '6 xonali kod bilan kirish' }))
    await user.type(screen.getByLabelText('6 xonali kod'), CODE)
    await user.click(screen.getByRole('button', { name: 'Tasdiqlash' }))
    expect(await screen.findByRole('heading', { name: /Assalomu alaykum/ })).toBeTruthy()
    expect(events).toEqual(['login', 'mfa_ok'])
  })

  it('telefon ulanmagan boʻlsa — kod soʻraladi va QR taklif qilinadi', async () => {
    const { profile, gateway, start } = setup([])
    renderApp('/', { user: null, gateway })
    await signIn(profile.email ?? '')
    expect(await screen.findByLabelText('6 xonali kod')).toBeTruthy()
    expect(screen.getByText(/telefoningizni bir marta ulang/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'QR kod bilan kirish' })).toBeNull()
    expect(start).not.toHaveBeenCalled()
  })

  it('sahifa ulangan telefonning oʻzida ochilgan boʻlsa — bitta tugma yetadi', async () => {
    storePhoneKey(KEY)
    const { profile, events, gateway } = setup()
    renderApp('/', { user: null, gateway })
    const user = await signIn(profile.email ?? '')
    const button = await screen.findByRole('button', { name: 'Shu telefon bilan kirish' })
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false))
    await user.click(button)
    expect(await screen.findByRole('heading', { name: /Assalomu alaykum/ })).toBeTruthy()
    expect(events).toEqual(['login', 'qr_ok'])
  })

  it('uzib qoʻyilgan telefonning kaliti oʻchiriladi va QR kod koʻrsatiladi', async () => {
    storePhoneKey(`zq_${'b'.repeat(64)}`)
    const { profile, gateway } = setup()
    renderApp('/', { user: null, gateway })
    const user = await signIn(profile.email ?? '')
    const button = await screen.findByRole('button', { name: 'Shu telefon bilan kirish' })
    await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false))
    await user.click(button)
    expect(await screen.findByText(/ulanmagan yoki uzib qoʻyilgan/)).toBeTruthy()
    expect(await screen.findByRole('img', { name: 'Kirish uchun QR kod' })).toBeTruthy()
    expect(readPhoneKey()).toBeNull()
  })
})

describe('telefonda', () => {
  it('ulash: kalit telefonda saqlanadi, kod manzildan olib tashlanadi', async () => {
    const { gateway, events } = setup([])
    const code = await gateway.mfa.qr.pairStart()
    const { router } = openPhone(gateway, code)
    const user = userEvent.setup()

    expect(await screen.findByRole('heading', { name: 'Shu telefonni ulaysizmi?' })).toBeTruthy()
    await waitFor(() => expect(router.state.location.hash).toBe(''))
    await user.click(screen.getByRole('button', { name: 'Telefonni ulash' }))
    expect(await screen.findByRole('heading', { name: 'Telefon ulandi' })).toBeTruthy()
    expect(readPhoneKey()).toMatch(/^zq_[0-9a-f]{64}$/)
    expect(events).toEqual(['qr_phone_added'])
    expect(await gateway.mfa.qr.phones()).toHaveLength(1)
  })

  it('ruxsat berish: qaysi kompyuter ekani koʻrinadi va faqat tugma bosilgach ochiladi', async () => {
    storePhoneKey(KEY)
    const { gateway } = setup()
    const token = (await gateway.mfa.qr.start()) ?? ''
    openPhone(gateway, token)
    const user = userEvent.setup()

    expect(await screen.findByText('Chrome · Windows')).toBeTruthy()
    expect(screen.getByText('213.230.64.10')).toBeTruthy()
    expect((await gateway.mfa.qr.state(token)).verified).toBe(false)

    await user.click(screen.getByRole('button', { name: 'Ruxsat berish' }))
    expect(await screen.findByRole('heading', { name: 'Ruxsat berildi' })).toBeTruthy()
    expect((await gateway.mfa.qr.state(token)).verified).toBe(true)
  })

  it('"Bu men emas" — rad etiladi va parolni almashtirish maslahat beriladi', async () => {
    storePhoneKey(KEY)
    const { gateway, events } = setup()
    openPhone(gateway, (await gateway.mfa.qr.start()) ?? '')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Bu men emas' }))
    expect(await screen.findByRole('heading', { name: 'Rad etildi' })).toBeTruthy()
    expect(screen.getByText(/uni darhol almashtiring/)).toBeTruthy()
    expect(events).toEqual(['qr_denied'])
  })

  it('ulanmagan telefon va eskirgan QR kod tushunarli izoh beradi', async () => {
    const { gateway } = setup()
    openPhone(gateway, (await gateway.mfa.qr.start()) ?? '')
    expect(await screen.findByRole('heading', { name: 'Bu telefon ulanmagan' })).toBeTruthy()
    cleanup()

    storePhoneKey(KEY)
    openPhone(gateway, `zl_${'0'.repeat(64)}`)
    expect(await screen.findByRole('heading', { name: 'QR kodning vaqti oʻtgan' })).toBeTruthy()
    cleanup()

    // Kodsiz yoki buzilgan havola
    openPhone(gateway, 'zl_qisqa')
    expect(await screen.findByRole('heading', { name: 'Bu telefon ulangan' })).toBeTruthy()
  })

  it('havola: kod faqat "#" dan keyin turadi', () => {
    const url = new URL(qrLoginUrl('https://example.com', 'zl_abc'))
    expect([url.pathname, url.search, url.hash]).toEqual([QR_LOGIN_PATH, '', '#zl_abc'])
  })
})

describe('admin panel → Xavfsizlik', () => {
  it('telefon ulash oynasi telefon ulangach oʻzi yopiladi', async () => {
    const { profile, gateway } = setup([])
    await gateway.signIn(profile.email ?? '', TEST_PASSWORD)
    await gateway.mfa.verify('memory-factor', CODE)
    const pairStart = vi.spyOn(gateway.mfa.qr, 'pairStart')
    renderApp('/admin/security', { user: null, gateway })
    const user = userEvent.setup()

    const add = await screen.findByRole('button', { name: 'Telefonni ulash' })
    await waitFor(() => expect((add as HTMLButtonElement).disabled).toBe(false))
    await user.click(add)
    expect(await screen.findByRole('img', { name: 'Telefonni ulash uchun QR kod' })).toBeTruthy()

    const code = (await pairStart.mock.results.at(-1)?.value) as string
    await gateway.mfa.qr.pairFinish(code, 'Safari · iOS')
    expect(await screen.findByText('Safari · iOS')).toBeTruthy()
    expect(screen.queryByRole('img', { name: 'Telefonni ulash uchun QR kod' })).toBeNull()
  })

  it('QR bilan kirgan admin telefon ulashdan oldin 6 xonali kodni kiritadi', async () => {
    const { profile, gateway } = setup()
    await gateway.signIn(profile.email ?? '', TEST_PASSWORD)
    await gateway.mfa.qr.answer((await gateway.mfa.qr.start()) ?? '', KEY, true)
    renderApp('/admin/security', { user: null, gateway })
    const user = userEvent.setup()

    const input = await screen.findByLabelText('6 xonali kod')
    const add = () => screen.getByRole('button', { name: 'Telefonni ulash' }) as HTMLButtonElement
    expect(add().disabled).toBe(true)

    await user.type(input, '111111')
    await user.click(screen.getByRole('button', { name: 'Tasdiqlash' }))
    expect(await screen.findByText(/Kod notoʻgʻri/)).toBeTruthy()

    await user.type(input, CODE)
    await user.click(screen.getByRole('button', { name: 'Tasdiqlash' }))
    await waitFor(() => expect(add().disabled).toBe(false))
    expect(screen.queryByLabelText('6 xonali kod')).toBeNull()
  })

  it('kirishni ochgan telefon uzilsa — admin panel darhol yopiladi', async () => {
    const { profile, gateway } = setup()
    await gateway.signIn(profile.email ?? '', TEST_PASSWORD)
    await gateway.mfa.qr.answer((await gateway.mfa.qr.start()) ?? '', KEY, true)
    renderApp('/admin/security', { user: null, gateway })
    const user = userEvent.setup()

    const row = (await screen.findByText('Chrome · Android')).closest('.todo')
    await user.click(row?.querySelector('button') as HTMLButtonElement)
    const dialog = await screen.findByRole('dialog')
    expect(dialog.textContent).toContain('ham darhol yopiladi')
    await user.click(dialog.querySelector('.btn-danger') as HTMLButtonElement)
    expect(await screen.findByRole('heading', { name: 'Ikki bosqichli tasdiq' })).toBeTruthy()
  })
})
