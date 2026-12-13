/**
 * Terminal (karta) pullari uchun kirish nuqtasi (Vercel funksiyasi): POST /api/terminal
 *
 * Bank, Click/Payme yoki terminal dasturi har bir toʻlovni (va qaytarishni) shu yerga
 * yuboradi. Kalitni admin Terminal → Ulash boʻlimida yaratadi (har manbaga alohida).
 *
 *   POST /api/terminal
 *   Authorization: Bearer zt_…        (yoki X-Terminal-Key: zt_…)
 *   Content-Type: application/json
 *
 *   { "id": "RRN 412233", "amount": 150000, "time": "2026-12-15T10:42:00+05:00",
 *     "kind": "uzcard", "type": "payment", "card": "8600 **** **** 1234" }
 *
 * type: payment (kirim, standart) yoki refund (qaytarish, chiqim). Manfiy summa ham chiqim.
 * Bitta yozuv, roʻyxat yoki { "transactions": [...] } — bir martada 500 tagacha.
 * Bir xil "id" ikki marta kelsa, ikkinchisi tashlanadi.
 *
 * Funksiya maxfiy kalit saqlamaydi: saytning ochiq (publishable) kaliti bilan bazadagi
 * public.terminal_ingest ni chaqiradi; hamma tekshiruv bazada
 * (supabase/migrations/20261215120000_ai_nazorat.sql).
 */

export const MAX_BODY_BYTES = 512 * 1024
const MAX_ITEMS = 500
const KEY_PATTERN = /^zt_[0-9a-f]{64}$/

type Env = Record<string, string | undefined>
type Fetch = (input: string, init: RequestInit) => Promise<Response>

export type TerminalErrorCode =
  | 'NOT_CONFIGURED'
  | 'KEY_MISSING'
  | 'TERMINAL_KEY_INVALID'
  | 'TERMINAL_INACTIVE'
  | 'BODY_TOO_LARGE'
  | 'BODY_INVALID'
  | 'TRANSACTIONS_EMPTY'
  | 'TOO_MANY_TRANSACTIONS'
  | 'TRANSACTION_INVALID'
  | 'UPSTREAM'

const STATUS: Record<TerminalErrorCode, number> = {
  NOT_CONFIGURED: 500,
  KEY_MISSING: 401,
  TERMINAL_KEY_INVALID: 401,
  TERMINAL_INACTIVE: 403,
  BODY_TOO_LARGE: 413,
  BODY_INVALID: 400,
  TRANSACTIONS_EMPTY: 400,
  TOO_MANY_TRANSACTIONS: 400,
  TRANSACTION_INVALID: 400,
  UPSTREAM: 502,
}

const MESSAGES: Record<TerminalErrorCode, string> = {
  NOT_CONFIGURED: 'Server is not configured (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY).',
  KEY_MISSING: 'Send the key: "Authorization: Bearer zt_…" or "X-Terminal-Key: zt_…".',
  TERMINAL_KEY_INVALID: 'Unknown or revoked terminal key.',
  TERMINAL_INACTIVE: 'This source is switched off in the panel.',
  BODY_TOO_LARGE: `Body is larger than ${MAX_BODY_BYTES} bytes. Send fewer transactions per request.`,
  BODY_INVALID: 'Body must be JSON: one transaction, an array or { "transactions": [...] }.',
  TRANSACTIONS_EMPTY: 'No transactions in the body.',
  TOO_MANY_TRANSACTIONS: `At most ${MAX_ITEMS} transactions per request.`,
  TRANSACTION_INVALID: 'A transaction is invalid (see "index"; counting from 1).',
  UPSTREAM: 'Database is not reachable right now. Retry later.',
}

/** Saytning oʻz sozlamalari — maxfiy (service_role / sb_secret_) kalit qabul qilinmaydi */
export function configFrom(env: Env): { url: string; key: string } | null {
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

export function keyFrom(headers: Headers): string | null {
  const bearer = /^Bearer\s+(\S+)\s*$/i.exec(headers.get('authorization') ?? '')?.[1]
  const value = (bearer ?? headers.get('x-terminal-key') ?? '').trim()
  return value === '' ? null : value
}

/** Bitta yozuv, roʻyxat yoki { transactions: [...] } → roʻyxat */
export function itemsFrom(body: unknown): unknown[] | null {
  if (Array.isArray(body)) return body
  if (body && typeof body === 'object') {
    const list = (body as { transactions?: unknown }).transactions
    if (list !== undefined) return Array.isArray(list) ? list : null
    return [body]
  }
  return null
}

export function errorFromDatabase(text: string): { code: TerminalErrorCode; index?: number } {
  const match =
    /\b(TERMINAL_KEY_INVALID|TERMINAL_INACTIVE|TRANSACTIONS_EMPTY|TOO_MANY_TRANSACTIONS|TRANSACTION_INVALID)\b(?:\s+(\d+))?/.exec(
      text,
    )
  if (!match) return { code: 'UPSTREAM' }
  const code = match[1] as TerminalErrorCode
  return match[2] && code === 'TRANSACTION_INVALID' ? { code, index: Number(match[2]) } : { code }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

function fail(code: TerminalErrorCode, extra: Record<string, unknown> = {}): Response {
  return json(STATUS[code], { ok: false, error: code, message: MESSAGES[code], ...extra })
}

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

export async function handleTerminal(
  request: Request,
  env: Env,
  fetchImpl: Fetch,
): Promise<Response> {
  const config = configFrom(env)
  if (!config) return fail('NOT_CONFIGURED')

  const key = keyFrom(request.headers)
  if (key === null) return fail('KEY_MISSING')
  if (!KEY_PATTERN.test(key)) return fail('TERMINAL_KEY_INVALID')

  const text = await readBody(request)
  if (text === null) return fail('BODY_TOO_LARGE')
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return fail('BODY_INVALID')
  }
  const items = itemsFrom(body)
  if (items === null) return fail('BODY_INVALID')
  if (items.length === 0) return fail('TRANSACTIONS_EMPTY')
  if (items.length > MAX_ITEMS) return fail('TOO_MANY_TRANSACTIONS')

  const headers: Record<string, string> = {
    apikey: config.key,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
  if (config.key.startsWith('eyJ')) headers.Authorization = `Bearer ${config.key}`

  let upstream: Response
  try {
    upstream = await fetchImpl(`${config.url}/rest/v1/rpc/terminal_ingest`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ p_key: key, p_items: items }),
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
  endpoint: 'POST /api/terminal',
  auth: 'Authorization: Bearer zt_… (or X-Terminal-Key: zt_…)',
  body: `One transaction, an array or { "transactions": [...] } — up to ${MAX_ITEMS} per request.`,
  fields: {
    id: 'payment id (RRN / receipt no.) — the same id is saved only once',
    amount: 'sum in UZS; a negative sum is money out',
    time: 'ISO time of the payment (default: now)',
    kind: 'uzcard | humo | click | payme | other (default: the source setting)',
    type: 'payment (money in, default) | refund (money out)',
    card: 'masked card number, e.g. 8600 **** **** 1234',
    description: 'free text, up to 300 characters',
  },
  example: { id: 'RRN412233', amount: 150000, time: '2026-12-15T10:42:00+05:00', kind: 'uzcard' },
}

const env = (): Env => (typeof process === 'undefined' ? {} : process.env)

export function GET(): Response {
  return json(200, USAGE)
}

export function POST(request: Request): Promise<Response> {
  return handleTerminal(request, env(), (input, init) => fetch(input, init))
}
