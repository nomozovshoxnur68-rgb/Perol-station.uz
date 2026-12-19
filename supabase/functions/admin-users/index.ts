// ════════════════════════════════════════════════════════════════════════════
// Zapravka Manager — server funksiyasi "admin-users" (Supabase Edge Function)
//
// Brauzerda bajarib bo'lmaydigan (maxfiy kalit talab qiladigan) ishlar:
//   create        — yangi foydalanuvchi: email, parol, ism, telefon, rol, faolligi
//   resetPassword — foydalanuvchiga yangi parol berish
//   delete        — akkauntni butunlay o'chirish (xodim yoki mijoz)
//
// Faqat FAOL ADMIN chaqira oladi: har bir so'rovda chaqirgan odamning tokeni
// tekshiriladi va uning profilidagi rol bazadan o'qiladi. Admin ikkinchi bosqichdan
// o'tgan bo'lishi shart: 6 xonali kod (tokendagi "aal" = "aal2") yoki shu sessiyani
// adminning ulangan telefoni QR orqali tasdiqlagan (admin_session_approved) — parol
// o'g'irlansa ham, telefonsiz bu funksiyani ishlatib bo'lmaydi.
// Admin faqat bitta: bu funksiya orqali ham yangi admin yaratib bo'lmaydi.
// Maxfiy kalit faqat shu server ichida — brauzerga hech qachon yuborilmaydi.
//
// Qanday o'rnatiladi (bir marta):
//   Supabase → Edge Functions → "Deploy a new function" → "Via Editor" →
//   nomi: admin-users → shu faylning hammasini joylab → Deploy.
//   Sozlamalarida "Verify JWT with legacy secret" ni O'CHIRING (token shu kodning
//   o'zida tekshiriladi; yangi kalitlar bilan eski tekshiruv xato beradi).
// ════════════════════════════════════════════════════════════════════════════

import { createClient } from 'npm:@supabase/supabase-js@2'

// Yangi odamga berish mumkin bo'lgan rollar (admin — yo'q: u faqat bitta)
const ROLES = ['owner', 'manager', 'cashier', 'operator', 'accountant'] as const
type Role = (typeof ROLES)[number]

/** Parol: kamida 10 belgi, lotin harfi ham, raqam ham (ilovadagi validatePassword bilan bir xil;
 *  Supabase Auth "Letters and digits" faqat lotin harfini hisoblaydi) */
function isWeakPassword(password: string): boolean {
  return (
    password.length < 10 ||
    password.length > 72 ||
    !/[A-Za-z]/.test(password) ||
    !/[0-9]/.test(password)
  )
}

/** Tokendagi qiymatlar (imzosi auth.getUser() da allaqachon tekshirilgan) */
function tokenClaims(token: string): Record<string, unknown> {
  try {
    const part = token.split('.')[1] ?? ''
    const base64 = part.replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
    return JSON.parse(atob(padded)) as Record<string, unknown>
  } catch {
    return {}
  }
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function reply(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  })
}

/** Server kaliti: eski "service_role" yoki yangi "secret" kalit (qaysi biri bo'lsa) */
function serverKey(): string | null {
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (legacy) return legacy
  const single = Deno.env.get('SUPABASE_SECRET_KEY')
  if (single) return single
  const many = Deno.env.get('SUPABASE_SECRET_KEYS')
  if (many) {
    try {
      const parsed = JSON.parse(many) as Record<string, string>
      return parsed.default ?? Object.values(parsed)[0] ?? null
    } catch {
      return null
    }
  }
  return null
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : ''
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (request.method !== 'POST') return reply({ error: 'METHOD_NOT_ALLOWED' }, 405)

  const url = Deno.env.get('SUPABASE_URL')
  const key = serverKey()
  if (!url || !key) return reply({ error: 'SERVER_NOT_CONFIGURED' }, 500)

  const admin = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // 1. Kim chaqiryapti? Faqat faol admin.
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return reply({ error: 'UNAUTHORIZED' }, 401)
  const { data: who, error: whoError } = await admin.auth.getUser(token)
  if (whoError || !who.user) return reply({ error: 'UNAUTHORIZED' }, 401)

  const { data: caller } = await admin
    .from('profiles')
    .select('role, is_active')
    .eq('id', who.user.id)
    .maybeSingle()
  if (!caller || !caller.is_active || caller.role !== 'admin') {
    return reply({ error: 'ONLY_ADMIN' }, 403)
  }
  // 2FA: admin parol + telefondagi kod (yoki telefon tasdiqlagan QR kod) bilan kirgan
  // bo'lishi kerak. Tekshirib bo'lmasa (masalan, baza yangilanmagan) — ruxsat yo'q.
  const claims = tokenClaims(token)
  if (claims.aal !== 'aal2') {
    const { data: approved } =
      typeof claims.session_id === 'string'
        ? await admin.rpc('admin_session_approved', {
            p_user: who.user.id,
            p_session: claims.session_id,
          })
        : { data: false }
    if (approved !== true) return reply({ error: 'MFA_REQUIRED' }, 403)
  }

  let body: Record<string, unknown>
  try {
    body = (await request.json()) as Record<string, unknown>
  } catch {
    return reply({ error: 'BAD_REQUEST' }, 400)
  }

  const action = body.action

  // 2. Yangi foydalanuvchi
  if (action === 'create') {
    const email = text(body.email, 200).toLowerCase()
    const password = typeof body.password === 'string' ? body.password : ''
    const fullName = text(body.fullName, 120)
    const phone = text(body.phone, 30) || null
    if (body.role === 'admin') return reply({ error: 'ADMIN_IS_UNIQUE' }, 400)
    const role = ROLES.includes(body.role as Role) ? (body.role as Role) : 'operator'
    const isActive = body.isActive !== false

    if (!EMAIL.test(email)) return reply({ error: 'INVALID_EMAIL' }, 400)
    if (isWeakPassword(password)) return reply({ error: 'WEAK_PASSWORD' }, 400)

    const { data: created, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
      // Xodim belgisi: baza bu akkauntni mijoz emas, xodim qilib yaratadi
      // (supabase/migrations/20261213120000_customers_branches.sql). Uni faqat server kaliti
      // qo'ya oladi — saytda ro'yxatdan o'tgan odam o'zini xodim qilib ko'rsata olmaydi.
      app_metadata: { zapravka_staff: true },
    })
    if (error || !created.user) {
      const exists = /already|registered|exists/i.test(error?.message ?? '')
      return reply({ error: exists ? 'EMAIL_TAKEN' : 'CREATE_FAILED' }, exists ? 409 : 500)
    }

    // Profilni bazaning o'zi yaratadi (faol emas operator) — rol va ma'lumotlarni qo'yamiz.
    // Baza hali eski bo'lsa ham ishlashi uchun: profil bo'lmasa — yaratamiz, mijoz yozuvi
    // paydo bo'lgan bo'lsa — olib tashlaymiz (bu odam xodim).
    const { error: profileError } = await admin.from('profiles').upsert(
      {
        id: created.user.id,
        email,
        full_name: fullName || email.split('@')[0],
        phone,
        role,
        is_active: isActive,
      },
      { onConflict: 'id' },
    )
    if (profileError) return reply({ error: 'PROFILE_FAILED', userId: created.user.id }, 500)
    await admin.from('customers').delete().eq('id', created.user.id)

    return reply({ ok: true, userId: created.user.id })
  }

  const userId = text(body.userId, 64)
  if (!userId) return reply({ error: 'BAD_REQUEST' }, 400)

  // 3. Parolni tiklash
  if (action === 'resetPassword') {
    const password = typeof body.password === 'string' ? body.password : ''
    if (isWeakPassword(password)) return reply({ error: 'WEAK_PASSWORD' }, 400)
    const { error } = await admin.auth.admin.updateUserById(userId, { password })
    if (error) return reply({ error: 'UPDATE_FAILED' }, 500)
    return reply({ ok: true })
  }

  // 4. Akkauntni o'chirish (o'zini va oxirgi faol adminni emas)
  if (action === 'delete') {
    if (userId === who.user.id) return reply({ error: 'CANNOT_DELETE_SELF' }, 400)
    const { data: target } = await admin
      .from('profiles')
      .select('role, is_active')
      .eq('id', userId)
      .maybeSingle()
    if (target?.role === 'admin' && target.is_active) {
      const { count } = await admin
        .from('profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'admin')
        .eq('is_active', true)
      if ((count ?? 0) <= 1) return reply({ error: 'LAST_ADMIN' }, 400)
    }
    const { error } = await admin.auth.admin.deleteUser(userId)
    if (error) return reply({ error: 'DELETE_FAILED' }, 500)
    return reply({ ok: true })
  }

  return reply({ error: 'UNKNOWN_ACTION' }, 400)
})
