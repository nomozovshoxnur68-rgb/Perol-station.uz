/**
 * Fayl ombori — UzCloud S3 (Vercel funksiyasi): POST /api/fayl?task=tick | open | check
 *
 *   tick  — bazaning o'zi chaqiradi (X-Fayl-Secret): navbatdagi fayllarni UzCloud'ga ko'chiradi,
 *           qayta o'qib solishtiradi va muddati kelgan o'chirilganlarni tozalaydi.
 *   open  — tizimga kirgan odam: ruxsatni baza tekshiradi, javobda 5 daqiqalik havola.
 *   check — admin: ulanish, yozish-o'qish, ombor yopiqligi va CORS tekshiriladi.
 *
 * Vercel → Settings → Environment Variables (qiymatlar faqat shu yerda, brauzerga chiqmaydi):
 *   S3_BUCKET, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY  — majburiy
 *   S3_ENDPOINT (standart https://s3.uzcstorage.uz), S3_REGION (standart "default") — ixtiyoriy
 *
 * Baza qismi: supabase/migrations/20270108120000_fayl_ombori.sql
 */
import { createHash, createHmac } from 'node:crypto'

type Env = Record<string, string | undefined>
type Fetch = (input: string, init: RequestInit) => Promise<Response>

export interface FaylDeps {
  fetch: Fetch
  sleep: (ms: number) => Promise<void>
  now: () => number
}

export type FaylErrorCode =
  | 'NOT_CONFIGURED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'TASK_INVALID'
  | 'BODY_INVALID'
  | 'NOT_FOUND'
  | 'UPSTREAM'
  | S3ErrorCode

/** S3 xatolari: admin sahifasida har birining tushuntirishi bor */
export type S3ErrorCode =
  | 'S3_NOT_CONFIGURED' // Vercel'da kalitlar yo'q
  | 'S3_AUTH' // kalit noto'g'ri
  | 'S3_DENIED' // kalitning shu bucket'ga huquqi yo'q
  | 'S3_BUCKET' // bunday bucket yo'q
  | 'S3_UNREACHABLE' // UzCloud javob bermadi
  | 'S3_QUOTA' // joy tugagan
  | 'S3_MISMATCH' // yozilgan fayl asliga teng emas
  | 'S3_PUBLIC' // bucket hammaga ochiq
  | 'S3_CORS' // brauzer faylni o'qiy olmaydi
  | 'S3_FAILED'

const STATUS: Partial<Record<FaylErrorCode, number>> = {
  NOT_CONFIGURED: 500,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  TASK_INVALID: 400,
  BODY_INVALID: 400,
  NOT_FOUND: 404,
  S3_NOT_CONFIGURED: 503,
}

/** Havola necha soniya ishlaydi (brauzer uni darhol ishlatadi) */
export const LINK_SECONDS = 300
const SECRET_PATTERN = /^[0-9a-f]{64}$/
const UUID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const KINDS = ['document', 'expense', 'terminal']
/** Bitta ishga tushishda: Vercel chegarasi 60 soniya, shuning uchun yangi fayl 40 dan keyin olinmaydi */
const TICK_BUDGET_MS = 40_000
const S3_TIMEOUT_MS = 15_000
const RETRY_WAITS_MS = [500, 2000]
/** Kalit yoki ombor muammosi hamma faylga tegishli — qolganlariga urinish behuda */
const FATAL: readonly string[] = ['S3_AUTH', 'S3_DENIED', 'S3_BUCKET', 'S3_QUOTA', 'S3_UNREACHABLE']

class FaylError extends Error {
  readonly code: FaylErrorCode
  /** UzCloud'ning o'z kodi, masalan "PUT 400 InvalidArgument" (kalitsiz) — sababini topish uchun */
  readonly detail: string | undefined
  constructor(code: FaylErrorCode, detail?: string) {
    super(code)
    this.code = code
    this.detail = detail
  }
}

export function configFrom(env: Env): { url: string; key: string } | null {
  // Sayt o'zi ishlatadigan VITE_ sozlamalari birinchi: Vercel'da eski SUPABASE_URL boshqa
  // manzilni ko'rsatib qolgan va server funksiyalari bazaga ulana olmagan (2026-12-13)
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

// ─── S3 (AWS Signature V4) ──────────────────────────────────────────────────

export interface S3Config {
  endpoint: string
  region: string
  bucket: string
  accessKeyId: string
  secretAccessKey: string
}

export function s3From(env: Env): S3Config | null {
  const bucket = (env.S3_BUCKET ?? '').trim()
  const accessKeyId = (env.S3_ACCESS_KEY_ID ?? '').trim()
  const secretAccessKey = (env.S3_SECRET_ACCESS_KEY ?? '').trim()
  if (!/^[A-Za-z0-9][A-Za-z0-9._:-]{1,99}$/.test(bucket) || !accessKeyId || !secretAccessKey) {
    return null
  }
  try {
    const url = new URL((env.S3_ENDPOINT || 'https://s3.uzcstorage.uz').trim())
    if (url.protocol !== 'https:' && url.hostname !== '127.0.0.1') return null
    return {
      endpoint: url.origin,
      region: (env.S3_REGION || 'default').trim(),
      bucket,
      accessKeyId,
      secretAccessKey,
    }
  } catch {
    return null
  }
}

const sha256 = (value: string | Uint8Array) => createHash('sha256').update(value).digest('hex')
const hmac = (key: string | Buffer, value: string) =>
  createHmac('sha256', key).update(value).digest()
/** AWS qoidasi: harf, raqam va -._~ dan boshqa hammasi %XX */
const encode = (value: string) =>
  encodeURIComponent(value).replace(
    /[!'()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  )

/**
 * Vaqtinchalik havola: kim, nima va qachongacha — imzolangan; maxfiy kalitning o'zi havolada yo'q.
 * Serverning o'zi ham shu havolalar bilan ishlaydi — imzo kodi bitta joyda.
 */
export function presign(
  s3: Pick<S3Config, 'region' | 'accessKeyId' | 'secretAccessKey'>,
  method: 'GET' | 'PUT' | 'DELETE',
  target: string,
  now: number,
  seconds: number,
): string {
  const url = new URL(target)
  const stamp = new Date(now).toISOString().replace(/[-:]|\.\d{3}/g, '')
  const scope = `${stamp.slice(0, 8)}/${s3.region}/s3/aws4_request`
  const query = [
    ...url.searchParams,
    ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
    ['X-Amz-Credential', `${s3.accessKeyId}/${scope}`],
    ['X-Amz-Date', stamp],
    ['X-Amz-Expires', String(seconds)],
    ['X-Amz-SignedHeaders', 'host'],
  ]
    .map(([name = '', value = '']) => `${encode(name)}=${encode(value)}`)
    .sort()
    .join('&')
  const request = [
    method,
    url.pathname,
    query,
    `host:${url.host}`,
    '',
    'host',
    'UNSIGNED-PAYLOAD',
  ].join('\n')
  const text = ['AWS4-HMAC-SHA256', stamp, scope, sha256(request)].join('\n')
  const signingKey = scope
    .split('/')
    .reduce<string | Buffer>((key, part) => hmac(key, part), `AWS4${s3.secretAccessKey}`)
  const signature = createHmac('sha256', signingKey).update(text).digest('hex')
  return `${url.origin}${url.pathname}?${query}&X-Amz-Signature=${signature}`
}

const bucketUrl = (s3: S3Config) => `${s3.endpoint}/${encode(s3.bucket)}`
const objectUrl = (s3: S3Config, key: string) =>
  `${bucketUrl(s3)}/${key.split('/').map(encode).join('/')}`

const s3CodeOf = (body: string) => /<Code>([A-Za-z0-9]+)<\/Code>/.exec(body)?.[1] ?? ''

function s3ErrorFrom(status: number, code: string): S3ErrorCode {
  // InvalidArgument: Access Key maydonida "/" bor — odatda o'rniga Secret Key qo'yilgan bo'ladi
  if (/^(InvalidAccessKeyId|SignatureDoesNotMatch|InvalidToken|InvalidArgument)$/.test(code)) {
    return 'S3_AUTH'
  }
  if (code === 'NoSuchBucket') return 'S3_BUCKET'
  if (/Quota|EntityTooLarge|InsufficientStorage/i.test(code) || status === 507) return 'S3_QUOTA'
  if (status === 401 || status === 403) return 'S3_DENIED'
  return 'S3_FAILED'
}

/** Bitta S3 amali: tarmoq uzilsa yoki server 5xx bersa — yana 2 marta uriniladi */
async function s3Call(
  deps: FaylDeps,
  s3: S3Config,
  method: 'GET' | 'PUT' | 'DELETE',
  target: string,
  init: { body?: Uint8Array<ArrayBuffer>; headers?: Record<string, string> } = {},
): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    let failure: S3ErrorCode
    let detail = method as string
    try {
      const response = await deps.fetch(presign(s3, method, target, deps.now(), LINK_SECONDS), {
        method,
        ...init,
        redirect: 'error',
        signal: AbortSignal.timeout(S3_TIMEOUT_MS),
      })
      // O'chirilayotgan fayl allaqachon yo'q bo'lsa — maqsadga erishilgan
      if (response.ok || (method === 'DELETE' && response.status === 404)) return response
      const code = s3CodeOf(await response.text())
      detail = `${method} ${response.status} ${code}`.trim()
      failure = s3ErrorFrom(response.status, code)
      if (response.status < 500) throw new FaylError(failure, detail)
    } catch (error) {
      if (error instanceof FaylError) throw error
      failure = 'S3_UNREACHABLE'
    }
    const wait = RETRY_WAITS_MS[attempt]
    if (wait === undefined) throw new FaylError(failure, detail)
    await deps.sleep(wait)
  }
}

/** Yozadi va qayta o'qib, bitma-bit tengligini tekshiradi */
async function putVerified(
  deps: FaylDeps,
  s3: S3Config,
  key: string,
  body: Uint8Array<ArrayBuffer>,
  mime: string,
): Promise<void> {
  const url = objectUrl(s3, key)
  await s3Call(deps, s3, 'PUT', url, { body, headers: { 'Content-Type': mime } })
  const stored = new Uint8Array(await (await s3Call(deps, s3, 'GET', url)).arrayBuffer())
  if (sha256(stored) !== sha256(body)) throw new FaylError('S3_MISMATCH')
}

// ─── So'rovni qabul qilish ──────────────────────────────────────────────────

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}
const fail = (code: FaylErrorCode, detail?: string) =>
  json(STATUS[code] ?? 502, { ok: false, error: code, detail })
const codeOf = (error: unknown): FaylErrorCode =>
  error instanceof FaylError ? error.code : 'UPSTREAM'

type Rpc = <T>(name: string, args: Record<string, unknown>) => Promise<T>

export async function handleFayl(request: Request, env: Env, deps: FaylDeps): Promise<Response> {
  const config = configFrom(env)
  if (!config) return fail('NOT_CONFIGURED')
  const task = new URL(request.url).searchParams.get('task') ?? ''
  if (!['tick', 'open', 'check'].includes(task)) return fail('TASK_INVALID')

  // tick — faqat baza (maxfiy kalit), qolganlari — faqat tizimga kirgan odam (token)
  const secret = (request.headers.get('x-fayl-secret') ?? '').trim()
  const token = /^Bearer\s+(\S+)\s*$/i.exec(request.headers.get('authorization') ?? '')?.[1] ?? ''
  if (task === 'tick') {
    if (!SECRET_PATTERN.test(secret)) return fail('UNAUTHORIZED')
  } else if (token === config.key || token.length < 20 || token.length > 4000) {
    return fail('UNAUTHORIZED')
  }

  const s3 = s3From(env)
  if (!s3) return fail('S3_NOT_CONFIGURED')

  const headers: Record<string, string> = {
    apikey: config.key,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
  if (task !== 'tick') headers.Authorization = `Bearer ${token}`
  else if (config.key.startsWith('eyJ')) headers.Authorization = `Bearer ${config.key}`

  const rpc: Rpc = async <T>(name: string, args: Record<string, unknown>) => {
    let upstream: Response
    try {
      upstream = await deps.fetch(`${config.url}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(args),
      })
    } catch {
      throw new FaylError('UPSTREAM')
    }
    const raw = await upstream.text()
    if (!upstream.ok) {
      if (/\bDOCUMENT_NOT_FOUND\b/.test(raw)) throw new FaylError('NOT_FOUND')
      if (upstream.status === 401) throw new FaylError('UNAUTHORIZED')
      if (/\bFORBIDDEN\b/.test(raw) || upstream.status === 403) throw new FaylError('FORBIDDEN')
      throw new FaylError('UPSTREAM')
    }
    // "returns void" funksiyalar bo'sh javob qaytaradi
    return (raw === '' ? null : JSON.parse(raw)) as T
  }

  try {
    if (task === 'tick') return json(200, await tick(rpc, deps, s3, secret))
    if (task === 'open') return await open(request, rpc, deps, s3)
    return await check(rpc, deps, s3)
  } catch (error) {
    return fail(codeOf(error), error instanceof FaylError ? error.detail : undefined)
  }
}

interface NextFile {
  key: string
  mime: string
  sha256: string
  data: string
}

async function tick(rpc: Rpc, deps: FaylDeps, s3: S3Config, secret: string) {
  const started = deps.now()
  const inTime = () => deps.now() - started < TICK_BUDGET_MS
  const result = { ok: true, copied: 0, failed: 0, deleted: 0, error: null as string | null }

  const trash = await rpc<string[]>('file_trash_next', { p_secret: secret })
  while (inTime()) {
    const file = await rpc<NextFile | null>('file_copy_next', { p_secret: secret })
    if (!file) break
    try {
      const bytes = new Uint8Array(Buffer.from(file.data, 'base64'))
      // Bazadan yo'lda buzilib kelgan bo'lsa — UzCloud'ga yozilmaydi
      if (sha256(bytes) !== file.sha256) throw new FaylError('S3_MISMATCH')
      await putVerified(deps, s3, file.key, bytes, file.mime)
      // false — fayl shu orada almashtirilgan: yangisi navbatda, bunisi savatda
      const done = await rpc<boolean>('file_copy_done', {
        p_secret: secret,
        p_key: file.key,
        p_sha256: file.sha256,
      })
      if (done) result.copied += 1
    } catch (error) {
      result.failed += 1
      result.error = codeOf(error)
      await rpc('file_copy_failed', { p_secret: secret, p_key: file.key, p_error: result.error })
      if (FATAL.includes(result.error)) return result
    }
  }

  for (const key of trash) {
    if (!inTime()) break
    try {
      await s3Call(deps, s3, 'DELETE', objectUrl(s3, key))
      await rpc('file_trash_done', { p_secret: secret, p_key: key })
      result.deleted += 1
    } catch (error) {
      // Keyingi safar yana uriniladi: kalit savatda qoladi
      result.error = codeOf(error)
      break
    }
  }
  return result
}

async function open(request: Request, rpc: Rpc, deps: FaylDeps, s3: S3Config): Promise<Response> {
  let body: { kind?: unknown; id?: unknown } | null
  try {
    body = (await request.json()) as typeof body
  } catch {
    return fail('BODY_INVALID')
  }
  const kind = body?.kind
  const id = body?.id
  if (typeof kind !== 'string' || !KINDS.includes(kind)) return fail('BODY_INVALID')
  if (typeof id !== 'string' || !UUID_PATTERN.test(id)) return fail('BODY_INVALID')

  const file = await rpc<{ key: string; name: string | null; mime: string; size: number } | null>(
    'file_open',
    { p_kind: kind, p_ref: id },
  )
  // Hali ko'chirilmagan — sayt uni bazadan ochadi
  if (!file) return json(200, { ok: true, file: null })
  return json(200, {
    ok: true,
    file: {
      url: presign(s3, 'GET', objectUrl(s3, file.key), deps.now(), LINK_SECONDS),
      name: file.name,
      mime: file.mime,
      size: file.size,
    },
  })
}

const CHECK_KEY = 'tekshiruv/ulanish.txt'

/** Ulanishni boshidan oxirigacha sinaydi: yozish, o'qish, yopiqlik, CORS, o'chirish */
async function check(rpc: Rpc, deps: FaylDeps, s3: S3Config): Promise<Response> {
  // Admin ekanini baza tekshiradi (boshqalarga FORBIDDEN)
  const status = await rpc<{ site_url: string }>('file_store_status', {})
  const url = objectUrl(s3, CHECK_KEY)
  await putVerified(deps, s3, CHECK_KEY, new TextEncoder().encode('zapravka'), 'text/plain')
  try {
    await ensurePrivate(deps, [url, bucketUrl(s3)])
    await ensureCors(deps, s3, url, status.site_url)
  } finally {
    await s3Call(deps, s3, 'DELETE', url).catch(() => null)
  }
  return json(200, { ok: true })
}

/** Imzosiz so'rovga javob kelsa — bucket hammaga ochiq: bunday omborga hujjat qo'yilmaydi */
async function ensurePrivate(deps: FaylDeps, urls: string[]): Promise<void> {
  for (const url of urls) {
    let response: Response
    try {
      response = await deps.fetch(url, {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(S3_TIMEOUT_MS),
      })
    } catch {
      throw new FaylError('S3_UNREACHABLE')
    }
    await response.body?.cancel()
    if (response.ok) throw new FaylError('S3_PUBLIC')
  }
}

/** Brauzer faylni faqat shu saytdan o'qiy oladigan qoida. Bor bo'lsa — tegilmaydi */
async function ensureCors(deps: FaylDeps, s3: S3Config, url: string, site: string) {
  const allowed = async () => {
    const response = await s3Call(deps, s3, 'GET', url, { headers: { Origin: site } })
    await response.body?.cancel()
    const origin = response.headers.get('access-control-allow-origin')
    return origin === '*' || origin === site
  }
  if (await allowed()) return
  const rules = new TextEncoder().encode(
    '<CORSConfiguration xmlns="http://s3.amazonaws.com/doc/2006-03-01/"><CORSRule>' +
      `<AllowedOrigin>${site}</AllowedOrigin><AllowedMethod>GET</AllowedMethod>` +
      '<AllowedHeader>*</AllowedHeader><MaxAgeSeconds>3600</MaxAgeSeconds>' +
      '</CORSRule></CORSConfiguration>',
  )
  try {
    await s3Call(deps, s3, 'PUT', `${bucketUrl(s3)}?cors=`, {
      body: rules,
      headers: {
        'Content-Type': 'application/xml',
        'Content-MD5': createHash('md5').update(rules).digest('base64'),
      },
    })
  } catch {
    throw new FaylError('S3_CORS')
  }
  // Yangi qoida bir zumda kuchga kirmasligi mumkin
  for (const wait of RETRY_WAITS_MS) {
    if (await allowed()) return
    await deps.sleep(wait)
  }
  if (!(await allowed())) throw new FaylError('S3_CORS')
}

export function GET(): Response {
  return json(200, {
    ok: true,
    endpoint: 'POST /api/fayl?task=tick | open | check',
    auth: 'X-Fayl-Secret (the database scheduler) or Authorization: Bearer <signed-in user token>',
  })
}

export function POST(request: Request): Promise<Response> {
  return handleFayl(request, typeof process === 'undefined' ? {} : process.env, {
    fetch: (input, init) => fetch(input, init),
    sleep: (ms) => new Promise((done) => setTimeout(done, ms)),
    now: () => Date.now(),
  })
}
