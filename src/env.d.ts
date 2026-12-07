/// <reference types="vite/client" />

/** .env.local dagi o'zgaruvchilar (faqat VITE_ bilan boshlanganlari brauzerga yetadi) */
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
