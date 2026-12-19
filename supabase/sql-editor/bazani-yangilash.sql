-- ════════════════════════════════════════════════════════════════════════════
-- Zapravka Manager — BAZANI YANGILASH: hammasi bitta faylda (Supabase SQL Editor uchun)
--
-- DIQQAT: bu fayl avtomatik yig'iladi (npm run sql:build). Qo'lda o'zgartirmang —
--   supabase/migrations/ dagi fayllarni o'zgartirib, skriptni qayta ishga tushiring.
--
-- Qanday ishlatiladi:
--   Supabase → SQL Editor → New query → shu faylning HAMMASINI joylang
--   (fayl ichida Ctrl+A, Ctrl+C, so'ng Editor'da Ctrl+V) → Run.
--   "Potential issue detected ... destructive operation" degan oyna chiqsa —
--   "Run this query" ni bosing: faqat eski ruxsat qoidalari yangisiga almashadi,
--   hech qanday yozuv o'chmaydi.
--
-- Ichida, tartib bilan, quyidagi 1 ta migratsiya bor (ularni alohida ishga
--   tushirish shart emas):
--     20270103120000_qr_kirish
--
-- Qayta ishga tushirilsa — "ALLAQACHON QOʻSHILGAN" degan xabar chiqadi va hech narsa
--   o'zgarmaydi (fayl bazaga bir marta qo'shiladi).
--
-- "type public.app_role does not exist" yoki "NOTOʻGʻRI LOYIHA" xatosi — SQL Editor
--   boshqa loyihada ochilgan: chap yuqoridagi tanlagichdan Zapravka loyihasini tanlang.
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 0-qadam: to'g'ri loyiha ochilganmi? Zapravka bazasi bo'lmasa — shu yerda to'xtaydi
--   va hech narsa o'zgarmaydi
-- ────────────────────────────────────────────────────────────────────────────

do $guard$
begin
  if to_regtype('public.app_role') is null or to_regclass('public.profiles') is null then
    raise exception 'NOTOʻGʻRI LOYIHA: bu bazada Zapravka jadvallari yoʻq. Supabase''da yuqoridagi loyiha tanlagichdan Zapravka loyihasini tanlang (manzili .env.local dagi VITE_SUPABASE_URL bilan bir xil) va shu faylni qayta Run qiling';
  end if;
  if to_regprocedure('public.camera_ping(text)') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20270102120000_qurilma_qoshish.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('public.qr_login_start(text)') is not null then
    raise exception 'ALLAQACHON QOʻSHILGAN: bu fayl bazaga avval qoʻshilgan, qayta ishga tushirish shart emas (hech narsa oʻzgarmadi)';
  end if;
end
$guard$;

-- ────────────────────────────────────────────────────────────────────────────
-- 1-qadam: qolgan hammasi bitta tranzaksiyada: biror joyda xato bo'lsa,
--   hech narsa yarim qolmaydi (hammasi bekor bo'ladi)
-- ────────────────────────────────────────────────────────────────────────────

begin;

-- ════════════════════════════════════════════════════════════════════════════
-- A. QR KOD BILAN KIRISH (faqat admin)
--   (manba: supabase/migrations/20270103120000_qr_kirish.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Jadvallar (private: API orqali hech kim ko'rmaydi)
-- ────────────────────────────────────────────────────────────────────────────

-- Adminning ulangan telefonlari. Kalitning o'zi faqat telefonda.
create table if not exists private.admin_phones (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  key_hash bytea not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);
create index if not exists admin_phones_user_idx on private.admin_phones (user_id);

-- Telefon ulash uchun bir martalik kod (5 daqiqa)
create table if not exists private.admin_phone_pairs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  code_hash bytea not null unique,
  expires_at timestamptz not null
);

-- Kompyuterning kirish so'rovi. Bir brauzerda bir nechta varaq ochiq bo'lishi mumkin:
-- har biri o'z QR kodini ko'rsatadi, lekin hammasi bitta sessiyaga tegishli.
create table if not exists private.admin_login_requests (
  token_hash bytea primary key,
  session_id uuid not null,
  user_id uuid not null references public.profiles (id) on delete cascade,
  state text not null default 'waiting' check (state in ('waiting', 'approved', 'denied')),
  ip text,
  user_agent text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index if not exists admin_login_requests_user_idx on private.admin_login_requests (user_id);
create index if not exists admin_login_requests_session_idx
  on private.admin_login_requests (session_id, created_at desc);

-- Telefon tasdiqlagan sessiyalar ("kod kiritilgan" bilan teng)
create table if not exists private.admin_sessions (
  session_id uuid primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  phone_id uuid not null references private.admin_phones (id) on delete cascade,
  approved_at timestamptz not null default now()
);
create index if not exists admin_sessions_user_idx on private.admin_sessions (user_id);
create index if not exists admin_sessions_phone_idx on private.admin_sessions (phone_id);

alter table private.admin_phones enable row level security;
alter table private.admin_phone_pairs enable row level security;
alter table private.admin_login_requests enable row level security;
alter table private.admin_sessions enable row level security;
revoke all on private.admin_phones from public, anon, authenticated;
revoke all on private.admin_phone_pairs from public, anon, authenticated;
revoke all on private.admin_login_requests from public, anon, authenticated;
revoke all on private.admin_sessions from public, anon, authenticated;

-- Kirishlar tarixi: yangi hodisalar (ularni brauzer emas, faqat quyidagi funksiyalar yozadi)
alter table public.login_events drop constraint if exists login_events_kind_check;
alter table public.login_events add constraint login_events_kind_check check (
  kind in (
    'login', 'mfa_ok', 'mfa_failed', 'mfa_enrolled', 'mfa_removed', 'logout', 'idle_logout',
    'qr_ok', 'qr_denied', 'qr_phone_added', 'qr_phone_removed'
  )
);

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Yordamchilar
-- ────────────────────────────────────────────────────────────────────────────

-- Joriy sessiya (Supabase tokenidagi session_id: token yangilansa ham o'zgarmaydi)
create or replace function private.jwt_session()
returns uuid
language sql
stable
set search_path = ''
as $$
  select case
    when auth.jwt() ->> 'session_id' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then (auth.jwt() ->> 'session_id')::uuid
  end
$$;

-- So'rov kelgan IP manzil (brauzer emas, server aniqlaydi)
create or replace function private.request_ip()
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_headers jsonb;
begin
  begin
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    v_headers := null;
  end;
  return left(coalesce(
    nullif(btrim(v_headers ->> 'cf-connecting-ip'), ''),
    nullif(btrim(split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1)), ''),
    nullif(btrim(v_headers ->> 'x-real-ip'), '')
  ), 100);
end;
$$;

-- Ikki bosqichli tasdiqdan o'tganmi: telefondagi kod ("aal2") YOKI shu sessiyani adminning
-- ulangan telefoni tasdiqlagan. Barcha admin huquqlari shu funksiyaga tayanadi (user_role()).
create or replace function private.mfa_verified()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce(auth.jwt() ->> 'aal', '') = 'aal2' then true
    else exists (
      select 1 from private.admin_sessions s
      where s.session_id = private.jwt_session() and s.user_id = auth.uid()
    )
  end
$$;

-- Parol bilan kirgan faol admin (hali tasdiqlanmagan bo'lishi ham mumkin)
create or replace function private.is_admin_account(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p where p.id = p_user and p.role = 'admin' and p.is_active
  )
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Telefonni ulash
-- ────────────────────────────────────────────────────────────────────────────

-- Kompyuterda: ulash uchun bir martalik kod (QR kodda turadi, 5 daqiqa)
create or replace function public.qr_phone_pair_start()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_expires timestamptz := now() + interval '5 minutes';
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  -- Yangi telefon ulash — eng muhim amal: sessiya 6 xonali kod bilan ochilgan bo'lishi shart
  if coalesce(auth.jwt() ->> 'aal', '') <> 'aal2' then
    raise exception 'CODE_SESSION_REQUIRED' using errcode = '42501';
  end if;
  if (select count(*) from private.admin_phones where user_id = auth.uid()) >= 5 then
    raise exception 'QR_PHONE_LIMIT' using errcode = 'P0001';
  end if;
  v_code := private.new_device_key('zu_');
  insert into private.admin_phone_pairs (user_id, code_hash, expires_at)
  values (auth.uid(), private.key_hash(v_code), v_expires)
  on conflict (user_id) do update
    set code_hash = excluded.code_hash, expires_at = excluded.expires_at;
  return jsonb_build_object('code', v_code, 'expires_at', v_expires);
end;
$$;

-- Telefonda: kodni kalitga almashtirish. Kalit faqat shu javobda bir marta qaytadi.
create or replace function public.qr_phone_pair_finish(p_code text, p_name text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user uuid;
  v_key text;
  v_phone uuid;
  v_name text := left(coalesce(nullif(btrim(p_name), ''), 'Telefon'), 60);
begin
  -- Kod bir martalik: to'g'ri bo'lsa darhol o'chiriladi (ikki telefon birdan ulana olmaydi)
  delete from private.admin_phone_pairs
  where code_hash = private.key_hash(p_code) and expires_at > now()
  returning user_id into v_user;
  if v_user is null or not private.is_admin_account(v_user) then
    raise exception 'QR_EXPIRED' using errcode = 'P0001';
  end if;

  v_key := private.new_device_key('zq_');
  insert into private.admin_phones (user_id, name, key_hash)
  values (v_user, v_name, private.key_hash(v_key))
  returning id into v_phone;

  insert into public.login_events (user_id, kind, ip, user_agent)
  values (v_user, 'qr_phone_added', private.request_ip(), v_name);
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (v_user, 'admin', 'insert', 'admin_phones', v_phone, null, jsonb_build_object('name', v_name));
  return jsonb_build_object('key', v_key, 'name', v_name);
end;
$$;

create or replace function public.qr_phones()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'created_at', p.created_at, 'last_used_at', p.last_used_at
    ) order by p.created_at)
    from private.admin_phones p where p.user_id = auth.uid()
  ), '[]'::jsonb);
end;
$$;

-- Telefonni uzish: kaliti ham, u ochgan hamma sessiyalar ham shu zahoti bekor bo'ladi
create or replace function public.qr_phone_remove(p_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  if not private.has_role('admin') then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  delete from private.admin_phones where id = p_id and user_id = auth.uid() returning name into v_name;
  if v_name is null then
    raise exception 'NOT_FOUND' using errcode = 'P0002';
  end if;
  insert into public.login_events (user_id, kind, ip, user_agent)
  values (auth.uid(), 'qr_phone_removed', private.request_ip(), v_name);
  insert into public.audit_logs (actor_id, actor_role, action, table_name, record_id, old_data, new_data)
  values (auth.uid(), 'admin', 'delete', 'admin_phones', p_id, jsonb_build_object('name', v_name), null);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 4. Kirish: kompyuter tomoni (parol to'g'ri, lekin sessiya hali tasdiqlanmagan)
-- ────────────────────────────────────────────────────────────────────────────

-- Yangi QR kod (3 daqiqa). Telefon ulanmagan bo'lsa — {"phones": 0}
create or replace function public.qr_login_start(p_user_agent text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_session uuid := private.jwt_session();
  v_token text;
  v_expires timestamptz := now() + interval '3 minutes';
begin
  if auth.uid() is null or v_session is null or not private.is_admin_account(auth.uid()) then
    raise exception 'ONLY_ADMIN' using errcode = '42501';
  end if;
  if not exists (select 1 from private.admin_phones where user_id = auth.uid()) then
    return jsonb_build_object('phones', 0);
  end if;

  -- Eskilari tozalanadi; bitta sessiyada ko'pi bilan 10 ta so'rov turadi
  delete from private.admin_login_requests where expires_at < now() - interval '1 day';
  delete from private.admin_login_requests where token_hash in (
    select r.token_hash from private.admin_login_requests r
    where r.session_id = v_session order by r.created_at desc offset 9
  );
  v_token := private.new_device_key('zl_');
  insert into private.admin_login_requests (token_hash, session_id, user_id, ip, user_agent, expires_at)
  values (
    private.key_hash(v_token), v_session, auth.uid(), private.request_ip(),
    left(nullif(btrim(p_user_agent), ''), 400), v_expires
  );
  return jsonb_build_object(
    'phones', (select count(*) from private.admin_phones where user_id = auth.uid()),
    'token', v_token, 'expires_at', v_expires
  );
end;
$$;

-- Holat: verified — kirsa bo'ladi; qr — QR bilan kirish mumkinmi (telefon ulangan);
-- request — shu QR kodning holati: waiting | approved | denied | expired | null (topilmadi)
create or replace function public.qr_login_state(p_token text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_request text;
begin
  if auth.uid() is null or not private.is_admin_account(auth.uid()) then
    return jsonb_build_object('verified', false, 'qr', false, 'request', null);
  end if;
  select case when r.state = 'waiting' and r.expires_at <= now() then 'expired' else r.state end
    into v_request
  from private.admin_login_requests r
  where r.token_hash = private.key_hash(p_token)
    and r.session_id = private.jwt_session() and r.user_id = auth.uid();
  return jsonb_build_object(
    'verified', private.mfa_verified(),
    'qr', exists (select 1 from private.admin_phones where user_id = auth.uid()),
    'request', v_request
  );
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 5. Kirish: telefon tomoni (telefonda akkauntga kirish shart emas — o'z kaliti bor)
-- ────────────────────────────────────────────────────────────────────────────

-- Kalit va so'rovni tekshiradi; ikkalasi bitta (hali ham faol) adminniki bo'lishi shart
create or replace function private.qr_login_find(p_token text, p_key text)
returns table (session_id uuid, user_id uuid, phone_id uuid, ip text, user_agent text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_phone private.admin_phones;
begin
  select p.* into v_phone from private.admin_phones p where p.key_hash = private.key_hash(p_key);
  if v_phone.id is null or not private.is_admin_account(v_phone.user_id) then
    raise exception 'QR_PHONE_UNKNOWN' using errcode = 'P0001';
  end if;
  return query
    select r.session_id, r.user_id, v_phone.id, r.ip, r.user_agent, r.created_at
    from private.admin_login_requests r
    where r.token_hash = private.key_hash(p_token) and r.user_id = v_phone.user_id
      and r.state = 'waiting' and r.expires_at > now();
  if not found then
    raise exception 'QR_EXPIRED' using errcode = 'P0001';
  end if;
end;
$$;

-- Telefonda ko'rsatish: qaysi kompyuter kirmoqchi
create or replace function public.qr_login_info(p_token text, p_key text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('ip', f.ip, 'user_agent', f.user_agent, 'created_at', f.created_at)
  from private.qr_login_find(p_token, p_key) f
$$;

-- "Ruxsat berish" yoki "Bu men emas"
create or replace function public.qr_login_answer(p_token text, p_key text, p_allow boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  f record;
begin
  select * into f from private.qr_login_find(p_token, p_key);
  -- Bir martalik: ikki marta bosilsa, ikkinchisi "muddati o'tgan" bo'ladi
  update private.admin_login_requests r
    set state = case when p_allow then 'approved' else 'denied' end
  where r.token_hash = private.key_hash(p_token) and r.state = 'waiting';
  if not found then
    raise exception 'QR_EXPIRED' using errcode = 'P0001';
  end if;

  update private.admin_phones set last_used_at = now() where id = f.phone_id;
  if p_allow then
    delete from private.admin_sessions where approved_at < now() - interval '180 days';
    insert into private.admin_sessions (session_id, user_id, phone_id)
    values (f.session_id, f.user_id, f.phone_id)
    on conflict (session_id) do update
      set user_id = excluded.user_id, phone_id = excluded.phone_id, approved_at = now();
  end if;
  -- Tarixga kompyuterning IP va qurilmasi yoziladi (telefonniki emas)
  insert into public.login_events (user_id, kind, ip, user_agent)
  values (f.user_id, case when p_allow then 'qr_ok' else 'qr_denied' end, f.ip, f.user_agent);
end;
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 6. Server funksiyasi (admin-users) uchun: shu sessiyani telefon tasdiqlaganmi
-- ────────────────────────────────────────────────────────────────────────────

create or replace function public.admin_session_approved(p_user uuid, p_session uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_admin_account(p_user) and exists (
    select 1 from private.admin_sessions s where s.session_id = p_session and s.user_id = p_user
  )
$$;

-- ────────────────────────────────────────────────────────────────────────────
-- 7. Funksiyalar ruxsati
-- ────────────────────────────────────────────────────────────────────────────

revoke all on function private.jwt_session() from public, anon;
revoke all on function private.request_ip() from public, anon;
revoke all on function private.is_admin_account(uuid) from public, anon, authenticated;
revoke all on function private.qr_login_find(text, text) from public, anon, authenticated;
grant execute on function private.jwt_session() to authenticated, service_role;
grant execute on function private.request_ip() to authenticated, service_role;

revoke all on function public.qr_phone_pair_start() from public, anon;
revoke all on function public.qr_phones() from public, anon;
revoke all on function public.qr_phone_remove(uuid) from public, anon;
revoke all on function public.qr_login_start(text) from public, anon;
revoke all on function public.qr_login_state(text) from public, anon;
grant execute on function public.qr_phone_pair_start() to authenticated, service_role;
grant execute on function public.qr_phones() to authenticated, service_role;
grant execute on function public.qr_phone_remove(uuid) to authenticated, service_role;
grant execute on function public.qr_login_start(text) to authenticated, service_role;
grant execute on function public.qr_login_state(text) to authenticated, service_role;

-- Telefon akkauntsiz chaqiradi: 256 bitli kalitsiz (kodsiz) hech narsa bermaydi
revoke all on function public.qr_phone_pair_finish(text, text) from public;
revoke all on function public.qr_login_info(text, text) from public;
revoke all on function public.qr_login_answer(text, text, boolean) from public;
grant execute on function public.qr_phone_pair_finish(text, text) to anon, authenticated, service_role;
grant execute on function public.qr_login_info(text, text) to anon, authenticated, service_role;
grant execute on function public.qr_login_answer(text, text, boolean) to anon, authenticated, service_role;

revoke all on function public.admin_session_approved(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_session_approved(uuid, uuid) to service_role;

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
