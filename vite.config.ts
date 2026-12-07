import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'
import { isSecretKey } from './src/lib/supabase-config.ts'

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
    // Vitest (avtomatik testlar) sozlamalari
    test: {
      // src/ — ilova testlari; supabase/tests/ — ma'lumotlar bazasi (SQL va RLS) testlari
      include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'supabase/tests/**/*.test.ts'],
      environment: 'node',
      // Testlar haqiqiy Supabase'ga ulanmasin: sozlamalarni bo'sh qilib qo'yamiz
      env: { VITE_SUPABASE_URL: '', VITE_SUPABASE_PUBLISHABLE_KEY: '' },
      // Interfeys va baza testlari sekinroq — har bir test uchun 60 soniyagacha ruxsat
      testTimeout: 60_000,
    },
  }
})
