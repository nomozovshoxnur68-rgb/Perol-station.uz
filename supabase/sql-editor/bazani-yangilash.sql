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
--     20270107120000_ikkinchi_admin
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
  if to_regprocedure('public.documents_panel()') is null then
    raise exception 'OLDINGI MIGRATSIYA YOʻQ: avval supabase/migrations/20270106120000_hujjatlar_oylik.sql ni Run qiling, keyin shu faylni';
  end if;
  if to_regprocedure('private.add_extra_admin(text, boolean)') is not null then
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
-- A. qo'shimcha admin (AF-bosqich)
--   (manba: supabase/migrations/20270107120000_ikkinchi_admin.sql)
-- ════════════════════════════════════════════════════════════════════════════

-- ────────────────────────────────────────────────────────────────────────────
-- 1. Qo'shimcha adminlar ro'yxati
-- ────────────────────────────────────────────────────────────────────────────

create table if not exists private.extra_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  password_only boolean not null default false,
  created_at timestamptz not null default now()
);
alter table private.extra_admins enable row level security;
revoke all on private.extra_admins from public, anon, authenticated, service_role;

-- Ro'yxatda yo'q odam ikkinchi admin bo'la olmaydi (oldin buni yagona indeks tekshirardi)
create or replace function private.guard_admin_role()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'admin' then
    -- Ikki so'rov bir vaqtda kelsa ham navbat bilan tekshiriladi
    perform pg_advisory_xact_lock(hashtext('zapravka.admin_role'));
    if exists (select 1 from public.profiles p where p.role = 'admin' and p.id <> new.id)
       and not exists (select 1 from private.extra_admins e where e.user_id = new.id) then
      raise exception 'ADMIN_IS_UNIQUE' using errcode = '42501';
    end if;
  elsif tg_op = 'UPDATE' and old.role = 'admin' then
    -- Adminlikdan olindi: ruxsati ham, parol bilan kirish imtiyozi ham tugaydi
    delete from private.extra_admins e where e.user_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_admin_role() from public, anon, authenticated;

-- Nomi "profiles_guard" dan keyin turadi: avval umumiy himoya, keyin shu tekshiruv ishlaydi
create or replace trigger profiles_guard_admin_role
  before insert or update of role on public.profiles
  for each row execute function private.guard_admin_role();

drop index if exists public.profiles_single_admin_idx;

-- ────────────────────────────────────────────────────────────────────────────
-- 2. Faqat parol bilan kirish (faqat ro'yxatda password_only bo'lganlarga)
-- ────────────────────────────────────────────────────────────────────────────

create or replace function private.admin_password_only(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.extra_admins e where e.user_id = p_user and e.password_only
  )
$$;
revoke all on function private.admin_password_only(uuid) from public, anon, authenticated;

-- Telefondagi kod ("aal2"), QR orqali tasdiqlangan sessiya YOKI parol bilan kirish ruxsati
create or replace function private.mfa_verified()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when coalesce(auth.jwt() ->> 'aal', '') = 'aal2' then true
    when private.admin_password_only(auth.uid()) then true
    else exists (
      select 1 from private.admin_sessions s
      where s.session_id = private.jwt_session() and s.user_id = auth.uid()
    )
  end
$$;

-- Server funksiyasi (admin-users) ham shu qoidaga bo'ysunadi — uni qayta joylash shart emas
create or replace function public.admin_session_approved(p_user uuid, p_session uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select private.is_admin_account(p_user) and (
    private.admin_password_only(p_user)
    or exists (
      select 1 from private.admin_sessions s where s.session_id = p_session and s.user_id = p_user
    )
  )
$$;
revoke all on function public.admin_session_approved(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_session_approved(uuid, uuid) to service_role;

-- ────────────────────────────────────────────────────────────────────────────
-- 3. Odamni admin qilish — faqat SQL Editor'dan
-- ────────────────────────────────────────────────────────────────────────────

create or replace function private.add_extra_admin(p_email text, p_password_only boolean default false)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_email text := lower(btrim(p_email));
  v_user uuid := (select p.id from public.profiles p where lower(p.email) = v_email);
begin
  if v_user is null then
    raise exception 'XODIM TOPILMADI: % — avval Admin panel → Foydalanuvchilar boʻlimida shu email bilan akkaunt yarating', v_email;
  end if;
  -- Birinchi (asosiy) admin ro'yxatga kirmaydi: uning 2FA himoyasi olib tashlanmasin
  if exists (select 1 from public.profiles p where p.id = v_user and p.role = 'admin')
     and not exists (select 1 from private.extra_admins e where e.user_id = v_user) then
    raise exception 'ASOSIY ADMIN: % allaqachon asosiy admin, uning 2FA himoyasi oʻzgarmaydi', v_email;
  end if;

  insert into private.extra_admins (user_id, password_only)
  values (v_user, coalesce(p_password_only, false))
  on conflict (user_id) do update set password_only = excluded.password_only;
  -- Admin bitta zapravkaga bog'lanmaydi: hammasini ko'radi
  update public.profiles set role = 'admin', is_active = true, station_id = null where id = v_user;

  return v_email || case when p_password_only
    then ' — admin, faqat login va parol bilan kiradi'
    else ' — admin, telefon kodi bilan kiradi' end;
end;
$$;
revoke all on function private.add_extra_admin(text, boolean)
  from public, anon, authenticated, service_role;

-- API yangi funksiya va jadvallarni darhol ko'rsin
notify pgrst, 'reload schema';

commit;
