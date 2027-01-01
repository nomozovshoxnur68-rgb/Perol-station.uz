import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { handleFayl, LINK_SECONDS, presign, s3From } from '../../api/fayl.ts'
import { type Actor, createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * AG bosqich: fayl ombori (UzCloud S3). Haqiqiy baza (PGlite) + haqiqiy server funksiyasi +
 * xotiradagi soxta S3. Tekshiriladigan narsa: fayl buzilmay ko'chadi, begona ocha olmaydi,
 * xato bo'lsa hech narsa yo'qolmaydi. Testlar ketma-ket ishlaydi.
 */

const SITE = 'https://perol-stationuz.vercel.app'
const ENV: Record<string, string | undefined> = {
  VITE_SUPABASE_URL: 'https://demo.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  S3_BUCKET: 'zapravka-123',
  S3_ACCESS_KEY_ID: 'AK',
  S3_SECRET_ACCESS_KEY: 'JUDA-MAXFIY',
}
const BUCKET = 'https://s3.uzcstorage.uz/zapravka-123'
const PDF = Buffer.from('%PDF-1.7\nlitsenziya')
const jpeg = (text: string) =>
  `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(text)]).toString('base64')}`

let db: PGlite
let secret = ''
const users = { admin: '', owner: '', manager: '', cashier: '' }
const ids = { file: '', expense: '', payment: '' }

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

/** Xotiradagi S3: imzosiz so'rovga 403, CORS qoidasi qo'yilmaguncha ruxsat sarlavhasi yo'q */
const s3 = {
  objects: new Map<string, Buffer>(),
  cors: '',
  public: false,
  /** Navbatdagi so'rovlarning natijasini almashtiradi (null — odatdagidek) */
  script: [] as ((() => Response) | null)[],
  calls: [] as string[],
}
const xml = (status: number, code: string) =>
  new Response(`<Error><Code>${code}</Code></Error>`, { status })

function fakeS3(url: URL, init: RequestInit): Response {
  const method = init.method ?? 'GET'
  const signed = url.searchParams.has('X-Amz-Signature')
  const isCors = url.searchParams.has('cors')
  s3.calls.push(`${method} ${url.pathname}${isCors ? '?cors' : ''}`)
  const scripted = s3.script.shift()
  if (scripted) return scripted()
  if (!signed && !s3.public) return xml(403, 'AccessDenied')
  if (isCors) {
    s3.cors = Buffer.from(init.body as Uint8Array).toString()
    return new Response(null, { status: 200 })
  }
  const key = url.pathname.replace('/zapravka-123', '').slice(1)
  if (method === 'PUT') {
    s3.objects.set(key, Buffer.from(init.body as Uint8Array))
    return new Response(null, { status: 200 })
  }
  if (method === 'DELETE') return new Response(null, { status: s3.objects.delete(key) ? 204 : 404 })
  if (key === '') return new Response('<ListBucketResult/>')
  const body = s3.objects.get(key)
  if (!body) return xml(404, 'NoSuchKey')
  const origin = new Headers(init.headers).get('origin')
  const allowed = origin !== null && s3.cors.includes(`<AllowedOrigin>${origin}</AllowedOrigin>`)
  return new Response(new Uint8Array(body), {
    headers: allowed ? { 'Access-Control-Allow-Origin': origin } : {},
  })
}

/** Server funksiyasi → PostgREST o'rniga to'g'ridan-to'g'ri bazaga; token o'rnida odamning id si */
async function fakeFetch(input: string, init: RequestInit): Promise<Response> {
  const url = new URL(input)
  if (url.hostname === 's3.uzcstorage.uz') return fakeS3(url, init)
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

interface CallArgs {
  actor?: string
  key?: string
  body?: unknown
  vars?: typeof ENV
}
async function call(task: string, { actor, key, body, vars = ENV }: CallArgs = {}) {
  const response = await handleFayl(
    new Request(`https://x/api/fayl?task=${task}`, {
      method: 'POST',
      headers: {
        ...(actor ? { Authorization: `Bearer ${actor}` } : {}),
        ...(key ? { 'X-Fayl-Secret': key } : {}),
      },
      body: JSON.stringify(body ?? {}),
    }),
    vars,
    { fetch: fakeFetch, sleep: async () => {}, now: () => Date.now() },
  )
  return { status: response.status, body: (await response.json()) as Record<string, unknown> }
}
const tick = async () => (await call('tick', { key: secret })).body
const open = (actor: string, kind: string, id: string) =>
  call('open', { actor, body: { kind, id } })
const copyOf = async (ref: string) =>
  (
    await db.query<{ storage_key: string; copied_at: string | null; last_error: string | null }>(
      'select storage_key, copied_at, last_error from private.file_copies where ref_id = $1',
      [ref],
    )
  ).rows[0]
const status = () =>
  one<Record<string, unknown>>(users.admin, 'select public.file_store_status() as v')
const saveReceipt = (image: string) =>
  one(users.owner, 'select public.expense_receipt_save($1, $2) as v', [ids.expense, image])
const switchStore = (on: boolean) =>
  one(users.admin, 'select public.file_store_switch($1) as v', [on])
/** Kutish vaqti o'tgan deb hisoblaymiz */
const skipWaiting = () =>
  db.query("update private.file_copies set next_try_at = now() - interval '1 second'")

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.owner = await makeStaff('ega@example.com', 'owner')
  users.manager = await makeStaff('menejer@example.com', 'manager')
  users.cashier = await makeStaff('kassir@example.com', 'cashier')
  secret = await raw('select secret as v from private.file_store')

  await one(users.owner, 'select public.document_save(null, $1::jsonb, $2::jsonb) as v', [
    JSON.stringify({
      kind: 'license',
      title: 'Litsenziya',
      issued_on: '2026-01-01',
      remind_days: 30,
    }),
    JSON.stringify({
      name: 'litsenziya.pdf',
      mime: 'application/pdf',
      data: PDF.toString('base64'),
    }),
  ])
  ids.file = await raw('select id as v from data.document_files')
  ids.expense = await one(
    users.owner,
    `insert into public.expenses (category_id, amount, payment_method)
     select id, 50000, 'cash' from public.finance_categories where type = 'expense' limit 1
     returning id as v`,
  )
  await saveReceipt(jpeg('xarajat'))
  const added = await one<{ id: string }>(
    users.owner,
    'select public.terminal_receipt_add($1::jsonb, $2::jsonb, $3, true) as v',
    [
      JSON.stringify({ kind: 'uzcard', amount: 90000, paid_at: new Date().toISOString() }),
      JSON.stringify({ source: 'manual' }),
      jpeg('terminal'),
    ],
  )
  ids.payment = added.id
}, 300_000)

afterAll(async () => {
  await db?.close()
})

describe('S3 imzosi', () => {
  it('AWS hujjatidagi namuna bilan bir xil imzo chiqadi', () => {
    // https://docs.aws.amazon.com/AmazonS3/latest/API/sigv4-query-string-auth.html
    const url = presign(
      {
        region: 'us-east-1',
        accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
        secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      },
      'GET',
      'https://examplebucket.s3.amazonaws.com/test.txt',
      Date.UTC(2013, 4, 24),
      86400,
    )
    expect(new URL(url).searchParams.get('X-Amz-Signature')).toBe(
      'aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
    )
  })

  it('sozlama: kalit yetishmasa yoki manzil himoyasiz boʻlsa — ulanmaydi', () => {
    expect(s3From(ENV)).toMatchObject({ endpoint: 'https://s3.uzcstorage.uz', region: 'default' })
    expect(s3From({ ...ENV, S3_SECRET_ACCESS_KEY: ' ' })).toBeNull()
    expect(s3From({ ...ENV, S3_BUCKET: 'a/../b' })).toBeNull()
    expect(s3From({ ...ENV, S3_ENDPOINT: 'http://s3.uzcstorage.uz' })).toBeNull()
  })
})

describe('oʻchiq holat (standart): sayt avvalgidek', () => {
  it('hech narsa koʻchmaydi va havola berilmaydi', async () => {
    expect(await one(users.owner, 'select public.file_store_enabled() as v')).toBe(false)
    expect(await tick()).toMatchObject({ copied: 0, failed: 0 })
    expect(s3.calls).toEqual([])
    expect((await open(users.owner, 'document', ids.file)).body).toEqual({ ok: true, file: null })
  })

  it('kalitlar Vercel’ga qoʻyilmagan boʻlsa — aniq xabar', async () => {
    const vars = { ...ENV, S3_BUCKET: undefined }
    expect(await call('check', { actor: users.admin, vars })).toEqual({
      status: 503,
      body: { ok: false, error: 'S3_NOT_CONFIGURED' },
    })
  })
})

describe('kim nima qila oladi', () => {
  it('maxfiy kalitsiz koʻchirish ham, faylni olish ham mumkin emas', async () => {
    expect((await call('tick')).status).toBe(401)
    expect((await call('tick', { actor: users.admin })).status).toBe(401)
    expect((await call('tick', { key: 'a'.repeat(64) })).status).toBe(403)
    for (const actor of ['anon', users.admin]) {
      await expect(
        one(actor, 'select public.file_copy_next($1) as v', ['a'.repeat(64)]),
      ).rejects.toThrow(/FORBIDDEN|permission denied/)
      await expect(one(actor, 'select secret as v from private.file_store')).rejects.toThrow(
        /permission denied/,
      )
    }
    // Admin maxfiy kalitni bilib qolsa ham: bu funksiyalar odamlarga umuman yopiq
    await expect(
      one(users.admin, 'select public.file_copy_next($1) as v', [secret]),
    ).rejects.toThrow(/permission denied/)
  })

  it('holat, yoqish va tekshirish — faqat admin', async () => {
    for (const sql of ['file_store_status()', 'file_store_switch(true)', 'file_store_run()']) {
      await expect(one(users.owner, `select public.${sql} as v`)).rejects.toThrow(/FORBIDDEN/)
      await expect(one('anon', `select public.${sql} as v`)).rejects.toThrow(/permission denied/)
    }
    expect((await call('check', { actor: users.owner })).status).toBe(403)
  })
})

describe('ulanishni tekshirish', () => {
  it('ochiq ombor rad etiladi — hujjatlar hammaga koʻrinib qolmasin', async () => {
    s3.public = true
    const result = await call('check', { actor: users.admin })
    s3.public = false
    expect(result.body).toEqual({ ok: false, error: 'S3_PUBLIC' })
    expect(s3.objects.size).toBe(0)
  })

  it('notoʻgʻri kalit va yoʻq bucket — aniq xabar', async () => {
    s3.script = [() => xml(403, 'SignatureDoesNotMatch')]
    expect((await call('check', { actor: users.admin })).body.error).toBe('S3_AUTH')
    s3.script = [() => xml(404, 'NoSuchBucket')]
    expect((await call('check', { actor: users.admin })).body.error).toBe('S3_BUCKET')
    // Access Key o'rniga Secret Key qo'yilgan (ichida "/" bor): UzCloud shunday javob beradi
    s3.script = [() => xml(400, 'InvalidArgument')]
    expect((await call('check', { actor: users.admin })).body.error).toBe('S3_AUTH')
    // Notanish xato: UzCloud'ning o'z kodi javobda qoladi
    s3.script = [() => xml(400, 'NewCode')]
    expect((await call('check', { actor: users.admin })).body).toEqual({
      ok: false,
      error: 'S3_FAILED',
      detail: 'PUT 400 NewCode',
    })
  })

  it('CORS qoidasini oʻzi qoʻyadi (faqat shu sayt, faqat oʻqish) va izini tozalaydi', async () => {
    expect((await call('check', { actor: users.admin })).body).toEqual({ ok: true })
    expect(s3.cors).toContain(`<AllowedOrigin>${SITE}</AllowedOrigin>`)
    expect(s3.cors.match(/<AllowedMethod>\w+/g)).toEqual(['<AllowedMethod>GET'])
    expect(s3.objects.size).toBe(0)
    // Ikkinchi marta: qoida bor, qayta yozilmaydi
    s3.calls = []
    await call('check', { actor: users.admin })
    expect(s3.calls.length).toBeGreaterThan(0)
    expect(s3.calls.some((line) => line.endsWith('?cors'))).toBe(false)
  })
})

describe('koʻchirish', () => {
  it('UzCloud ishlamasa: fayl bazada turadi, xato yoziladi, keyinroq qayta uriniladi', async () => {
    await switchStore(true)
    s3.script = Array.from({ length: 3 }, () => () => xml(503, 'SlowDown'))
    s3.calls = []
    // 5xx — uch marta uriniladi; bitta fayl yiqilsa qolganlari ko'chaveradi
    expect(await tick()).toMatchObject({ copied: 2, failed: 1, error: 'S3_FAILED' })
    expect(s3.calls.slice(0, 3).every((line) => line.startsWith('PUT'))).toBe(true)
    expect(await status()).toMatchObject({
      enabled: true,
      total: 3,
      copied: 2,
      failed: 1,
      last_error: 'S3_FAILED',
    })
    // Kutish vaqti tugamaguncha qayta urinilmaydi
    expect(await tick()).toMatchObject({ copied: 0, failed: 0 })
    await skipWaiting()
    expect(await tick()).toMatchObject({ copied: 1, failed: 0 })
    expect(await status()).toMatchObject({ copied: 3, failed: 0, last_error: null })
    // Bazadagi asli joyida
    expect(await raw('select count(*)::int as v from data.document_files')).toBe(1)
    expect(await raw('select image as v from data.expense_receipts')).toBe(jpeg('xarajat'))
  })

  it('koʻchgan fayllar asliga bitma-bit teng, manzilida ism yoʻq', async () => {
    const document = await copyOf(ids.file)
    expect(document?.storage_key).toMatch(/^document\/\d{4}\/[0-9a-f-]{36}\.pdf$/)
    expect(s3.objects.get(document?.storage_key ?? '')?.equals(PDF)).toBe(true)
    const receipt = await copyOf(ids.expense)
    expect(s3.objects.get(receipt?.storage_key ?? '')?.toString('base64')).toBe(
      jpeg('xarajat').split(',')[1],
    )
    expect(s3.objects.size).toBe(3)
  })

  it('UzCloud buzuq saqlasa — koʻchgan deb hisoblanmaydi', async () => {
    await saveReceipt(jpeg('yangi chek'))
    s3.script = [null, () => new Response('buzuq')]
    expect(await tick()).toMatchObject({ copied: 0, failed: 1, error: 'S3_MISMATCH' })
    const waiting = await copyOf(ids.expense)
    expect(waiting?.copied_at).toBeNull()
    await skipWaiting()
    expect(await tick()).toMatchObject({ copied: 1 })
    // Qayta urinish o'sha manzilga yozadi — omborda egasiz fayl qolmaydi
    expect((await copyOf(ids.expense))?.storage_key).toBe(waiting?.storage_key)
  })

  it('kalit ishlamay qolsa — birinchi xatodayoq toʻxtaydi', async () => {
    await db.query('update private.file_copies set copied_at = null')
    await skipWaiting()
    s3.script = [() => xml(403, 'InvalidAccessKeyId')]
    s3.calls = []
    expect(await tick()).toMatchObject({ copied: 0, failed: 1, error: 'S3_AUTH' })
    expect(s3.calls).toHaveLength(1)
    await skipWaiting()
    expect(await tick()).toMatchObject({ copied: 3 })
  })

  it('oʻqib boʻlmaydigan rasm navbatni toʻxtatmaydi', async () => {
    const setImage = (image: string) =>
      db.query('update data.terminal_receipts set image = $1 where payment_id = $2', [
        image,
        ids.payment,
      ])
    // base64 uzunligi noto'g'ri: shakli tekshiruvdan o'tadi, lekin ochilmaydi
    await setImage('data:image/jpeg;base64,AAAAA')
    await saveReceipt(jpeg('uchinchi chek'))
    expect(await tick()).toMatchObject({ copied: 1, failed: 0 })
    expect(await copyOf(ids.payment)).toMatchObject({
      copied_at: null,
      last_error: 'CONTENT_INVALID',
    })
    await setImage(jpeg('terminal'))
    expect(await tick()).toMatchObject({ copied: 1 })
  })

  it('bir vaqtda ikki ishga tushirish bitta faylni ikki marta olmaydi', async () => {
    await saveReceipt(jpeg('tortinchi chek'))
    const next = () =>
      one<{ key: string; sha256: string } | null>('anon', 'select public.file_copy_next($1) as v', [
        secret,
      ])
    const first = await next()
    expect(first?.key).toMatch(/^expense\//)
    expect(await next()).toBeNull()
    // Shu orada chek yana almashtirildi: eski nusxa "tayyor" bo'lib qolmaydi
    await saveReceipt(jpeg('beshinchi chek'))
    expect(
      await one('anon', 'select public.file_copy_done($1, $2, $3) as v', [
        secret,
        first?.key,
        first?.sha256,
      ]),
    ).toBe(false)
    expect(await tick()).toMatchObject({ copied: 1 })
  })
})

describe('ochish', () => {
  it('ruxsati bor odam 5 daqiqalik havola oladi, maxfiy kalit javobda yoʻq', async () => {
    const views = await raw<number>('select count(*)::int as v from data.document_views')
    const { body } = await open(users.owner, 'document', ids.file)
    const file = body.file as { url: string; name: string; mime: string; size: number }
    expect(file).toMatchObject({
      name: 'litsenziya.pdf',
      mime: 'application/pdf',
      size: PDF.length,
    })
    expect(file.url.startsWith(`${BUCKET}/document/`)).toBe(true)
    expect(new URL(file.url).searchParams.get('X-Amz-Expires')).toBe(String(LINK_SECONDS))
    expect(JSON.stringify(body)).not.toContain(ENV.S3_SECRET_ACCESS_KEY)
    const bytes = Buffer.from(await (await fakeFetch(file.url, {})).arrayBuffer())
    expect(bytes.equals(PDF)).toBe(true)
    // Kim ochgani avvalgidek jurnalga tushadi
    expect(await raw('select count(*)::int as v from data.document_views')).toBe(views + 1)
  })

  it('ruxsati yoʻq odam havola olmaydi — bazadagi qoida bilan bir xil', async () => {
    expect((await open(users.manager, 'document', ids.file)).status).toBe(403)
    expect((await open(users.cashier, 'document', ids.file)).status).toBe(403)
    // Kassir boshqa odam yozgan xarajatning chekini ko'rmaydi (bazada ham null)
    expect((await open(users.cashier, 'expense', ids.expense)).body.file).toBeFalsy()
    expect((await open(users.owner, 'expense', ids.expense)).body.file).toBeTruthy()
    expect((await open(users.owner, 'terminal', ids.payment)).body.file).toBeTruthy()
    expect((await call('open', { body: { kind: 'document', id: ids.file } })).status).toBe(401)
    expect((await open(users.owner, 'boshqa', ids.file)).status).toBe(400)
  })

  it('boshqa shoxobchaning fayli ochilmaydi', async () => {
    const branch = await raw<string>(
      "insert into public.branches (name_uz, name_ru) values ('Ikkinchi', 'Второй') returning id as v",
    )
    const own = await raw('select branch_id as v from data.document_files')
    await db.query('update data.document_files set branch_id = $1', [branch])
    expect((await open(users.owner, 'document', ids.file)).status).toBe(404)
    await db.query('update data.document_files set branch_id = $1', [own])
  })
})

describe('oʻchirish va savat', () => {
  it('chek oʻchirilsa UzCloud’dagisi 30 kun turadi, keyin oʻchadi', async () => {
    const key = (await copyOf(ids.expense))?.storage_key ?? ''
    await saveReceipt('')
    expect(await copyOf(ids.expense)).toBeUndefined()
    expect(await tick()).toMatchObject({ deleted: 0 })
    expect(s3.objects.has(key)).toBe(true)

    await db.query("update private.file_trash set delete_after = now() - interval '1 minute'")
    const due = await raw<number>('select count(*)::int as v from private.file_trash')
    s3.script = Array.from({ length: 3 }, () => () => xml(500, 'InternalError'))
    expect(await tick()).toMatchObject({ deleted: 0, error: 'S3_FAILED' })
    expect(await raw('select count(*)::int as v from private.file_trash')).toBe(due)
    expect(await tick()).toMatchObject({ deleted: due, error: null })
    // Omborda faqat ikkita tirik fayl qoldi
    expect([...s3.objects.keys()].map((name) => name.split('/')[0]).sort()).toEqual([
      'document',
      'terminal',
    ])
  })

  it('oʻchirib qoʻyilsa — darhol bazadan oʻqishga qaytadi', async () => {
    await switchStore(false)
    expect((await open(users.owner, 'document', ids.file)).body.file).toBeNull()
    expect(await one(users.owner, 'select public.file_store_enabled() as v')).toBe(false)
  })
})

describe('avtomatik chaqiruv', () => {
  it('pg_net boʻlmasa — aniq xabar; boʻlsa — faqat ish bor paytda chaqiradi', async () => {
    const run = () => one(users.admin, 'select public.file_store_run() as v')
    await expect(run()).rejects.toThrow(/FILE_STORE_OFF/)
    await switchStore(true)
    await expect(run()).rejects.toThrow(/FILE_NET_MISSING/)
    await db.exec(`
      create schema net;
      create table net.calls (url text, headers jsonb);
      create function net.http_post(url text, body jsonb, headers jsonb, timeout_milliseconds integer)
      returns bigint language sql as $$
        insert into net.calls (url, headers) values (url, headers) returning 1::bigint
      $$;`)
    const calls = () => raw<number>('select count(*)::int as v from net.calls')
    await db.query('select private.file_store_tick()')
    expect(await calls()).toBe(0)
    await saveReceipt(jpeg('yana bitta'))
    await db.query('select private.file_store_tick()')
    await run()
    expect(await calls()).toBe(2)
    expect(await raw("select headers ->> 'X-Fayl-Secret' as v from net.calls limit 1")).toBe(secret)
    expect(await raw('select url as v from net.calls limit 1')).toBe(`${SITE}/api/fayl?task=tick`)
    await switchStore(false)
    await db.query('select private.file_store_tick()')
    expect(await calls()).toBe(2)
  })
})
