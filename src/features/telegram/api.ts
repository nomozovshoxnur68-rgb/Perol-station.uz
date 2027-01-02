import { requireClient } from '@/lib/api-client'
import { isDemoMode } from '@/lib/demo'
import { AppError, toAppError } from '@/lib/errors'

/**
 * Telegram bot sozlamasi. Botning o'zi — api/telegram.ts, baza qismi — telegram_bot migratsiyasi.
 * Bot tokeni brauzerga kelmaydi: u faqat Vercel sozlamalarida turadi.
 */

export interface TelegramLink {
  /** Telegram akkaunt raqami (katta son — matn holida) */
  id: string
  name: string | null
  /** Saytdagi foydalanuvchi */
  user: string
  mine: boolean
  /** Hozir qaysi zapravkaga yozadi; null — hali tanlanmagan */
  place: string | null
  lastUsedAt: string | null
}
export interface TelegramState {
  /** Bot nomi (@siz); null — ulanmagan */
  bot: string | null
  canManage: boolean
  links: TelegramLink[]
}

/** api/telegram.ts qaytaradigan xatolar — matni tarjimada: telegram.errors.<kod> */
const SERVER_ERRORS = [
  'NOT_CONFIGURED',
  'BOT_TOKEN_MISSING',
  'BOT_TOKEN_INVALID',
  'TELEGRAM_FAILED',
  'UPSTREAM',
] as const
export type TelegramError = (typeof SERVER_ERRORS)[number]

type Raw = Record<string, unknown>
// Yangi funksiyalar types/database.ts da yo'q — untyped (boshqa yangi bo'limlardagidek)
type Untyped = {
  rpc(name: string, args?: Raw): PromiseLike<{ data: unknown; error: { message: string } | null }>
}
const text = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null

async function rpc<T>(name: string, args: Raw = {}): Promise<T> {
  const { data, error } = await (requireClient() as unknown as Untyped).rpc(name, args)
  if (error) throw toAppError(error)
  return data as T
}

const DEMO: TelegramState = {
  bot: 'zapravka_namuna_bot',
  canManage: true,
  links: [
    {
      id: '1',
      name: 'Anvar (@anvar)',
      user: 'Anvar Karimov',
      mine: true,
      place: 'Chilonzor Gaz',
      lastUsedAt: new Date(Date.now() - 3_600_000).toISOString(),
    },
  ],
}
export const isTelegramDemo = () => import.meta.env.DEV && isDemoMode()

export async function fetchTelegram(): Promise<TelegramState> {
  if (import.meta.env.DEV && isTelegramDemo()) return DEMO
  const raw = await rpc<{ bot: unknown; can_manage: unknown; links: Raw[] }>('telegram_state')
  return {
    bot: text(raw.bot),
    canManage: raw.can_manage === true,
    links: raw.links.map((row) => ({
      id: String(row.id),
      name: text(row.name),
      user: text(row.user) ?? '—',
      mine: row.mine === true,
      place: text(row.place),
      lastUsedAt: text(row.last_used_at),
    })),
  }
}

/** Bir martalik ulash havolasi (10 daqiqa) */
export async function createTelegramLink(): Promise<string> {
  const { bot, code } = await rpc<{ bot: string; code: string }>('telegram_code')
  return `https://t.me/${bot}?start=${code}`
}

export const unlinkTelegram = (id: string) => rpc<null>('telegram_unlink', { p_telegram_id: id })

/** Botni ulash yoki o'chirish (faqat admin). null — bajarildi, aks holda xato kodi */
export async function manageBot(task: 'connect' | 'disconnect'): Promise<TelegramError | null> {
  const { data } = await requireClient().auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new AppError('reauthenticate')
  let response: Response
  try {
    response = await fetch(`/api/telegram?task=${task}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch (error) {
    throw toAppError(error)
  }
  if (response.ok) return null
  if (response.status === 401) throw new AppError('reauthenticate')
  if (response.status === 403) throw new AppError('forbidden')
  const result = (await response.json().catch(() => null)) as Raw | null
  const code = SERVER_ERRORS.find((item) => item === result?.error)
  if (!code) throw new AppError('serverMissing')
  return code
}
