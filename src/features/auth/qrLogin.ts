import { useEffect, useEffectEvent, useState } from 'react'
import { toAppError, type AppErrorCode } from '@/lib/errors'
import type { QrGateway } from './types'

/**
 * QR kod bilan kirish (faqat admin): manzillar, telefondagi kalit va kompyuterning kutish mantig'i.
 *
 * Manzildagi kodlar "#" dan keyin turadi — brauzer ularni serverga yubormaydi va sahifa
 * ochilishi bilan manzildan olib tashlanadi.
 */

export const QR_LOGIN_PATH = '/qr-kirish'

/** Telefon ulash kodi, kirish so'rovi va telefonning kaliti */
export const PAIR_PATTERN = /^zu_[0-9a-f]{64}$/
export const TOKEN_PATTERN = /^zl_[0-9a-f]{64}$/
const KEY_PATTERN = /^zq_[0-9a-f]{64}$/

export const qrLoginUrl = (origin: string, code: string) => `${origin}${QR_LOGIN_PATH}#${code}`

const KEY_STORAGE = 'zapravka.adminPhone'

/** Shu brauzerda saqlangan telefon kaliti (ulanmagan bo'lsa — null) */
export function readPhoneKey(): string | null {
  try {
    const value = localStorage.getItem(KEY_STORAGE)
    return value && KEY_PATTERN.test(value) ? value : null
  } catch {
    return null
  }
}

/** Kalitni saqlaydi (null — o'chiradi) */
export function storePhoneKey(value: string | null) {
  try {
    if (value) localStorage.setItem(KEY_STORAGE, value)
    else localStorage.removeItem(KEY_STORAGE)
  } catch {
    // Saqlab bo'lmasligi oldindan tekshiriladi (canStoreKey)
  }
}

/** Brauzer xotirasi ishlaydimi (maxfiy oynada yopiq bo'lishi mumkin) */
export function canStoreKey(): boolean {
  const probe = `${KEY_STORAGE}.test`
  try {
    localStorage.setItem(probe, '1')
    const works = localStorage.getItem(probe) === '1'
    localStorage.removeItem(probe)
    return works
  } catch {
    return false
  }
}

/** Kompyuter telefon javobini shuncha vaqtda bir so'raydi */
export const QR_POLL_MS = 2000

export type QrView =
  | { kind: 'loading' }
  | { kind: 'waiting'; token: string }
  | { kind: 'done' }
  | { kind: 'denied' }
  | { kind: 'no-phone' }
  | { kind: 'error'; code: AppErrorCode }

/**
 * Kompyuter tomoni: QR so'rov ochadi, telefon javobini kutadi va tasdiqlansa onVerified() ni
 * chaqiradi. Muddati o'tgan QR o'zi yangilanadi (varaq ko'rinib turganda).
 */
export function useQrLogin(qr: QrGateway | null, onVerified: () => Promise<void>) {
  const [run, setRun] = useState(0)
  const [view, setView] = useState<QrView>({ kind: 'loading' })
  const verified = useEffectEvent(onVerified)

  useEffect(() => {
    if (!qr) return
    const gateway = qr
    let active = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const wait = (ms: number) =>
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, ms)
      })

    async function open(): Promise<string | null> {
      const token = await gateway.start()
      if (!active) return null
      setView(token ? { kind: 'waiting', token } : { kind: 'no-phone' })
      return token
    }

    async function watch() {
      await wait(0)
      let token = await open()
      while (active && token) {
        await wait(QR_POLL_MS)
        // Internet bir lahza uzilsa — kutishda davom etamiz
        const state = await gateway.state(token).catch(() => null)
        if (!active) return
        if (!state) continue
        if (state.verified) {
          setView({ kind: 'done' })
          await verified()
          return
        }
        if (state.request === 'denied') {
          setView({ kind: 'denied' })
          return
        }
        if (state.request !== 'waiting' && !document.hidden) token = await open()
      }
    }

    watch().catch((error: unknown) => {
      if (active) setView({ kind: 'error', code: toAppError(error).code })
    })
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [qr, run])

  return {
    view,
    /** Yangi QR kod (rad etilgan yoki xato bo'lganda) */
    restart() {
      setView({ kind: 'loading' })
      setRun((value) => value + 1)
    },
  }
}
