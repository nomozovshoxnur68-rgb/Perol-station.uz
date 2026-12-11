import type { AccountInfo, PublicClientApplication } from '@azure/msal-browser'

/**
 * Microsoft akkaunti bilan kirish (Excel Online / OneDrive uchun). MSAL 5, popup oyna.
 *
 * Sozlash: Azure portal → Microsoft Entra ID → App registrations → yangi ilova,
 * platforma "Single-page application", Redirect URI: https://<sayt>/auth-redirect.html.
 * Application (client) ID → Vercel'da VITE_MS_CLIENT_ID (ochiq qiymat, maxfiy emas).
 *
 * Kalitlar (token) faqat shu brauzer oynasida (sessionStorage) saqlanadi va bizning serverga
 * yuborilmaydi: sayt Microsoft Graph'ga to'g'ridan-to'g'ri, foydalanuvchi nomidan murojaat qiladi.
 */

/** Faqat o'z fayllari (OneDrive) va ismi — boshqa hech narsa so'ralmaydi */
export const MS_SCOPES = ['User.Read', 'Files.ReadWrite']

export type MicrosoftErrorCode =
  | 'notConfigured' // VITE_MS_CLIENT_ID qo'yilmagan
  | 'cancelled' // foydalanuvchi oynani yopdi yoki rad etdi
  | 'popupBlocked' // brauzer oynani ochishga ruxsat bermadi
  | 'busy' // boshqa kirish oynasi ochiq
  | 'signedOut' // kirilmagan yoki muddati tugagan
  | 'failed'

export class MicrosoftError extends Error {
  readonly code: MicrosoftErrorCode

  constructor(code: MicrosoftErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'MicrosoftError'
    this.code = code
  }
}

export interface MicrosoftAccount {
  name: string
  email: string
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Azure ilovasi ID si (to'g'ri GUID bo'lsa), aks holda null — sozlanmagan */
export function microsoftClientId(): string | null {
  const id = import.meta.env.VITE_MS_CLIENT_ID?.trim() ?? ''
  return GUID.test(id) ? id : null
}

function tenant(): string {
  const value = import.meta.env.VITE_MS_TENANT?.trim() ?? ''
  return GUID.test(value) || /^[a-z0-9-]+\.onmicrosoft\.com$/i.test(value) ? value : 'common'
}

/** Kirish oynasi qaytadigan sahifa (Azure'da aynan shu manzil ro'yxatdan o'tkaziladi) */
export function microsoftRedirectUri(): string {
  return `${window.location.origin}/auth-redirect.html`
}

let appPromise: Promise<PublicClientApplication> | null = null

function msalApp(): Promise<PublicClientApplication> {
  const clientId = microsoftClientId()
  if (!clientId) return Promise.reject(new MicrosoftError('notConfigured'))
  appPromise ??= import('@azure/msal-browser').then(async ({ PublicClientApplication }) => {
    const app = new PublicClientApplication({
      auth: {
        clientId,
        authority: `https://login.microsoftonline.com/${tenant()}`,
        redirectUri: microsoftRedirectUri(),
      },
      // Brauzer oynasi yopilganda kirish ham unutiladi
      cache: { cacheLocation: 'sessionStorage' },
    })
    await app.initialize()
    return app
  })
  appPromise.catch(() => {
    appPromise = null
  })
  return appPromise
}

function toAccount(account: AccountInfo): MicrosoftAccount {
  return { name: account.name ?? account.username, email: account.username }
}

function activeAccount(app: PublicClientApplication): AccountInfo | null {
  const account = app.getActiveAccount() ?? app.getAllAccounts()[0] ?? null
  if (account && !app.getActiveAccount()) app.setActiveAccount(account)
  return account
}

/** MSAL xatosini oddiy kodga keltiradi (xabar matniga emas, errorCode ga qaraymiz) */
function toMicrosoftError(error: unknown): MicrosoftError {
  if (error instanceof MicrosoftError) return error
  const code =
    typeof error === 'object' && error !== null && 'errorCode' in error
      ? String((error as { errorCode: unknown }).errorCode)
      : ''
  if (code === 'user_cancelled' || code === 'timed_out' || code === 'access_denied') {
    return new MicrosoftError('cancelled', code)
  }
  if (code === 'popup_window_error' || code === 'empty_window_error') {
    return new MicrosoftError('popupBlocked', code)
  }
  if (code === 'interaction_in_progress') return new MicrosoftError('busy', code)
  return new MicrosoftError('failed', code || String(error))
}

/** Avval kirilgan akkaunt (shu oynada) */
export async function currentMicrosoftAccount(): Promise<MicrosoftAccount | null> {
  if (!microsoftClientId()) return null
  const app = await msalApp()
  const account = activeAccount(app)
  return account ? toAccount(account) : null
}

/** Microsoft oynasi ochiladi — faqat tugma bosilganda chaqiring (brauzer popupni to'smasin) */
export async function signInMicrosoft(): Promise<MicrosoftAccount> {
  try {
    const app = await msalApp()
    const result = await app.loginPopup({ scopes: MS_SCOPES, prompt: 'select_account' })
    if (!result.account) throw new MicrosoftError('failed', 'no_account')
    app.setActiveAccount(result.account)
    return toAccount(result.account)
  } catch (error) {
    throw toMicrosoftError(error)
  }
}

export async function signOutMicrosoft(): Promise<void> {
  const app = await msalApp()
  const account = activeAccount(app)
  // Faqat shu saytdan chiqamiz (Microsoft akkauntining o'zidan emas) — popup ochilmaydi
  await app.clearCache(account ? { account } : undefined)
  app.setActiveAccount(null)
}

/**
 * Graph uchun kalit: avval jimgina (saqlangani yoki yangilangani),
 * bo'lmasa — popup (interactive=true bo'lsa, ya'ni tugma bosilganda)
 */
export async function microsoftToken(interactive = false): Promise<string> {
  const app = await msalApp()
  const account = activeAccount(app)
  if (!account) throw new MicrosoftError('signedOut')
  try {
    const result = await app.acquireTokenSilent({ scopes: MS_SCOPES, account })
    return result.accessToken
  } catch (error) {
    const { InteractionRequiredAuthError } = await import('@azure/msal-browser')
    if (!(error instanceof InteractionRequiredAuthError)) throw toMicrosoftError(error)
    if (!interactive) throw new MicrosoftError('signedOut', error.errorCode)
    try {
      const result = await app.acquireTokenPopup({ scopes: MS_SCOPES, account })
      return result.accessToken
    } catch (popupError) {
      throw toMicrosoftError(popupError)
    }
  }
}
