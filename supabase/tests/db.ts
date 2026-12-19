import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PGlite, type Results } from '@electric-sql/pglite'

/**
 * Bazani sinash uchun yordamchilar.
 *
 * PGlite — kompyuter xotirasida ishlaydigan haqiqiy PostgreSQL. Supabase'ning
 * o'ziga xos qismlari (auth.users jadvali, auth.uid() funksiyasi, anon/authenticated
 * rollari) bu yerda soddalashtirilgan holda yaratiladi, keyin bizning migratsiya
 * fayllarimiz xuddi Supabase'dagidek ishga tushiriladi.
 */

const MIGRATIONS_DIR = join(import.meta.dirname, '..', 'migrations')

const SUPABASE_STUBS = `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role service_role nologin noinherit bypassrls;

  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    -- Supabase'da: provider va server kaliti qo'ygan belgilar (masalan, zapravka_staff)
    raw_app_meta_data jsonb default '{}'::jsonb,
    created_at timestamptz not null default now()
  );
  -- Supabase'da ham auth.uid() so'rovdagi JWT'dan foydalanuvchi id sini oladi
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  -- Supabase'dagi auth.jwt(): so'rovdagi tokenning hamma qiymatlari (masalan, "aal" — 2FA darajasi)
  create function auth.jwt() returns jsonb language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb
  $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  grant execute on function auth.jwt() to anon, authenticated, service_role;

  -- Yangi Supabase loyihalaridagi standart ruxsatlar ("Automatically expose new tables"
  -- o'chiq). Haqiqiy loyihadagi pg_default_acl bilan solishtirilgan (2026-12-07):
  -- yangi jadvallarda API rollari faqat truncate/references/trigger oladi —
  -- select/insert/update/delete YO'Q; sekvensiya va funksiyalarga ruxsat berilmaydi.
  -- Shuning uchun kerakli ruxsatlarni migratsiyalar o'zi aniq berishi shart.
  grant usage on schema public to anon, authenticated, service_role;
  alter default privileges in schema public
    grant truncate, references, trigger on tables to anon, authenticated, service_role;
  alter default privileges in schema public revoke execute on functions from public;
`

/**
 * Yangi, toza baza: Supabase "qolipi" + migratsiyalar (har biri alohida, nom tartibida).
 * include berilsa — faqat shu shartga mos fayllar (masalan, jonli bazadagi holatni takrorlash uchun).
 */
export async function createTestDatabase(
  include: (file: string) => boolean = () => true,
  prepare: (sql: string) => string = (sql) => sql,
): Promise<PGlite> {
  const db = new PGlite()
  await db.exec(SUPABASE_STUBS)
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql') && include(name))
    .sort()
  for (const file of files) {
    await db.exec(prepare(readFileSync(join(MIGRATIONS_DIR, file), 'utf8')))
  }
  return db
}

/**
 * Admin panelda (admin-users server funksiyasi orqali) xodim akkaunti yaratilishini taqlid qiladi:
 * akkauntda zapravka_staff belgisi bor, profil trigger orqali yaratiladi.
 */
export async function createAuthUser(
  db: PGlite,
  email: string,
  fullName?: string,
): Promise<string> {
  const result = await db.query<{ id: string }>(
    'insert into auth.users (email, raw_user_meta_data, raw_app_meta_data) values ($1, $2, $3) returning id',
    [
      email,
      JSON.stringify(fullName ? { full_name: fullName } : {}),
      JSON.stringify({ provider: 'email', zapravka_staff: true }),
    ],
  )
  const row = result.rows[0]
  if (!row) throw new Error('auth user was not created')
  return row.id
}

/**
 * Saytda o'zi ro'yxatdan o'tgan (yoki Google orqali kirgan) odam: belgisiz akkaunt —
 * baza uni mijoz qilib yaratadi. meta — Google beradigan ma'lumotlar (name, full_name ...).
 */
export async function createCustomerUser(
  db: PGlite,
  email: string,
  meta: Record<string, string> = {},
  provider = 'email',
): Promise<string> {
  const result = await db.query<{ id: string }>(
    'insert into auth.users (email, raw_user_meta_data, raw_app_meta_data) values ($1, $2, $3) returning id',
    [email, JSON.stringify(meta), JSON.stringify({ provider })],
  )
  const row = result.rows[0]
  if (!row) throw new Error('auth user was not created')
  return row.id
}

/** Kim nomidan so'rov yuboriladi: foydalanuvchi id si, "anon" yoki "service" */
export type Actor = string | 'anon' | 'service'

/**
 * Bitta SQL so'rovni berilgan foydalanuvchi nomidan bajaradi — xuddi
 * Supabase API orqali kelgandek (RLS qoidalari ishlaydi).
 * commit: false bo'lsa, o'zgarishlar bekor qilinadi.
 * aal: 'aal2' (standart) — parol + 2FA kodi bilan kirgan; 'aal1' — faqat parol bilan.
 * session: tokendagi session_id (QR bilan kirish aynan shu sessiyaga bog'lanadi).
 * headers: so'rov sarlavhalari (masalan, IP manzil), Supabase'dagi request.headers kabi.
 */
export async function queryAs<T = Record<string, unknown>>(
  db: PGlite,
  actor: Actor,
  sql: string,
  params: unknown[] = [],
  {
    commit = true,
    aal = 'aal2',
    session,
    headers,
  }: {
    commit?: boolean
    aal?: 'aal1' | 'aal2'
    session?: string
    headers?: Record<string, string>
  } = {},
): Promise<Results<T>> {
  const role = actor === 'anon' ? 'anon' : actor === 'service' ? 'service_role' : 'authenticated'
  const userId = actor === 'anon' || actor === 'service' ? '' : actor
  const claims = userId ? JSON.stringify({ sub: userId, role, aal, session_id: session }) : ''
  await db.exec('begin')
  try {
    await db.exec(`set local role ${role}`)
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [userId])
    await db.query("select set_config('request.jwt.claims', $1, true)", [claims])
    await db.query("select set_config('request.headers', $1, true)", [
      headers ? JSON.stringify(headers) : '',
    ])
    const result = await db.query<T>(sql, params)
    await db.exec(commit ? 'commit' : 'rollback')
    return result
  } catch (error) {
    await db.exec('rollback')
    throw error
  }
}

/**
 * Kunlik sotuv faqat smenada kiritiladi (T bosqich): kassirni xodimga bog'laydi (bog'langan
 * bo'lsa — o'sha xodim) va unga hozir ochiq smena beradi. Qaytaradi: smena id.
 */
export async function openCashierShift(
  db: PGlite,
  ownerId: string,
  profileId: string,
  fullName = 'Kassir',
): Promise<string> {
  const linked = await db.query<{ id: string }>(
    'select id from public.employees where profile_id = $1 limit 1',
    [profileId],
  )
  let employeeId = linked.rows[0]?.id
  if (!employeeId) {
    const created = await queryAs<{ v: string }>(
      db,
      ownerId,
      'select public.employee_save(null, $1::jsonb, null, null, null) as v',
      [JSON.stringify({ full_name: fullName, position_key: 'cashier', profile_id: profileId })],
    )
    employeeId = created.rows[0]?.v
  }
  const shift = await db.query<{ id: string }>(
    `insert into public.shifts (employee_id, status, scheduled_start, scheduled_end, opened_at, post)
     values ($1, 'open', now() - interval '1 hour', now() + interval '12 hours', now() - interval '1 hour', 'cashbox')
     returning id`,
    [employeeId],
  )
  const id = shift.rows[0]?.id
  if (!id) throw new Error('shift was not created')
  return id
}
