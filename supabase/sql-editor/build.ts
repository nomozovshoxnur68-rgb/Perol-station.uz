/**
 * supabase/sql-editor/bazani-yangilash.sql ni yig'adi — Supabase SQL Editor'ga BITTA
 * joylanadigan fayl: jonli bazada hali yo'q barcha migratsiyalar, tartib bilan.
 *
 * Ishga tushirish:  npm run sql:build
 *
 * Nega kerak: SQL Editor butun matnni bitta so'rov (bitta tranzaksiya) qilib yuboradi.
 * Migratsiyalarni ketma-ket joylasangiz, ularning har biridagi begin/commit va
 * enum'ga yangi qiymat qo'shish ("owner") bir-biriga xalaqit beradi. Bu skript:
 *   - enum'ga qiymat qo'shadigan fayllarni boshiga, alohida (commit bilan) qo'yadi;
 *   - qolganlarini begin/commit'siz bitta tranzaksiyaga yig'adi — biror joyda xato
 *     bo'lsa, hech narsa yarim qolmaydi.
 * Natija alohida migratsiyalar bilan bir xil ekanini supabase/tests/sql-editor.test.ts tekshiradi.
 *
 * Jonli bazaga fayl qo'llangandan keyin LIVE_MIGRATION ni oxirgi migratsiya nomiga
 * o'zgartiring va skriptni qayta ishga tushiring.
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/** Jonli bazaga qo'shilgan oxirgi migratsiya (2026-12-10 REST orqali tekshirildi: branch_staff, ai_alerts, pump_readings bor).
 * DIQQAT: fayldagi 20261217120000_zapravkalar ham 2026-12-10 da jonli bazaga qo'shildi ("Success").
 * KEYINGI migratsiyani yozishdan oldin: LIVE_MIGRATION = '20261217120000_zapravkalar.sql',
 * LIVE_MARKER = stations, APPLIED_MARKER = yangi migratsiyaning obyekti. Aks holda fayl
 * bazada bor narsani ikkinchi marta qo'shmoqchi bo'ladi. */
export const LIVE_MIGRATION = '20261216120000_shoxobchalar.sql'
/** LIVE_MIGRATION yaratgan biror obyekt: bazada bo'lmasa, fayl hech narsa o'zgartirmay to'xtaydi */
const LIVE_MARKER = "to_regclass('public.branch_staff')"
/**
 * Fayldagi oxirgi migratsiya yaratadigan obyekt: bazada bor bo'lsa — fayl allaqachon qo'shilgan,
 * qayta ishga tushirilsa hech narsa o'zgartirmay to'xtaydi. (Yangi migratsiya qo'shilganda —
 * o'shaning obyektiga almashtiring.)
 */
export const APPLIED_MARKER = "to_regclass('public.stations')"

export const OUTPUT_PATH = join(import.meta.dirname, 'bazani-yangilash.sql')
const MIGRATIONS_DIR = join(import.meta.dirname, '..', 'migrations')

/** Jonli bazada hali yo'q migratsiyalar, nom tartibida */
export function pendingMigrations(): string[] {
  return readdirSync(MIGRATIONS_DIR)
    .filter((name) => name.endsWith('.sql') && name > LIVE_MIGRATION)
    .sort()
}

function readMigration(file: string): string {
  return readFileSync(join(MIGRATIONS_DIR, file), 'utf8').replace(/\r\n/g, '\n')
}

const ENUM_ADD = /^alter\s+type\s+\S+\s+add\s+value\b/i
const CONTROL_LINES = new Set(['begin;', 'commit;', "notify pgrst, 'reload schema';"])

/** Izoh va bo'sh qatorlarsiz SQL qatorlari */
function codeLines(sql: string): string[] {
  return sql
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('--'))
}

/** Fayl faqat "alter type ... add value" dan iboratmi */
function isEnumOnly(sql: string): boolean {
  const lines = codeLines(sql)
  return lines.length > 0 && lines.every((line) => ENUM_ADD.test(line))
}

/** Fayl boshidagi izoh blokidan sarlavha: "-- Zapravka Manager — X" → "X" */
function titleOf(sql: string, file: string): string {
  const line = sql.split('\n').find((candidate) => /^--\s*Zapravka Manager\s*—/.test(candidate))
  return line ? line.replace(/^--\s*Zapravka Manager\s*—\s*/, '').trim() : file
}

/** Boshidagi izoh blokini va begin/commit/notify qatorlarini olib tashlaydi */
function bodyOf(sql: string, file: string): string {
  const lines = sql.split('\n')
  let start = 0
  while (start < lines.length && (lines[start]?.startsWith('--') || lines[start]?.trim() === '')) {
    start += 1
  }
  const body = lines.slice(start).filter((line) => !CONTROL_LINES.has(line.trim()))
  if (body.some((line) => ENUM_ADD.test(line.trim()))) {
    throw new Error(
      `${file}: "alter type ... add value" boshqa buyruqlar bilan aralash — uni alohida faylga chiqaring`,
    )
  }
  return body
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

const BAR = '═'.repeat(76)
const LINE = '─'.repeat(76)

export function buildSqlEditorFile(): string {
  const files = pendingMigrations()
  const enumFiles = files.filter((file) => isEnumOnly(readMigration(file)))
  const mainFiles = files.filter((file) => !enumFiles.includes(file))
  const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

  const out: string[] = []
  out.push(
    `-- ${BAR}`,
    '-- Zapravka Manager — BAZANI YANGILASH: hammasi bitta faylda (Supabase SQL Editor uchun)',
    '--',
    "-- DIQQAT: bu fayl avtomatik yig'iladi (npm run sql:build). Qo'lda o'zgartirmang —",
    "--   supabase/migrations/ dagi fayllarni o'zgartirib, skriptni qayta ishga tushiring.",
    '--',
    '-- Qanday ishlatiladi:',
    '--   Supabase → SQL Editor → New query → shu faylning HAMMASINI joylang',
    "--   (fayl ichida Ctrl+A, Ctrl+C, so'ng Editor'da Ctrl+V) → Run.",
    '--   "Potential issue detected ... destructive operation" degan oyna chiqsa —',
    '--   "Run this query" ni bosing: faqat eski ruxsat qoidalari yangisiga almashadi,',
    "--   hech qanday yozuv o'chmaydi.",
    '--',
    `-- Ichida, tartib bilan, quyidagi ${files.length} ta migratsiya bor (ularni alohida ishga`,
    '--   tushirish shart emas):',
    ...files.map((file) => `--     ${file.replace(/\.sql$/, '')}`),
    '--',
    '-- Qayta ishga tushirilsa — "ALLAQACHON QOʻSHILGAN" degan xabar chiqadi va hech narsa',
    "--   o'zgarmaydi (fayl bazaga bir marta qo'shiladi).",
    '--',
    '-- "type public.app_role does not exist" yoki "NOTOʻGʻRI LOYIHA" xatosi — SQL Editor',
    '--   boshqa loyihada ochilgan: chap yuqoridagi tanlagichdan Zapravka loyihasini tanlang.',
    `-- ${BAR}`,
    '',
    `-- ${LINE}`,
    "-- 0-qadam: to'g'ri loyiha ochilganmi? Zapravka bazasi bo'lmasa — shu yerda to'xtaydi",
    "--   va hech narsa o'zgarmaydi",
    `-- ${LINE}`,
    '',
    'do $guard$',
    'begin',
    "  if to_regtype('public.app_role') is null or to_regclass('public.profiles') is null then",
    "    raise exception 'NOTOʻGʻRI LOYIHA: bu bazada Zapravka jadvallari yoʻq. Supabase''da yuqoridagi loyiha tanlagichdan Zapravka loyihasini tanlang (manzili .env.local dagi VITE_SUPABASE_URL bilan bir xil) va shu faylni qayta Run qiling';",
    '  end if;',
    `  if ${LIVE_MARKER} is null then`,
    `    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/${LIVE_MIGRATION} ni Run qiling, keyin shu faylni';`,
    '  end if;',
    `  if ${APPLIED_MARKER} is not null then`,
    "    raise exception 'ALLAQACHON QOʻSHILGAN: bu fayl bazaga avval qoʻshilgan, qayta ishga tushirish shart emas (hech narsa oʻzgarmadi)';",
    '  end if;',
    'end',
    '$guard$;',
    '',
  )

  if (enumFiles.length > 0) {
    out.push(
      `-- ${LINE}`,
      "-- 1-qadam: rollar ro'yxatiga yangi qiymatlar — darhol saqlanadi",
      '--   ("there is no transaction in progress" degan ogohlantirish chiqsa — bu normal).',
      "--   PostgreSQL enum'ga qo'shilgan qiymatni o'sha tranzaksiyaning o'zida ishlatishga",
      '--   ruxsat bermaydi, shuning uchun bu qadam alohida.',
      `-- ${LINE}`,
      '',
      ...enumFiles.flatMap((file) => [
        `-- (manba: supabase/migrations/${file})`,
        ...codeLines(readMigration(file)),
      ]),
      'commit;',
      '',
    )
  }

  out.push(
    `-- ${LINE}`,
    `-- ${enumFiles.length > 0 ? '2' : '1'}-qadam: qolgan hammasi bitta tranzaksiyada: biror joyda xato bo'lsa,`,
    "--   hech narsa yarim qolmaydi (hammasi bekor bo'ladi)",
    `-- ${LINE}`,
    '',
    'begin;',
    '',
  )

  mainFiles.forEach((file, index) => {
    const sql = readMigration(file)
    out.push(
      `-- ${BAR}`,
      `-- ${letters[index] ?? String(index + 1)}. ${titleOf(sql, file)}`,
      `--   (manba: supabase/migrations/${file})`,
      `-- ${BAR}`,
      '',
      bodyOf(sql, file),
      '',
    )
  })

  out.push(
    "-- API yangi funksiya va jadvallarni darhol ko'rsin",
    "notify pgrst, 'reload schema';",
    '',
    'commit;',
    '',
  )
  return out.join('\n')
}

// To'g'ridan-to'g'ri ishga tushirilganda (npm run sql:build) — faylni yozadi
if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  writeFileSync(OUTPUT_PATH, buildSqlEditorFile(), 'utf8')
  console.log(`Yozildi: ${OUTPUT_PATH} (${pendingMigrations().length} ta migratsiya)`)
}
