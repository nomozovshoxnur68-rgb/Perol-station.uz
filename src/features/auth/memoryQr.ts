import { AppError } from '@/lib/errors'
import type { LoginEventKind, QrGateway, QrPhone } from './types'

/** Xotiradagi sessiya: ikkinchi bosqichdan qanday o'tilgan (null — hali o'tilmagan) */
export interface MemorySession {
  verified: 'code' | 'qr' | null
}

const code = (prefix: string) =>
  prefix + Array.from({ length: 64 }, () => Math.floor(Math.random() * 16).toString(16)).join('')

/**
 * QR kod bilan kirishning xotiradagi nusxasi (testlar va namuna rejimi uchun):
 * qoidalari bazadagi funksiyalar bilan bir xil, lekin serverga ulanmaydi.
 */
export function createMemoryQr(
  phoneKeys: string[],
  session: MemorySession,
  events: LoginEventKind[] | undefined,
): QrGateway {
  const phones = new Map<string, QrPhone>()
  const requests = new Map<string, 'waiting' | 'approved' | 'denied'>()
  let pairing: string | null = null
  let nextId = 1

  function addPhone(key: string, name: string) {
    phones.set(key, {
      id: `phone-${nextId++}`,
      name,
      createdAt: '2026-12-19T09:00:00Z',
      lastUsedAt: null,
    })
  }
  for (const key of phoneKeys) addPhone(key, 'Chrome · Android')

  function check(token: string, key: string): QrPhone {
    const phone = phones.get(key)
    if (!phone) throw new AppError('qrPhoneUnknown')
    if (requests.get(token) !== 'waiting') throw new AppError('qrExpired')
    return phone
  }

  return {
    async start() {
      if (phones.size === 0) return null
      const token = code('zl_')
      requests.set(token, 'waiting')
      return token
    },
    async state(token) {
      return { verified: session.verified !== null, request: requests.get(token) ?? null }
    },
    async computer(token, key) {
      check(token, key)
      return {
        ip: '213.230.64.10',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36',
        createdAt: new Date().toISOString(),
      }
    },
    async answer(token, key, allow) {
      const phone = check(token, key)
      requests.set(token, allow ? 'approved' : 'denied')
      phones.set(key, { ...phone, lastUsedAt: new Date().toISOString() })
      if (allow) session.verified = 'qr'
      events?.push(allow ? 'qr_ok' : 'qr_denied')
    },
    async phones() {
      return [...phones.values()]
    },
    async pairStart() {
      if (session.verified === 'qr') throw new AppError('codeRequired')
      if (phones.size >= 5) throw new AppError('qrPhoneLimit')
      pairing = code('zu_')
      return pairing
    },
    async pairFinish(value, name) {
      if (!pairing || value !== pairing) throw new AppError('qrExpired')
      pairing = null
      const key = code('zq_')
      addPhone(key, name)
      events?.push('qr_phone_added')
      return key
    },
    async removePhone(id) {
      const found = [...phones].find(([, phone]) => phone.id === id)
      if (!found) throw new AppError('notFound')
      phones.delete(found[0])
      if (session.verified === 'qr') session.verified = null
      events?.push('qr_phone_removed')
    },
  }
}
