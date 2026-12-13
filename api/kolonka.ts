/**
 * Kolonka qurilmalari uchun kirish nuqtasi (Vercel funksiyasi): POST /api/kolonka
 *
 * Qurilma (yoki uni ulaydigan dastur) har bir kolonka uchun alohida kalit bilan
 * maʼlumot yuboradi. Kalitni admin Kolonkalar → kolonka → Qurilma boʻlimida yaratadi.
 *
 *   POST /api/kolonka
 *   Authorization: Bearer zk_…        (yoki X-Kolonka-Key: zk_…)
 *   Content-Type: application/json
 *
 *   { "time": "2026-12-14T09:30:00+05:00", "volume": 18.4, "price": 4500,
 *     "pressure": 198.5, "temperature": 6.2, "meter": 125034.2, "id": "evt-1042" }
 *
 * Bitta yozuv, yozuvlar roʻyxati yoki { "readings": [...] } — bir martada 200 tagacha.
 *
 * Funksiya hech qanday maxfiy kalit saqlamaydi: saytning oʻzidagi ochiq (publishable)
 * kalit bilan bazadagi public.pump_ingest ni chaqiradi. Kalitni tekshirish, yozuvni
 * tekshirish va takrorni tashlab yuborish — hammasi bazada
 * (supabase/migrations/20261214120000_kolonkalar.sql).
 * Vercel'da yangi sozlama kerak emas: VITE_SUPABASE_URL va
 * VITE_SUPABASE_PUBLISHABLE_KEY allaqachon bor.
 */

/** Bitta soʻrov hajmi chegarasi (200 ta yozuvga bemalol yetadi) */
export const MAX_BODY_BYTES = 256 * 1024

const KEY_PATTERN = /^zk_[0-9a-f]{64}$/

type Env = Record<string, string | undefined>
type Fetch = (input: string, init: RequestInit) => Promise<Response>

export interface IngestConfig {
  url: string
  key: string
}

export type IngestErrorCode =
  | 'NOT_CONFIGURED'
  | 'KEY_MISSING'
  | 'PUMP_KEY_INVALID'
  | 'PUMP_INACTIVE'
  | 'BODY_TOO_LARGE'
  | 'BODY_INVALID'
  | 'READINGS_EMPTY'
  | 'TOO_MANY_READINGS'
  | 'READING_INVALID'
  | 'UPSTREAM'

const STATUS: Record<IngestErrorCode, number> = {
  NOT_CONFIGURED: 500,
  KEY_MISSING: 401,
  PUMP_KEY_INVALID: 401,
  PUMP_INACTIVE: 403,
  BODY_TOO_LARGE: 413,
  BODY_INVALID: 400,
  READINGS_EMPTY: 400,
  TOO_MANY_READINGS: 400,
  READING_INVALID: 400,
  UPSTREAM: 502,
}

const MESSAGES: Record<IngestErrorCode, string> = {
  NOT_CONFIGURED: 'Server is not configured (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY).',
  KEY_MISSING: 'Send the pump key: "Authorization: Bearer zk_…" or "X-Kolonka-Key: zk_…".',
  PUMP_KEY_INVALID: 'Unknown or revoked pump key.',
  PUMP_INACTIVE: 'This pump is switched off in the panel.',
  BODY_TOO_LARGE: `Body is larger than ${MAX_BODY_BYTES} bytes. Send fewer readings per request.`,
  BODY_INVALID:
    'Body must be JSON: one reading object, an array of readings or { "readings": [...] }.',
  READINGS_EMPTY: 'No readings in the body.',
  TOO_MANY_READINGS: 'At most 200 readings per request.',
  READING_INVALID: 'A reading is invalid (see "index"; counting from 1).',
  UPSTREAM: 'Database is not reachable right now. Retry later.',
}

/** Saytning oʻz sozlamalari — maxfiy (service_role / sb_secret_) kalit qabul qilinmaydi */
export function configFrom(env: Env): IngestConfig | null {
  // Sayt oʻzi ishlatadigan VITE_ sozlamalari birinchi: Vercel'da eski SUPABASE_URL boshqa
  // manzilni koʻrsatib qolgan va server funksiyalari bazaga ulana olmagan (2026-12-13)
  const rawUrl = (env.VITE_SUPABASE_URL || env.SUPABASE_URL || '').trim()
  const key = (env.VITE_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY || '').trim()
  if (!rawUrl || !key || key.startsWith('sb_secret_')) return null
  try {
    const url = new URL(rawUrl)
    if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') {
      return null
    }
    return { url: url.origin, key }
  } catch {
    return null
  }
}

/** Kalit: "Authorization: Bearer zk_…" yoki "X-Kolonka-Key: zk_…" */
export function keyFrom(headers: Headers): string | null {
  const bearer = /^Bearer\s+(\S+)\s*$/i.exec(headers.get('authorization') ?? '')?.[1]
  const value = (bearer ?? headers.get('x-kolonka-key') ?? '').trim()
  return value === '' ? null : value
}

/** Bitta yozuv, roʻyxat yoki { readings: [...] } → roʻyxat */
export function readingsFrom(body: unknown): unknown[] | null {
  if (Array.isArray(body)) return body
  if (body && typeof body === 'object') {
    const readings = (body as { readings?: unknown }).readings
    if (readings !== undefined) return Array.isArray(readings) ? readings : null
    return [body]
  }
  return null
}

function json(status: number, body: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extra,
    },
  })
}

function fail(code: IngestErrorCode, extra: Record<string, unknown> = {}): Response {
  return json(STATUS[code], { ok: false, error: code, message: MESSAGES[code], ...extra })
}

/** Bazadan kelgan xato matnidan bizning kodimizni ajratadi ("READING_INVALID 3" → 3-yozuv) */
export function errorFromDatabase(text: string): { code: IngestErrorCode; index?: number } {
  const match =
    /\b(PUMP_KEY_INVALID|PUMP_INACTIVE|READINGS_EMPTY|TOO_MANY_READINGS|READING_INVALID)\b(?:\s+(\d+))?/.exec(
      text,
    )
  if (!match) return { code: 'UPSTREAM' }
  const code = match[1] as IngestErrorCode
  return match[2] && code === 'READING_INVALID' ? { code, index: Number(match[2]) } : { code }
}

/** Soʻrov tanasini chegarani oshirmasdan oʻqiydi */
async function readBody(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null
  if (!request.body) return ''
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > MAX_BODY_BYTES) {
      await reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const all = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    all.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder().decode(all)
}

/** Asosiy ish: tekshiradi va bazaga uzatadi. Testda env va fetch almashtiriladi. */
export async function handleIngest(
  request: Request,
  env: Env,
  fetchImpl: Fetch,
): Promise<Response> {
  const config = configFrom(env)
  if (!config) return fail('NOT_CONFIGURED')

  const key = keyFrom(request.headers)
  if (key === null) return fail('KEY_MISSING')
  // Notoʻgʻri koʻrinishdagi kalit bazaga yuborilmaydi
  if (!KEY_PATTERN.test(key)) return fail('PUMP_KEY_INVALID')

  const text = await readBody(request)
  if (text === null) return fail('BODY_TOO_LARGE')
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return fail('BODY_INVALID')
  }
  const readings = readingsFrom(body)
  if (readings === null) return fail('BODY_INVALID')
  if (readings.length === 0) return fail('READINGS_EMPTY')
  if (readings.length > 200) return fail('TOO_MANY_READINGS')

  const headers: Record<string, string> = {
    apikey: config.key,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
  // Eski "anon" kalit JWT — uni Authorization'da ham yuborish kerak
  if (config.key.startsWith('eyJ')) headers.Authorization = `Bearer ${config.key}`

  let upstream: Response
  try {
    upstream = await fetchImpl(`${config.url}/rest/v1/rpc/pump_ingest`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_key: key, p_readings: readings }),
    })
  } catch {
    return fail('UPSTREAM')
  }

  const raw = await upstream.text()
  if (!upstream.ok) {
    const { code, index } = errorFromDatabase(raw)
    return fail(code, index === undefined ? {} : { index })
  }
  try {
    return json(200, JSON.parse(raw))
  } catch {
    return fail('UPSTREAM')
  }
}

const USAGE = {
  ok: true,
  endpoint: 'POST /api/kolonka',
  auth: 'Authorization: Bearer zk_… (or X-Kolonka-Key: zk_…)',
  body: 'One reading, an array of readings or { "readings": [...] } — up to 200 per request.',
  fields: {
    time: 'ISO time of the measurement (default: now)',
    volume: 'litres / m³ dispensed',
    price: 'unit price',
    amount: 'total (default: volume × price)',
    pressure: 'bar, 0–400',
    temperature: '°C, −60…90',
    meter: 'meter total',
    id: 'device event id — the same id is saved only once',
  },
  example: { time: '2026-12-14T09:30:00+05:00', volume: 18.4, pressure: 198.5, id: 'evt-1042' },
}

const env = (): Env => (typeof process === 'undefined' ? {} : process.env)

export function GET(): Response {
  return json(200, USAGE)
}

export function POST(request: Request): Promise<Response> {
  return handleIngest(request, env(), (input, init) => fetch(input, init))
}
