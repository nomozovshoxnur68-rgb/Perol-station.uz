import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createAuthUser, createTestDatabase, queryAs } from './db.ts'

/**
 * A-bosqich: xavfsizlik — yagona admin, 2FA (aal2) talabi, kirishlar tarixi,
 * xavfsizlik sozlamalari.
 */

let db: PGlite
const users = { admin: '', owner: '', cashier: '', inactive: '' }

beforeAll(async () => {
  db = await createTestDatabase()
  // Birinchi akkaunt avtomatik admin bo'ladi
  users.admin = await createAuthUser(db, 'admin@example.com', 'Bosh administrator')
  users.owner = await createAuthUser(db, 'owner@example.com', 'Ega')
  users.cashier = await createAuthUser(db, 'cashier@example.com', 'Kassir')
  users.inactive = await createAuthUser(db, 'new@example.com', 'Yangi')
  await db.query("update public.profiles set role = 'owner', is_active = true where id = $1", [
    users.owner,
  ])
  await db.query("update public.profiles set role = 'cashier', is_active = true where id = $1", [
    users.cashier,
  ])
}, 300_000)

afterAll(async () => {
  await db?.close()
})

describe('yagona admin', () => {
  it('admin boshqa odamni admin qila olmaydi', async () => {
    await expect(
      queryAs(db, users.admin, "update public.profiles set role = 'admin' where id = $1", [
        users.owner,
      ]),
    ).rejects.toThrow(/ADMIN_IS_UNIQUE/)
  })

  it('ega ham, kassir ham oʻzini admin qila olmaydi', async () => {
    for (const id of [users.owner, users.cashier]) {
      await expect(
        queryAs(db, id, "update public.profiles set role = 'admin' where id = $1", [id]),
      ).rejects.toThrow(/ONLY_ADMIN_CAN_CHANGE_ROLE/)
    }
  })

  it('bazaning oʻzi ham (server kaliti bilan) ikkinchi adminni qabul qilmaydi', async () => {
    await expect(
      queryAs(db, 'service', "update public.profiles set role = 'admin' where id = $1", [
        users.owner,
      ]),
    ).rejects.toThrow(/profiles_single_admin_idx/)
  })

  it('admin oʻzini tushira olmaydi (oxirgi admin)', async () => {
    await expect(
      queryAs(db, users.admin, "update public.profiles set role = 'owner' where id = $1", [
        users.admin,
      ]),
    ).rejects.toThrow(/LAST_ADMIN/)
  })
})

describe('2FA: admin huquqlari faqat kod bilan', () => {
  it('faqat parol bilan kirgan admin hech qanday maʼlumotni koʻrmaydi', async () => {
    const perms = await queryAs<{ data: Record<string, Record<string, boolean>> }>(
      db,
      users.admin,
      'select public.my_permissions() as data',
      [],
      { aal: 'aal1' },
    )
    const data = perms.rows[0]?.data ?? {}
    expect(Object.values(data).every((flags) => Object.values(flags).every((v) => !v))).toBe(true)

    const income = await queryAs(db, users.admin, 'select id from public.income', [], {
      aal: 'aal1',
    })
    expect(income.rows).toHaveLength(0)

    const others = await queryAs(db, users.admin, 'select id from public.profiles', [], {
      aal: 'aal1',
    })
    // Faqat o'z profilini ko'radi (ilova uni 2FA ekraniga yuboradi)
    expect(others.rows).toEqual([{ id: users.admin }])
  })

  it('faqat parol bilan kirgan admin rol bera olmaydi, admin funksiyalari ishlamaydi', async () => {
    const changed = await queryAs(
      db,
      users.admin,
      'update public.profiles set is_active = false where id = $1 returning id',
      [users.cashier],
      { aal: 'aal1', commit: false },
    )
    expect(changed.rows).toHaveLength(0)

    await expect(
      queryAs(db, users.admin, 'select public.admin_overview()', [], { aal: 'aal1' }),
    ).rejects.toThrow()

    const rolePerms = await queryAs(
      db,
      users.admin,
      "update public.role_permissions set can_delete = true where role = 'cashier' and module = 'finance' returning id",
      [],
      { aal: 'aal1', commit: false },
    )
    expect(rolePerms.rows).toHaveLength(0)
  })

  it('2FA kodi bilan kirgan admin — hamma narsaga ruxsat', async () => {
    const perms = await queryAs<{ data: Record<string, Record<string, boolean>> }>(
      db,
      users.admin,
      'select public.my_permissions() as data',
    )
    const data = perms.rows[0]?.data ?? {}
    expect(Object.values(data).every((flags) => Object.values(flags).every(Boolean))).toBe(true)

    const all = await queryAs(db, users.admin, 'select id from public.profiles')
    expect(all.rows.length).toBe(4)
  })

  it('boshqa rollar uchun 2FA shart emas (ega parol bilan ishlaydi)', async () => {
    const perms = await queryAs<{ data: Record<string, Record<string, boolean>> }>(
      db,
      users.owner,
      'select public.my_permissions() as data',
      [],
      { aal: 'aal1' },
    )
    expect(perms.rows[0]?.data.finance?.view).toBe(true)
  })
})

describe('kirishlar tarixi', () => {
  it('har kim oʻz kirishini yozadi; IP manzilni server aniqlaydi', async () => {
    await queryAs(
      db,
      users.cashier,
      "select public.record_login('login', 'Mozilla/5.0 Test')",
      [],
      { headers: { 'x-forwarded-for': '203.0.113.7, 10.0.0.1' } },
    )
    const own = await queryAs<{ kind: string; ip: string; user_agent: string }>(
      db,
      users.cashier,
      'select kind, ip, user_agent from public.login_events',
    )
    expect(own.rows).toEqual([{ kind: 'login', ip: '203.0.113.7', user_agent: 'Mozilla/5.0 Test' }])
  })

  it('jadvalga toʻgʻridan-toʻgʻri yozib yoki tarixni oʻchirib boʻlmaydi', async () => {
    await expect(
      queryAs(
        db,
        users.cashier,
        "insert into public.login_events (user_id, kind) values ($1, 'login')",
        [users.owner],
      ),
    ).rejects.toThrow(/permission denied/)
    await expect(queryAs(db, users.admin, 'delete from public.login_events')).rejects.toThrow(
      /permission denied/,
    )
  })

  it('notoʻgʻri hodisa turi va tizimga kirmagan odam rad etiladi', async () => {
    await expect(queryAs(db, users.cashier, "select public.record_login('hack')")).rejects.toThrow(
      /BAD_KIND/,
    )
    await expect(queryAs(db, 'anon', "select public.record_login('login')")).rejects.toThrow(
      /permission denied/,
    )
  })

  it('xodim faqat oʻzinikini, admin (2FA bilan) hammasini koʻradi', async () => {
    await queryAs(db, users.owner, "select public.record_login('mfa_failed')")
    const ownerView = await queryAs(db, users.owner, 'select user_id from public.login_events')
    expect(ownerView.rows).toEqual([{ user_id: users.owner }])

    const adminView = await queryAs(db, users.admin, 'select user_id from public.login_events')
    expect(adminView.rows).toHaveLength(2)

    const adminNoMfa = await queryAs(
      db,
      users.admin,
      'select user_id from public.login_events',
      [],
      {
        aal: 'aal1',
      },
    )
    expect(adminNoMfa.rows).toHaveLength(0)
  })

  it('bir daqiqada 30 tadan ortiq yozuv qabul qilinmaydi', async () => {
    for (let i = 0; i < 35; i += 1) {
      await queryAs(db, users.inactive, "select public.record_login('mfa_failed')")
    }
    const count = await db.query<{ n: number }>(
      'select count(*)::int as n from public.login_events where user_id = $1',
      [users.inactive],
    )
    expect(count.rows[0]?.n).toBe(30)
  })
})

describe('xavfsizlik sozlamalari', () => {
  it('xodimlar oʻqiydi, lekin oʻzgartira olmaydi', async () => {
    const read = await queryAs<{ staff_idle_minutes: number }>(
      db,
      users.owner,
      'select staff_idle_minutes from public.security_settings',
    )
    expect(read.rows).toEqual([{ staff_idle_minutes: 60 }])
    const changed = await queryAs(
      db,
      users.owner,
      'update public.security_settings set staff_idle_minutes = 600 returning id',
    )
    expect(changed.rows).toHaveLength(0)
  })

  it('admin (2FA bilan) oʻzgartiradi, chegaradan tashqari qiymat rad etiladi', async () => {
    const changed = await queryAs<{ admin_idle_minutes: number }>(
      db,
      users.admin,
      'update public.security_settings set admin_idle_minutes = 10 returning admin_idle_minutes',
      [],
      { commit: false },
    )
    expect(changed.rows).toEqual([{ admin_idle_minutes: 10 }])
    await expect(
      queryAs(db, users.admin, 'update public.security_settings set admin_idle_minutes = 1'),
    ).rejects.toThrow(/check constraint/)
  })
})
