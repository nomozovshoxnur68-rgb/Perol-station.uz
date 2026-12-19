import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cameraTime, handleCamera, keyFrom, plateFromXml } from '../../api/kamera.ts'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * X bosqich, 2-bo'lak: kamera va terminal qo'shish.
 *   - kamera ulanish usuli, "ishlayapman" xabari (AI chaqirilmaydi) va sinov (hech narsa yozilmaydi);
 *   - IP kamera o'z formatida (XML / multipart, kalit manzilda) yuborsa ham tushuniladi;
 *   - terminal raqami bitta shoxobchada takrorlanmaydi va chekdagi raqamdan bank topiladi.
 *
 * Bitta baza butun fayl uchun, testlar ketma-ket ishlaydi.
 */

let db: PGlite
const users = { admin: '', owner: '', cashier: '' }
let cameraId = ''
let key = ''

async function one<T>(actor: Actor, sql: string, params: unknown[] = []): Promise<T> {
  return (await queryAs<{ v: T }>(db, actor, sql, params)).rows[0]?.v as T
}
async function raw<T>(sql: string, params: unknown[] = []): Promise<T> {
  return (await db.query<{ v: T }>(sql, params)).rows[0]?.v as T
}
async function makeStaff(email: string, role: string): Promise<string> {
  const id = await createAuthUser(db, email, email.split('@')[0])
  await db.query(
    'update public.profiles set role = $2::public.app_role, is_active = true where id = $1',
    [id, role],
  )
  return id
}
const events = () => raw<number>('select count(*)::int as v from data.camera_events')
const lastSeen = () =>
  raw<string | null>(
    'select last_seen_at::text as v from private.camera_device_keys where camera_id = $1',
    [cameraId],
  )

// ── /api/kamera: PostgREST o'rnida shu bazaning o'zi ────────────────────────
const env = {
  VITE_SUPABASE_URL: 'https://demo.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
}
async function fakeFetch(url: string, init: RequestInit): Promise<Response> {
  const name = /\/rest\/v1\/rpc\/([a-z_]+)$/.exec(url)?.[1]
  const args = JSON.parse(String(init.body)) as Record<string, unknown>
  const names = Object.keys(args)
  const list = names.map((item, index) => `${item} => $${index + 1}`).join(', ')
  try {
    const value = await one(
      'anon',
      `select public.${name}(${list}) as v`,
      names.map((item) =>
        typeof args[item] === 'object' ? JSON.stringify(args[item]) : args[item],
      ),
    )
    return new Response(JSON.stringify(value), { status: 200 })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return new Response(JSON.stringify({ message }), { status: 400 })
  }
}

let reads: number[] = []
const readPlate = async ({ data }: { data: string }) => {
  reads.push(data.length)
  return { plate: '01B777BB', confidence: 93, vehicleType: 'car' as const, model: 'test' }
}
async function send(
  body: RequestInit['body'],
  contentType: string,
  { query = '', headers = {} }: { query?: string; headers?: Record<string, string> } = {},
) {
  const response = await handleCamera(
    new Request(`https://perol-station.test/api/kamera${query}`, {
      method: 'POST',
      headers: { 'content-type': contentType, ...headers },
      body,
    }),
    env,
    {
      fetch: fakeFetch,
      readPlate,
      readWork: async () => Promise.reject(new Error('not used')),
    },
  )
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 74, 70, 73, 70, 0, 1]
/** Haqiqiy kameraniki kabi: ikkilik rasm ham bor, oxirida "--" */
function multipart(parts: { name: string; type: string; data: string | number[] }[]) {
  const boundary = 'MIME_Boundary7'
  const encoder = new TextEncoder()
  const bytes: number[] = []
  for (const part of parts) {
    bytes.push(
      ...encoder.encode(
        `--${boundary}\r\nContent-Disposition: form-data; name="${part.name}"; filename="${part.name}"\r\n` +
          `Content-Type: ${part.type}\r\n\r\n`,
      ),
      ...(typeof part.data === 'string' ? encoder.encode(part.data) : part.data),
      ...encoder.encode('\r\n'),
    )
  }
  bytes.push(...encoder.encode(`--${boundary}--\r\n`))
  return { body: new Uint8Array(bytes), type: `multipart/form-data; boundary=${boundary}` }
}
const anpr = (plate: string, at = new Date()) => `<?xml version="1.0" encoding="UTF-8"?>
<EventNotificationAlert version="2.0" xmlns="http://www.hikvision.com/ver20/XMLSchema">
<dateTime>${at.toISOString()}</dateTime><eventType>ANPR</eventType><UUID>evt-${plate}</UUID>
<ANPR><country>0</country><licensePlate>${plate}</licensePlate><direction>forward</direction>
<confidenceLevel>98</confidenceLevel></ANPR></EventNotificationAlert>`

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('owner@example.com', 'owner')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  cameraId = await one<string>(
    users.admin,
    "insert into public.cameras (name, place, link) values ('Kirish kamerasi', 'entrance', 'phone') returning id as v",
  )
  key = await one<string>(users.admin, 'select public.camera_key_issue($1) as v', [cameraId])
}, 120_000)

afterAll(async () => {
  await db.close()
})

describe('kamera: ulanish usuli va "ishlayapman"', () => {
  it('usul faqat uch xil boʻladi; eski kameralar — "api"', async () => {
    expect(
      await one(users.admin, 'select link as v from public.cameras where id = $1', [cameraId]),
    ).toBe('phone')
    expect(
      await one(
        users.admin,
        "insert into public.cameras (name, place) values ('Eski usul', 'exit') returning link as v",
      ),
    ).toBe('api')
    await expect(
      one(users.admin, "update public.cameras set link = 'wifi' where id = $1 returning id as v", [
        cameraId,
      ]),
    ).rejects.toThrow(/cameras_link_check/)
  })

  it('ping: kamera "ulandi" boʻladi, yozuv ham, AI ham yoʻq', async () => {
    expect(await lastSeen()).toBeNull()
    const result = await send('{"ping":true}', 'application/json', {
      headers: { authorization: `Bearer ${key}` },
    })
    expect(result).toEqual({
      status: 200,
      body: { ok: true, camera: 'Kirish kamerasi', plates: true, watch_every: null },
    })
    expect(await lastSeen()).not.toBeNull()
    expect(await events()).toBe(0)
    expect(reads).toEqual([])
  })

  it('ish joyini kuzatadigan kamera: raqam oʻqimaydi, necha daqiqada bir rasm kerakligini aytadi', async () => {
    const id = await one<string>(
      users.admin,
      `insert into public.cameras (name, place, link, watch_post, watch_every)
       values ('Kassa', 'other', 'phone', 'cashbox', 10) returning id as v`,
    )
    const watchKey = await one<string>(users.admin, 'select public.camera_key_issue($1) as v', [id])
    expect(await one('anon', 'select public.camera_ping($1) as v', [watchKey])).toMatchObject({
      plates: false,
      watch_every: 10,
    })
    await one(users.admin, 'update public.cameras set is_active = false where id = $1', [id])
    await expect(one('anon', 'select public.camera_ping($1) as v', [watchKey])).rejects.toThrow(
      /CAMERA_INACTIVE/,
    )
  })

  it('begona kalit — rad etiladi', async () => {
    const fake = `kz_${'0'.repeat(64)}`
    expect(
      await send('{"ping":true}', 'application/json', {
        headers: { authorization: `Bearer ${fake}` },
      }),
    ).toMatchObject({ status: 401, body: { error: 'CAMERA_KEY_INVALID' } })
  })

  it('sinov (?test=1): raqam oʻqiladi, lekin bazaga hech narsa yozilmaydi', async () => {
    const before = await lastSeen()
    const result = await send(new Uint8Array(JPEG), 'image/jpeg', {
      query: '?test=1',
      headers: { authorization: `Bearer ${key}` },
    })
    expect(result).toEqual({
      status: 200,
      body: { ok: true, test: true, saved: 0, plate: '01B777BB', confidence: 93 },
    })
    expect(await events()).toBe(0)
    // Sinov — kameraning o'zi emas: "ulandi" belgisi o'zgarmaydi
    expect(await lastSeen()).toBe(before)
    // Begona kalit bilan AI chaqirilmaydi
    reads = []
    expect(
      (
        await send(new Uint8Array(JPEG), 'image/jpeg', {
          query: `?test=1&key=kz_${'0'.repeat(64)}`,
        })
      ).status,
    ).toBe(401)
    expect(reads).toEqual([])
  })
})

describe('IP kamera (HTTP Listening)', () => {
  it('kalit: sarlavhada, manzilda yoki login-parolda', () => {
    const url = 'https://x.test/api/kamera?key=kz_url'
    expect(keyFrom(new Headers(), url)).toBe('kz_url')
    expect(keyFrom(new Headers({ authorization: 'Bearer kz_head' }), url)).toBe('kz_head')
    expect(keyFrom(new Headers({ authorization: `Basic ${btoa('admin:kz_basic')}` }))).toBe(
      'kz_basic',
    )
    expect(keyFrom(new Headers({ authorization: 'Basic ???' }))).toBeNull()
    expect(keyFrom(new Headers(), 'https://x.test/api/kamera')).toBeNull()
  })

  it('anpr.xml + rasmlar: raqamni kamera oʻqigan — AI chaqirilmaydi', async () => {
    const { body, type } = multipart([
      { name: 'anpr.xml', type: 'text/xml', data: anpr('01A123BC') },
      { name: 'licensePlatePicture.jpg', type: 'image/jpeg', data: JPEG },
    ])
    const result = await send(body, type, { query: `?key=${key}` })
    expect(result).toMatchObject({ status: 200, body: { ok: true, saved: 1 } })
    expect(reads).toEqual([])
    expect(
      await raw(
        `select jsonb_build_object('plate', detected_plate, 'ref', device_ref, 'sure', plate_confidence) as v
         from data.camera_events where camera_id = $1`,
        [cameraId],
      ),
    ).toEqual({ plate: '01A123BC', ref: 'evt-01A123BC', sure: 98 })
  })

  it('raqam oʻqilmagan, rasm bor — eng katta rasmni AI oʻqiydi', async () => {
    reads = []
    const { body, type } = multipart([
      { name: 'anpr.xml', type: 'application/xml', data: anpr('unknown') },
      { name: 'small.jpg', type: 'image/jpeg', data: JPEG },
      {
        name: 'detectionPicture.jpg',
        type: 'image/jpeg',
        data: [...JPEG, 13, 10, 45, 45, 9, 9, 9],
      },
    ])
    const result = await send(body, type, { query: `?key=${key}` })
    expect(result).toMatchObject({ status: 200, body: { saved: 1, plate: '01B777BB' } })
    expect(reads).toEqual([
      Buffer.from([...JPEG, 13, 10, 45, 45, 9, 9, 9]).toString('base64').length,
    ])
  })

  it('boshqa hodisa (rasmsiz) — faqat "ishlayapman"', async () => {
    reads = []
    const before = await events()
    const xml =
      '<EventNotificationAlert><eventType>videoloss</eventType><eventState>inactive</eventState></EventNotificationAlert>'
    expect(await send(xml, 'application/xml', { query: `?key=${key}` })).toMatchObject({
      status: 200,
      body: { ok: true, camera: 'Kirish kamerasi' },
    })
    expect(await events()).toBe(before)
    expect(reads).toEqual([])
    expect((await send('yarim', 'multipart/form-data', { query: `?key=${key}` })).status).toBe(400)
  })

  it('kamera soati: mintaqasiz — Toshkent vaqti; adashgan soat tashlanadi', () => {
    const now = Date.parse('2026-12-15T06:00:00Z')
    expect(cameraTime('2026-12-15T10:42:00', now)).toBe('2026-12-15T05:42:00.000Z')
    expect(cameraTime('2026-12-15T10:42:00+05:00', now)).toBe('2026-12-15T05:42:00.000Z')
    expect(cameraTime('1970-01-01T00:00:00Z', now)).toBeUndefined()
    expect(cameraTime('2026-12-15T18:00:00+05:00', now)).toBeUndefined()
    expect(cameraTime('kecha', now)).toBeUndefined()
    expect(plateFromXml('<a:licensePlate>01 A 123 BC</a:licensePlate>', now)).toMatchObject({
      plate: '01A123BC',
    })
    expect(plateFromXml('<licensePlate>No Plate</licensePlate>', now)).toBeNull()
  })
})

describe('terminal: raqami, banki va puli qanday tushishi', () => {
  let bankId = ''

  it('raqam va usul saqlanadi; bir xil raqam ikkinchi marta yozilmaydi', async () => {
    bankId = await one<string>(
      users.owner,
      "insert into public.banks (name, kinds) values ('Kapitalbank', array['uzcard','humo']) returning id as v",
    )
    await one(
      users.admin,
      `insert into public.terminal_sources (name, default_kind, bank_id, terminal_no, intake)
       values ('Kassa terminali', 'uzcard', $1, '9200-1234', 'cheque') returning id as v`,
      [bankId],
    )
    await expect(
      one(
        users.admin,
        `insert into public.terminal_sources (name, terminal_no) values ('Yana', '9200-1234') returning id as v`,
      ),
    ).rejects.toThrow(/terminal_sources_terminal_no_key/)
    await expect(
      one(
        users.admin,
        `insert into public.terminal_sources (name, terminal_no) values ('Xato', 'TID 12') returning id as v`,
      ),
    ).rejects.toThrow(/terminal_sources_terminal_no_check/)
    await expect(
      one(
        users.admin,
        `insert into public.terminal_sources (name, intake) values ('Xato', 'sms') returning id as v`,
      ),
    ).rejects.toThrow(/terminal_sources_intake_check/)
    // Raqamsiz terminallar ko'p bo'lishi mumkin; usul yozilmasa — "api" (eski yozuvlar)
    expect(
      await one(
        users.admin,
        "insert into public.terminal_sources (name, default_kind) values ('Payme', 'payme') returning intake as v",
      ),
    ).toBe('api')
    await expect(
      one(
        users.owner,
        "insert into public.terminal_sources (name) values ('Ega') returning id as v",
      ),
    ).rejects.toThrow()
  })

  it('AI chekdagi raqamdan bankni topadi: yozuvi boshqacharoq boʻlsa ham', async () => {
    const context = () =>
      one<{ terminals: Record<string, string> }>(
        users.cashier,
        'select public.terminal_receipt_ai_context() as v',
      )
    expect((await context()).terminals).toEqual({ '92001234': bankId })

    // O'chirilgan terminal hisobga olinmaydi
    await one(
      users.admin,
      "update public.terminal_sources set is_active = false where terminal_no = '9200-1234' returning id as v",
    )
    expect((await context()).terminals).toEqual({})
  })
})
