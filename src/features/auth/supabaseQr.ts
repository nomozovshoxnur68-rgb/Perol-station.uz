import { toAppError } from '@/lib/errors'
import type { AppSupabaseClient } from '@/lib/supabase'
import type { QrGateway } from './types'

/**
 * QR kod bilan kirish — bazadagi funksiyalar orqali. Hamma tekshiruv bazada
 * (supabase/migrations/20270103120000_qr_kirish.sql), bu yerda faqat chaqiriladi.
 */
export function createSupabaseQr(client: AppSupabaseClient): QrGateway {
  return {
    async start() {
      const agent = typeof navigator === 'undefined' ? null : navigator.userAgent.slice(0, 400)
      const { data, error } = await client.rpc('qr_login_start', { p_user_agent: agent })
      if (error) throw toAppError(error)
      return data.token ?? null
    },

    async state(token) {
      const { data, error } = await client.rpc('qr_login_state', { p_token: token })
      if (error) throw toAppError(error)
      return { verified: data.verified, request: data.request }
    },

    async computer(token, key) {
      const { data, error } = await client.rpc('qr_login_info', { p_token: token, p_key: key })
      if (error) throw toAppError(error)
      return { ip: data.ip, userAgent: data.user_agent, createdAt: data.created_at }
    },

    async answer(token, key, allow) {
      const { error } = await client.rpc('qr_login_answer', {
        p_token: token,
        p_key: key,
        p_allow: allow,
      })
      if (error) throw toAppError(error)
    },

    async phones() {
      const { data, error } = await client.rpc('qr_phones')
      if (error) throw toAppError(error)
      return data.map((row) => ({
        id: row.id,
        name: row.name,
        createdAt: row.created_at,
        lastUsedAt: row.last_used_at,
      }))
    },

    async pairStart() {
      const { data, error } = await client.rpc('qr_phone_pair_start')
      if (error) throw toAppError(error)
      return data.code
    },

    async pairFinish(code, name) {
      const { data, error } = await client.rpc('qr_phone_pair_finish', {
        p_code: code,
        p_name: name,
      })
      if (error) throw toAppError(error)
      return data.key
    },

    async removePhone(id) {
      const { error } = await client.rpc('qr_phone_remove', { p_id: id })
      if (error) throw toAppError(error)
    },
  }
}
