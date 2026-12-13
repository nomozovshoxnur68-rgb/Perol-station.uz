/**
 * Supabase mijozining testlar uchun taqlidi: so'rovni SQL'ga o'girib, xotiradagi haqiqiy
 * bazada (PGlite, supabase/tests/db.ts) bajaradi. Shu bilan `api.ts` fayllaridagi ustun
 * nomlari, funksiya parametrlari va javob maydonlari baza sxemasiga mosligi tekshiriladi.
 *
 *   vi.mock('@/lib/api-client', async (original) => ({
 *     ...(await original<object>()),
 *     requireClient: () => pgClient,
 *   }))
 */

export type Row = Record<string, unknown>
interface Result {
  data: unknown
  error: { message: string; code?: string } | null
}
interface Answer {
  rows: Row[]
  fields: { name: string; dataTypeID: number }[]
}
interface TestDb {
  query: (sql: string, params?: unknown[]) => Promise<Answer>
  close: () => Promise<void>
}
interface DbHelpers {
  createTestDatabase: () => Promise<TestDb>
  createAuthUser: (db: TestDb, email: string, name: string) => Promise<string>
  queryAs: (db: TestDb, actor: string, sql: string, params: unknown[]) => Promise<Answer>
}

/** So'rovlar kim nomidan ketishi: `session.actor = admin` */
export const session: { actor: string; db: TestDb | null; helpers: DbHelpers | null } = {
  actor: '',
  db: null,
  helpers: null,
}

/** Baza yordamchilari boshqa tsconfig'da — shuning uchun manzil orqali yuklanadi */
export async function openTestDb() {
  const file = new URL('../../supabase/tests/db.ts', import.meta.url).href
  const helpers = (await import(/* @vite-ignore */ file)) as DbHelpers
  const db = await helpers.createTestDatabase()
  session.db = db
  session.helpers = helpers
  return {
    db,
    createUser: (email: string, name: string) => helpers.createAuthUser(db, email, name),
  }
}

/** PostgreSQL'dagi "date" turi: tarmoqda vaqtsiz keladi ("2026-12-10") */
const DATE_TYPE = 1082

const param = (value: unknown) =>
  value !== null && typeof value === 'object' ? JSON.stringify(value) : value

async function execute(
  sql: string,
  params: unknown[],
  pick?: (rows: Row[]) => unknown,
): Promise<Result> {
  if (!session.db || !session.helpers) throw new Error('openTestDb() chaqirilmagan')
  try {
    const { rows, fields } = await session.helpers.queryAs(session.db, session.actor, sql, params)
    for (const { name, dataTypeID } of fields) {
      if (dataTypeID !== DATE_TYPE) continue
      for (const row of rows) {
        const value = row[name]
        if (value instanceof Date) row[name] = value.toISOString().slice(0, 10)
      }
    }
    // Tarmoqdan o'tgandek: sanalar — matn
    const data: unknown = JSON.parse(JSON.stringify(pick ? pick(rows) : rows))
    return { data, error: null }
  } catch (error) {
    const { message, code } = error as { message: string; code?: string }
    return { data: null, error: { message, code } }
  }
}

/** PostgREST so'rovining biz ishlatadigan qismi */
class TableQuery implements PromiseLike<Result> {
  private action: 'select' | 'insert' | 'update' | 'delete' = 'select'
  private columns = '*'
  private values: Row = {}
  private oneRow = false
  /** insert dan keyin .select() — qo'shilgan qatorlar qaytariladi */
  private returning = false
  private sort = ''
  private readonly links: string[] = []
  private readonly filters: [string, '=' | '>=' | '<', unknown][] = []
  private readonly table: string

  constructor(table: string) {
    this.table = table
  }
  select(columns: string) {
    if (this.action === 'insert') this.returning = true
    // "creator:profiles!...(full_name)" kabi bog'langan jadvallarni PostgREST qo'shadi —
    // bu yerda faqat bog'lanish nomi bazada borligi tekshiriladi
    this.columns = columns.replace(/,\s*\w+:\w+!(\w+)\([^)]*\)/g, (_, link: string) => {
      this.links.push(link)
      return ''
    })
    return this
  }
  insert(values: Row) {
    this.action = 'insert'
    this.values = values
    return this
  }
  update(values: Row) {
    this.action = 'update'
    this.values = values
    return this
  }
  delete() {
    this.action = 'delete'
    return this
  }
  eq(column: string, value: unknown) {
    this.filters.push([column, '=', value])
    return this
  }
  gte(column: string, value: unknown) {
    this.filters.push([column, '>=', value])
    return this
  }
  lt(column: string, value: unknown) {
    this.filters.push([column, '<', value])
    return this
  }
  order(column: string, options: { ascending?: boolean } = {}) {
    this.sort = ` order by ${column}${options.ascending === false ? ' desc' : ''}`
    return this
  }
  limit() {
    return this
  }
  maybeSingle() {
    this.oneRow = true
    return this
  }
  single() {
    this.oneRow = true
    return this
  }
  then<A = Result, B = never>(
    done?: ((value: Result) => A | PromiseLike<A>) | null,
    failed?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): PromiseLike<A | B> {
    return this.run().then(done, failed)
  }

  private async run(): Promise<Result> {
    for (const link of this.links) {
      const found = await session.db?.query('select 1 from pg_constraint where conname = $1', [
        link,
      ])
      if (!found?.rows.length) {
        return { data: null, error: { message: `${link} topilmadi`, code: 'PGRST200' } }
      }
    }
    const params: unknown[] = []
    const bind = (value: unknown) => `$${params.push(param(value))}`
    const target = `public.${this.table}`
    const names = Object.keys(this.values)
    const where = () =>
      this.filters.length > 0
        ? ` where ${this.filters.map(([column, sign, value]) => `${column} ${sign} ${bind(value)}`).join(' and ')}`
        : ''
    let sql: string
    switch (this.action) {
      case 'insert':
        sql = `insert into ${target} (${names.join(', ')}) values (${names.map((name) => bind(this.values[name])).join(', ')})`
        if (this.returning) sql += ` returning ${this.columns}`
        break
      case 'update':
        sql = `update ${target} set ${names.map((name) => `${name} = ${bind(this.values[name])}`).join(', ')}`
        sql += `${where()} returning ${this.columns}`
        break
      case 'delete':
        sql = `delete from ${target}${where()} returning ${this.columns}`
        break
      case 'select':
        sql = `select ${this.columns} from ${target}${where()}${this.sort}`
        break
    }
    return execute(sql, params, this.oneRow ? (rows) => rows[0] ?? null : undefined)
  }
}

export const pgClient = {
  from: (table: string) => new TableQuery(table),
  rpc: async (name: string, args: Row = {}) => {
    const names = Object.keys(args)
    const list = names.map((key, index) => `${key} => $${index + 1}`).join(', ')
    // PostgREST JSON ro'yxatni parametr turiga qarab o'giradi: uuid[] / text[] — Postgres massivi,
    // jsonb — JSON. Bu yerda ham shunday: massiv turidagi parametrlar bazadan so'raladi
    const arrays = new Set<string>()
    if (names.some((key) => Array.isArray(args[key]))) {
      const found = await session.db?.query(
        `select u.arg from pg_proc p, unnest(p.proargnames, p.proargtypes::oid[]) as u (arg, type)
         join pg_type t on t.oid = u.type
         where p.proname = $1 and p.pronamespace = 'public'::regnamespace and t.typcategory = 'A'`,
        [name],
      )
      for (const row of found?.rows ?? []) arrays.add(String(row.arg))
    }
    const value = (key: string) => {
      const item = args[key]
      if (!arrays.has(key) || !Array.isArray(item)) return param(item)
      const quote = (part: unknown) => `"${String(part).replace(/["\\]/g, (char) => `\\${char}`)}"`
      return `{${item.map(quote).join(',')}}`
    }
    return execute(
      `select * from public.${name}(${list})`,
      names.map(value),
      // Bitta qiymat qaytarsa — ustun nomi funksiyaniki; jadval qaytarsa — qatorlar ro'yxati
      (rows) => (rows[0] && name in rows[0] ? rows[0][name] : rows),
    )
  },
}
