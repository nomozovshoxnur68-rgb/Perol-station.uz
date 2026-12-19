import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * QR kod bilan kirish (faqat admin): telefonni ulash, kompyuterning bir martalik so'rovi,
 * telefondan tasdiqlash va sessiyaning admin huquqini olishi/yo'qotishi.
 */

let db: PGlite
const users = { admin: '', owner: '' }

/** Uchta alohida kompyuter (brauzer sessiyasi) */
const PC = '11111111-1111-4111-8111-111111111111'
const OTHER_PC = '22222222-2222-4222-8222-222222222222'
const CODE_PC = '33333333-3333-4333-8333-333333333333'

const AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0'

interface CallOptions {
  aal?: 'aal1' | 'aal2'
  session?: string
  headers?: Record<string, string>
}
async function call<T>(
  actor: string,
  sql: string,
  params: unknown[] = [],
  options: CallOptions = {},
): Promise<T> {
  return (await queryAs<{ v: T }>(db, actor, sql, params, options)).rows[0]?.v as T
}

/** Parol bilan kirgan, lekin hali tasdiqlanmagan sessiya */
const password = (session: string): CallOptions => ({ aal: 'aal1', session })

const role = (session: string) =>
  call<string | null>(users.admin, 'select private.user_role()::text as v', [], password(session))
const start = (session = PC) =>
  call<{ phones: number; token?: string }>(
    users.admin,
    'select public.qr_login_start($1) as v',
    [AGENT],
    { ...password(session), headers: { 'cf-connecting-ip': '213.230.64.10' } },
  )
const state = (token: string | null = null, session = PC) =>
  call<{ verified: boolean; qr: boolean; request: string | null }>(
    users.admin,
    'select public.qr_login_state($1) as v',
    [token],
    password(session),
  )
const answer = (token: string, key: string, allow = true) =>
  call('anon', 'select public.qr_login_answer($1, $2, $3) as v', [token, key, allow])

async function pair(name = 'Chrome · Android'): Promise<string> {
  const { code } = await call<{ code: string }>(
    users.admin,
    'select public.qr_phone_pair_start() as v',
    [],
    { aal: 'aal2', session: CODE_PC },
  )
  const phone = await call<{ key: string; name: string }>(
    'anon',
    'select public.qr_phone_pair_finish($1, $2) as v',
    [code, name],
  )
  expect(phone.name).toBe(name)
  return phone.key
}

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Bosh administrator')
  users.owner = await createAuthUser(db, 'owner@example.com', 'Ega')
  await db.query("update public.profiles set role = 'owner', is_active = true where id = $1", [
    users.owner,
  ])
}, 300_000)

afterAll(async () => {
  await db?.close()
})

beforeEach(async () => {
  await db.exec(`
    delete from private.admin_phones;
    delete from private.admin_phone_pairs;
    delete from private.admin_login_requests;
    delete from public.login_events;
  `)
})

describe('telefonni ulash', () => {
  it('kalit faqat telefonga beriladi, bazada esa faqat xeshi turadi', async () => {
    const key = await pair()
    expect(key).toMatch(/^zq_[0-9a-f]{64}$/)

    const stored = await db.query<{ row: string }>(
      'select to_jsonb(p)::text as row from private.admin_phones p',
    )
    expect(stored.rows).toHaveLength(1)
    expect(stored.rows[0]?.row).not.toContain(key)

    const phones = await call<{ name: string }[]>(users.admin, 'select public.qr_phones() as v')
    expect(phones.map((phone) => phone.name)).toEqual(['Chrome · Android'])
  })

  it('ulash kodi bir martalik va 5 daqiqalik', async () => {
    const begin = () =>
      call<{ code: string }>(users.admin, 'select public.qr_phone_pair_start() as v')
    const finish = (code: string) =>
      call('anon', 'select public.qr_phone_pair_finish($1) as v', [code])

    const first = await begin()
    await finish(first.code)
    await expect(finish(first.code)).rejects.toThrow(/QR_EXPIRED/)

    const second = await begin()
    await db.exec("update private.admin_phone_pairs set expires_at = now() - interval '1 second'")
    await expect(finish(second.code)).rejects.toThrow(/QR_EXPIRED/)
    await expect(finish('zu_' + '0'.repeat(64))).rejects.toThrow(/QR_EXPIRED/)
  })

  it('faqat 6 xonali kod bilan ochilgan admin sessiyasi telefon ulay oladi', async () => {
    const begin = (actor: string, options: CallOptions) =>
      call(actor, 'select public.qr_phone_pair_start() as v', [], options)

    await expect(begin(users.owner, { aal: 'aal2' })).rejects.toThrow(/ONLY_ADMIN/)
    await expect(begin(users.admin, password(PC))).rejects.toThrow(/ONLY_ADMIN/)
    await expect(begin('anon', {})).rejects.toThrow(/permission denied/)

    // QR bilan kirgan sessiya — admin, lekin yangi telefon ulay olmaydi
    const key = await pair()
    const { token } = await start()
    await answer(token ?? '', key)
    expect(await role(PC)).toBe('admin')
    await expect(begin(users.admin, password(PC))).rejects.toThrow(/CODE_SESSION_REQUIRED/)
  })

  it('koʻpi bilan 5 ta telefon', async () => {
    for (let index = 1; index <= 5; index += 1) await pair(`Telefon ${index}`)
    await expect(pair('Telefon 6')).rejects.toThrow(/QR_PHONE_LIMIT/)
  })
})

describe('QR kod bilan kirish', () => {
  it('telefon tasdiqlagach aynan oʻsha sessiya admin boʻladi, boshqasi — yoʻq', async () => {
    const key = await pair()
    expect(await role(PC)).toBeNull()
    expect(await state()).toEqual({ verified: false, qr: true, request: null })

    const { token, phones } = await start()
    expect(phones).toBe(1)
    expect(token).toMatch(/^zl_[0-9a-f]{64}$/)
    expect((await state(token)).request).toBe('waiting')
    // QR kodning holatini faqat o'sha sessiya ko'radi
    expect((await state(token, OTHER_PC)).request).toBeNull()

    // Telefon qaysi kompyuter ekanini ko'radi
    const info = await call<{ ip: string; user_agent: string }>(
      'anon',
      'select public.qr_login_info($1, $2) as v',
      [token, key],
    )
    expect(info).toMatchObject({ ip: '213.230.64.10', user_agent: AGENT })

    await answer(token ?? '', key)
    expect(await state(token)).toEqual({ verified: true, qr: true, request: 'approved' })
    expect(await role(PC)).toBe('admin')
    // Parolni bilgan boshqa kompyuter baribir kira olmaydi
    expect(await role(OTHER_PC)).toBeNull()
    expect((await state(null, OTHER_PC)).verified).toBe(false)

    const events = await db.query<{ kind: string; ip: string }>(
      "select kind, ip from public.login_events where kind like 'qr_%' order by id",
    )
    expect(events.rows.map((event) => event.kind)).toEqual(['qr_phone_added', 'qr_ok'])
    expect(events.rows[1]?.ip).toBe('213.230.64.10')
  })

  it('tasdiqlangan sessiya maʼlumotlarni ham koʻradi (RLS)', async () => {
    const key = await pair()
    const profiles = () =>
      queryAs(db, users.admin, 'select id from public.profiles', [], password(PC))
    expect((await profiles()).rows).toHaveLength(1)
    await answer((await start()).token ?? '', key)
    expect((await profiles()).rows).toHaveLength(2)
  })

  it('"Bu men emas" — sessiya yopiq qoladi va tarixga yoziladi', async () => {
    const key = await pair()
    const { token } = await start()
    await answer(token ?? '', key, false)
    expect(await state(token)).toEqual({ verified: false, qr: true, request: 'denied' })
    expect(await role(PC)).toBeNull()
    // Rad etilgan so'rovni keyin tasdiqlab bo'lmaydi
    await expect(answer(token ?? '', key)).rejects.toThrow(/QR_EXPIRED/)
    const events = await db.query<{ n: number }>(
      "select count(*)::int as n from public.login_events where kind = 'qr_denied'",
    )
    expect(events.rows[0]?.n).toBe(1)
  })

  it('ikki varaq ochiq boʻlsa, ikkalasining QR kodi ham ishlaydi', async () => {
    const key = await pair()
    const first = await start()
    const second = await start()
    expect((await state(second.token)).request).toBe('waiting')
    await answer(first.token ?? '', key)
    expect(await state(second.token)).toMatchObject({ verified: true, request: 'waiting' })

    for (let index = 0; index < 12; index += 1) await start()
    const kept = await db.query<{ n: number }>(
      'select count(*)::int as n from private.admin_login_requests',
    )
    expect(kept.rows[0]?.n).toBe(10)
  })

  it('muddati oʻtgan yoki ishlatilgan QR kod ishlamaydi', async () => {
    const key = await pair()
    const old = await start()
    await db.exec(
      "update private.admin_login_requests set expires_at = now() - interval '1 second'",
    )
    expect((await state(old.token)).request).toBe('expired')
    await expect(answer(old.token ?? '', key)).rejects.toThrow(/QR_EXPIRED/)

    const used = await start()
    await answer(used.token ?? '', key)
    await expect(answer(used.token ?? '', key)).rejects.toThrow(/QR_EXPIRED/)
  })

  it('ulanmagan telefon yoki notoʻgʻri kalit tasdiqlay olmaydi', async () => {
    await pair()
    const { token } = await start()
    for (const key of ['zq_' + '0'.repeat(64), '', 'qisqa']) {
      await expect(answer(token ?? '', key)).rejects.toThrow(/QR_PHONE_UNKNOWN/)
    }
    expect(await role(PC)).toBeNull()
  })

  it('telefon ulanmagan boʻlsa QR kod berilmaydi; xodim esa umuman soʻray olmaydi', async () => {
    expect(await start()).toEqual({ phones: 0 })
    expect((await state()).qr).toBe(false)
    await pair()
    const asOwner = password(PC)
    await expect(
      call(users.owner, 'select public.qr_login_start() as v', [], asOwner),
    ).rejects.toThrow(/ONLY_ADMIN/)
    expect(await call(users.owner, 'select public.qr_login_state() as v', [], asOwner)).toEqual({
      verified: false,
      qr: false,
      request: null,
    })
    // Sessiyasi noma'lum token bilan ham bo'lmaydi
    await expect(
      call(users.admin, 'select public.qr_login_start() as v', [], { aal: 'aal1' }),
    ).rejects.toThrow(/ONLY_ADMIN/)
  })
})

describe('huquqni qaytarib olish', () => {
  it('telefon uzilsa — u ochgan sessiya ham darhol yopiladi', async () => {
    const key = await pair()
    await answer((await start()).token ?? '', key)
    expect(await role(PC)).toBe('admin')

    const [phone] = await call<{ id: string }[]>(users.admin, 'select public.qr_phones() as v')
    await call(users.admin, 'select public.qr_phone_remove($1) as v', [phone?.id])
    expect(await role(PC)).toBeNull()
    expect((await state()).verified).toBe(false)
    await expect(answer('zl_' + '0'.repeat(64), key)).rejects.toThrow(/QR_PHONE_UNKNOWN/)
    // 6 xonali kod bilan kirish esa ishlayveradi
    expect(await call(users.admin, 'select private.user_role()::text as v')).toBe('admin')
  })

  it('ikkinchi bosqichsiz telefonlarni koʻrib ham, uzib ham boʻlmaydi', async () => {
    await pair()
    await expect(
      call(users.admin, 'select public.qr_phones() as v', [], password(PC)),
    ).rejects.toThrow(/ONLY_ADMIN/)
    await expect(
      call(users.admin, 'select public.qr_phone_remove(gen_random_uuid()) as v', [], password(PC)),
    ).rejects.toThrow(/ONLY_ADMIN/)
    await expect(call(users.owner, 'select public.qr_phones() as v')).rejects.toThrow(/ONLY_ADMIN/)
  })

  it('brauzer QR hodisalarini tarixga oʻzi yoza olmaydi', async () => {
    await expect(call(users.admin, "select public.record_login('qr_ok') as v")).rejects.toThrow(
      /BAD_KIND/,
    )
  })

  it('jadvallar va server funksiyasi API orqali yopiq', async () => {
    for (const table of [
      'admin_phones',
      'admin_phone_pairs',
      'admin_login_requests',
      'admin_sessions',
    ]) {
      await expect(
        queryAs(db, users.admin, `select * from private.${table}`),
        table,
      ).rejects.toThrow(/permission denied/)
    }
    const sql = 'select public.admin_session_approved($1, $2) as v'
    await expect(call(users.admin, sql, [users.admin, PC])).rejects.toThrow(/permission denied/)

    const key = await pair()
    await answer((await start()).token ?? '', key)
    expect(await call('service', sql, [users.admin, PC])).toBe(true)
    expect(await call('service', sql, [users.admin, OTHER_PC])).toBe(false)
    expect(await call('service', sql, [users.owner, PC])).toBe(false)
  })
})
