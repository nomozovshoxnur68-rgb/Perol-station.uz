import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  buildSqlEditorFile,
  LIVE_MIGRATION,
  OUTPUT_PATH,
  pendingMigrations,
} from '../sql-editor/build.ts'
import { createTestDatabase } from './db.ts'

/**
 * supabase/sql-editor/bazani-yangilash.sql — Supabase SQL Editor'ga BITTA joylanadigan fayl
 * (npm run sql:build yig'adi).
 *
 * SQL Editor butun matnni bitta so'rov qilib yuboradi. Shuni takrorlaymiz: jonli bazadagi
 * migratsiyalar ustiga fayl bir urinishda (db.exec) ishga tushiriladi — ikki marta
 * (ikkinchisida — aniq xabar bilan to'xtashi va hech narsani o'zgartirmasligi kerak). Natija
 * migratsiyalarni alohida qo'shgandagi baza bilan aynan bir xil bo'lishi shart.
 */

const COMBINED = readFileSync(OUTPUT_PATH, 'utf8')
// Jonli bazadagi holat: LIVE_MIGRATION va undan oldingilar
const LIVE_NOW = (file: string) => file <= LIVE_MIGRATION

// Bazaning tuzilishi: jadval ustunlari, funksiyalar, RLS qoidalari, triggerlar,
// indekslar, cheklovlar, ruxsatlar va rollar ro'yxati
const SNAPSHOT = `
  select 'column' as kind, c.relname || '.' || a.attname || ' ' || format_type(a.atttypid, a.atttypmod)
    || case when a.attnotnull then ' not null' else '' end as item
  from pg_attribute a
  join pg_class c on c.oid = a.attrelid
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname in ('public', 'private', 'data') and c.relkind in ('r', 'v')
    and a.attnum > 0 and not a.attisdropped
  union all
  select 'function', n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid)
    || ') ' || md5(replace(p.prosrc, chr(13), '')) || ' definer=' || p.prosecdef
    || ' acl=' || coalesce(array_to_string(p.proacl::text[], ','), '')
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private')
  union all
  select 'policy', tablename || '.' || policyname || ' ' || cmd || ' '
    || coalesce(qual, '') || ' | ' || coalesce(with_check, '')
  from pg_policies where schemaname in ('public', 'data')
  union all
  select 'trigger', pg_get_triggerdef(oid) from pg_trigger where not tgisinternal
  union all
  select 'index', indexdef from pg_indexes where schemaname in ('public', 'data')
  union all
  select 'constraint', conrelid::regclass::text || '.' || conname || ' ' || pg_get_constraintdef(oid)
  from pg_constraint where connamespace in ('public'::regnamespace, 'data'::regnamespace)
  union all
  select 'grant', table_schema || '.' || table_name || ' ' || grantee || ' ' || privilege_type
  from information_schema.role_table_grants where table_schema in ('public', 'data')
  union all
  select 'rls', relname || ' ' || relrowsecurity
  from pg_class where relnamespace in ('public'::regnamespace, 'data'::regnamespace) and relkind = 'r'
  union all
  select 'enum', t.typname || ' ' || string_agg(e.enumlabel, ',' order by e.enumsortorder)
  from pg_enum e join pg_type t on t.oid = e.enumtypid group by t.typname
  union all
  select 'role_permission', role || ' ' || module || ' ' || can_view || can_create || can_edit || can_delete
  from public.role_permissions
  order by 1, 2
`

async function snapshot(db: PGlite): Promise<string[]> {
  const result = await db.query<{ kind: string; item: string }>(SNAPSHOT)
  return result.rows.map((row) => `${row.kind}: ${row.item}`)
}

let separate: PGlite
let pasted: PGlite

beforeAll(async () => {
  ;[separate, pasted] = await Promise.all([createTestDatabase(), createTestDatabase(LIVE_NOW)])
}, 300_000)

afterAll(async () => {
  await Promise.all([separate?.close(), pasted?.close()])
})

describe('SQL Editor uchun bitta fayl (bazani yangilash)', () => {
  it('fayl eskirmagan: migratsiyalardan qayta yigʻilgani bilan bir xil (npm run sql:build)', () => {
    expect(COMBINED.replace(/\r\n/g, '\n')).toBe(buildSqlEditorFile())
  })

  it('jonli bazadagi holatga bir urinishda xatosiz joylanadi', async () => {
    await expect(pasted.exec(COMBINED)).resolves.toBeDefined()
  })

  it('qayta ishga tushirilsa — aniq xabar bilan toʻxtaydi, hech narsa oʻzgarmaydi', async () => {
    const before = await snapshot(pasted)
    await expect(pasted.exec(COMBINED)).rejects.toThrow(/ALLAQACHON QOʻSHILGAN/)
    expect(await snapshot(pasted)).toEqual(before)
  })

  it('natija migratsiyalarni alohida qoʻshgandagi baza bilan bir xil', async () => {
    const [expected, actual] = await Promise.all([snapshot(separate), snapshot(pasted)])
    expect(actual.length).toBeGreaterThan(300)
    expect(actual).toEqual(expected)
  })

  // SQL Editor Windows'da satr oxirini CRLF qilib yuboradi — funksiyalar bazada shunday saqlanadi
  it('Windows satr oxiri (CRLF) bilan joylansa ham ishlaydi, natija bir xil', async () => {
    const crlf = (sql: string) => sql.replace(/\r?\n/g, '\r\n')
    const patched = async (from: PGlite) => {
      const { rows } = await from.query<{ src: string }>(
        `select replace(prosrc, chr(13), '') as src from pg_proc
         where proname in ('ai_run_checks_one', 'ai_snapshot_one') order by proname`,
      )
      return rows.map((row) => row.src.replace(/\r/g, ''))
    }
    const db = await createTestDatabase(LIVE_NOW, crlf)
    try {
      await expect(db.exec(crlf(COMBINED))).resolves.toBeDefined()
      expect(await patched(db)).toEqual(await patched(separate))
    } finally {
      await db.close()
    }
  }, 300_000)

  it('boshqa (Zapravka boʻlmagan) loyihada aniq xabar bilan toʻxtaydi', async () => {
    const empty = await createTestDatabase(() => false)
    try {
      await expect(empty.exec(COMBINED)).rejects.toThrow(/NOTOʻGʻRI LOYIHA/)
    } finally {
      await empty.close()
    }
  }, 300_000)

  it('oldingi migratsiya qoʻshilmagan boʻlsa — toʻxtaydi va hech narsa oʻzgarmaydi', async () => {
    const old = await createTestDatabase((file) => file < '20261208')
    try {
      await expect(old.exec(COMBINED)).rejects.toThrow(/OLDINGI MIGRATSIYA YOʻQ/)
      await old.exec('rollback')
      const owner = await old.query(
        "select 1 from pg_enum e join pg_type t on t.oid = e.enumtypid where t.typname = 'app_role' and e.enumlabel = 'owner'",
      )
      expect(owner.rows).toHaveLength(0)
    } finally {
      await old.close()
    }
  }, 300_000)

  it('har bir migratsiya oʻzidan keyin qayta ishga tushirilsa xato bermaydi', async () => {
    const files = pendingMigrations()
    const last = files.at(-1)
    for (const file of files) {
      const sql = readFileSync(join(import.meta.dirname, '..', 'migrations', file), 'utf8')
      if (file === last) {
        await expect(separate.exec(sql), file).resolves.toBeDefined()
        continue
      }
      const db = await createTestDatabase((name) => name <= file)
      try {
        await expect(db.exec(sql), file).resolves.toBeDefined()
      } finally {
        await db.close()
      }
    }
    expect(await snapshot(separate)).toEqual(await snapshot(pasted))
  }, 300_000)

  // Fayl diskda LF yoki CRLF bo'lishi mumkin (git autocrlf) — qayta ishga tushirish ikkalasida ham xavfsiz
  it.each([
    ['LF', '\n'],
    ['CRLF', '\r\n'],
  ])(
    'oxirgi migratsiya %s bilan qayta ishga tushirilsa ham natija oʻzgarmaydi',
    async (_name, eol) => {
      const file = pendingMigrations().at(-1)
      if (!file) return
      const withEol = (sql: string) => sql.replace(/\r?\n/g, eol)
      const sql = withEol(readFileSync(join(import.meta.dirname, '..', 'migrations', file), 'utf8'))
      const db = await createTestDatabase(undefined, withEol)
      try {
        const before = await snapshot(db)
        await expect(db.exec(sql)).resolves.toBeDefined()
        expect(await snapshot(db)).toEqual(before)
        expect(before).toEqual(await snapshot(separate))
      } finally {
        await db.close()
      }
    },
    300_000,
  )
})
