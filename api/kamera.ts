/**
 * Kameralar uchun kirish nuqtasi (Vercel funksiyasi): POST /api/kamera
 *
 * Har bir kamera oʻz kaliti bilan kirgan mashina haqida xabar yuboradi. Kalitni admin
 * Kamera sahifasidagi "Kameralar" oynasida yaratadi.
 *
 *   1) Kamera raqamni oʻzi oʻqiydi (ANPR kamera):
 *        POST /api/kamera   Authorization: Bearer kz_…   Content-Type: application/json
 *        { "plate": "01A123BC", "time": "2026-12-15T10:42:00+05:00", "confidence": 97, "id": "evt-77" }
 *      (bitta yozuv, roʻyxat yoki { "events": [...] } — bir martada 50 tagacha)
 *
 *   2) Kamera faqat rasm yuboradi — raqamni AI oʻqiydi (ChatGPT, zaxirada Claude Haiku 5.5):
 *        Content-Type: image/jpeg   (tanada rasmning oʻzi)
 *      yoki JSON: { "image": "<base64>", "media_type": "image/jpeg", "time": "...", "id": "..." }
 *
 *   2b) IP kamera (Hikvision va shu formatdagilar) HTTP Listening orqali oʻzi yuboradi. Bunday
 *      kamerada sarlavha yozib boʻlmaydi, shuning uchun kalit manzilda turadi:
 *        POST /api/kamera?key=kz_…   Content-Type: multipart/form-data (anpr.xml + rasmlar) yoki XML
 *      Raqamni kamera oʻqigan boʻlsa — shu yoziladi; faqat rasm kelsa — AI oʻqiydi; boshqa hodisa
 *      (harakat, "tirikman") — kamera ishlayapti, degan belgi.
 *
 *   2c) { "ping": true } — kamera ishlayapti (AI chaqirilmaydi). Telefon-kamera shu bilan ulanadi.
 *   2d) ?test=1 — sinov: kalit va rasm tekshiriladi, raqam oʻqiladi, lekin bazaga yozilmaydi.
 *
 *   3) Kamera ish joyiga biriktirilgan boʻlsa (Smenalar → Ish jurnali), oʻsha rasmning oʻzidan AI
 *      xodim nima ish qilayotganini ham yozadi. Necha daqiqada bir marta — kamera sozlamasida; navbatda
 *      odam boʻlmasa soʻralmaydi. Yuz tanilmaydi: kim ekanini baza smena jadvalidan oladi.
 *
 * Rasmni oʻqish uchun Vercel sozlamasida OPENAI_API_KEY (ChatGPT) yoki ANTHROPIC_API_KEY (Claude)
 * boʻlishi kerak (VITE_ siz — brauzerga chiqmaydi). Ikkalasi boʻlsa — ChatGPT asosiy, Claude zaxira.
 * Rasm bazada saqlanmaydi: faqat raqam yoki ish turi, vaqt va ishonch darajasi.
 * Kalit AI'ga uzatishdan OLDIN tekshiriladi — begona odam pullik soʻrov yubora olmaydi.
 */

import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'

/** Vercel funksiyasi tanasi 4.5 MB dan oshmaydi */
export const MAX_BODY_BYTES = 4_400_000
const MAX_EVENTS = 50
const KEY_PATTERN = /^kz_[0-9a-f]{64}$/
/** Raqam oʻqish — arzon va tez model (foydalanuvchi tanlovi) */
export const PLATE_MODEL = 'claude-haiku-5-5'

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const
type ImageType = (typeof IMAGE_TYPES)[number]

type Env = Record<string, string | undefined>
type Fetch = (input: string, init: RequestInit) => Promise<Response>

export interface PlateResult {
  plate: string | null
  confidence: number
  vehicleType: 'car' | 'truck' | 'bus' | 'van' | 'moto' | 'other'
  model: string
}
export type PlateReader = (image: { data: string; mediaType: ImageType }) => Promise<PlateResult>

/** Kamera qaraydigan ish joyi (data.cameras.watch_post) */
export type Post = 'cashbox' | 'pumps' | 'yard' | 'gate' | 'office' | 'other'
/** Bazadagi work_logs.activity bilan bir xil */
export const ACTIVITIES = [
  'serving',
  'cash',
  'cleaning',
  'unloading',
  'repair',
  'waiting',
  'phone',
  'absent',
  'other',
] as const
export interface WorkResult {
  activity: (typeof ACTIVITIES)[number]
  /** Rasmdagi xodimlar soni (mijozlar emas) */
  people: number
  confidence: number
  noteUz: string
  noteRu: string
  model: string
}
export type WorkReader = (
  image: { data: string; mediaType: ImageType },
  post: Post,
) => Promise<WorkResult>

export type CameraErrorCode =
  | 'NOT_CONFIGURED'
  | 'AI_NOT_CONFIGURED'
  | 'KEY_MISSING'
  | 'CAMERA_KEY_INVALID'
  | 'CAMERA_INACTIVE'
  | 'BODY_TOO_LARGE'
  | 'BODY_INVALID'
  | 'IMAGE_INVALID'
  | 'EVENTS_EMPTY'
  | 'TOO_MANY_EVENTS'
  | 'EVENT_INVALID'
  | 'AI_ERROR'
  | 'UPSTREAM'

const STATUS: Record<CameraErrorCode, number> = {
  NOT_CONFIGURED: 500,
  AI_NOT_CONFIGURED: 501,
  KEY_MISSING: 401,
  CAMERA_KEY_INVALID: 401,
  CAMERA_INACTIVE: 403,
  BODY_TOO_LARGE: 413,
  BODY_INVALID: 400,
  IMAGE_INVALID: 400,
  EVENTS_EMPTY: 400,
  TOO_MANY_EVENTS: 400,
  EVENT_INVALID: 400,
  AI_ERROR: 502,
  UPSTREAM: 502,
}

const MESSAGES: Record<CameraErrorCode, string> = {
  NOT_CONFIGURED: 'Server is not configured (VITE_SUPABASE_URL / VITE_SUPABASE_PUBLISHABLE_KEY).',
  AI_NOT_CONFIGURED:
    'Plate reading from images needs OPENAI_API_KEY or ANTHROPIC_API_KEY in the Vercel settings. Send "plate" text instead.',
  KEY_MISSING:
    'Send the camera key: "Authorization: Bearer kz_…", "X-Kamera-Key: kz_…" or "?key=kz_…" in the address.',
  CAMERA_KEY_INVALID: 'Unknown or revoked camera key.',
  CAMERA_INACTIVE: 'This camera is switched off in the panel.',
  BODY_TOO_LARGE: `Body is larger than ${MAX_BODY_BYTES} bytes.`,
  BODY_INVALID:
    'Body must be JSON (event, array, { "events": [...] } or { "image": "<base64>" }), an image, or a camera event (XML / multipart).',
  IMAGE_INVALID: 'Image must be JPEG, PNG or WebP.',
  EVENTS_EMPTY: 'No events in the body.',
  TOO_MANY_EVENTS: `At most ${MAX_EVENTS} events per request.`,
  EVENT_INVALID: 'An event is invalid (see "index"; counting from 1).',
  AI_ERROR: 'Plate reading service is not available right now. Retry later.',
  UPSTREAM: 'Database is not reachable right now. Retry later.',
}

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

/** "Authorization: Basic …" ichidagi parol (kamerada login-parol maydoni boʻlsa, kalit parolga yoziladi) */
function basicPassword(header: string): string | undefined {
  const encoded = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(header)?.[1]
  if (!encoded) return undefined
  try {
    return atob(encoded).split(':').slice(1).join(':')
  } catch {
    return undefined
  }
}

/** Kalit: sarlavhada, login-parolda yoki (sarlavha yoza olmaydigan IP kamerada) manzilda */
export function keyFrom(headers: Headers, url?: string): string | null {
  const auth = headers.get('authorization') ?? ''
  const bearer = /^Bearer\s+(\S+)\s*$/i.exec(auth)?.[1]
  const inAddress = url ? new URL(url).searchParams.get('key') : null
  const value = (
    bearer ??
    headers.get('x-kamera-key') ??
    inAddress ??
    basicPassword(auth) ??
    ''
  ).trim()
  return value === '' ? null : value
}

/** "01 a 123 bc" → "01A123BC"; yaroqsiz boʻlsa null */
export function normalizePlate(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const plate = value.toUpperCase().replace(/[^0-9A-ZА-ЯЁ]/g, '')
  return /^[0-9A-ZА-ЯЁ]{2,15}$/.test(plate) ? plate : null
}

export function errorFromDatabase(text: string): { code: CameraErrorCode; index?: number } {
  const match =
    /\b(CAMERA_KEY_INVALID|CAMERA_INACTIVE|EVENTS_EMPTY|TOO_MANY_EVENTS|EVENT_INVALID)\b(?:\s+(\d+))?/.exec(
      text,
    )
  if (!match) return { code: 'UPSTREAM' }
  const code = match[1] as CameraErrorCode
  return match[2] && code === 'EVENT_INVALID' ? { code, index: Number(match[2]) } : { code }
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

function fail(code: CameraErrorCode, extra: Record<string, unknown> = {}): Response {
  return json(STATUS[code], { ok: false, error: code, message: MESSAGES[code], ...extra })
}

async function readBytes(request: Request): Promise<Uint8Array | null> {
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return null
  if (!request.body) return new Uint8Array()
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
  return all
}

function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') return Buffer.from(bytes).toString('base64')
  let binary = ''
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  }
  return btoa(binary)
}

/** Rasmning birinchi baytlaridan turini aniqlaydi */
export function sniffImage(bytes: Uint8Array): ImageType | null {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg'
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)
    return 'image/png'
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp'
  }
  return null
}

const PlateSchema = z.object({
  plate: z.string().nullable(),
  confidence: z.number(),
  vehicle_type: z.enum(['car', 'truck', 'bus', 'van', 'moto', 'other']),
})

const PLATE_PROMPT = `You read vehicle licence plates at a fuel station in Uzbekistan from a camera snapshot.
Look at the main vehicle closest to the camera. Uzbek plates look like "01 A 123 BC" (private) or
"01 123 ABC" (company): a 2-digit region code, then letters and digits.
Return the plate as uppercase Latin letters and digits only, without spaces or the flag/UZ mark.
If no plate is visible or you cannot read every character with reasonable certainty, return null for plate.
confidence is your certainty from 0 to 100 that every character is right.`

/** Claude bilan raqam oʻqiydigan funksiya (ANTHROPIC_API_KEY boʻlsa) */
export function claudePlateReader(apiKey: string): PlateReader {
  const client = new Anthropic({ apiKey, timeout: 25_000, maxRetries: 1 })
  return async ({ data, mediaType }) => {
    const response = await client.messages.parse({
      model: PLATE_MODEL,
      max_tokens: 2048,
      system: PLATE_PROMPT,
      output_config: { effort: 'low', format: zodOutputFormat(PlateSchema) },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data } },
            { type: 'text', text: 'Read the licence plate of the main vehicle.' },
          ],
        },
      ],
    })
    const output = response.stop_reason === 'refusal' ? null : response.parsed_output
    return {
      plate: output ? normalizePlate(output.plate) : null,
      confidence: output ? Math.max(0, Math.min(100, Math.round(output.confidence))) : 0,
      vehicleType: output?.vehicle_type ?? 'other',
      model: response.model,
    }
  }
}

const WorkSchema = z.object({
  activity: z.enum(ACTIVITIES),
  people: z.number(),
  confidence: z.number(),
  note_uz: z.string(),
  note_ru: z.string(),
})

const POSTS: Record<Post, string> = {
  cashbox: 'the cash desk',
  pumps: 'the fuel pumps',
  yard: 'the yard of the station',
  gate: 'the entrance gate',
  office: 'the office',
  other: 'a workplace of the station',
}

const WORK_PROMPT = `You keep a work journal at a fuel station in Uzbekistan from camera snapshots of a workplace.
Record only the work that is visibly going on. Count station workers only (behind the counter, in work clothes,
operating equipment), not customers.

activity:
- serving: refuelling a car or helping a customer
- cash: working at the till, terminal or with papers
- cleaning: sweeping, washing, tidying
- unloading: accepting fuel or goods
- repair: repairing or checking equipment
- waiting: a worker is at the workplace, no customer, ready to work (this is normal)
- phone: the only worker is clearly using a phone for something other than work
- absent: the workplace is clearly visible and no worker is there
- other: something else; say what in the note

people: how many workers are visible.
confidence: 0–100, your certainty about the activity. If the picture is dark, blurred, blocked or shows another
place, give a confidence below 40. When two activities fit, choose the one that speaks for the worker.
note_uz (Uzbek, Latin script) and note_ru (Russian): one short sentence with the facts of the work.
Never identify a person, never describe face, age, gender, nationality, clothes, body, health or mood,
never read licence plates, documents or screens, and never judge or suggest a punishment.`

/** Claude bilan ish joyini kuzatadigan funksiya (ANTHROPIC_API_KEY boʻlsa) */
export function claudeWorkReader(apiKey: string): WorkReader {
  const client = new Anthropic({ apiKey, timeout: 25_000, maxRetries: 1 })
  return async ({ data, mediaType }, post) => {
    const response = await client.messages.parse({
      model: PLATE_MODEL,
      max_tokens: 2048,
      system: WORK_PROMPT,
      output_config: { effort: 'low', format: zodOutputFormat(WorkSchema) },
      messages: [
        {
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data } },
            { type: 'text', text: `This camera watches ${POSTS[post]}. What work is going on?` },
          ],
        },
      ],
    })
    const output = response.stop_reason === 'refusal' ? null : response.parsed_output
    return {
      activity: output?.activity ?? 'other',
      people: output ? Math.max(0, Math.min(100, Math.round(output.people))) : 0,
      confidence: output ? Math.max(0, Math.min(100, Math.round(output.confidence))) : 0,
      noteUz: (output?.note_uz ?? '').trim().slice(0, 300),
      noteRu: (output?.note_ru ?? '').trim().slice(0, 300),
      model: response.model,
    }
  }
}

// ─── ChatGPT (OpenAI) bilan oʻqish — OPENAI_API_KEY boʻlsa asosiy, Claude zaxirada ────────────

/** Rasm oʻqish — tez va arzon model (Vercel'da OPENAI_FAST_MODEL bilan almashtirsa boʻladi) */
export const OPENAI_FAST_MODEL = 'gpt-6-luna'

/** OpenAI "strict" JSON sxemasi: har bir obyektda hamma maydon majburiy, ortiqchasi yoʻq */
function strictSchema(schema: z.ZodType): Record<string, unknown> {
  const fix = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(fix)
    if (!node || typeof node !== 'object') return node
    const out: Record<string, unknown> = {}
    for (const [key, value] of Object.entries(node)) if (key !== '$schema') out[key] = fix(value)
    if (out.type === 'object' && out.properties && typeof out.properties === 'object') {
      out.required = Object.keys(out.properties)
      out.additionalProperties = false
    }
    return out
  }
  return fix(z.toJSONSchema(schema)) as Record<string, unknown>
}

/** Bitta rasm + savol → sxema boʻyicha javob; rad etsa yoki tushunarsiz boʻlsa null */
async function openaiVision<T>(
  options: { apiKey: string; model: string; doFetch: Fetch },
  ask: { system: string; text: string; name: string; schema: z.ZodType<T> },
  image: { data: string; mediaType: ImageType },
): Promise<T | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 25_000)
  let response: Response
  try {
    response = await options.doFetch('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { Authorization: `Bearer ${options.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: options.model,
        instructions: ask.system,
        input: [
          {
            role: 'user',
            content: [
              {
                type: 'input_image',
                image_url: `data:${image.mediaType};base64,${image.data}`,
                detail: 'high',
              },
              { type: 'input_text', text: ask.text },
            ],
          },
        ],
        max_output_tokens: 2048,
        store: false,
        reasoning: { effort: 'low' },
        text: {
          format: {
            type: 'json_schema',
            name: ask.name,
            schema: strictSchema(ask.schema),
            strict: true,
          },
        },
      }),
      signal: controller.signal,
    })
  } finally {
    clearTimeout(timer)
  }
  if (!response.ok) throw new Error(`OPENAI_${response.status}`)
  const body = (await response.json()) as {
    output?: { type?: string; content?: { type?: string; text?: string }[] }[]
  }
  const text = (body.output ?? [])
    .filter((item) => item.type === 'message')
    .flatMap((item) => item.content ?? [])
    .flatMap((block) => (block.type === 'output_text' && block.text ? [block.text] : []))
    .join('')
  if (!text) return null
  try {
    const checked = ask.schema.safeParse(JSON.parse(text))
    return checked.success ? checked.data : null
  } catch {
    return null
  }
}

export function openaiPlateReader(apiKey: string, model: string, doFetch: Fetch): PlateReader {
  return async (image) => {
    const output = await openaiVision(
      { apiKey, model, doFetch },
      {
        system: PLATE_PROMPT,
        text: 'Read the licence plate of the main vehicle.',
        name: 'plate',
        schema: PlateSchema,
      },
      image,
    )
    return {
      plate: output ? normalizePlate(output.plate) : null,
      confidence: output ? Math.max(0, Math.min(100, Math.round(output.confidence))) : 0,
      vehicleType: output?.vehicle_type ?? 'other',
      model,
    }
  }
}

export function openaiWorkReader(apiKey: string, model: string, doFetch: Fetch): WorkReader {
  return async (image, post) => {
    const output = await openaiVision(
      { apiKey, model, doFetch },
      {
        system: WORK_PROMPT,
        text: `This camera watches ${POSTS[post]}. What work is going on?`,
        name: 'work',
        schema: WorkSchema,
      },
      image,
    )
    return {
      activity: output?.activity ?? 'other',
      people: output ? Math.max(0, Math.min(100, Math.round(output.people))) : 0,
      confidence: output ? Math.max(0, Math.min(100, Math.round(output.confidence))) : 0,
      noteUz: (output?.note_uz ?? '').trim().slice(0, 300),
      noteRu: (output?.note_ru ?? '').trim().slice(0, 300),
      model,
    }
  }
}

/** Birinchisi xato bersa (kalit, pul tugagan, band) — keyingisi oʻqiydi */
export function firstOf<A extends unknown[], R>(
  readers: ((...args: A) => Promise<R>)[],
): ((...args: A) => Promise<R>) | null {
  if (readers.length === 0) return null
  return async (...args) => {
    let failure: unknown = new Error('AI')
    for (const read of readers) {
      try {
        return await read(...args)
      } catch (error) {
        failure = error
      }
    }
    throw failure
  }
}

/** Qaysi AI oʻqiydi: AI_PROVIDER=claude boʻlsa Claude birinchi; aks holda ChatGPT (kaliti boʻlsa) */
export function readersFrom(
  env: Env,
  doFetch: Fetch,
): { readPlate: PlateReader | null; readWork: WorkReader | null } {
  const openKey = (env.OPENAI_API_KEY ?? '').trim()
  const claudeKey = (env.ANTHROPIC_API_KEY ?? '').trim()
  const model = (env.OPENAI_FAST_MODEL ?? '').trim() || OPENAI_FAST_MODEL
  const open = openKey
    ? [
        {
          plate: openaiPlateReader(openKey, model, doFetch),
          work: openaiWorkReader(openKey, model, doFetch),
        },
      ]
    : []
  const claude = claudeKey
    ? [{ plate: claudePlateReader(claudeKey), work: claudeWorkReader(claudeKey) }]
    : []
  const list =
    (env.AI_PROVIDER ?? '').trim().toLowerCase() === 'claude'
      ? [...claude, ...open]
      : [...open, ...claude]
  return {
    readPlate: firstOf(list.map((item) => item.plate)),
    readWork: firstOf(list.map((item) => item.work)),
  }
}

interface ImageInput {
  data: string
  mediaType: ImageType
  time?: unknown
  id?: unknown
}

// ─── IP kamera hodisasi (XML / multipart) ────────────────────────────────────────────────────

interface Part {
  name: string
  type: string
  bytes: Uint8Array
}

function findBytes(bytes: Uint8Array, needle: Uint8Array, from: number): number {
  outer: for (let index = from; index <= bytes.length - needle.length; index += 1) {
    for (let offset = 0; offset < needle.length; offset += 1) {
      if (bytes[index + offset] !== needle[offset]) continue outer
    }
    return index
  }
  return -1
}

/** multipart/form-data qismlari. Kameralar standartni aniq bajarmaydi — shuning uchun oʻzimiz ajratamiz */
export function multipartParts(bytes: Uint8Array, contentType: string): Part[] {
  const boundary = /boundary="?([^";]+)"?/i.exec(contentType)?.[1]?.trim()
  if (!boundary) return []
  const encoder = new TextEncoder()
  const decoder = new TextDecoder()
  const mark = encoder.encode(`--${boundary}`)
  const headEnd = encoder.encode('\r\n\r\n')
  const parts: Part[] = []
  let at = findBytes(bytes, mark, 0)
  while (at >= 0 && parts.length < 20) {
    const start = at + mark.length
    const head = findBytes(bytes, headEnd, start)
    const next = findBytes(bytes, mark, start)
    if (head < 0 || next < 0 || head > next) break
    const headers = decoder.decode(bytes.subarray(start, head))
    parts.push({
      name: (/name="?([^";\r\n]+)"?/i.exec(headers)?.[1] ?? '').toLowerCase(),
      type: (/content-type:\s*([^\s;]+)/i.exec(headers)?.[1] ?? '').toLowerCase(),
      // Keyingi chegaradan oldingi \r\n qismga kirmaydi
      bytes: bytes.subarray(head + headEnd.length, Math.max(head + headEnd.length, next - 2)),
    })
    at = next
  }
  return parts
}

/** Kamera soati koʻpincha notoʻgʻri: bir kundan ortiq farq qilsa — kelgan vaqti (hozir) yoziladi */
export function cameraTime(value: string | null, now: number): string | undefined {
  if (!value) return undefined
  const text = value.trim()
  // Soat mintaqasi yozilmagan boʻlsa — Toshkent vaqti
  const at = Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) ? text : `${text}+05:00`)
  if (Number.isNaN(at) || at > now + 5 * 60_000 || at < now - 24 * 3_600_000) return undefined
  return new Date(at).toISOString()
}

/** Kamera oʻqigan raqam (EventNotificationAlert → ANPR); oʻqiy olmagan boʻlsa null */
export function plateFromXml(xml: string, now: number): Record<string, unknown> | null {
  const tag = (name: string) =>
    new RegExp(`<(?:\\w+:)?${name}(?:\\s[^>]*)?>([^<]*)<`, 'i').exec(xml)?.[1]?.trim() || null
  const raw = tag('licensePlate')
  const plate = /^(unknown|no\s*plate|none)$/i.test(raw ?? '') ? null : normalizePlate(raw)
  if (!plate) return null
  const confidence = Number(tag('confidenceLevel') ?? Number.NaN)
  return {
    plate,
    ...(confidence >= 0 && confidence <= 100 ? { confidence } : {}),
    time: cameraTime(tag('dateTime'), now),
    id: tag('UUID')?.slice(0, 80),
  }
}

type Parsed =
  { events: unknown[] } | { image: ImageInput } | { ping: true } | { error: CameraErrorCode }

/** IP kamera yuborgan narsa: raqam bor — yozuv, faqat rasm — AI oʻqiydi, ikkalasi ham yoʻq — "tirikman" */
function parseDevice(xml: string | null, images: Uint8Array[], now: number): Parsed {
  const event = xml ? plateFromXml(xml, now) : null
  if (event) return { events: [event] }
  // Bir nechta rasm boʻlsa (raqam kesmasi va umumiy koʻrinish) — kattasi
  const scene = images
    .filter((item) => sniffImage(item) !== null)
    .sort((a, b) => b.byteLength - a.byteLength)[0]
  if (scene) return { image: { data: toBase64(scene), mediaType: sniffImage(scene)! } }
  return { ping: true }
}

/** Tanadan: tayyor yozuvlar, oʻqilishi kerak boʻlgan rasm yoki "ishlayapman" belgisi */
function parseBody(bytes: Uint8Array, rawType: string, now: number): Parsed {
  const contentType = rawType.toLowerCase()
  const decode = (value: Uint8Array) => new TextDecoder().decode(value)
  if (contentType.startsWith('multipart/')) {
    const parts = multipartParts(bytes, rawType)
    if (parts.length === 0) return { error: 'BODY_INVALID' }
    const xml = parts.find(
      (part) =>
        part.type.includes('xml') ||
        part.name.endsWith('.xml') ||
        /^\s*</.test(decode(part.bytes.subarray(0, 200))),
    )
    return parseDevice(
      xml ? decode(xml.bytes) : null,
      parts.map((part) => part.bytes),
      now,
    )
  }
  if (contentType.includes('xml')) return parseDevice(decode(bytes), [], now)
  if (contentType.startsWith('image/')) {
    const mediaType = sniffImage(bytes)
    return mediaType ? { image: { data: toBase64(bytes), mediaType } } : { error: 'IMAGE_INVALID' }
  }
  let body: unknown
  try {
    body = JSON.parse(new TextDecoder().decode(bytes))
  } catch {
    return { error: 'BODY_INVALID' }
  }
  if (Array.isArray(body)) return { events: body }
  if (!body || typeof body !== 'object') return { error: 'BODY_INVALID' }
  const record = body as Record<string, unknown>
  if (record.ping === true) return { ping: true }
  if (record.events !== undefined) {
    return Array.isArray(record.events) ? { events: record.events } : { error: 'BODY_INVALID' }
  }
  if (typeof record.image === 'string' && record.plate === undefined) {
    const data = record.image.replace(/^data:image\/[a-z]+;base64,/i, '').replace(/\s+/g, '')
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return { error: 'IMAGE_INVALID' }
    let head: Uint8Array
    try {
      head = Uint8Array.from(atob(data.slice(0, 24)), (char) => char.charCodeAt(0))
    } catch {
      return { error: 'IMAGE_INVALID' }
    }
    const mediaType = sniffImage(head)
    if (!mediaType) return { error: 'IMAGE_INVALID' }
    return { image: { data, mediaType, time: record.time, id: record.id } }
  }
  return { events: [body] }
}

export interface CameraDeps {
  fetch: Fetch
  /** null — na OPENAI_API_KEY, na ANTHROPIC_API_KEY yoʻq */
  readPlate: PlateReader | null
  readWork: WorkReader | null
}

/** Baza javobi: bu rasmdan nima soʻralsin (camera_image_plan) */
interface ImagePlan {
  plates: boolean
  work: { post: Post } | null
}

export async function handleCamera(
  request: Request,
  env: Env,
  deps: CameraDeps,
): Promise<Response> {
  const config = configFrom(env)
  if (!config) return fail('NOT_CONFIGURED')

  const key = keyFrom(request.headers, request.url)
  if (key === null) return fail('KEY_MISSING')
  if (!KEY_PATTERN.test(key)) return fail('CAMERA_KEY_INVALID')
  const test = new URL(request.url).searchParams.get('test') === '1'

  const bytes = await readBytes(request)
  if (bytes === null) return fail('BODY_TOO_LARGE')
  const parsed = parseBody(bytes, request.headers.get('content-type') ?? '', Date.now())
  if ('error' in parsed) return fail(parsed.error)

  const headers: Record<string, string> = {
    apikey: config.key,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
  if (config.key.startsWith('eyJ')) headers.Authorization = `Bearer ${config.key}`

  async function rpc(name: string, args: unknown): Promise<Response> {
    let upstream: Response
    try {
      upstream = await deps.fetch(`${config!.url}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(args),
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

  /** Ish joyini kuzatadi va jurnalga yozadi. Xato boʻlsa — null: mashina raqami baribir yoziladi */
  async function watchWork(image: ImageInput, post: Post): Promise<Record<string, unknown> | null> {
    try {
      const work = await deps.readWork!({ data: image.data, mediaType: image.mediaType }, post)
      const saved = await rpc('camera_work_save', {
        p_key: key,
        p_data: {
          activity: work.activity,
          people: work.people,
          confidence: work.confidence,
          note_uz: work.noteUz,
          note_ru: work.noteRu,
          model: work.model,
          time: image.time ?? null,
        },
      })
      return saved.ok ? { ...((await saved.json()) as object), activity: work.activity } : null
    } catch {
      return null
    }
  }

  if ('ping' in parsed && !test) return rpc('camera_ping', { p_key: key })
  if (test) {
    // Sinov: kalit tekshiriladi va raqam oʻqiladi, lekin hech narsa yozilmaydi
    const check = await rpc('camera_key_check', { p_key: key })
    if (!check.ok || !('image' in parsed)) return check
    if (!deps.readPlate) return fail('AI_NOT_CONFIGURED')
    try {
      const { data, mediaType } = parsed.image
      const result = await deps.readPlate({ data, mediaType })
      return json(200, {
        ok: true,
        test: true,
        saved: 0,
        plate: result.plate,
        confidence: result.plate ? result.confidence : null,
      })
    } catch {
      return fail('AI_ERROR')
    }
  }

  let events: unknown[]
  let work: { work?: unknown } = {}
  if ('image' in parsed) {
    const image = parsed.image
    if (!deps.readPlate || !deps.readWork) return fail('AI_NOT_CONFIGURED')
    // Avval kalit va nima kerakligi — keyin pullik oʻqish
    const check = await rpc('camera_image_plan', { p_key: key })
    if (!check.ok) return check
    const plan = (await check.json()) as ImagePlan
    const [result, seen] = await Promise.all([
      plan.plates
        ? deps
            .readPlate({ data: image.data, mediaType: image.mediaType })
            .catch(() => 'error' as const)
        : null,
      plan.work ? watchWork(image, plan.work.post) : null,
    ])
    if (plan.work) work = { work: seen }
    if (result === 'error' || (!plan.plates && plan.work && !seen)) return fail('AI_ERROR', work)
    if (!result) {
      return json(200, {
        ok: true,
        saved: 0,
        plate: null,
        reason: plan.work ? 'WORK_ONLY' : 'NOT_DUE',
        ...work,
      })
    }
    if (!result.plate) {
      return json(200, { ok: true, saved: 0, plate: null, reason: 'NO_PLATE', ...work })
    }
    events = [
      {
        plate: result.plate,
        confidence: result.confidence,
        vehicle_type: result.vehicleType,
        time: image.time,
        id: image.id,
        ai: { model: result.model },
      },
    ]
  } else {
    events = 'events' in parsed ? parsed.events : []
  }
  if (events.length === 0) return fail('EVENTS_EMPTY')
  if (events.length > MAX_EVENTS) return fail('TOO_MANY_EVENTS')

  const response = await rpc('camera_ingest', { p_key: key, p_events: events })
  if (!response.ok || !('image' in parsed)) return response
  const body = (await response.json()) as Record<string, unknown>
  const first = events[0] as { plate: string; confidence: number }
  return json(200, { ...body, plate: first.plate, confidence: first.confidence, ...work })
}

const USAGE = {
  ok: true,
  endpoint: 'POST /api/kamera',
  auth: 'Authorization: Bearer kz_… (or X-Kamera-Key: kz_…, or ?key=kz_… in the address for IP cameras)',
  body: [
    `JSON with the plate text: one event, an array or { "events": [...] } — up to ${MAX_EVENTS}`,
    'or an image (Content-Type: image/jpeg | image/png | image/webp) — the plate is read by AI',
    'or JSON { "image": "<base64>", "time": "...", "id": "..." }',
    'or an IP camera event over HTTP Listening: XML or multipart/form-data (EventNotificationAlert with ANPR)',
    'or { "ping": true } — the camera is alive; add ?test=1 to try an image without saving anything',
    'a camera that watches a workplace: send a snapshot every few minutes — AI writes the work journal',
  ],
  fields: {
    plate: 'plate text, e.g. 01A123BC (spaces are removed)',
    time: 'ISO time of the snapshot (default: now)',
    confidence: '0–100',
    vehicle_type: 'car | truck | bus | van | moto | other',
    id: 'camera event id — the same id is saved only once',
  },
}

const env = (): Env => (typeof process === 'undefined' ? {} : process.env)

export function GET(): Response {
  return json(200, USAGE)
}

export function POST(request: Request): Promise<Response> {
  const values = env()
  const doFetch: Fetch = (input, init) => fetch(input, init)
  return handleCamera(request, values, { fetch: doFetch, ...readersFrom(values, doFetch) })
}
