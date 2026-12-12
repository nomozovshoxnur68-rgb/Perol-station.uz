// @vitest-environment jsdom
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryGateway } from '@/features/auth/memoryGateway'
import i18n from '@/i18n'
import { renderApp, TEST_PASSWORD, testProfile } from '@/test/renderApp'
import { idleMinutesFor, idleRemainingMs } from './idle'
import { cleanTotpCode, groupSecret } from './mfa-utils'
import type { AppRole, LoginEventKind } from './types'

/**
 * Admin uchun 2FA: parol to'g'ri bo'lsa ham, telefondagi kod kiritilmaguncha ilova ochilmaydi.
 * Boshqa rollar uchun 2FA so'ralmaydi. Har bir qadam kirishlar tarixiga yoziladi.
 */

const CODE = '246810'

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  await i18n.changeLanguage('uz')
  window.scrollTo = vi.fn()
})

afterEach(() => cleanup())

function setup(role: AppRole, enrolled: boolean) {
  const profile = testProfile(role)
  const events: LoginEventKind[] = []
  const gateway = createMemoryGateway({
    profiles: [profile],
    passwords: { [profile.email ?? '']: TEST_PASSWORD },
    mfa: { enrolled, code: CODE },
    events,
  })
  return { profile, events, gateway }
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

describe('admin uchun 2FA', () => {
  it('parol toʻgʻri boʻlsa ham kod soʻraladi; notoʻgʻri kod — xato, toʻgʻrisi — ichkariga', async () => {
    const { profile, events, gateway } = setup('admin', true)
    renderApp('/', { user: null, gateway })
    const user = await signIn(profile.email ?? '')

    expect(await screen.findByRole('heading', { name: 'Ikki bosqichli tasdiq' })).toBeTruthy()
    // Bosh sahifa hali ochilmagan
    expect(screen.queryByRole('heading', { name: /Assalomu alaykum/ })).toBeNull()

    await user.type(screen.getByLabelText('6 xonali kod'), '111111')
    await user.click(screen.getByRole('button', { name: 'Tasdiqlash' }))
    expect(
      await screen.findByText('Kod notoʻgʻri yoki muddati oʻtgan. Ilovadagi yangi kodni kiriting.'),
    ).toBeTruthy()

    await user.type(screen.getByLabelText('6 xonali kod'), CODE)
    await user.click(screen.getByRole('button', { name: 'Tasdiqlash' }))
    expect(await screen.findByRole('heading', { name: /Assalomu alaykum/ })).toBeTruthy()
    expect(events).toEqual(['login', 'mfa_failed', 'mfa_ok'])
  })

  it('telefon hali ulanmagan boʻlsa — QR kod orqali ulash soʻraladi', async () => {
    const { profile, events, gateway } = setup('admin', false)
    renderApp('/', { user: null, gateway })
    const user = await signIn(profile.email ?? '')

    expect(await screen.findByRole('heading', { name: 'Telefonni ulang (2FA)' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'QR kodni koʻrsatish' }))
    expect(await screen.findByAltText('2FA ulash uchun QR kod')).toBeTruthy()
    expect(screen.getByText('JBSW Y3DP EHPK 3PXP')).toBeTruthy()

    await user.type(screen.getByLabelText('6 xonali kod'), CODE)
    await user.click(screen.getByRole('button', { name: 'Ulash va kirish' }))
    expect(await screen.findByRole('heading', { name: /Assalomu alaykum/ })).toBeTruthy()
    expect(events).toEqual(['login', 'mfa_enrolled'])
  })

  it('kodsiz admin chiqib keta oladi (chiqish ham tarixga yoziladi)', async () => {
    const { profile, events, gateway } = setup('admin', true)
    renderApp('/', { user: null, gateway })
    const user = await signIn(profile.email ?? '')
    await screen.findByRole('heading', { name: 'Ikki bosqichli tasdiq' })

    await user.click(screen.getByRole('button', { name: 'Chiqish' }))
    expect(await screen.findByRole('heading', { name: 'Tizimga kirish' })).toBeTruthy()
    expect(events).toEqual(['login', 'logout'])
  })

  it('boshqa rollar uchun 2FA soʻralmaydi', async () => {
    const { profile, events, gateway } = setup('cashier', true)
    renderApp('/', { user: null, gateway })
    await signIn(profile.email ?? '')

    expect(await screen.findByRole('heading', { name: /Assalomu alaykum/ })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Ikki bosqichli tasdiq' })).toBeNull()
    expect(events).toEqual(['login'])
  })
})

describe('yordamchi funksiyalar', () => {
  it('kod maydoniga faqat 6 ta raqam tushadi', () => {
    expect(cleanTotpCode('12 34-56')).toBe('123456')
    expect(cleanTotpCode('1234567')).toBe('123456')
    expect(cleanTotpCode('abc')).toBe('')
  })

  it('maxfiy kalit 4 tadan guruhlanadi', () => {
    expect(groupSecret('JBSWY3DPEHPK3PXP')).toBe('JBSW Y3DP EHPK 3PXP')
  })

  it('avtomatik chiqishgacha qolgan vaqt', () => {
    const start = Date.UTC(2026, 11, 8, 9, 0, 0)
    expect(idleRemainingMs(15, start, start)).toBe(15 * 60_000)
    expect(idleRemainingMs(15, start, start + 14 * 60_000)).toBe(60_000)
    expect(idleRemainingMs(15, start, start + 16 * 60_000)).toBeLessThan(0)
  })

  it('telefon ilovasida avtomatik chiqish yoʻq, kompyuterda — bor', () => {
    const settings = { adminMinutes: 15, staffMinutes: 60 }
    expect(idleMinutesFor('admin', settings, false)).toBe(15)
    expect(idleMinutesFor('cashier', settings, false)).toBe(60)
    expect(idleMinutesFor('admin', settings, true)).toBeNull()
    expect(idleMinutesFor('owner', settings, true)).toBeNull()
  })
})
