/// <reference types="vite/client" />

/** .env.local dagi o'zgaruvchilar (faqat VITE_ bilan boshlanganlari brauzerga yetadi) */
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  /** Microsoft Excel (OneDrive): Azure / Entra ilovasining Application (client) ID — ochiq qiymat */
  readonly VITE_MS_CLIENT_ID?: string
  /** Ixtiyoriy: faqat bitta tashkilot akkauntlari (tenant ID). Bo'sh — "common" (har qanday akkaunt) */
  readonly VITE_MS_TENANT?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
