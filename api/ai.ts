/**
 * AI nazorat (Vercel funksiyasi): POST /api/ai?task=tick | analyze | weather | ask
 *
 *   tick    — bazaning oʻzi har 15 daqiqada chaqiradi (pg_cron + pg_net, "X-AI-Secret" sarlavhasi bilan):
 *             havo haroratini oladi, yangi muammolarni Claude'ga tushuntirtiradi,
 *             kechqurun (21:00 dan keyin) har bir shoxobcha uchun kunlik xulosani yozdiradi.
 *   analyze — AI sahifasidagi tugma (tizimga kirgan odam tokeni bilan): tanlangan shoxobcha, hozir.
 *   weather — faqat havo harorati.
 *   ask     — AI'ga savol (odam tokeni bilan, {"question": "...", "lang": "uz"}): shoxobchaning
 *             raqamlari asosida javob; savol-javob bazada saqlanadi (kuniga 30 tagacha).
 *
 * Maxfiy narsalar:
 *   - ANTHROPIC_API_KEY — Vercel sozlamasida (VITE_ siz). Boʻlmasa ob-havo va tekshiruvlar
 *     baribir ishlaydi, faqat Claude yozadigan matnlar boʻlmaydi.
 *   - "tick" kaliti faqat bazada saqlanadi: funksiya uni bazaga qaytarib tekshirtiradi,
 *     Vercel'ga qoʻyish shart emas.
 *
 * Claude'ga faqat raqamlar boradi (tushum, foyda, bosim, harorat, ogohlantirishlar) —
 * odamlarning ismi va mashina raqamlari yuborilmaydi (public.ai_snapshot).
 */

import Anthropic from '@anthropic-ai/sdk'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import { z } from 'zod'

/** Xulosa va tushuntirish — eng sifatli model (foydalanuvchi tanlovi) */
export const SUMMARY_MODEL = 'claude-opus-5-5'
/** Ob-havo manbasi bo'lmasa — Toshkent */
export const DEFAULT_LOCATION = { latitude: 41.311, longitude: 69.28 }
const SECRET_PATTERN = /^[0-9a-f]{64}$/
const MAX_TARGETS = 5

type Env = Record<string, string | undefined>
type Fetch = (input: string, init: RequestInit) => Promise<Response>

export interface PendingAlert {
  id: string
  kind: string
  severity: string
  params: Record<string, unknown>
  since: string
}
export interface Explanation {
  id: string
  uz: string
  ru: string
}
export interface SummaryText {
  title: string
  summary: string
  points: string[]
}
export interface SummaryContent {
  uz: SummaryText
  ru: SummaryText
}
export type AskLang = 'uz' | 'ru'

/** Claude bilan ishlaydigan qism — testda soxtasi beriladi */
export interface AiWriter {
  model: string
  explain(alerts: PendingAlert[]): Promise<Explanation[]>
  summarize(snapshot: unknown): Promise<SummaryContent>
  /** Savolga shoxobcha raqamlari asosida qisqa javob */
  answer(question: string, lang: AskLang, context: unknown): Promise<string>
}

export interface AiDeps {
  fetch: Fetch
  /** null — ANTHROPIC_API_KEY yoʻq */
  writer: AiWriter | null
}

export type AiErrorCode =
  | 'NOT_CONFIGURED'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'TASK_INVALID'
  | 'UPSTREAM'
  | 'QUESTION_INVALID'
  | 'ASK_LIMIT'
  | 'AI_NOT_CONFIGURED'

const STATUS: Record<AiErrorCode, number> = {
  NOT_CONFIGURED: 500,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  TASK_INVALID: 400,
  UPSTREAM: 502,
  QUESTION_INVALID: 400,
  ASK_LIMIT: 429,
  AI_NOT_CONFIGURED: 503,
}

export function configFrom(env: Env): { url: string; key: string } | null {
  const rawUrl = (env.SUPABASE_URL ?? env.VITE_SUPABASE_URL ?? '').trim()
  const key = (env.SUPABASE_PUBLISHABLE_KEY ?? env.VITE_SUPABASE_PUBLISHABLE_KEY ?? '').trim()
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

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  })
}

function fail(code: AiErrorCode): Response {
  return json(STATUS[code], { ok: false, error: code })
}

class RpcError extends Error {
  readonly code: AiErrorCode
  constructor(code: AiErrorCode) {
    super(code)
    this.code = code
  }
}

// ─── Claude ─────────────────────────────────────────────────────────────────

const ExplainSchema = z.object({
  items: z.array(z.object({ id: z.string(), uz: z.string(), ru: z.string() })),
})
const SummaryTextSchema = z.object({
  title: z.string(),
  summary: z.string(),
  points: z.array(z.string()),
})
const SummarySchema = z.object({ uz: SummaryTextSchema, ru: SummaryTextSchema })

const CONTEXT = `You are the monitoring assistant of a gas filling station (methane / propane) in Uzbekistan.
The owner and the administrator read your text in the admin panel. Write plainly, for people who are not
technical. Money is in Uzbek soʻm (UZS) — write amounts like "1 250 000 soʻm". Pressure is in bar,
temperature in °C, fuel volume in m³ (methane) or litres.
Uzbek text: Latin script, use the letters oʻ and gʻ. Russian text: Cyrillic.
Never invent numbers that are not in the data; if something is unknown, say so.

Alert kinds:
- pump_silent: the pump's device stopped sending data (minutes = how long).
- pressure_drop: pressure fell compared with the last 24 hours even after correcting for air temperature
  (drop_pct is the corrected drop, raw_drop_pct the measured one) — possible leak, compressor or supply problem.
- pressure_cold: pressure fell only because the air got colder (gas pressure falls about 0.35% per °C);
  informational, no fault.
- kassa_device_gap: fuel the pump device measured differs from what cashiers entered (device vs kassa).
- terminal_gap: card payments the bank/terminal sent automatically differ from what the cashier entered.
- zreport_gap: the terminal Z-report total differs from what the cashier entered.
- day_loss: the day closed with a loss (profit = fuel revenue − fuel cost + other income − expenses).
- expense_spike: today's expenses are far above the 14-day average.
- camera_silent: a camera stopped sending cars.
- weather_cold / weather_hot: extreme air temperature (affects gas pressure and equipment).
- stock_low: at the average sales of the last 7 days the fuel in the tank lasts less than 2 days
  (days = how many days are left) — order a delivery.
The company may have several stations (branches); "branch" is the station's name. Never mix branches.`

/** Claude Opus 5.5 bilan tushuntirish va xulosa */
export function claudeWriter(apiKey: string): AiWriter {
  const client = new Anthropic({ apiKey, timeout: 50_000, maxRetries: 1 })
  return {
    model: SUMMARY_MODEL,
    async explain(alerts) {
      const response = await client.messages.parse({
        model: SUMMARY_MODEL,
        max_tokens: 8000,
        system: CONTEXT,
        output_config: { effort: 'low', format: zodOutputFormat(ExplainSchema) },
        messages: [
          {
            role: 'user',
            content: `For each alert below write 2–3 short sentences in Uzbek (uz) and the same in Russian (ru):
what happened (with the numbers), the most likely cause, and what to do now. Keep the same "id".

${JSON.stringify(alerts)}`,
          },
        ],
      })
      if (response.stop_reason === 'refusal' || !response.parsed_output) return []
      const known = new Set(alerts.map((alert) => alert.id))
      return response.parsed_output.items.filter(
        (item) => known.has(item.id) && item.uz.trim() !== '' && item.ru.trim() !== '',
      )
    },
    async summarize(snapshot) {
      const response = await client.messages.parse({
        model: SUMMARY_MODEL,
        max_tokens: 12000,
        system: CONTEXT,
        output_config: { format: zodOutputFormat(SummarySchema) },
        messages: [
          {
            role: 'user',
            content: `Write today's short report for the owner, in Uzbek (uz) and in Russian (ru).
title: one line with the main result of the day.
summary: 3–5 sentences — revenue, profit or loss (and why), comparison with the previous days.
points: 3–7 short points — pumps (device vs cashier, how much pressure was used: first − last,
and what the temperature-corrected values say), weather effect, card payments check
(manual vs automatic vs Z-report), cars seen by cameras and returning customers, open alerts and
what to do. Skip a topic when its data is empty.

Data (JSON):
${JSON.stringify(snapshot)}`,
          },
        ],
      })
      if (response.stop_reason === 'refusal' || !response.parsed_output) {
        throw new Error('AI_REFUSED')
      }
      return response.parsed_output
    },
    async answer(question, lang, context) {
      const response = await client.messages.create({
        model: SUMMARY_MODEL,
        max_tokens: 4000,
        system: `${CONTEXT}

You now answer a question from the station's staff (owner, manager, cashier). Answer only from the
data given; if the data does not contain the answer, say what is missing and where in the system to
enter it. Be short: at most 8 sentences or a short list, plain text, no tables and no markdown headings.
Answer in ${lang === 'ru' ? 'Russian (Cyrillic)' : 'Uzbek (Latin script, with the letters oʻ and gʻ)'}.`,
        output_config: { effort: 'low' },
        messages: [
          {
            role: 'user',
            content: `Data of the station (JSON; "history" holds the previous questions of this person):
${JSON.stringify(context)}

Question: ${question}`,
          },
        ],
      })
      if (response.stop_reason === 'refusal') throw new Error('AI_REFUSED')
      const text = response.content
        .flatMap((block) => (block.type === 'text' ? [block.text] : []))
        .join('\n')
        .trim()
      if (!text) throw new Error('AI_REFUSED')
      return text.slice(0, 8000)
    },
  }
}

// ─── Ob-havo (Open-Meteo, kalitsiz) ─────────────────────────────────────────

interface Target {
  branch_id: string | null
  latitude: number
  longitude: number
}

export async function fetchWeather(
  target: Target,
  fetchImpl: Fetch,
): Promise<Record<string, unknown> | null> {
  const url = new URL('https://api.open-meteo.com/v1/forecast')
  url.searchParams.set('latitude', String(target.latitude))
  url.searchParams.set('longitude', String(target.longitude))
  url.searchParams.set('current', 'temperature_2m,relative_humidity_2m,wind_speed_10m')
  url.searchParams.set('timezone', 'GMT')
  const response = await fetchImpl(url.toString(), {
    method: 'GET',
    headers: { Accept: 'application/json' },
  })
  if (!response.ok) return null
  const data = (await response.json()) as {
    current?: {
      time?: string
      temperature_2m?: number
      relative_humidity_2m?: number
      wind_speed_10m?: number
    }
  }
  const current = data.current
  if (!current || typeof current.temperature_2m !== 'number' || typeof current.time !== 'string')
    return null
  return {
    branch_id: target.branch_id,
    // Open-Meteo GMT vaqtini "2026-12-15T06:15" koʻrinishida beradi
    time: /Z|[+-]\d\d:?\d\d$/.test(current.time) ? current.time : `${current.time}Z`,
    temperature: current.temperature_2m,
    humidity: current.relative_humidity_2m ?? null,
    wind_speed: current.wind_speed_10m ?? null,
  }
}

// ─── Asosiy ish ─────────────────────────────────────────────────────────────

type Task = 'tick' | 'analyze' | 'weather' | 'ask'
const TASKS: readonly Task[] = ['tick', 'analyze', 'weather', 'ask']
/** Bir martada nechta shoxobchaga xulosa yoziladi (qolganlari keyingi safar) */
const MAX_SUMMARIES = 5

export async function handleAi(request: Request, env: Env, deps: AiDeps): Promise<Response> {
  const config = configFrom(env)
  if (!config) return fail('NOT_CONFIGURED')

  const task = (new URL(request.url).searchParams.get('task') ?? 'tick') as Task
  if (!TASKS.includes(task)) return fail('TASK_INVALID')

  // Kim chaqiryapti: baza (maxfiy kalit) yoki tizimga kirgan odam (token)
  const secretHeader = (request.headers.get('x-ai-secret') ?? '').trim()
  const bearer = /^Bearer\s+(\S+)\s*$/i.exec(request.headers.get('authorization') ?? '')?.[1] ?? ''
  let secret: string | null = null
  let userToken: string | null = null
  if (secretHeader) {
    if (!SECRET_PATTERN.test(secretHeader)) return fail('UNAUTHORIZED')
    secret = secretHeader
  } else if (bearer && bearer !== config.key && bearer.length >= 20 && bearer.length <= 4000) {
    userToken = bearer
  } else {
    return fail('UNAUTHORIZED')
  }
  // Baza faqat "tick" ni chaqiradi; odam — "analyze", "weather" yoki "ask"
  if ((secret && task !== 'tick' && task !== 'weather') || (userToken && task === 'tick')) {
    return fail('TASK_INVALID')
  }

  const headers: Record<string, string> = {
    apikey: config.key,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  }
  if (userToken) headers.Authorization = `Bearer ${userToken}`
  else if (config.key.startsWith('eyJ')) headers.Authorization = `Bearer ${config.key}`

  async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
    let upstream: Response
    try {
      upstream = await deps.fetch(`${config!.url}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(args),
      })
    } catch {
      throw new RpcError('UPSTREAM')
    }
    const raw = await upstream.text()
    if (!upstream.ok) {
      if (/\bAI_ASK_LIMIT\b/.test(raw)) throw new RpcError('ASK_LIMIT')
      if (/\bAI_QUESTION_INVALID\b/.test(raw)) throw new RpcError('QUESTION_INVALID')
      if (
        /\b(FORBIDDEN|BRANCH_FORBIDDEN)\b/.test(raw) ||
        upstream.status === 401 ||
        upstream.status === 403
      ) {
        throw new RpcError('FORBIDDEN')
      }
      throw new RpcError('UPSTREAM')
    }
    return JSON.parse(raw) as T
  }

  // AI'ga savol — havo va tekshiruvlarsiz, darhol javob
  if (task === 'ask') return ask(request, rpc, deps.writer)

  const result: Record<string, unknown> = {
    ok: true,
    task,
    ai: deps.writer ? deps.writer.model : null,
  }

  // 1) Kim ekanini va qaysi joylar borligini tekshiramiz (ruxsat boʻlmasa — shu yerda toʻxtaydi)
  let targets: Target[]
  try {
    targets = await rpc<Target[]>('ai_targets', { p_secret: secret })
  } catch (error) {
    return fail(error instanceof RpcError ? error.code : 'UPSTREAM')
  }

  // 2) Havo harorati
  try {
    const list = (targets.length > 0 ? targets : [{ branch_id: null, ...DEFAULT_LOCATION }]).slice(
      0,
      MAX_TARGETS,
    )
    const items = (
      await Promise.all(list.map((target) => fetchWeather(target, deps.fetch).catch(() => null)))
    ).filter((item): item is Record<string, unknown> => item !== null)
    if (items.length > 0) {
      const saved = await rpc<{ saved: number; checks: unknown }>('ai_weather_save', {
        p_secret: secret,
        p_items: items,
      })
      result.weather = { saved: saved.saved, temperature: items[0]?.temperature ?? null }
      result.checks = saved.checks
    } else {
      result.weather = { error: 'WEATHER_UNAVAILABLE' }
    }
  } catch {
    result.weather = { error: 'WEATHER_FAILED' }
  }
  if (task === 'weather') return json(200, result)

  const writer = deps.writer
  if (!writer) {
    result.explained = 0
    result.summary = 'AI_NOT_CONFIGURED'
    return json(200, result)
  }

  // 3) Yangi muammolarni tushuntirish
  try {
    const pending = await rpc<PendingAlert[]>('ai_pending', { p_secret: secret })
    if (pending.length > 0) {
      const items = await writer.explain(pending)
      result.explained =
        items.length > 0
          ? await rpc<number>('ai_explain_save', {
              p_secret: secret,
              p_items: items,
              p_model: writer.model,
            })
          : 0
    } else {
      result.explained = 0
    }
  } catch (error) {
    result.explained = { error: describe(error) }
  }

  // 4) Kunlik xulosa: avtomatik — kechqurun har bir shoxobchaga bir marta;
  //    tugma — tanlangan shoxobcha, oxirgisidan 10 daqiqa oʻtgan boʻlsa
  try {
    const due = await rpc<string[]>('ai_summary_due', {
      p_secret: secret,
      p_force: task === 'analyze',
    })
    if (!Array.isArray(due) || due.length === 0) {
      result.summary = task === 'analyze' ? 'TOO_SOON' : 'NOT_DUE'
    } else {
      for (const branch of due.slice(0, MAX_SUMMARIES)) {
        const snapshot = await rpc<{ day: string }>('ai_snapshot', {
          p_secret: secret,
          p_day: null,
          p_branch: branch,
        })
        const content = await writer.summarize(snapshot)
        await rpc('ai_summary_save', {
          p_secret: secret,
          p_day: snapshot.day,
          p_content: content,
          p_model: writer.model,
          p_branch: branch,
        })
      }
      result.summary = 'SAVED'
    }
  } catch (error) {
    result.summary = { error: describe(error) }
  }

  return json(200, result)
}

type Rpc = <T>(name: string, args: Record<string, unknown>) => Promise<T>

/** AI'ga savol: raqamlar bazadan (shaxsiy ma'lumotsiz), javob Claude'dan, ikkalasi bazaga saqlanadi */
async function ask(request: Request, rpc: Rpc, writer: AiWriter | null): Promise<Response> {
  let question = ''
  let lang: AskLang = 'uz'
  try {
    const body = (await request.json()) as { question?: unknown; lang?: unknown }
    question = typeof body.question === 'string' ? body.question.trim() : ''
    lang = body.lang === 'ru' ? 'ru' : 'uz'
  } catch {
    return fail('QUESTION_INVALID')
  }
  if (question.length < 2 || question.length > 1000) return fail('QUESTION_INVALID')
  if (!writer) return fail('AI_NOT_CONFIGURED')

  let context: unknown
  try {
    context = await rpc('ai_ask_context', { p_question: question })
  } catch (error) {
    return fail(error instanceof RpcError ? error.code : 'UPSTREAM')
  }
  let answer: string
  try {
    answer = await writer.answer(question, lang, context)
  } catch (error) {
    return json(502, { ok: false, error: describe(error) })
  }
  try {
    const id = await rpc<string>('ai_ask_save', {
      p_question: question,
      p_answer: answer,
      p_lang: lang,
      p_model: writer.model,
    })
    return json(200, { ok: true, task: 'ask', id, answer, ai: writer.model })
  } catch (error) {
    return fail(error instanceof RpcError ? error.code : 'UPSTREAM')
  }
}

/** Xatoni sahifa tushunadigan qisqa kodga aylantiradi (kalit va matnlar chiqmaydi) */
function describe(error: unknown): string {
  if (error instanceof RpcError) return error.code
  if (error instanceof Anthropic.AuthenticationError) return 'AI_KEY_INVALID'
  if (error instanceof Anthropic.RateLimitError) return 'AI_RATE_LIMIT'
  if (error instanceof Anthropic.APIError) return 'AI_ERROR'
  if (error instanceof Error && error.message === 'AI_REFUSED') return 'AI_REFUSED'
  return 'AI_ERROR'
}

const env = (): Env => (typeof process === 'undefined' ? {} : process.env)

export function GET(): Response {
  return json(200, {
    ok: true,
    endpoint: 'POST /api/ai?task=tick | analyze | weather | ask',
    auth: 'X-AI-Secret (the database scheduler) or Authorization: Bearer <signed-in user token>',
  })
}

export function POST(request: Request): Promise<Response> {
  const values = env()
  const apiKey = (values.ANTHROPIC_API_KEY ?? '').trim()
  return handleAi(request, values, {
    fetch: (input, init) => fetch(input, init),
    writer: apiKey ? claudeWriter(apiKey) : null,
  })
}
