import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAuthUser, createTestDatabase, queryAs } from './db.ts'

/** Qo'shimcha admin: faqat SQL Editor'dan qo'shiladi, xohlansa faqat parol bilan kiradi. */

let db: PGlite
const users = { admin: '', second: '', owner: '' }
const SESSION = '11111111-1111-4111-8111-111111111111'

const add = (email: string, passwordOnly: boolean) =>
  db.query('select private.add_extra_admin($1, $2)', [email, passwordOnly])

const roleOf = async (id: string, aal: 'aal1' | 'aal2') =>
  (
    await queryAs<{ v: string | null }>(db, id, 'select private.user_role()::text as v', [], {
      aal,
      session: SESSION,
    })
  ).rows[0]?.v

const approved = async (id: string) =>
  (
    await queryAs<{ v: boolean }>(
      db,
      'service',
      'select public.admin_session_approved($1, $2) as v',
      [id, SESSION],
    )
  ).rows[0]?.v

beforeAll(async () => {
  db = await createTestDatabase()
  users.admin = await createAuthUser(db, 'admin@example.com', 'Admin')
  users.second = await createAuthUser(db, 'second@example.com', 'Ikkinchi')
  users.owner = await createAuthUser(db, 'owner@example.com', 'Ega')
  await db.query("update public.profiles set role = 'owner', is_active = true where id = any($1)", [
    [users.second, users.owner],
  ])
}, 300_000)

afterAll(async () => {
  await db?.close()
})

describe('qoʻshimcha admin', () => {
  it('ilovadan ham, server kaliti bilan ham chaqirib boʻlmaydi', async () => {
    for (const actor of [users.admin, users.owner, 'service', 'anon']) {
      await expect(
        queryAs(db, actor, "select private.add_extra_admin('owner@example.com', true)"),
      ).rejects.toThrow(/permission denied/)
      await expect(queryAs(db, actor, 'select * from private.extra_admins')).rejects.toThrow(
        /permission denied/,
      )
    }
  })

  it('akkaunti yoʻq email va asosiy admin rad etiladi', async () => {
    await expect(add('yoq@example.com', true)).rejects.toThrow(/XODIM TOPILMADI/)
    await expect(add('admin@example.com', true)).rejects.toThrow(/ASOSIY ADMIN/)
  })

  it('faqat parol bilan toʻliq admin boʻladi, asosiy adminda 2FA qoladi', async () => {
    await add(' Second@Example.com ', true)
    expect(await roleOf(users.second, 'aal1')).toBe('admin')
    expect(await roleOf(users.admin, 'aal1')).toBeNull()
    expect(await roleOf(users.admin, 'aal2')).toBe('admin')

    const all = await queryAs(db, users.second, 'select id from public.profiles', [], {
      aal: 'aal1',
    })
    expect(all.rows).toHaveLength(3)

    // Ilova shu javobga qarab 2FA ekranini ko'rsatmaydi (supabaseGateway mfa.status)
    const state = await queryAs<{ v: { verified: boolean } }>(
      db,
      users.second,
      'select public.qr_login_state() as v',
      [],
      { aal: 'aal1', session: SESSION },
    )
    expect(state.rows[0]?.v.verified).toBe(true)

    // admin-users server funksiyasi
    expect(await approved(users.second)).toBe(true)
    expect(await approved(users.admin)).toBe(false)
    expect(await approved(users.owner)).toBe(false)
  })

  it('uchinchi odamni hech kim admin qila olmaydi', async () => {
    const sql = "update public.profiles set role = 'admin' where id = $1"
    for (const actor of [users.admin, users.second, 'service']) {
      await expect(queryAs(db, actor, sql, [users.owner])).rejects.toThrow(/ADMIN_IS_UNIQUE/)
    }
  })

  it('telefon kodini qaytadan majburiy qilsa boʻladi', async () => {
    await add('second@example.com', false)
    expect(await roleOf(users.second, 'aal1')).toBeNull()
    expect(await roleOf(users.second, 'aal2')).toBe('admin')
    expect(await approved(users.second)).toBe(false)
  })

  it('adminlikdan olinsa ruxsati ham tugaydi', async () => {
    await add('second@example.com', true)
    await queryAs(db, users.admin, "update public.profiles set role = 'owner' where id = $1", [
      users.second,
    ])
    const left = await db.query('select 1 from private.extra_admins')
    expect(left.rows).toHaveLength(0)
    await expect(
      queryAs(db, 'service', "update public.profiles set role = 'admin' where id = $1", [
        users.second,
      ]),
    ).rejects.toThrow(/ADMIN_IS_UNIQUE/)
  })
})
