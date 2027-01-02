import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import type { AiEngine, Part } from '../../api/ai.ts'
import {
  derive,
  handleTelegram,
  type Inbox,
  InboxSchema,
  MAX_RECEIPT_BYTES,
} from '../../api/telegram.ts'
import { monthShift, shift, spanOf } from '../../api/_hisobot.ts'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * AJ bosqich: Telegram bot. Haqiqiy baza (PGlite) + haqiqiy server funksiyasi + soxta Telegram va AI.
 * Tekshiriladigan narsa: yozuv faqat ulangan odam nomidan, o'z zapravkasiga va bir marta tushadi;
 * shubhali narsa so'ramasdan yozilmaydi; bekor qilish ishlaydi; begona hech narsa qila olmaydi.
 * Testlar ketma-ket ishlaydi.
 */

// Soxta token: GitHub kalit qidiruvchisi haqiqiy deb oʻylamasin
const TOKEN = `123456789:${'A'.repeat(35)}`
const ENV: Record<string, string | undefined> = {
  VITE_SUPABASE_URL: 'https://demo.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  TELEGRAM_BOT_TOKEN: TOKEN,
}
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from('kichik rasm')])
const PDF = Buffer.from('%PDF-1.7\nlitsenziya')
const CHAT = { admin: 1001, owner: 1002, stranger: 1003, ownerB: 1004 }

let db: PGlite
let day = ''
let yesterday = ''
/** Oʻtgan oyning 10-kuni */
let lastMonth = ''
const users = { admin: '', owner: '', ownerB: '', manager: '' }
const ids = {
  main: '',
  other: '',
  station: '',
  petrol: '',
  diesel: '',
  metered: '',
  plain: '',
  food: '',
  rent: '',
  income: '',
}

async function one<T>(actor: Actor, sql: string, params: unknown[] = [], options = {}): Promise<T> {
  return (await queryAs<{ v: T }>(db, actor, sql, params, options)).rows[0]?.v as T
}
async function raw<T>(sql: string, params: unknown[] = []): Promise<T> {
  return (await db.query<{ v: T }>(sql, params)).rows[0]?.v as T
}
const count = (table: string, where = 'true') =>
  raw<number>(`select count(*)::int as v from data.${table} where ${where}`)

interface Sent {
  method: string
  body: Record<string, unknown>
}
type Keyboard = { text: string; callback_data: string }[][]
/** Soxta Telegram: yuborilgan xabarlar va fayllar */
const tg = {
  calls: [] as Sent[],
  files: new Map<string, Buffer>(),
  /** Shu usullar xato qaytaradi */
  broken: new Set<string>(),
  nextMessage: 500,
}
const ai = {
  answer: null as Partial<Inbox> | Error | null,
  asked: [] as Part[][],
}
/** AI null yozmaydi: boʻsh matn, 0 yoki "unknown" (sxemada null yoʻq) */
const NUMBERS = /^(amount|value|unit_price|total|quantity|unit_cost|total_cost)$/
const wire = (row: object) =>
  Object.fromEntries(
    Object.entries(row).map(([key, value]) => {
      if (key === 'approved') return [key, value === null ? 'unknown' : value ? 'yes' : 'no']
      if (value !== null) return [key, value]
      return [key, NUMBERS.test(key) ? 0 : /^(kind|method)$/.test(key) ? 'unknown' : '']
    }),
  )
const engine: AiEngine = {
  provider: 'claude',
  main: 'soxta',
  fast: 'soxta',
  run: async (ask) => {
    ai.asked.push(ask.content as Part[])
    if (ai.answer instanceof Error) throw ai.answer
    const { reply = '', report, report_date, ...lists } = ai.answer ?? {}
    const rows = (key: 'money' | 'terminal' | 'fuel' | 'deliveries' | 'documents') =>
      (lists[key] ?? []).map(wire)
    // AI javobi haqiqiy sxemadan o'tadi — testdagi namuna ham shunga mos bo'lsin
    return ask.schema!.parse({
      reply,
      report: report ?? 'none',
      report_date: report_date ?? '',
      money: rows('money'),
      terminal: rows('terminal'),
      fuel: rows('fuel'),
      deliveries: rows('deliveries'),
      documents: rows('documents'),
    })
  },
  ping: async () => {},
}
let offline = false

async function fakeFetch(input: string, init: RequestInit): Promise<Response> {
  const url = new URL(input)
  if (url.hostname === 'api.telegram.org') {
    const file = /^\/file\/bot[^/]+\/(.+)$/.exec(url.pathname)?.[1]
    if (file) {
      const bytes = tg.files.get(file)
      return bytes ? new Response(new Uint8Array(bytes)) : new Response(null, { status: 404 })
    }
    const [, token, method = ''] = /^\/bot([^/]+)\/(\w+)$/.exec(url.pathname) ?? []
    const body = JSON.parse(String(init.body)) as Record<string, unknown>
    tg.calls.push({ method, body })
    if (token !== TOKEN) {
      return Response.json({ ok: false, description: 'Unauthorized' }, { status: 401 })
    }
    if (tg.broken.has(method)) {
      return Response.json({ ok: false, description: 'Bad Request' }, { status: 400 })
    }
    const result: Record<string, unknown> = {
      getMe: { username: 'zapravka_test_bot' },
      getFile: { file_path: String(body.file_id) },
      sendMessage: { message_id: ++tg.nextMessage },
    }
    return Response.json({ ok: true, result: result[method] ?? true })
  }
  if (offline) throw new Error('offline')
  const name = url.pathname.split('/').pop() ?? ''
  const args = JSON.parse(String(init.body)) as Record<string, unknown>
  const auth = new Headers(init.headers).get('authorization')
  const list = Object.keys(args)
    .map((key, index) => `${key} => $${index + 1}`)
    .join(', ')
  try {
    const value = await one(
      auth ? auth.replace('Bearer ', '') : 'anon',
      `select public.${name}(${list}) as v`,
      Object.values(args),
    )
    return Response.json(value ?? null)
  } catch (error) {
    return Response.json({ message: (error as Error).message }, { status: 400 })
  }
}
const deps = { fetch: fakeFetch, engines: [engine], now: () => Date.now() }

let updateId = 9000
async function post(update: Record<string, unknown>, header = derive(TOKEN, 'webhook')) {
  const response = await handleTelegram(
    new Request('https://x/api/telegram', {
      method: 'POST',
      headers: { 'X-Telegram-Bot-Api-Secret-Token': header },
      body: JSON.stringify(update),
    }),
    ENV,
    deps,
  )
  return response.status
}
const person = (id: number) => ({
  from: { id, first_name: 'Ega', username: 'ega' },
  chat: { id, type: 'private' },
})
/** Xabar yuboradi va botning oxirgi javobini qaytaradi */
async function say(id: number, message: object | string, answer: typeof ai.answer = null) {
  ai.answer = answer
  tg.calls = []
  const body = typeof message === 'string' ? { text: message } : message
  await post({ update_id: ++updateId, message: { message_id: 1, ...person(id), ...body } })
  return last()
}
async function press(id: number, data: string) {
  tg.calls = []
  await post({
    update_id: ++updateId,
    callback_query: {
      id: 'q',
      from: person(id).from,
      data,
      message: { message_id: 77, ...person(id) },
    },
  })
  return last()
}
function last() {
  const shown = tg.calls.filter((call) => /^(sendMessage|editMessageText)$/.test(call.method))
  const body = shown.at(-1)?.body
  const markup = body?.reply_markup as
    { inline_keyboard?: Keyboard; keyboard?: object[]; remove_keyboard?: boolean } | undefined
  return {
    text: String(body?.text ?? ''),
    buttons: (markup?.inline_keyboard ?? []).flat(),
    /** Pastdagi doimiy menyu: true — chiqdi, false — olib tashlandi, null — tegilmadi */
    menu: markup?.keyboard ? true : markup?.remove_keyboard ? false : null,
    method: shown.at(-1)?.method,
    all: shown.map((call) => String(call.body.text)).join('\n---\n'),
  }
}
const button = (reply: ReturnType<typeof last>, label: string) => {
  const found = reply.buttons.find((item) => item.text.includes(label))
  if (!found) throw new Error(`"${label}" tugmasi yoʻq: ${JSON.stringify(reply)}`)
  return found.callback_data
}
const photo = (unique: string, bytes = JPEG) => {
  tg.files.set(`katta-${unique}`, bytes)
  tg.files.set(`kichik-${unique}`, JPEG)
  return {
    photo: [
      { file_id: `kichik-${unique}`, file_unique_id: `k${unique}`, file_size: JPEG.length },
      { file_id: `katta-${unique}`, file_unique_id: unique, file_size: bytes.length },
    ],
  }
}
const pdf = (unique: string, mime = 'application/pdf', bytes = PDF) => {
  tg.files.set(`hujjat-${unique}`, bytes)
  return {
    document: {
      file_id: `hujjat-${unique}`,
      file_unique_id: unique,
      file_name: 'litsenziya.pdf',
      mime_type: mime,
      file_size: bytes.length,
    },
  }
}

const expense = (patch: Partial<Inbox['money'][number]> = {}) => ({
  type: 'expense' as const,
  amount: 50_000,
  category_id: ids.food,
  method: 'cash' as const,
  date: null,
  time: null,
  note: 'tushlik',
  recipient: null,
  confidence: 95,
  ...patch,
})
const slip = (patch: Partial<Inbox['terminal'][number]> = {}) => ({
  document: 'payment' as const,
  kind: 'humo' as const,
  amount: 250_000,
  is_refund: false,
  approved: true,
  date: day,
  time: '00:00',
  receipt_no: '15',
  rrn: '123456789012',
  auth_code: null,
  card_last4: '1234',
  terminal_no: null,
  merchant: null,
  bank_id: null,
  confidence: 95,
  ...patch,
})
const sold = (patch: Partial<Inbox['fuel'][number]> = {}) => ({
  fuel_id: ids.petrol,
  pump_id: null,
  measure: 'quantity' as const,
  value: 100,
  unit_price: null,
  total: null,
  date: null,
  note: null,
  confidence: 95,
  ...patch,
})

async function manage(task: 'connect' | 'disconnect', actor: string, token: string | undefined) {
  const response = await handleTelegram(
    new Request(`https://x/api/telegram?task=${task}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${actor}` },
    }),
    { ...ENV, TELEGRAM_BOT_TOKEN: token },
    deps,
  )
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}
const state = (actor: string) =>
  one<{ bot: string | null; can_manage: boolean; links: Record<string, unknown>[] }>(
    actor,
    'select public.telegram_state() as v',
  )
const newCode = async (actor: string) =>
  (await one<{ code: string }>(actor, 'select public.telegram_code() as v')).code
const link = async (actor: string, chat: number) => say(chat, `/start ${await newCode(actor)}`)

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  ids.main = await raw('select id as v from public.branches')
  ids.station = await raw('select id as v from public.stations')
  day = await raw('select private.tashkent_date(now())::text as v')
  yesterday = await raw('select (private.tashkent_date(now()) - 1)::text as v')

  // Ikkinchi zapravka — boshqa egasi bilan
  const made = await one<{ branch_id: string }>(
    users.admin,
    'select public.admin_create_station($1::jsonb, $2::jsonb) as v',
    [
      JSON.stringify({
        name: 'Boshqa',
        tax_id: '303333333',
        address: 'Buxoro',
        owner_first_name: 'B',
        owner_last_name: 'B',
        owner_phone: '+998 90 000 00 00',
      }),
      JSON.stringify([{ kind: 'methane', name_uz: 'Metan', unit: 'm3', price: 4700 }]),
    ],
  )
  ids.other = made.branch_id
  const otherStation = await raw<string>(
    'select station_id as v from public.branches where id = $1',
    [ids.other],
  )
  const staff = async (email: string, role: string, station: string) => {
    const id = await createAuthUser(db, email, email.split('@')[0])
    await one(users.admin, 'select public.admin_set_user_station($1, $2, null) as v', [id, station])
    await db.query(
      'update public.profiles set role = $2::public.app_role, is_active = true where id = $1',
      [id, role],
    )
    return id
  }
  users.owner = await staff('ega@example.com', 'owner', ids.station)
  users.ownerB = await staff('egab@example.com', 'owner', otherStation)
  users.manager = await staff('menejer@example.com', 'manager', ids.station)

  const fuel = (name: string, kind: string, price: number) =>
    raw<string>(
      `insert into data.fuel_categories (branch_id, name_uz, name_ru, kind, unit, price_per_unit, sort_order)
       values ($1, $2, $2, $3::public.fuel_kind, 'l', $4, 90) returning id as v`,
      [ids.main, name, kind, price],
    )
  ids.petrol = await fuel('AI-92', 'petrol', 12_000)
  ids.diesel = await fuel('Dizel', 'diesel', 13_000)
  const pump = (name: string, meter: boolean) =>
    raw<string>(
      `insert into data.pumps (branch_id, name, fuel_category_id, has_meter, initial_meter)
       values ($1, $2, $3, $4, $5) returning id as v`,
      [ids.main, name, ids.diesel, meter, meter ? 1000 : 0],
    )
  ids.metered = await pump('Dizel 1', true)
  ids.plain = await pump('Dizel 2', false)
  const category = (type: string, skip: number) =>
    one<string>(
      users.owner,
      `select id as v from public.finance_categories where type = $1::public.finance_category_type
       and code is distinct from 'salary' order by sort_order, name_uz offset $2 limit 1`,
      [type, skip],
    )
  ids.food = await category('expense', 0)
  ids.rent = await category('expense', 1)
  ids.income = await category('income', 0)
}, 300_000)

beforeEach(() => {
  tg.broken.clear()
  offline = false
  ai.asked = []
})
afterAll(async () => {
  await db?.close()
})

describe('AI soʻrovi', () => {
  it('sxemada null yoki ixtiyoriy maydon yoʻq (Claude 5.5: koʻpi bilan 16 ta union)', () => {
    const schema = JSON.stringify(z.toJSONSchema(InboxSchema))
    expect(schema).not.toMatch(/"anyOf"|"oneOf"|"null"|"type":\[/)
    const walk = (node: unknown): void => {
      if (!node || typeof node !== 'object') return
      const { properties, required } = node as { properties?: object; required?: string[] }
      if (properties) expect(required).toEqual(Object.keys(properties))
      Object.values(node).forEach(walk)
    }
    walk(JSON.parse(schema))
  })
})

describe('botni ulash', () => {
  it('standart holat — oʻchiq: kelgan xabar hech narsa qilmaydi', async () => {
    expect(await state(users.admin)).toEqual({ bot: null, can_manage: true, links: [] })
    expect(await post({ update_id: 1, message: { ...person(CHAT.owner), text: 'salom' } })).toBe(
      200,
    )
    expect(tg.calls).toEqual([])
    await expect(newCode(users.owner)).rejects.toThrow('TELEGRAM_OFF')
  })

  it('faqat admin ulaydi; token yoʻq yoki notoʻgʻri boʻlsa — aniq xato', async () => {
    const error = async (actor: string, token: string | undefined) =>
      (await manage('connect', actor, token)).body.error
    expect(await error(users.owner, TOKEN)).toBe('FORBIDDEN')
    expect(await error(users.manager, TOKEN)).toBe('FORBIDDEN')
    expect(tg.calls).toEqual([])
    expect(await error(users.admin, undefined)).toBe('BOT_TOKEN_MISSING')
    expect(await error(users.admin, 'salom')).toBe('BOT_TOKEN_INVALID')
    expect(await error(users.admin, TOKEN.replace('AAA', 'BBB'))).toBe('BOT_TOKEN_INVALID')
    tg.broken.add('setWebhook')
    expect(await error(users.admin, TOKEN)).toBe('TELEGRAM_FAILED')
  })

  it('admin ulasa — webhook sayt manziliga, maxfiy kalit bilan qoʻyiladi', async () => {
    tg.calls = []
    expect(await manage('connect', users.admin, TOKEN)).toEqual({
      status: 200,
      body: { ok: true, bot: 'zapravka_test_bot' },
    })
    expect(tg.calls.find((call) => call.method === 'setWebhook')!.body).toMatchObject({
      url: 'https://perol-stationuz.vercel.app/api/telegram',
      secret_token: derive(TOKEN, 'webhook'),
      allowed_updates: ['message', 'callback_query'],
    })
    expect(derive(TOKEN, 'webhook')).not.toBe(derive(TOKEN, 'database'))
    expect(await state(users.owner)).toMatchObject({ bot: 'zapravka_test_bot', can_manage: false })
    await expect(state(users.manager)).rejects.toThrow('FORBIDDEN')
  })

  it('maxfiy kalitsiz soʻrov rad etiladi — saytda ham, bazada ham', async () => {
    const update = { update_id: 2, message: { ...person(CHAT.owner), text: 'salom' } }
    expect(await post(update, '')).toBe(401)
    expect(await post(update, derive(TOKEN, 'database'))).toBe(401)
    for (const sql of [
      "select public.telegram_begin('x', 1, 1002) as v",
      "select public.telegram_link(repeat('a', 64), 1002, 'x', 'y') as v",
      "select public.telegram_run(repeat('a', 64), 1002, 'day') as v",
      'select public.telegram_leave(null, 1002) as v',
    ]) {
      await expect(one('anon', sql)).rejects.toThrow('TELEGRAM_SECRET')
    }
    // Tizimga kirgan odam bot funksiyalarini umuman chaqira olmaydi
    await expect(
      one(users.owner, "select public.telegram_run('x', 1, 'day') as v"),
    ).rejects.toThrow('permission denied')
    for (const table of ['telegram_bot', 'telegram_links', 'telegram_codes', 'telegram_entries']) {
      await expect(one(users.admin, `select count(*) as v from private.${table}`)).rejects.toThrow(
        'permission denied',
      )
    }
  })
})

describe('Telegram akkauntni ulash', () => {
  it('ulanmagan odam: AI ishlamaydi, bazaga hech narsa yozilmaydi', async () => {
    const reply = await say(CHAT.stranger, 'svet 500 ming', { money: [expense()] })
    expect(reply.text).toContain('hali ulanmagan')
    expect(ai.asked).toEqual([])
    expect(await raw('select count(*)::int as v from private.telegram_updates')).toBe(0)
  })

  it('kod bir martalik va 10 daqiqalik; menejer va 2FA’siz admin ololmaydi', async () => {
    await expect(newCode(users.manager)).rejects.toThrow('FORBIDDEN')
    await expect(
      one(users.admin, 'select public.telegram_code() as v', [], { aal: 'aal1' }),
    ).rejects.toThrow('FORBIDDEN')
    const old = await newCode(users.owner)
    await db.query("update private.telegram_codes set expires_at = now() - interval '1 second'")
    expect((await say(CHAT.owner, `/start ${old}`)).text).toContain('Havola eskirgan')
    const code = await newCode(users.owner)
    expect((await say(CHAT.owner, `/start ${code}`)).all).toContain('✅ Ulandi: ega')
    // Ikkinchi odam oʻsha havolani bossa — ulanmaydi; ulangan odamning oʻzi bossa — xato emas
    expect((await say(CHAT.stranger, `/start ${code}`)).text).toContain('Havola eskirgan')
    expect((await say(CHAT.owner, `/start ${code}`)).text).toContain('akkauntingiz ulangan')
  })

  it('bitta zapravka — oʻzi tanlanadi; bir nechta boʻlsa — bot soʻraydi', async () => {
    const { links } = await state(users.owner)
    expect(links).toMatchObject([{ id: String(CHAT.owner), mine: true, name: 'Ega (@ega)' }])
    expect(links[0]!.place).not.toBeNull()
    await link(users.ownerB, CHAT.ownerB)
    const ask = await link(users.admin, CHAT.admin)
    expect(ask.text).toContain('Qaysi zapravkaga')
    expect(ask.buttons).toHaveLength(2)
    // Hisobot soʻrasa ham avval zapravka; tanlagach — oʻsha hisobot darhol chiqadi
    const which = await say(CHAT.admin, '📅 Kecha')
    expect(which.text).toContain('Qaysi zapravkaning hisoboti')
    const shown = await press(CHAT.admin, button(which, 'Boshqa'))
    expect(shown.text).toMatch(/Kunlik hisobot\n⛽ Boshqa · /)
    await raw('update private.telegram_links set branch_id = null where telegram_id = $1', [
      CHAT.admin,
    ])
    // Tanlamaguncha hech narsa yozilmaydi
    const reply = await say(CHAT.admin, 'non 50 ming', { money: [expense()] })
    expect(reply.text).toContain('Avval zapravkani tanlang')
    expect(ai.asked).toEqual([])
    expect(await count('expenses')).toBe(0)
    // Ega boshqa odamning zapravkasini tanlay olmaydi
    await press(CHAT.owner, `z:${ids.other}`)
    expect(
      await raw(`select branch_id as v from private.telegram_links where telegram_id = $1`, [
        CHAT.owner,
      ]),
    ).toBe(ids.main)
    expect((await press(CHAT.admin, `z:${ids.main}`)).text).toContain('tanlandi')
    // Ega faqat oʻzinikini, admin hammasini koʻradi
    expect((await state(users.owner)).links).toHaveLength(1)
    expect((await state(users.admin)).links).toHaveLength(3)
  })
})

describe('matndan yozuv', () => {
  it('aniq xarajat darhol, oʻsha odam nomidan saytga tushadi; bekor qilsa — izi qoladi', async () => {
    const reply = await say(CHAT.owner, 'tushlikka 50 ming', { money: [expense()] })
    expect(reply.text).toMatch(/✅ Xarajat: 50 000 soʻm/)
    const row = (await db.query<Record<string, unknown>>('select * from data.expenses')).rows[0]
    expect(row).toMatchObject({
      branch_id: ids.main,
      category_id: ids.food,
      created_by: users.owner,
      payment_method: 'cash',
      description: 'tushlik',
    })
    // AI ga boshqa zapravkaning nomlari bormaydi
    const asked = JSON.stringify(ai.asked)
    expect(asked).toContain('AI-92')
    expect(asked).not.toContain('Metan')
    const undone = await press(CHAT.owner, button(reply, 'Bekor qilish'))
    expect(undone.text).toContain('bekor qilindi')
    // Bekor qilingan yozuvda hisobot tugmasi ham yoʻq
    expect(undone.buttons).toEqual([])
    expect(await count('expenses', "voided_at is not null and void_reason like 'Telegram%'")).toBe(
      1,
    )
  })

  it('Telegram xabarni qayta yuborsa — ikkinchi marta yozilmaydi', async () => {
    const update = {
      update_id: ++updateId,
      message: { message_id: 1, ...person(CHAT.owner), text: 'gaz 61 ming' },
    }
    ai.answer = { money: [expense({ amount: 61_000 })] }
    await post(update)
    await post(update)
    expect(await count('expenses', 'amount = 61000')).toBe(1)
    expect(ai.asked).toHaveLength(1)
  })

  it('takror yozuv avval soʻraladi; bitta xabardagi ikkita bir xil yozuv — takror emas', async () => {
    const bread = expense({ amount: 7_000 })
    const twice = await say(CHAT.owner, 'non 7 ming, yana non 7 ming', { money: [bread, bread] })
    expect(twice.text.match(/✅/g)).toHaveLength(2)
    const again = await say(CHAT.owner, 'non 7 ming', { money: [bread] })
    expect(again.text).toContain('xuddi shunday yozuv bor')
    expect(await count('expenses', 'amount = 7000')).toBe(2)
    const data = button(again, 'Qoʻshish')
    expect((await press(CHAT.owner, data)).text).toContain('✅ Xarajat')
    // Tugma ikki marta bosilsa ham bitta yozuv
    await press(CHAT.owner, data)
    expect(await count('expenses', 'amount = 7000')).toBe(3)
  })

  it('turkumi nomaʼlum — tugma bilan; ishonch past — soʻraladi; summasi yoʻq — aytiladi', async () => {
    const reply = await say(CHAT.owner, 'har xil', {
      money: [
        expense({ amount: 81_000, category_id: null }),
        expense({ amount: 82_000, confidence: 40 }),
        expense({ amount: null }),
        expense({ type: 'income', amount: 83_000, category_id: ids.food }),
      ],
    })
    expect(reply.text).toContain('turkumini tanlang')
    expect(reply.text).toContain('toʻliq ishonchim yoʻq')
    expect(reply.text).toContain('aniqlay olmadim')
    expect(await count('expenses', 'amount in (81000, 82000)')).toBe(0)
    const choice = reply.buttons.find((item) => item.callback_data.endsWith(`:c:${ids.rent}`))!
    for (const item of reply.buttons) {
      expect(Buffer.byteLength(item.callback_data)).toBeLessThanOrEqual(64)
    }
    // Tanlovlar navbat bilan: avval birinchisiniki
    expect(reply.buttons.some((item) => /^3\. /.test(item.text))).toBe(false)
    const next = await press(CHAT.owner, choice.callback_data)
    expect(next.text).toMatch(/1\. ✅ Xarajat: 81 000/)
    expect(await count('expenses', `amount = 81000 and category_id = '${ids.rent}'`)).toBe(1)
    // Kirimga xarajat turkumi oʻtmaydi: faqat kirim turkumlari taklif qilinadi
    const offers = next.buttons.filter((item) => item.text.startsWith('3. '))
    expect(offers.some((item) => item.callback_data.endsWith(ids.income))).toBe(true)
    expect(offers.some((item) => item.callback_data.endsWith(ids.food))).toBe(false)
    expect((await press(CHAT.owner, button(reply, 'Kerak emas 2'))).text).toMatch(/2\. ▫️/)
    expect(await count('expenses', 'amount = 82000')).toBe(0)
  })

  it('kirim va yoqilgʻi qabuli: hisobi toʻgʻri kelmagani tasdiqsiz yozilmaydi', async () => {
    const delivery = {
      fuel_id: ids.petrol,
      quantity: 10_000,
      unit_cost: 9_800,
      total_cost: null,
      supplier: 'Neftbaza',
      document_number: 'N-1',
      date: yesterday,
      time: null,
      note: null,
      confidence: 95,
    }
    const reply = await say(CHAT.owner, 'kirim', {
      money: [expense({ type: 'income', amount: 300_000, category_id: ids.income })],
      deliveries: [delivery, { ...delivery, quantity: 5_000, total_cost: 90_000_000 }],
    })
    expect(reply.text).toMatch(/1\. ✅ Kirim: 300 000/)
    expect(reply.text).toMatch(/2\. ✅ Yoqilgʻi keldi: AI-92 — 10 000 litr/)
    expect(reply.text).toMatch(/3\. ❓[\s\S]*toʻgʻri kelmadi/)
    expect(await raw('select total_cost::float as v from data.fuel_deliveries')).toBe(98_000_000)
    await press(CHAT.owner, button(reply, 'Bekor qilish 1'))
    await press(CHAT.owner, button(reply, 'Bekor qilish 2'))
    expect(await count('income', 'voided_at is null')).toBe(0)
    expect(await count('fuel_deliveries', 'voided_at is null')).toBe(0)
  })

  it('kunlik sotuv: kolonkasiz, oʻtgan kun va hisoblagichli', async () => {
    const first = await say(CHAT.owner, '92 dan 100 litr', { fuel: [sold()] })
    expect(first.text).toContain('✅ Kunlik sotuv: AI-92 — 100 litr')
    // Shu kunga ikkinchi marta: ustiga qoʻshish — faqat tasdiq bilan
    const second = await say(CHAT.owner, '92 dan 200 litr', { fuel: [sold({ value: 200 })] })
    expect(second.text).toContain('ustiga qoʻshiladi')
    expect((await press(CHAT.owner, button(second, 'Qoʻshish'))).text).toContain('✅')
    // Oʻtgan kunga bir nechta yozuv bir-biriga xalaqit bermaydi
    const past = await say(CHAT.owner, 'kecha 92 dan 10, 20 va 30 litr', {
      fuel: [10, 20, 30].map((value) => sold({ date: yesterday, value })),
    })
    expect(past.text.match(/✅/g)).toHaveLength(3)
    expect(
      await raw(
        'select sum(amount)::float as v from data.daily_sales where fuel_category_id = $1 and day = $2',
        [ids.petrol, day],
      ),
    ).toBe(3_600_000)

    // Bir nechta kolonka — tanlanadi; hisoblagichlisiga litr yozib boʻlmaydi
    const pumps = await say(CHAT.owner, 'dizel 50 litr', {
      fuel: [sold({ fuel_id: ids.diesel, value: 50 })],
    })
    expect(pumps.text).toContain('kolonkani tanlang')
    const wrong = await press(CHAT.owner, button(pumps, 'Dizel 1'))
    expect(wrong.text).toContain('hisoblagich bor')
    expect(wrong.buttons.map((item) => item.text)).toEqual(['🗑 Kerak emas'])
    const meter = await say(CHAT.owner, 'dizel 1 hisoblagich 1500', {
      fuel: [sold({ fuel_id: ids.diesel, pump_id: ids.metered, measure: 'meter', value: 1_500 })],
    })
    expect(meter.text).toContain('✅ Kunlik sotuv: Dizel — hisoblagich 1 500')
    expect(await count('daily_sales', `pump_id = '${ids.metered}' and quantity = 500`)).toBe(1)
    await press(CHAT.owner, button(meter, 'Bekor qilish'))
    expect(await count('daily_sales', `pump_id = '${ids.metered}'`)).toBe(0)

    // Litr × narx aytilgan summaga toʻgʻri kelmasa — raqam xato oʻqilgan
    const price = await say(CHAT.owner, '92 dan 100 litr 120 ming', {
      fuel: [sold({ total: 120_000 })],
    })
    expect(price.text).toContain('toʻgʻri kelmadi')
    // Toʻgʻri kelsa — saytdagi narx bilan, savolsiz (oʻtgan kun: bugungi hisobga taʼsir qilmaydi)
    const fine = await say(CHAT.owner, 'dizel 2 dan kecha 10 litr 130 ming', {
      fuel: [
        sold({
          fuel_id: ids.diesel,
          pump_id: ids.plain,
          value: 10,
          total: 130_000,
          date: yesterday,
        }),
      ],
    })
    expect(fine.text).toContain('✅ Kunlik sotuv: Dizel — 10 litr')
    expect(fine.text).not.toContain('narxi')
  })

  it('AI xato bersa yoki baza oʻchgan boʻlsa — aniq holat, yozuv yoʻq', async () => {
    const before = await count('expenses')
    expect((await say(CHAT.owner, 'non', new Error('x'))).text).toContain('AI ishlamayapti')
    offline = true
    const update = { update_id: ++updateId, message: { ...person(CHAT.owner), text: 'non' } }
    // Telegram bunday javobda xabarni keyinroq qayta yuboradi
    expect(await post(update)).toBe(503)
    offline = false
    expect(await count('expenses')).toBe(before)
    const talk = await say(CHAT.owner, 'salom', { reply: 'Salom! Rasm yuboring.' })
    expect(talk.text).toBe('Salom! Rasm yuboring.')
    expect((await say(CHAT.owner, { voice: { file_id: 'v' } })).text).toContain('oʻqiy olmayman')
  })
})

describe('rasm va PDF', () => {
  it('terminal cheki rasmi bilan saqlanadi; oʻsha chek qayta kelsa — ikkinchisi yozilmaydi', async () => {
    const reply = await say(CHAT.owner, photo('chek1'), { terminal: [slip()] })
    expect(reply.text).toContain('✅ Terminal: 250 000 soʻm — Humo')
    const saved = await db.query(
      `select r.image, r.source, r.rrn, p.created_by, p.branch_id from data.terminal_receipts r
       join data.terminal_payments p on p.id = r.payment_id where p.amount = 250000`,
    )
    expect(saved.rows).toEqual([
      {
        image: `data:image/jpeg;base64,${JPEG.toString('base64')}`,
        source: 'ai',
        rrn: '123456789012',
        created_by: users.owner,
        branch_id: ids.main,
      },
    ])
    expect(ai.asked[0]![0]).toMatchObject({ type: 'image', image: { mediaType: 'image/jpeg' } })
    // Boshqa suratga olingan, lekin cheki oʻsha
    const twin = await say(CHAT.owner, photo('chek1-boshqa'), { terminal: [slip()] })
    expect(twin.text).toContain('saytda allaqachon bor')
    expect(twin.buttons).toEqual([])
    // Aynan oʻsha rasm
    const same = await say(CHAT.owner, photo('chek1'), { terminal: [slip()] })
    expect(same.text).toContain('avval ham yuborilgan')
    expect(await count('terminal_payments', 'amount = 250000')).toBe(1)
    await press(CHAT.owner, button(reply, 'Bekor qilish'))
    expect(await count('terminal_payments', 'amount = 250000 and voided_at is null')).toBe(0)
  })

  it('shubhali chek oʻzi yozilmaydi', async () => {
    const cases: [Partial<Inbox['terminal'][number]>, string][] = [
      [{ approved: false }, 'rad etilgani'],
      [{ document: 'zreport' }, 'Z-hisobot'],
      [{ date: null }, 'sana koʻrinmadi'],
      [{ date: '2099-01-01' }, 'notoʻgʻri koʻrindi'],
      [{ date: '2026-01-01' }, 'eski'],
      [{ amount: 90_000_000 }, 'juda katta'],
      [{ kind: null }, 'karta turini'],
    ]
    const before = await count('terminal_payments')
    for (const [index, [patch, words]] of cases.entries()) {
      const reply = await say(CHAT.owner, photo(`shubha${index}`), {
        terminal: [slip({ amount: 11_000 + index, rrn: `99990000${index}`, ...patch })],
      })
      expect(reply.text).toContain(words)
      expect(reply.text).toContain('❓')
    }
    expect(await count('terminal_payments')).toBe(before)
    // Karta turi tanlansa — rasmi bilan yoziladi
    const reply = await say(CHAT.owner, photo('tanlov'), {
      terminal: [slip({ amount: 12_345, rrn: '555500001111', kind: null })],
    })
    expect((await press(CHAT.owner, button(reply, 'Uzcard'))).text).toContain('✅ Terminal')
    expect(
      await raw(
        `select count(r.image)::int as v from data.terminal_receipts r
         join data.terminal_payments p on p.id = r.payment_id
         where p.amount = 12345 and p.kind = 'uzcard'`,
      ),
    ).toBe(1)
  })

  it('xarid cheki: katta rasm AI ga, kichigi chekka; karta raqami yashiriladi', async () => {
    const big = Buffer.concat([JPEG, Buffer.alloc(MAX_RECEIPT_BYTES + 10)])
    const reply = await say(CHAT.owner, photo('xarid', big), {
      money: [expense({ amount: 91_000, date: day, recipient: 'DOʻKON 8600 1234 5678 9012' })],
    })
    expect(reply.text).toContain('✅')
    const row = (
      await db.query<{ recipient: string; image: string }>(
        `select e.recipient, r.image from data.expenses e
         join data.expense_receipts r on r.expense_id = e.id where e.amount = 91000`,
      )
    ).rows[0]!
    expect(row.image.length).toBeLessThan(200)
    expect(row.recipient).toBe('DOʻKON •••• 9012')
    // Rasm Telegram'dan oʻchib ketsa ham tasdiqlangan yozuv tushadi
    const doubt = await say(CHAT.owner, photo('yoqoladi'), { money: [expense({ amount: 92_000 })] })
    expect(doubt.text).toContain('sana koʻrinmadi')
    tg.files.clear()
    expect((await press(CHAT.owner, button(doubt, 'Qoʻshish'))).text).toContain('✅')
    expect(await count('expenses', 'amount = 92000')).toBe(1)
  })

  it('bir nechta shubhali yozuv — bitta tugma bilan; notoʻgʻri tugma hech narsa buzmaydi', async () => {
    const reply = await say(CHAT.owner, photo('daftar'), {
      money: [1, 2, 3, 4].map((n) => expense({ amount: 400_000 + n })),
    })
    await press(CHAT.owner, button(reply, 'Hammasini qoʻshish (4 ta)'))
    const four = 'amount between 400001 and 400004'
    expect(await count('expenses', four)).toBe(4)
    // Bitta rasm toʻrtta yozuvga koʻpaytirilmaydi
    expect(
      await count('expense_receipts', `expense_id in (select id from data.expenses where ${four})`),
    ).toBe(0)
    for (const data of ['', 'c:abc', 'c:999999', 's:1:x:y', 'u:0', 'z:salom']) {
      await press(CHAT.owner, data)
      expect(tg.calls.at(-1)!.method).toBe('answerCallbackQuery')
    }
  })

  it('hujjat (PDF) fayli bilan tushadi; bekor qilinsa — arxivga', async () => {
    const paper = {
      kind: 'license' as const,
      title: 'Yoqilgʻi sotish litsenziyasi',
      number: 'L-77',
      issued_by: null,
      issued_on: '2026-01-01',
      expires_on: '2031-01-01',
      note: null,
      confidence: 92,
    }
    const reply = await say(CHAT.owner, pdf('lits'), { documents: [paper] })
    expect(reply.text).toContain('✅ Hujjat: Yoqilgʻi sotish litsenziyasi')
    expect(reply.text).toContain('muddati 01.01.2031')
    expect(ai.asked[0]![0]).toMatchObject({ type: 'pdf' })
    const row = (
      await db.query<Record<string, unknown>>(
        `select f.content, f.name, f.uploaded_by, d.branch_id from data.document_files f
         join data.documents d on d.id = f.document_id where d.doc_number = 'L-77'`,
      )
    ).rows[0]!
    expect(Buffer.from(row.content as Uint8Array).equals(PDF)).toBe(true)
    expect(row).toMatchObject({
      name: 'litsenziya.pdf',
      uploaded_by: users.owner,
      branch_id: ids.main,
    })
    // Raqami oʻsha boshqa fayl — soʻraladi
    const twin = await say(CHAT.owner, pdf('lits2'), { documents: [paper] })
    expect(twin.text).toContain('yozuv bor')
    await press(CHAT.owner, button(reply, 'Bekor qilish'))
    expect(await count('documents', "doc_number = 'L-77' and archived_at is null")).toBe(0)
    // Matnli xabardan hujjat ochilmaydi
    await say(CHAT.owner, 'litsenziya', { documents: [paper] })
    expect(await count('documents', "doc_number = 'L-77'")).toBe(1)
  })

  it('soxta yoki notanish fayl AI ga ham bormaydi', async () => {
    const fake = await say(CHAT.owner, pdf('exe', 'application/pdf', Buffer.from('MZ...')))
    expect(fake.text).toContain('ocha olmadim')
    const excel = await say(CHAT.owner, pdf('x', 'application/vnd.ms-excel'))
    expect(excel.text).toContain('oʻqiy olmayman')
    expect(ai.asked).toEqual([])
  })
})

describe('hisobotlar', () => {
  const sum = (rows: Record<string, unknown>[], key: string) =>
    rows.reduce((total, item) => total + Number(item[key]), 0)
  const som = (value: number) =>
    `${String(Math.round(value * 100) / 100)
      .replace('.', ',')
      .replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} soʻm`
  /** Saytning oʻz funksiyasi: Hisobotlar sahifasi shundan oladi */
  const site = (actor: string, branch: string, from: string, to: string) =>
    one<{ days: Record<string, unknown>[] }>(
      actor,
      'select public.daily_finance($1, $2) as v',
      [from, to],
      { headers: { 'x-branch-id': branch } },
    )

  beforeAll(async () => {
    // Oʻtgan oyning 9 va 10-kuni ("kecha" bilan hech qachon ustma-ust tushmaydi): sotuv, kirim, chiqim va terminal; shu kunlarda ikkinchi zapravkada ham
    lastMonth = await raw(
      "select (date_trunc('month', private.tashkent_date(now())::timestamp)::date - interval '1 month' + interval '9 days')::date::text as v",
    )
    const sale = (fuelId: string, branch: string, at: string, quantity: number, price: number) =>
      db.query(
        `insert into data.fuel_transactions (branch_id, fuel_category_id, quantity, unit_price, amount, payment_method, sold_at)
         values ($1, $2, $3, $4, $5, 'cash', $6)`,
        [branch, fuelId, quantity, price, quantity * price, at],
      )
    const methane = await raw<string>(
      'select id as v from data.fuel_categories where branch_id = $1 limit 1',
      [ids.other],
    )
    await sale(ids.petrol, ids.main, `${lastMonth}T00:00:00+05:00`, 100, 12_000)
    await sale(ids.diesel, ids.main, `${lastMonth}T23:59:59+05:00`, 200, 13_000)
    await sale(ids.petrol, ids.main, `${shift(lastMonth, -1)}T12:00:00+05:00`, 200, 12_000)
    await sale(methane, ids.other, `${lastMonth}T12:00:00+05:00`, 1000, 4700)
    const move = (table: string, column: string, category_: string, amount: number, note: string) =>
      db.query(
        `insert into data.${table} (branch_id, category_id, amount, payment_method, ${column}, description)
         values ($1, $2, $3, 'cash', $4, $5)`,
        [ids.main, category_, amount, `${lastMonth}T15:00:00+05:00`, note],
      )
    await move('expenses', 'spent_at', ids.rent, 400_000, 'dekabr ijarasi')
    await move('income', 'received_at', ids.income, 90_000, 'avtomoyka')
    await db.query(
      `insert into data.terminal_payments (branch_id, kind, amount, paid_at) values ($1, 'humo', 700000, $2)`,
      [ids.main, `${lastMonth}T16:00:00+05:00`],
    )
  })

  it('kunlik: bugungi savdo, kirim va chiqim; sana, tugma va soʻz bilan ham', async () => {
    const reply = await say(CHAT.owner, '/bugun')
    expect(reply.text).toContain('📊 Bugungi hisobot')
    expect(reply.text).toContain('💰 Savdo: 3 600 000 soʻm')
    expect(reply.text).toContain('AI-92: 300 litr — 3 600 000 soʻm')
    const [now] = (await site(users.owner, ids.main, day, day)).days
    expect(reply.text).toContain(`➖ Chiqim: ${som(Number(now!.expense_total))}`)
    expect(reply.text).toContain(
      `💳 Terminal: ${som(sum([now!], 'fuel_card') + sum([now!], 'income_card'))}`,
    )
    // Hisobot AI'siz ishlaydi
    expect(ai.asked).toEqual([])
    expect((await say(CHAT.owner, '📊 Bugun')).text).toContain('💰 Savdo: 3 600 000 soʻm')

    const old = await say(CHAT.owner, lastMonth.split('-').reverse().join('.'))
    // Yarim tunga yaqin sotuvlar ham oʻz kunida
    expect(old.text).toContain('💰 Savdo: 3 800 000 soʻm')
    expect(old.text).toContain('Dizel: 200 litr — 2 600 000 soʻm')
    expect(old.text).toContain('➕ Boshqa kirim: 90 000 soʻm')
    expect(old.text).toContain('➖ Chiqim: 400 000 soʻm')
    expect(old.text).toContain('🟰 Natija: 3 490 000 soʻm')
    expect(old.text).toContain('💵 Naqd tushum: 3 190 000 soʻm')
    expect(old.text).toContain('💳 Terminal: 700 000 soʻm')
    expect(old.text).toContain('🔺 Savdo oldingi kunga nisbatan 58% koʻp')
    expect(old.method).toBe('sendMessage')

    const moves = await press(CHAT.owner, button(old, 'Kirim va chiqimlar'))
    expect(moves.method).toBe('editMessageText')
    expect(moves.text).toMatch(/• 400 000 soʻm — .+ \(dekabr ijarasi · naqd\)/)
    expect(moves.text).toContain('(avtomoyka · naqd)')
    const before = await press(CHAT.owner, button(old, '◀️'))
    expect(before.text).toContain('💰 Savdo: 2 400 000 soʻm')
  })

  it('oylik va kunma-kun: raqamlar saytning oʻz hisobi bilan bir xil', async () => {
    for (const month of [monthShift(day, -1), day]) {
      const span = spanOf({ view: 'month', day: month }, day)
      const { days } = await site(users.owner, ids.main, span.from, span.to)
      const words = month === day ? '🗓 Shu oy' : 'oʻtgan oy'
      const reply = await say(CHAT.owner, words)
      const income = sum(days, 'income_total')
      const net = sum(days, 'fuel_total') + income - sum(days, 'expense_total')
      for (const line of [
        `💰 Savdo: ${som(sum(days, 'fuel_total'))}`,
        `➕ Boshqa kirim: ${som(income)}`,
        `➖ Chiqim: ${som(sum(days, 'expense_total'))}`,
        `🟰 Natija: ${som(net)}`,
        `💵 Naqd tushum: ${som(sum(days, 'fuel_cash') + sum(days, 'income_cash'))}`,
      ]) {
        expect(reply.text).toContain(line)
      }
      const list = await press(CHAT.owner, button(reply, 'Kunma-kun'))
      const active = days.filter((item) =>
        ['fuel_total', 'income_total', 'expense_total'].some((key) => Number(item[key]) !== 0),
      )
      expect(active.length).toBeGreaterThan(0)
      const numbers = list.buttons.filter((item) => /^\d+$/.test(item.text))
      expect(numbers.map((item) => Number(item.text))).toEqual(
        active.map((item) => Number(String(item.day).slice(8))),
      )
      // Kun raqamini bossa — oʻsha kunning toʻliq hisoboti
      const one_ = await press(CHAT.owner, numbers.at(-1)!.callback_data)
      expect(one_.text).toContain(`💰 Savdo: ${som(Number(active.at(-1)!.fuel_total))}`)
      // Chiqimlar turkumlari jamiga teng
      const spent = await press(CHAT.owner, button(reply, 'Chiqimlar'))
      const parts = [...spent.text.matchAll(/^• .+: ([\d ,]+) soʻm \(/gm)].map((match) =>
        Number(match[1]!.replaceAll(' ', '').replace(',', '.')),
      )
      expect(parts.reduce((total, value) => total + value, 0)).toBe(sum(days, 'expense_total'))
    }
  })

  it('savol bilan soʻrasa — AI faqat hisobot turini tanlaydi, raqam bazadan', async () => {
    const reply = await say(CHAT.owner, 'oʻtgan oyda nimalarga pul ketdi', {
      report: 'spent',
      report_date: lastMonth,
    })
    expect(reply.text).toContain('🧾 Chiqimlar — ')
    expect(reply.text).toContain('400 000 soʻm (')
    // Kelajakdagi sana — bugungi hisobot; yozuv ham boʻlsa — yozuv ustun
    const future = { report: 'day' as const, report_date: '2099-01-01' }
    expect((await say(CHAT.owner, 'ertaga qancha boʻladi', future)).text).toContain('Bugungi')
    const both = await say(CHAT.owner, 'non 21 ming, bugun qancha chiqdi', {
      ...future,
      money: [expense({ amount: 21_000 })],
    })
    expect(both.text).toContain('✅ Xarajat: 21 000 soʻm')
    // Yozuv ostidagi tugma yangi xabar ochadi — "Bekor qilish" joyida qoladi
    const opened = await press(CHAT.owner, button(both, 'Bugungi hisobot'))
    expect(opened.method).toBe('sendMessage')
    expect(opened.text).toContain('📊 Bugungi hisobot')
    await press(CHAT.owner, button(both, 'Bekor qilish'))
  })

  it('egaga faqat oʻz zapravkasi; begona zapravka kodi bilan soʻrov oʻtmaydi', async () => {
    const mine = await say(CHAT.ownerB, 'oʻtgan oy')
    expect(mine.text).toContain('💰 Savdo: 4 700 000 soʻm')
    expect(mine.text).not.toContain('AI-92')
    const forged = await press(CHAT.ownerB, `r:m:${lastMonth}:${ids.main}`)
    expect(forged.text).toBe('')
    expect(tg.calls.at(-1)).toMatchObject({
      method: 'answerCallbackQuery',
      body: { text: expect.stringContaining('ochiq emas') },
    })
    // Admin ikkalasini ham koʻra oladi, tanlangani oʻzgarmaydi
    expect((await press(CHAT.admin, `r:m:${lastMonth}:${ids.other}`)).text).toContain('4 700 000')
    expect((await say(CHAT.admin, lastMonth.split('-').reverse().join('.'))).text).toContain(
      '💰 Savdo: 3 800 000 soʻm',
    )
  })

  it('bazaning oʻzi ham tekshiradi: menejer, notoʻgʻri davr va begona shoxobcha', async () => {
    const ask = (actor: string, branch: string | null, from: string | null, to: string | null) =>
      one(actor, 'select private.telegram_report($1, $2, $3, null, null) as v', [branch, from, to])
    await expect(ask(users.owner, ids.other, day, day)).rejects.toThrow('BRANCH_FORBIDDEN')
    await expect(ask(users.owner, null, day, day)).rejects.toThrow('BRANCH_MISSING')
    await expect(ask('anon', ids.main, day, day)).rejects.toThrow(/permission denied/)
    await expect(ask(users.owner, ids.main, null, day)).rejects.toThrow('INVALID_RANGE')
    await expect(ask(users.owner, ids.main, '2020-01-01', day)).rejects.toThrow('INVALID_RANGE')
    const ahead = shift(day, 3)
    await expect(ask(users.owner, ids.main, ahead, ahead)).rejects.toThrow('INVALID_RANGE')
    // Buzilgan tugmalar jim oʻtadi
    for (const data of ['r:d', 'r:d:2099-01-01:x', `r:d:${day}:x`, `n:q:${day}:${ids.main}`]) {
      await press(CHAT.owner, data)
      expect(tg.calls.map((call) => call.method)).toEqual(['answerCallbackQuery'])
    }
  })

  it('pastdagi menyu: yordam bilan chiqadi, uzilganda yoʻqoladi; buyruqlar roʻyxati yangi', async () => {
    const reply = await say(CHAT.owner, '/start')
    expect(reply.menu).toBe(true)
    expect(reply.text).toContain('Kunma-kun')
    expect((await say(CHAT.owner, '❓ Yordam')).menu).toBe(true)
    const station = await say(CHAT.owner, '⛽ Zapravka')
    expect(station.text).toContain('Hozir: ')
    expect(station.buttons).toMatchObject([{ text: expect.stringMatching(/^✅ /) }])
    for (const command of ['/kecha', '/oy', '/kunlar', '/chiqim']) {
      expect((await say(CHAT.owner, command)).text).toContain('⛽ ')
    }
    expect(ai.asked).toEqual([])
    // Hali ulanmagan odamga menyu ham, hisobot ham yoʻq
    const stranger = await say(CHAT.stranger, '📊 Bugun')
    expect(stranger).toMatchObject({ menu: null, buttons: [] })
    expect(stranger.text).toContain('hali ulanmagan')
  })
})

describe('chegaralar', () => {
  it('har kim faqat oʻz zapravkasiga yozadi va faqat oʻz yozuvini boshqaradi', async () => {
    const reply = await say(CHAT.ownerB, 'non 33 ming', { money: [expense({ amount: 33_000 })] })
    // Boshqa zapravkaning turkumi oʻtmaydi
    expect(reply.text).toContain('turkumini tanlang')
    expect(reply.text).toContain('⛽ Boshqa')
    const entry = button(reply, 'Kerak emas').split(':')[1]!
    // Tugma kodini taxmin qilsa ham — begonaniki ochilmaydi (admin ham faqat oʻzinikini)
    await press(CHAT.owner, `s:${entry}:c:${ids.food}`)
    await press(CHAT.admin, `c:${entry}`)
    expect(tg.calls.at(-1)!.body.text).toContain('topilmadi')
    expect(await count('expenses', 'amount = 33000')).toBe(0)
    const own = reply.buttons.find((item) => item.callback_data.startsWith('s:'))!
    await press(CHAT.ownerB, own.callback_data)
    expect(await raw('select branch_id as v from data.expenses where amount = 33000')).toBe(
      ids.other,
    )
  })

  it('zapravka almashtirilsa ham eski yozuvning tugmasi oʻz zapravkasida ishlaydi', async () => {
    const reply = await say(CHAT.admin, 'non 34 ming', { money: [expense({ amount: 34_000 })] })
    expect(reply.text).toContain('✅')
    await press(CHAT.admin, `z:${ids.other}`)
    const undone = await press(CHAT.admin, button(reply, 'Bekor qilish'))
    expect(undone.text).toContain('bekor qilindi')
    const name = await raw<string>(
      'select name_uz as v from data.finance_categories where id = $1',
      [ids.food],
    )
    expect(undone.text).toContain(name)
    expect(await count('expenses', 'amount = 34000 and voided_at is null')).toBe(0)
  })

  it('guruhda jim; uzilgan, roli olingan yoki faolsiz odam yoza olmaydi', async () => {
    tg.calls = []
    const group = { ...person(CHAT.owner), chat: { id: -5, type: 'group' }, text: '/bugun' }
    await post({ update_id: ++updateId, message: group })
    expect(tg.calls).toEqual([])
    const profile = (values: string) =>
      db.query(`update public.profiles set ${values} where id = $1`, [users.owner])
    await profile("role = 'manager'")
    expect((await say(CHAT.owner, '/bugun')).text).toContain('hali ulanmagan')
    await profile("role = 'owner', is_active = false")
    expect((await say(CHAT.owner, '/bugun')).text).toContain('hali ulanmagan')
    await profile('is_active = true')
    expect((await say(CHAT.owner, '/bugun')).text).toContain('Bugun')

    // Ega begona Telegram'ni uza olmaydi; oʻzinikini — oʻzi, boshqanikini — admin
    const unlink = (actor: string, id: number) =>
      one(actor, 'select public.telegram_unlink($1) as v', [id])
    await expect(unlink(users.owner, CHAT.ownerB)).rejects.toThrow('NOT_FOUND')
    await unlink(users.admin, CHAT.ownerB)
    expect((await say(CHAT.ownerB, '/bugun')).text).toContain('hali ulanmagan')
    const left = await say(CHAT.owner, '/uzish')
    expect(left.text).toContain('uzildi')
    expect(left.menu).toBe(false)
    expect((await state(users.owner)).links).toEqual([])
  })

  it('haqiqiy PostgREST rollari bilan ham ishlaydi (authenticator — superuser emas)', async () => {
    await link(users.owner, CHAT.owner)
    await db.exec(`create role authenticator login noinherit;
      grant anon, authenticated, service_role to authenticator;`)
    const draft = { category_id: ids.food, amount: 77_777, method: 'cash', at: null }
    const args = { batch: 1, kind: 'expense', draft, reason: null, file: null, blob: null }
    await db.exec('set session authorization authenticator')
    try {
      await db.exec('begin; set local role anon')
      await db.query(`select set_config('request.jwt.claims', '{"role":"anon"}', true)`)
      const answer = await db.query<{ v: object[] }>(
        `select public.telegram_run($1, $2, 'save', $3::jsonb) as v`,
        [derive(TOKEN, 'database'), CHAT.owner, JSON.stringify(args)],
      )
      await db.exec('commit')
      expect(answer.rows[0]!.v).toMatchObject([{ status: 'saved', reason: null }])
      // Rol va nom tranzaksiya bilan tugaydi
      const after = await db.query<{ who: string; claims: string }>(
        `select current_user::text as who, current_setting('request.jwt.claims', true) as claims`,
      )
      expect(after.rows[0]).toEqual({ who: 'authenticator', claims: '' })
    } finally {
      await db.exec('rollback')
      await db.exec('set session authorization postgres')
    }
    expect(await count('expenses', `amount = 77777 and created_by = '${users.owner}'`)).toBe(1)
  })

  it('bot oʻchirilsa — hamma xabar eʼtiborsiz qoladi', async () => {
    expect((await manage('disconnect', users.owner, TOKEN)).status).toBe(403)
    expect((await manage('disconnect', users.admin, TOKEN)).status).toBe(200)
    expect(tg.calls.at(-1)!.method).toBe('deleteWebhook')
    await say(CHAT.owner, '/bugun')
    expect(tg.calls).toEqual([])
  })
})
