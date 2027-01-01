import { describe, expect, it } from 'vitest'

/**
 * Server funksiyalari qaysi bazaga ulanadi: sayt oʻzi ishlatadigan VITE_ sozlamalari birinchi.
 * 2026-12-13: Vercel'da eski SUPABASE_URL boshqa manzilni koʻrsatib qolgan va u ustun boʻlgani uchun
 * /api/ai, /api/kamera, /api/kolonka … bazaga ulana olmagan (sayt esa ishlayvergan).
 */
const FILES = ['ai', 'fayl', 'kamera', 'kolonka', 'rezervuar', 'terminal'] as const
const good = {
  VITE_SUPABASE_URL: 'https://ymoconhriageahdsmhaa.supabase.co',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_good',
}

describe('configFrom', () => {
  for (const file of FILES) {
    it(`${file}: VITE_ sozlamalari eski SUPABASE_URL dan ustun`, async () => {
      const { configFrom } = (await import(`../../api/${file}.ts`)) as {
        configFrom: (env: Record<string, string | undefined>) => { url: string; key: string } | null
      }
      expect(
        configFrom({
          ...good,
          SUPABASE_URL: 'https://other-project.supabase.co',
          SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_other',
        }),
      ).toMatchObject({
        url: 'https://ymoconhriageahdsmhaa.supabase.co',
        key: 'sb_publishable_good',
      })
      // VITE_ boʻsh boʻlsa — eski nomlar zaxira
      expect(
        configFrom({
          VITE_SUPABASE_URL: '',
          SUPABASE_URL: 'https://ymoconhriageahdsmhaa.supabase.co',
          SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_good',
        }),
      ).toMatchObject({
        url: 'https://ymoconhriageahdsmhaa.supabase.co',
        key: 'sb_publishable_good',
      })
      // Maxfiy kalit hech qachon ishlatilmaydi
      expect(configFrom({ ...good, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_x' })).toBeNull()
    })
  }
})
