/**
 * Supabase ulanish sozlamalarini (.env.local) tekshirish.
 * Bu fayl ham brauzerda, ham vite.config.ts ichida (Node'da) ishlatiladi.
 */

export type SupabaseConfigProblem = 'missing' | 'invalid-url' | 'secret-key'

export type SupabaseConfigResult =
  { ok: true; url: string; key: string } | { ok: false; problem: SupabaseConfigProblem }

/** JWT ichidagi ma'lumot qismini o'qiydi (eski "anon" va "service_role" kalitlari JWT) */
function readJwtPayload(token: string): unknown {
  const parts = token.split('.')
  const payload = parts[1]
  if (parts.length !== 3 || !payload) return null
  try {
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')))
  } catch {
    return null
  }
}

/**
 * Kalit maxfiy (server) kalitmi? Bunday kalit RLS himoyasini chetlab o'tadi,
 * shuning uchun u brauzer kodiga HECH QACHON tushmasligi kerak.
 */
export function isSecretKey(key: string): boolean {
  const value = key.trim()
  if (value.startsWith('sb_secret_')) return true
  const payload = readJwtPayload(value)
  return (
    typeof payload === 'object' &&
    payload !== null &&
    'role' in payload &&
    payload.role === 'service_role'
  )
}

/** .env.local dagi qiymatlarni tekshiradi va ishlatishga tayyor holga keltiradi */
export function readSupabaseConfig(
  rawUrl: string | undefined,
  rawKey: string | undefined,
): SupabaseConfigResult {
  const url = rawUrl?.trim() ?? ''
  const key = rawKey?.trim() ?? ''
  if (!url || !key) return { ok: false, problem: 'missing' }
  if (isSecretKey(key)) return { ok: false, problem: 'secret-key' }

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return { ok: false, problem: 'invalid-url' }
  }
  const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1'
  const secure = parsed.protocol === 'https:' || (isLocal && parsed.protocol === 'http:')
  if (!secure) return { ok: false, problem: 'invalid-url' }

  return { ok: true, url: parsed.origin, key }
}
