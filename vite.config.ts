import { createHash } from 'node:crypto'
import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv, type Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import { isSecretKey } from './src/lib/supabase-config.ts'

/**
 * Xavfsizlik: tayyor saytga (npm run build) Content-Security-Policy qo'yiladi.
 * Brauzer faqat o'zimizning skriptlarni ishga tushiradi va faqat o'z serverimiz hamda
 * Supabase'ga ulanadi. Kimdir sahifaga begona skript qo'shib yuborsa ham (XSS),
 * u ishlamaydi va ma'lumotni boshqa saytga jo'nata olmaydi.
 * index.html dagi kichik ichki skript (mavzu) — SHA-256 xeshi bilan ruxsat etiladi.
 * Ishlab chiqishda (npm run dev) qo'yilmaydi: Vite'ning o'zi ichki skriptlar ishlatadi.
 */
function contentSecurityPolicy(supabaseUrl: string | undefined, microsoft: boolean): Plugin {
  let origin: string | null = null
  try {
    origin = supabaseUrl ? new URL(supabaseUrl).origin : null
  } catch {
    origin = null
  }
  const connect = origin
    ? `${origin} ${origin.replace(/^https:/, 'wss:')}`
    : 'https://*.supabase.co wss://*.supabase.co'
  // Microsoft Excel (OneDrive) ulangan bo'lsa: kirish, Graph API, fayl yuklash va Excel ko'rinishi
  const msConnect = microsoft
    ? ' https://login.microsoftonline.com https://login.live.com https://graph.microsoft.com https://*.1drv.com https://*.sharepoint.com'
    : ''
  const msFrame = microsoft
    ? ' https://login.microsoftonline.com https://login.live.com https://onedrive.live.com https://1drv.ms https://*.sharepoint.com https://*.officeapps.live.com'
    : ''

  // UzCloud fayl ombori: hujjat va cheklar 5 daqiqalik havola bilan o'qiladi (src/lib/fayl-ombori.ts)
  const files = new URL(process.env.S3_ENDPOINT?.trim() || 'https://s3.uzcstorage.uz').origin

  return {
    name: 'zapravka-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        const hashes = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
          (match) =>
            `'sha256-${createHash('sha256')
              .update(match[1] ?? '')
              .digest('base64')}'`,
        )
        const policy = [
          "default-src 'self'",
          `script-src 'self' ${hashes.join(' ')}`.trim(),
          "style-src 'self' 'unsafe-inline'",
          "img-src 'self' data: blob:",
          "font-src 'self' data:",
          `connect-src 'self' ${connect} ${files}${msConnect}`,
          "media-src 'self' blob:",
          "worker-src 'self' blob:",
          // Mijoz "Manzillar" sahifasidagi xarita (OpenStreetMap, kalitsiz)
          // blob: — zapravka hujjatining PDF nusxasi (shu saytning o'zida yaratiladi)
          `frame-src blob: https://www.openstreetmap.org${msFrame}`,
          "manifest-src 'self'",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ')
        return html.replace(
          '<meta charset="UTF-8" />',
          `<meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${policy}" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />`,
        )
      },
    },
  }
}

// Vite sozlamalari: https://vite.dev/config/
export default defineConfig(({ mode }) => {
  // Xavfsizlik: VITE_ bilan boshlangan har bir qiymat brauzer kodiga kiradi.
  // Agar ulardan birida maxfiy (secret / service_role) kalit bo'lsa — ishga tushirmaymiz.
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const leaked = Object.entries(env)
    .filter(([, value]) => isSecretKey(value))
    .map(([name]) => name)
  if (leaked.length > 0) {
    throw new Error(
      `XAVFLI: ${leaked.join(', ')} ichida Supabase MAXFIY kaliti bor. ` +
        'Bu kalit brauzerga tushmasligi kerak — .env.local fayliga faqat Publishable (ochiq) kalitni yozing.',
    )
  }

  return {
    plugins: [
      react(), // React (JSX) qo'llab-quvvatlash
      tailwindcss(), // Tailwind CSS
      // xavfsizlik qoidasi (faqat build)
      contentSecurityPolicy(env.VITE_SUPABASE_URL, Boolean(env.VITE_MS_CLIENT_ID?.trim())),
    ],
    resolve: {
      alias: {
        // "@/lib/format" deb yozsak, "src/lib/format" ni bildiradi
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      port: 5173,
    },
    build: {
      rolldownOptions: {
        // Ikkinchi sahifa: Microsoft kirish oynasi qaytadigan joy (Excel Online)
        input: {
          main: fileURLToPath(new URL('./index.html', import.meta.url)),
          authRedirect: fileURLToPath(new URL('./auth-redirect.html', import.meta.url)),
        },
        output: {
          // Boshlang'ich kod bo'laklarga ajratiladi: ular bir vaqtda yuklanadi, sayt yangilanganda
          // esa faqat o'zgargan bo'lak qayta olinadi (kutubxonalar deyarli o'zgarmaydi)
          codeSplitting: {
            groups: [
              { name: 'uz', test: /locales[\\/]uz\.json/, priority: 3 },
              {
                name: 'supabase',
                test: /node_modules[\\/]@supabase/,
                tags: ['$initial'],
                priority: 2,
              },
              { name: 'vendor', test: /node_modules/, tags: ['$initial'], priority: 1 },
            ],
          },
        },
      },
    },
    // Vitest (avtomatik testlar) sozlamalari
    test: {
      // src/ — ilova testlari; supabase/tests/ — ma'lumotlar bazasi (SQL va RLS) testlari
      include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'supabase/tests/**/*.test.ts'],
      environment: 'node',
      // Testlar haqiqiy Supabase'ga ulanmasin: sozlamalarni bo'sh qilib qo'yamiz
      env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' },
      // Interfeys va baza testlari sekinroq — har bir test uchun 2 daqiqagacha ruxsat
      testTimeout: 120_000,
    },
  }
})
