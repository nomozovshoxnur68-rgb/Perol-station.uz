import type { SupabaseClient } from '@supabase/supabase-js'
import { isTerminalKind } from '@/features/panels/types'
import { ensureAffected, requireClient, toNullableNumber, toNumber } from '@/lib/api-client'
import { runAiTask } from '@/lib/ai-task'
import { AppError, toAppError } from '@/lib/errors'
import type { FuelUnitEnum, VehicleTypeEnum } from '@/types/database'
import {
  ALERT_KINDS,
  CAMERA_PLACES,
  type AiAlert,
  type AiEngineInfo,
  type AiQuestion,
  type AiSnapshot,
  type AiSummary,
  type AlertKind,
  type AlertSeverity,
  type AnalyzeResult,
  type AskResult,
  CHAT_PAGES,
  type ChatAction,
  type ChatMethod,
  type ChatResult,
  CAMERA_LINKS,
  WATCH_POSTS,
  type CameraDevice,
  type CameraInput,
  type CameraPlace,
  type CameraVisit,
  type DayProfit,
  type SummaryText,
} from './types'

/**
 * AI nazorat va kameralar — server bilan ishlash.
 *
 * Tekshiruvlarning o'zi bazada (supabase/migrations/20261215120000_ai_nazorat.sql): har 10 daqiqada
 * pg_cron ishga tushiradi. Claude yozadigan matnlar (tushuntirish va kunlik xulosa) — Vercel
 * funksiyasi /api/ai orqali; uning kaliti brauzerga hech qachon chiqmaydi.
 */

function untyped(): SupabaseClient {
  return requireClient() as unknown as SupabaseClient
}

type Raw = Record<string, unknown>

const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const strOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value !== '' ? value : null
const list = (value: unknown): Raw[] => (Array.isArray(value) ? (value as Raw[]) : [])
const obj = (value: unknown): Raw | null =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Raw) : null

const SEVERITIES: readonly AlertSeverity[] = ['info', 'warn', 'critical']

function mapText(value: unknown): SummaryText {
  const raw = obj(value) ?? {}
  return {
    title: str(raw.title),
    summary: str(raw.summary),
    points: Array.isArray(raw.points)
      ? raw.points.filter((p): p is string => typeof p === 'string')
      : [],
  }
}

export function mapAlert(row: Raw): AiAlert {
  const explanation = obj(row.explanation)
  return {
    id: str(row.id),
    kind: (ALERT_KINDS as readonly string[]).includes(str(row.kind))
      ? (str(row.kind) as AlertKind)
      : 'expense_spike',
    severity: (SEVERITIES as readonly string[]).includes(str(row.severity))
      ? (str(row.severity) as AlertSeverity)
      : 'info',
    params: obj(row.params) ?? {},
    firstSeenAt: str(row.first_seen_at),
    lastSeenAt: str(row.last_seen_at),
    resolvedAt: strOrNull(row.resolved_at),
    acknowledgedAt: strOrNull(row.acknowledged_at),
    explanation:
      explanation && str(explanation.uz) && str(explanation.ru)
        ? { uz: str(explanation.uz), ru: str(explanation.ru), model: strOrNull(explanation.model) }
        : null,
  }
}

/** Faol muammolar va oxirgi 7 kunda hal bo'lganlari */
export async function fetchAlerts(): Promise<AiAlert[]> {
  const weekAgo = new Date(Date.now() - 7 * 24 * 3_600_000).toISOString()
  const { data, error } = await untyped()
    .from('ai_alerts')
    .select(
      'id, kind, severity, params, first_seen_at, last_seen_at, resolved_at, acknowledged_at, explanation',
    )
    .or(`resolved_at.is.null,resolved_at.gte.${weekAgo}`)
    .order('last_seen_at', { ascending: false })
    .limit(200)
  if (error) throw toAppError(error)
  return ((data ?? []) as Raw[]).map(mapAlert)
}

export async function fetchLatestSummary(): Promise<AiSummary | null> {
  const { data, error } = await untyped()
    .from('ai_summaries')
    .select('day, content, model, created_at')
    .order('day', { ascending: false })
    .limit(1)
  if (error) throw toAppError(error)
  const row = ((data ?? []) as Raw[])[0]
  if (!row) return null
  const content = obj(row.content) ?? {}
  return {
    day: str(row.day),
    uz: mapText(content.uz),
    ru: mapText(content.ru),
    model: strOrNull(row.model),
    createdAt: str(row.created_at),
  }
}

function mapProfit(value: unknown): DayProfit | null {
  const raw = obj(value)
  if (!raw) return null
  return {
    revenue: toNumber(raw.revenue),
    cost: toNullableNumber(raw.cost),
    income: toNumber(raw.income),
    expense: toNumber(raw.expense),
    profit: toNullableNumber(raw.profit),
  }
}

export function mapSnapshot(raw: Raw): AiSnapshot {
  const finance = obj(raw.finance) ?? {}
  const last7 = list(raw.finance_last_7_days)
  const weather = obj(raw.weather)
  const cameras = obj(raw.cameras) ?? {}
  return {
    day: str(raw.day),
    generatedAt: str(raw.generated_at),
    revenue: toNumber(finance.fuel_total),
    vehicles: toNumber(finance.vehicles),
    profit: mapProfit(raw.profit),
    profitPrev: mapProfit(raw.profit_previous_day),
    revenueAvg7:
      last7.length > 0
        ? last7.reduce((sum, day) => sum + toNumber(day.fuel_total), 0) / last7.length
        : null,
    pumps: list(raw.pumps).map((pump) => {
      const pressure = obj(pump.pressure)
      return {
        name: str(pump.name),
        fuelId: str(pump.fuel_category_id),
        active: pump.active !== false,
        deviceConnected: pump.device_connected === true,
        deviceLastSeenAt: strOrNull(pump.device_last_seen_at),
        deviceVolume: toNullableNumber(pump.device_volume),
        kassaQuantity: toNullableNumber(pump.kassa_quantity),
        pressure:
          pressure && toNumber(pressure.count) > 0
            ? {
                first: toNullableNumber(pressure.first),
                last: toNullableNumber(pressure.last),
                min: toNullableNumber(pressure.min),
                max: toNullableNumber(pressure.max),
                count: toNumber(pressure.count),
                firstAt15: toNullableNumber(pressure.first_at_15c),
                lastAt15: toNullableNumber(pressure.last_at_15c),
              }
            : null,
      }
    }),
    weather:
      weather && toNumber(weather.count) > 0
        ? {
            min: toNullableNumber(weather.min),
            max: toNullableNumber(weather.max),
            last: toNullableNumber(weather.last),
            count: toNumber(weather.count),
          }
        : null,
    terminal: list(raw.terminal).map((row) => ({
      day: str(row.day).slice(0, 10),
      kind: isTerminalKind(row.kind) ? row.kind : 'other',
      manualIn: toNumber(row.manual_in),
      autoIn: toNumber(row.auto_in),
      autoCount: toNumber(row.auto_count),
      zTotal: toNullableNumber(row.z_total),
    })),
    cameras: {
      carsSeen: toNumber(cameras.cars_seen),
      uniquePlates: toNumber(cameras.unique_plates),
      returningPlates: toNumber(cameras.returning_plates),
    },
  }
}

/** Bugungi manzara (ruxsat — "ai" bo'limini ko'rish) */
export async function fetchSnapshot(): Promise<AiSnapshot> {
  const { data, error } = await untyped().rpc('ai_snapshot', { p_secret: null })
  if (error) throw toAppError(error)
  return mapSnapshot(obj(data) ?? {})
}

/** "Hozir tekshirish": bazadagi tekshiruvlar darhol */
export async function runChecks(): Promise<{ active: number; new: number; resolved: number }> {
  const { data, error } = await untyped().rpc('ai_run_now')
  if (error) throw toAppError(error)
  const raw = obj(data) ?? {}
  return { active: toNumber(raw.active), new: toNumber(raw.new), resolved: toNumber(raw.resolved) }
}

export async function acknowledgeAlert(id: string): Promise<void> {
  const { error } = await untyped().rpc('ai_alert_ack', { p_id: id })
  if (error) throw toAppError(error)
}

/**
 * "AI tahlil": ob-havo, yangi muammolarni tushuntirish va kunlik xulosa — Vercel funksiyasi
 * (Claude kaliti serverda). Kirgan odamning tokeni yuboriladi: baza ruxsatni o'zi tekshiradi.
 */
export async function analyzeNow(): Promise<AnalyzeResult> {
  const client = requireClient()
  const { data } = await client.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new AppError('reauthenticate')
  let response: Response
  try {
    response = await fetch('/api/ai?task=analyze', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
  } catch (error) {
    throw toAppError(error)
  }
  if (response.status === 404) throw new AppError('serverMissing')
  if (response.status === 403) throw new AppError('forbidden')
  if (response.status === 401) throw new AppError('reauthenticate')
  const body = (await response.json().catch(() => null)) as Raw | null
  if (!response.ok || !body)
    throw new AppError(response.status >= 500 ? 'serverMissing' : 'unknown')
  const weather = obj(body.weather)
  const summary = body.summary
  return {
    ai: strOrNull(body.ai),
    temperature: weather ? toNullableNumber(weather.temperature) : null,
    explained: typeof body.explained === 'number' ? body.explained : null,
    summary: typeof summary === 'string' ? summary : str(obj(summary)?.error) || 'AI_ERROR',
  }
}

// ── AI ga savol ─────────────────────────────────────────────────────────────

/** Oxirgi savollar: o'ziniki (admin va ega — hammasiniki), joriy shoxobchada */
export async function fetchQuestions(): Promise<AiQuestion[]> {
  const { data, error } = await requireClient()
    .from('ai_questions')
    .select('id, user_id, question, answer, lang, model, created_at')
    .order('created_at', { ascending: false })
    .limit(30)
  if (error) throw toAppError(error)
  return data.map((row) => ({
    id: row.id,
    userId: row.user_id,
    question: row.question,
    answer: row.answer,
    lang: row.lang,
    model: row.model,
    createdAt: row.created_at,
  }))
}

export async function deleteQuestion(id: string): Promise<void> {
  const { error } = await requireClient().from('ai_questions').delete().eq('id', id)
  if (error) throw toAppError(error)
}

/**
 * Savolni Claude'ga yuboradi (/api/ai?task=ask). Javob faqat shu shoxobchaning
 * raqamlariga tayanadi — bazadan ai_ask_context() orqali olinadi.
 */
export async function askAi(question: string, lang: 'uz' | 'ru'): Promise<AskResult> {
  const client = requireClient()
  const { data } = await client.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new AppError('reauthenticate')
  let response: Response
  try {
    response = await fetch('/api/ai?task=ask', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ question, lang }),
    })
  } catch (error) {
    throw toAppError(error)
  }
  if (response.status === 404) throw new AppError('serverMissing')
  if (response.status === 401) throw new AppError('reauthenticate')
  const body = (await response.json().catch(() => null)) as Raw | null
  if (!body) throw new AppError(response.status >= 500 ? 'serverMissing' : 'unknown')
  if (response.ok && typeof body.answer === 'string') {
    return {
      ok: true,
      id: strOrNull(body.id),
      answer: body.answer,
      ai: strOrNull(body.ai),
    }
  }
  if (response.status === 403) throw new AppError('forbidden')
  return { ok: false, error: str(body.error) || 'AI_ERROR' }
}

const VEHICLE_KINDS: readonly VehicleTypeEnum[] = [
  'car',
  'taxi',
  'minibus',
  'bus',
  'truck',
  'motorcycle',
  'special',
  'other',
]
const UNITS: readonly FuelUnitEnum[] = ['l', 'm3', 'kg']
const METHODS: readonly ChatMethod[] = ['cash', 'card', 'transfer']
const positiveNumber = (value: unknown) => {
  const number = toNumber(value)
  return number > 0 ? number : null
}

/** Server tekshirgan taklif — baribir shaklini tekshiramiz (notanish narsa ko'rsatilmaydi) */
export function mapChatAction(row: Raw): ChatAction | null {
  const method = METHODS.find((item) => item === row.method) ?? 'cash'
  if (row.type === 'open') {
    const page = CHAT_PAGES.find((item) => item === row.page)
    return page ? { type: 'open', page } : null
  }
  if (row.type === 'sale') {
    const quantity = positiveNumber(row.quantity)
    const amount = positiveNumber(row.amount)
    if (!str(row.fuelId) || quantity === null || amount === null) return null
    return {
      type: 'sale',
      plate: strOrNull(row.plate),
      vehicleType: VEHICLE_KINDS.find((item) => item === row.vehicleType) ?? 'car',
      fuelId: str(row.fuelId),
      fuel: str(row.fuel),
      unit: UNITS.find((item) => item === row.unit) ?? 'l',
      price: toNumber(row.price),
      quantity,
      amount,
      method,
    }
  }
  if (row.type === 'income' || row.type === 'expense') {
    const amount = positiveNumber(row.amount)
    if (!str(row.categoryId) || amount === null) return null
    return {
      type: row.type,
      categoryId: str(row.categoryId),
      category: str(row.category),
      amount,
      method,
      note: strOrNull(row.note),
    }
  }
  return null
}

/**
 * AI bilan suhbat (/api/ai?task=chat): javob va tayyorlangan ishlar. Hech narsa saqlanmaydi —
 * xodim "Bajarish"ni bossa, odatdagi funksiyalar bilan (o'z ruxsatlari doirasida) yoziladi.
 */
export async function chatAi(message: string, lang: 'uz' | 'ru'): Promise<ChatResult> {
  const client = requireClient()
  const { data } = await client.auth.getSession()
  const token = data.session?.access_token
  if (!token) throw new AppError('reauthenticate')
  let response: Response
  try {
    response = await fetch('/api/ai?task=chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, lang }),
    })
  } catch (error) {
    throw toAppError(error)
  }
  if (response.status === 404) throw new AppError('serverMissing')
  if (response.status === 401) throw new AppError('reauthenticate')
  const body = (await response.json().catch(() => null)) as Raw | null
  if (!body) throw new AppError(response.status >= 500 ? 'serverMissing' : 'unknown')
  if (response.ok && typeof body.reply === 'string') {
    const actions = Array.isArray(body.actions) ? (body.actions as Raw[]) : []
    return {
      ok: true,
      id: strOrNull(body.id),
      reply: body.reply,
      actions: actions.flatMap((row) => {
        const action = row && typeof row === 'object' ? mapChatAction(row) : null
        return action ? [action] : []
      }),
      branch: strOrNull(body.branch),
    }
  }
  if (response.status === 403) throw new AppError('forbidden')
  return { ok: false, error: str(body.error) || 'AI_ERROR' }
}

// ── Kameralar ───────────────────────────────────────────────────────────────

export function mapVisit(row: Raw): CameraVisit {
  const sale = obj(row.sale)
  return {
    id: str(row.id),
    at: str(row.at),
    cameraId: strOrNull(row.camera_id),
    camera: str(row.camera),
    plate: str(row.plate),
    confidence: toNullableNumber(row.confidence),
    vehicleType: strOrNull(row.vehicle_type),
    source: row.source === 'manual' ? 'manual' : 'camera',
    visitNo: toNumber(row.visit_no),
    visitsTotal: toNumber(row.visits_total),
    deviceVolume: toNullableNumber(row.device_volume),
    deviceAmount: toNullableNumber(row.device_amount),
    sale: sale
      ? {
          quantity: toNumber(sale.quantity),
          amount: toNumber(sale.amount),
          fuelId: str(sale.fuel_category_id),
          soldAt: str(sale.sold_at),
        }
      : null,
  }
}

export async function fetchCameraVisits(
  range: { start: string; end: string },
  plate: string | null,
): Promise<CameraVisit[]> {
  const { data, error } = await untyped().rpc('camera_visits', {
    p_from: range.start,
    p_to: range.end,
    p_plate: plate,
  })
  if (error) throw toAppError(error)
  return list(data).map(mapVisit)
}

const placeOf = (value: unknown): CameraPlace =>
  (CAMERA_PLACES as readonly string[]).includes(str(value)) ? (str(value) as CameraPlace) : 'other'

const oneOf = <T extends string>(list: readonly T[], value: unknown): T | null =>
  (list as readonly string[]).includes(str(value)) ? (str(value) as T) : null

export async function fetchCameras(): Promise<CameraDevice[]> {
  const client = untyped()
  const [cameras, keys] = await Promise.all([
    client
      .from('cameras')
      .select('id, name, place, link, pump_id, watch_post, watch_every, is_active')
      .order('name'),
    client.rpc('device_keys_overview'),
  ])
  if (cameras.error) throw toAppError(cameras.error)
  if (keys.error) throw toAppError(keys.error)
  const byId = new Map(list(obj(keys.data)?.cameras).map((row) => [str(row.id), row]))
  return ((cameras.data ?? []) as Raw[]).map((row) => {
    const key = byId.get(str(row.id))
    return {
      id: str(row.id),
      name: str(row.name),
      place: placeOf(row.place),
      link: oneOf(CAMERA_LINKS, row.link) ?? 'api',
      pumpId: strOrNull(row.pump_id),
      watchPost: oneOf(WATCH_POSTS, row.watch_post),
      watchEvery: toNumber(row.watch_every ?? 5),
      isActive: row.is_active !== false,
      hasKey: key?.has_key === true,
      keyHint: strOrNull(key?.key_hint),
      lastSeenAt: strOrNull(key?.last_seen_at),
    }
  })
}

/** Kamerani saqlaydi va id sini qaytaradi (yangi kameraga darhol kalit beriladi) */
export async function saveCamera(id: string | null, input: CameraInput): Promise<string> {
  const values = {
    name: input.name.trim(),
    place: input.place,
    link: input.link,
    pump_id: input.pumpId,
    watch_post: input.watchPost,
    watch_every: input.watchEvery,
    is_active: input.isActive,
  }
  if (id) {
    const { data, error } = await untyped().from('cameras').update(values).eq('id', id).select('id')
    if (error) throw toAppError(error)
    ensureAffected(data)
    return id
  }
  const { data, error } = await untyped().from('cameras').insert(values).select('id').single()
  if (error) throw toAppError(error)
  return str((data as Raw).id)
}

export async function deleteCamera(id: string): Promise<void> {
  const { data, error } = await untyped().from('cameras').delete().eq('id', id).select('id')
  if (error) throw toAppError(error)
  ensureAffected(data)
}

export async function issueCameraKey(id: string): Promise<string> {
  const { data, error } = await untyped().rpc('camera_key_issue', { p_camera_id: id })
  if (error) throw toAppError(error)
  return str(data)
}

export async function revokeCameraKey(id: string): Promise<void> {
  const { error } = await untyped().rpc('camera_key_revoke', { p_camera_id: id })
  if (error) throw toAppError(error)
}

// ── AI ulanishi ─────────────────────────────────────────────────────────────

/** Qaysi AI ulangan; test — har biriga kichik soʻrov yuborib tekshiradi */
export async function fetchAiEngines(test: boolean): Promise<AiEngineInfo[]> {
  const result = await runAiTask<{ providers?: unknown }>('status', { test })
  if (!result.ok) throw new AppError('unknown')
  const list = Array.isArray(result.data.providers) ? result.data.providers : []
  return list.flatMap((value): AiEngineInfo[] => {
    const row = obj(value) ?? {}
    const provider = row.provider
    if (provider !== 'openai' && provider !== 'claude') return []
    return [
      {
        provider,
        model: str(row.model),
        fast: str(row.fast),
        primary: row.primary === true,
        ok: typeof row.ok === 'boolean' ? row.ok : null,
        error: strOrNull(row.error),
      },
    ]
  })
}
